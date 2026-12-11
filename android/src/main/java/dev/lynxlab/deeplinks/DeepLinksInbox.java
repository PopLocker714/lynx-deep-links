package dev.lynxlab.deeplinks;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;

/** Process-owned inbox for deep links already validated by the host. */
public final class DeepLinksInbox {
    private static final DeepLinksInbox PROCESS = new DeepLinksInbox(32);

    private final int capacity;
    private final LinkedHashMap<String, Delivery> pending = new LinkedHashMap<>();
    private final CopyOnWriteArrayList<Runnable> listeners = new CopyOnWriteArrayList<>();

    DeepLinksInbox(int capacity) {
        this.capacity = capacity;
    }

    public static DeepLinksInbox process() {
        return PROCESS;
    }

    /** Returns false when full. Existing deliveries remain pending in order. */
    public boolean offer(String validatedUrl) {
        Objects.requireNonNull(validatedUrl, "validatedUrl");
        boolean accepted;
        synchronized (this) {
            accepted = pending.size() < capacity;
            if (accepted) {
                String id = UUID.randomUUID().toString();
                pending.put(id, new Delivery(id, validatedUrl));
            }
        }

        // Wake a consumer that previously stopped on an error, even when full.
        for (Runnable listener : listeners) {
            listener.run();
        }
        return accepted;
    }

    synchronized List<Delivery> readPending() {
        return new ArrayList<>(pending.values());
    }

    synchronized void acknowledge(String id) {
        pending.remove(id);
    }

    void addListener(Runnable listener) {
        listeners.add(listener);
    }

    void removeListener(Runnable listener) {
        listeners.remove(listener);
    }

    static final class Delivery {
        final String id;
        final String url;

        Delivery(String id, String url) {
            this.id = id;
            this.url = url;
        }
    }
}
