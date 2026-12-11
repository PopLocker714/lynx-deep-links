package dev.lynxlab.deeplinks;

import com.lynx.tasm.library.LynxLibraryProvider;
import com.lynx.tasm.library.LynxLibraryRegistry;

/** Lynx Autolink loads this provider using the package name in lynx.lib.json. */
public final class LynxLibraryProviderImpl implements LynxLibraryProvider {
    @Override
    public void register(LynxLibraryRegistry registry) {
        registry.registerModule(LynxDeepLinksModule.NAME, LynxDeepLinksModule.class);
    }
}
