package dev.lynxlab.deeplinks.qa;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public final class DeepLinkRouteTest {
    private static final String HOST = "links-qa.invalid";

    @Test
    public void acceptsExpectedCustomSchemeAndHttpsRoutes() {
        assertTrue(DeepLinkRoute.accepts("lynxlinkqa://open/link/cold", HOST));
        assertTrue(DeepLinkRoute.accepts("https://links-qa.invalid/link/warm-2", HOST));
    }

    @Test
    public void rejectsWrongOriginAndExtraPathSegments() {
        assertFalse(DeepLinkRoute.accepts("https://links-qa.invalid.example.org/link/cold", HOST));
        assertFalse(DeepLinkRoute.accepts("http://links-qa.invalid/link/cold", HOST));
        assertFalse(DeepLinkRoute.accepts("https://user@links-qa.invalid/link/cold", HOST));
        assertFalse(DeepLinkRoute.accepts("https://links-qa.invalid:443/link/cold", HOST));
        assertFalse(DeepLinkRoute.accepts("lynxlinkqa://other/link/cold", HOST));
        assertFalse(DeepLinkRoute.accepts("lynxlinkqa://open/unknown/cold", HOST));
        assertFalse(DeepLinkRoute.accepts("lynxlinkqa://open/link/", HOST));
        assertFalse(DeepLinkRoute.accepts("lynxlinkqa://open/link/cold/extra", HOST));
        assertFalse(DeepLinkRoute.accepts("lynxlinkqa://open/link/cold%2Fextra", HOST));
    }
}
