# Lynx looks up the context constructor and bridge methods by reflection.
-keep class dev.lynxlab.deeplinks.LynxDeepLinksModule {
    public <init>(com.lynx.tasm.behavior.LynxContext);
}
-keepclassmembers class dev.lynxlab.deeplinks.LynxDeepLinksModule {
    @com.lynx.jsbridge.LynxMethod <methods>;
}
-keep class dev.lynxlab.deeplinks.LynxLibraryProviderImpl { *; }
