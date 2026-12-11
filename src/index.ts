import type { LinkDelivery } from './native.js'
import { acknowledgeLink, listenForPendingLinks, readPendingLinks } from './native.js'

export type { LinkDelivery }
export { acknowledgeLink, readPendingLinks }

type Subscription = {
    accept: (link: LinkDelivery) => void | Promise<void>
    onError: ((error: Error) => void) | undefined
    readRequested: boolean
}

let activeSubscription: Subscription | undefined
let draining = false

async function deliverBatch(subscription: Subscription): Promise<void> {
    try {
        const links = await readPendingLinks()
        for (const link of links) {
            if (activeSubscription !== subscription) return

            const { id } = link
            try {
                await subscription.accept(link)
            } catch {
                throw new Error('The deep link handler failed.')
            }
            if (activeSubscription !== subscription) return

            await acknowledgeLink(id)
        }
    } catch (error) {
        if (activeSubscription === subscription) {
            try {
                subscription.onError?.(
                    error instanceof Error ? error : new Error('Deep link delivery failed.'),
                )
            } catch {
                // A failed error reporter must not interrupt inbox processing.
            }
        }
    }
}

async function drain(): Promise<void> {
    while (activeSubscription?.readRequested) {
        const subscription = activeSubscription
        subscription.readRequested = false
        await deliverBatch(subscription)
    }
    draining = false
}

/**
 * Starts the app process's sole inbox consumer on the background thread.
 * The bridge and listener must be available when subscribing.
 *
 * Successful handlers acknowledge their deliveries. A failure leaves the
 * delivery queued until another notification or subscription requests a read.
 * Handlers should be idempotent for a delivery ID.
 *
 * Unsubscribe immediately stops forwarding links and removes the listener.
 * Work already started can settle. A replacement waits for it before reading.
 */
export function subscribeToDeepLinks(
    accept: (link: LinkDelivery) => void | Promise<void>,
    onError?: (error: Error) => void,
): () => void {
    if (activeSubscription) throw new Error('A deep link consumer is already active.')

    const subscription: Subscription = { accept, onError, readRequested: false }
    activeSubscription = subscription

    function requestRead(): void {
        if (activeSubscription !== subscription) return

        subscription.readRequested = true
        if (draining) return

        draining = true
        // A notification during listener registration schedules the same initial read.
        void Promise.resolve().then(drain)
    }

    let removeListener: () => void
    try {
        removeListener = listenForPendingLinks(requestRead)
    } catch (error) {
        activeSubscription = undefined
        throw error
    }
    requestRead()

    return () => {
        if (activeSubscription !== subscription) return

        activeSubscription = undefined
        removeListener()
    }
}
