package dev.lynxlab.deeplinks;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.Test;

public final class DeepLinksInboxTest {
    private static final String URL = "lynxlinkqa://open/link/repeat";
    private static final String OTHER_URL = "lynxlinkqa://open/link/other";

    @Test
    public void keepsSeparateDeliveriesWithStableIdsUntilAcknowledgement() {
        DeepLinksInbox inbox = new DeepLinksInbox(3);

        assertTrue(inbox.offer(URL));
        assertTrue(inbox.offer(OTHER_URL));
        assertTrue(inbox.offer(URL));
        List<DeepLinksInbox.Delivery> snapshot = inbox.readPending();

        assertEquals(3, snapshot.size());
        assertEquals(URL, snapshot.get(0).url);
        assertEquals(OTHER_URL, snapshot.get(1).url);
        assertEquals(URL, snapshot.get(2).url);
        assertNotEquals(snapshot.get(0).id, snapshot.get(2).id);
        assertEquals(snapshot.get(0).id, UUID.fromString(snapshot.get(0).id).toString());
        assertEquals(snapshot.get(0).id, inbox.readPending().get(0).id);

        inbox.acknowledge(snapshot.get(1).id);
        inbox.acknowledge(snapshot.get(1).id);

        assertEquals(2, inbox.readPending().size());
        assertEquals(snapshot.get(2).id, inbox.readPending().get(1).id);
    }

    @Test
    public void dropsNewWhenFullButWakesTheConsumerAndAcceptsAfterAcknowledgement() {
        DeepLinksInbox inbox = new DeepLinksInbox(1);
        AtomicInteger wakes = new AtomicInteger();
        Runnable listener = wakes::incrementAndGet;
        inbox.addListener(listener);

        assertTrue(inbox.offer(URL));
        assertFalse(inbox.offer(OTHER_URL));
        assertEquals(2, wakes.get());
        assertEquals(URL, inbox.readPending().get(0).url);

        inbox.acknowledge(inbox.readPending().get(0).id);
        inbox.removeListener(listener);
        assertTrue(inbox.offer(OTHER_URL));
        assertEquals(2, wakes.get());
        assertEquals(OTHER_URL, inbox.readPending().get(0).url);
    }

    @Test
    public void enforcesCapacityDuringConcurrentOffers() throws Exception {
        DeepLinksInbox inbox = new DeepLinksInbox(5);
        ExecutorService workers = Executors.newFixedThreadPool(8);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Boolean>> results = new ArrayList<>();
        try {
            for (int i = 0; i < 8; i++) {
                results.add(workers.submit(() -> {
                    start.await();
                    return inbox.offer(URL);
                }));
            }
            start.countDown();

            int accepted = 0;
            for (Future<Boolean> result : results) {
                if (result.get(5, TimeUnit.SECONDS)) accepted++;
            }
            assertEquals(5, accepted);
            assertEquals(5, inbox.readPending().size());
        } finally {
            workers.shutdownNow();
        }
    }
}
