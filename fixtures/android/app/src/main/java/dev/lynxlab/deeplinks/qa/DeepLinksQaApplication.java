package dev.lynxlab.deeplinks.qa;

import android.app.Application;
import com.lynx.tasm.LynxEnv;

public final class DeepLinksQaApplication extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        LynxEnv.inst().init(this, null, null, null);
    }
}
