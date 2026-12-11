package dev.lynxlab.deeplinks.qa;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;
import com.lynx.tasm.LynxLoadMeta;
import com.lynx.tasm.LynxView;
import com.lynx.tasm.LynxViewBuilder;
import dev.lynxlab.deeplinks.DeepLinksInbox;
import dev.lynxlab.deeplinks.LynxDeepLinksModule;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

public final class MainActivity extends Activity {
    private static final String TAG = "DeepLinksQA";
    private static final String BUNDLE = "deep-links.lynx.bundle";

    private LynxView lynxView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Android can replay the launch intent when restoring an existing Activity.
        if (savedInstanceState == null) receiveLink(getIntent());

        LynxViewBuilder builder = new LynxViewBuilder();
        builder.registerModule(LynxDeepLinksModule.NAME, LynxDeepLinksModule.class);
        lynxView = builder.build(this);
        setContentView(lynxView);

        LynxLoadMeta.Builder template = new LynxLoadMeta.Builder();
        template.setUrl("assets:///" + BUNDLE);
        template.setBinaryData(readBundle());
        lynxView.loadTemplate(template.build());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        receiveLink(intent);
    }

    @Override
    protected void onResume() {
        super.onResume();
        lynxView.onEnterForeground();
    }

    @Override
    protected void onPause() {
        lynxView.onEnterBackground();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        lynxView.destroy();
        super.onDestroy();
    }

    private void receiveLink(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return;

        String url = intent.getDataString();
        if (!DeepLinkRoute.accepts(url, BuildConfig.DEEP_LINKS_HOST)) {
            Log.i(TAG, "Rejected deep link route");
            return;
        }

        if (!DeepLinksInbox.process().offer(url)) {
            Log.w(TAG, "Deep link inbox full");
        }
    }

    private byte[] readBundle() {
        try (InputStream source = getAssets().open(BUNDLE)) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int count;
            while ((count = source.read(buffer)) != -1) {
                bytes.write(buffer, 0, count);
            }
            return bytes.toByteArray();
        } catch (IOException error) {
            throw new IllegalStateException("Deep Links QA bundle is missing or unreadable", error);
        }
    }
}
