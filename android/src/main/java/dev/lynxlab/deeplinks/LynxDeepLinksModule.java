package dev.lynxlab.deeplinks;

import android.os.Handler;
import android.os.Looper;
import com.lynx.jsbridge.LynxContextModule;
import com.lynx.jsbridge.LynxMethod;
import com.lynx.react.bridge.Callback;
import com.lynx.react.bridge.JavaOnlyArray;
import com.lynx.react.bridge.JavaOnlyMap;
import com.lynx.tasm.behavior.LynxContext;

/** Register on the host's root LynxView before loading the template. */
public final class LynxDeepLinksModule extends LynxContextModule {
    public static final String NAME = "LynxDeepLinks";
    private static final String PENDING_EVENT = "lynxDeepLinksPending";

    private final DeepLinksInbox inbox = DeepLinksInbox.process();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable pendingEvent = this::sendPendingEvent;
    private final Runnable inboxListener = this::schedulePendingEvent;
    private boolean destroyed;
    private boolean eventScheduled;

    public LynxDeepLinksModule(LynxContext context) {
        super(context);
        inbox.addListener(inboxListener);
    }

    @LynxMethod
    public void readPending(Callback callback) {
        callback.invoke(pendingResponse());
    }

    @LynxMethod
    public void acknowledge(String id, Callback callback) {
        callback.invoke(acknowledgeResponse(id));
    }

    private synchronized JavaOnlyMap pendingResponse() {
        if (destroyed) return error("Deep links module is destroyed");

        JavaOnlyArray links = new JavaOnlyArray();
        for (DeepLinksInbox.Delivery delivery : inbox.readPending()) {
            JavaOnlyMap link = new JavaOnlyMap();
            link.putString("id", delivery.id);
            link.putString("url", delivery.url);
            links.pushMap(link);
        }
        JavaOnlyMap response = new JavaOnlyMap();
        response.putArray("links", links);
        return response;
    }

    private synchronized JavaOnlyMap acknowledgeResponse(String id) {
        if (destroyed) return error("Deep links module is destroyed");
        if (id == null || id.trim().isEmpty()) return error("Invalid delivery ID");

        inbox.acknowledge(id);
        return new JavaOnlyMap();
    }

    private static JavaOnlyMap error(String message) {
        JavaOnlyMap response = new JavaOnlyMap();
        response.putString("error", message);
        return response;
    }

    private synchronized void schedulePendingEvent() {
        if (destroyed || eventScheduled) return;

        eventScheduled = mainHandler.post(pendingEvent);
    }

    private synchronized void sendPendingEvent() {
        eventScheduled = false;
        if (destroyed) return;

        mLynxContext.sendGlobalEvent(PENDING_EVENT, new JavaOnlyArray());
    }

    @Override
    public synchronized void destroy() {
        destroyed = true;
        inbox.removeListener(inboxListener);
        mainHandler.removeCallbacks(pendingEvent);
        super.destroy();
    }
}
