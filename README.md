# @lynx-lab/deep-links

Receive Android App Links, iOS Universal Links, and custom URL schemes in Lynx.
The host validates the URL and chooses which route receives it.

| Platform | Host integration |
|---|---|
| Android | Register the module through Lynx autolink or on the view builder. Forward accepted launch and warm intents to the inbox. |
| iOS | Install the pod and register the module on the view config. Forward accepted URLs from your app or scene delegate. |

The candidate was tested with Lynx 4.2.0 and with Sparkling 2.1.0-rc.36
(Lynx 3.9.0) on Android 17 and the iOS 27 Simulator. Cold and warm Universal
Links also passed a manual test on iPhone 11 with iOS 18.4.1 and Lynx 4.2.0.
The minimum Android and iOS versions are still unverified.

[Русская версия](README.ru.md)

## Install

Install the release candidate in the Lynx project and rebuild its native host.

```bash
bun add --exact @lynx-lab/deep-links@0.1.0-rc.1
```

In the Android host, pass an accepted URL to
`DeepLinksInbox.process().offer(url.toString())`. Register the module
only once per host using `LynxDeepLinksModule.NAME` and
`LynxDeepLinksModule.class` when you opt out of autolink.

In Swift, register `LynxDeepLinksModule.self` on each consuming
`LynxConfig` and pass an accepted URL to `LynxDeepLinksInbox.shared.enqueue(url)`.

The host owns scheme, host, port, and path validation. For HTTPS, the app
must configure its Android intent filters or iOS Associated Domains and
serve the platform association files from its domain. [Android App Links](https://developer.android.com/training/app-links) ·
[iOS Associated Domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains)

## Consume links

Subscribe once in the root background runtime and unsubscribe when it unmounts.

```tsx
import { useEffect } from '@lynx-js/react'
import { subscribeToDeepLinks } from '@lynx-lab/deep-links'

useEffect(() => {
    'background only'
    return subscribeToDeepLinks(async ({ id, url }) => {
        await routeIncomingLink(url, id)
    }, reportLinkFailure)
}, [])
```

`routeIncomingLink` and `reportLinkFailure` belong to the app. Make the route
effect idempotent by delivery ID and avoid logging the incoming URL. A
successful handler removes the delivery. If it throws, the inbox keeps the
delivery for another notification or subscription. The native queue holds
up to 32 entries in order and rejects new arrivals when full. It is cleared
on process restart. Two independent arrivals of the same URL have separate IDs.
Report a rejected offer without including the URL.
Hosts that enable native bridge diagnostics should omit callback payloads
from `LynxDeepLinks.readPending`.

Use one trusted background consumer per app process. The inbox is shared by
all Lynx views, so register the consumer in the app's root view. That consumer
can also read and acknowledge manually with `readPendingLinks()` and
`acknowledgeLink(id)`.
