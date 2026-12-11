package dev.lynxlab.deeplinks.qa;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.regex.Pattern;

final class DeepLinkRoute {
    private static final Pattern MARKER_PATH = Pattern.compile("/link/[A-Za-z0-9_-]+");

    static boolean accepts(String url, String httpsHost) {
        if (url == null) return false;

        URI uri;
        try {
            uri = new URI(url);
        } catch (URISyntaxException invalidUrl) {
            return false;
        }

        String expectedHost;
        if ("lynxlinkqa".equals(uri.getScheme())) {
            expectedHost = "open";
        } else if ("https".equals(uri.getScheme())) {
            expectedHost = httpsHost;
        } else {
            return false;
        }

        String path = uri.getRawPath();
        return expectedHost.equalsIgnoreCase(uri.getHost())
            && expectedHost.equalsIgnoreCase(uri.getRawAuthority())
            && path != null
            && MARKER_PATH.matcher(path).matches();
    }

    private DeepLinkRoute() {}
}
