declare const lynx: unknown
declare const NativeModules: unknown
declare function setTimeout(callback: () => void, delay: number): number
declare function clearTimeout(timer: number): void

export type LinkDelivery = Readonly<{
    id: string
    url: string
}>

type NativeCallback = (response: unknown) => void

type DeepLinksModule = {
    readPending(callback: NativeCallback): void
    acknowledge(id: string, callback: NativeCallback): void
}

type EventEmitter = {
    addListener(event: string, listener: () => void): void
    removeListener(event: string, listener: () => void): void
}

const pendingEvent = 'lynxDeepLinksPending'
const responseTimeoutMs = 5_000

function isMap(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isDeepLinksModule(value: unknown): value is DeepLinksModule {
    return (
        isMap(value) &&
        typeof value.readPending === 'function' &&
        typeof value.acknowledge === 'function'
    )
}

function getDeepLinksModule(): DeepLinksModule {
    try {
        if (typeof NativeModules !== 'undefined' && isMap(NativeModules)) {
            const module = NativeModules.LynxDeepLinks
            if (isDeepLinksModule(module)) return module
        }
    } catch {
        // Lynx resolves native modules dynamically and may throw on access.
    }
    throw new Error('The LynxDeepLinks native module is unavailable.')
}

function isEventEmitter(value: unknown): value is EventEmitter {
    return (
        isMap(value) &&
        typeof value.addListener === 'function' &&
        typeof value.removeListener === 'function'
    )
}

function getEventEmitter(): EventEmitter {
    try {
        if (typeof lynx !== 'undefined' && isMap(lynx) && typeof lynx.getJSModule === 'function') {
            const emitter: unknown = lynx.getJSModule('GlobalEventEmitter')
            if (isEventEmitter(emitter)) return emitter
        }
    } catch {
        // Keep runtime error details out of the public error.
    }
    throw new Error('The Lynx GlobalEventEmitter is unavailable.')
}

function callNative<Result>(
    operation: 'read' | 'acknowledge',
    invoke: (callback: NativeCallback) => void,
    decode: (response: Record<string, unknown>) => Result,
): Promise<Result> {
    return new Promise((resolve, reject) => {
        const failure = new Error(`LynxDeepLinks ${operation} failed.`)
        let settled = false
        const timer = setTimeout(() => {
            settled = true
            reject(new Error(`LynxDeepLinks ${operation} timed out.`))
        }, responseTimeoutMs)
        function claimResponse(): boolean {
            if (settled) return false

            settled = true
            clearTimeout(timer)
            return true
        }

        try {
            invoke((response) => {
                if (!claimResponse()) return

                try {
                    if (!isMap(response)) throw new Error('Expected a response map.')
                    if (typeof response.error === 'string') {
                        reject(failure)
                        return
                    }
                    if ('error' in response) throw new Error('Expected a string error.')
                    resolve(decode(response))
                } catch {
                    reject(new Error(`Invalid LynxDeepLinks ${operation} response.`))
                }
            })
        } catch {
            if (claimResponse()) reject(failure)
        }
    })
}

/** Reads the current inbox in delivery order without removing any links. */
export async function readPendingLinks(): Promise<readonly LinkDelivery[]> {
    const nativeModule = getDeepLinksModule()
    return callNative(
        'read',
        (callback) => nativeModule.readPending(callback),
        (response) => {
            if (!Array.isArray(response.links)) throw new Error('Expected an array of deliveries.')

            const links: LinkDelivery[] = []
            for (const link of response.links) {
                if (!isMap(link) || typeof link.id !== 'string' || typeof link.url !== 'string') {
                    throw new Error('Expected string delivery ID and URL.')
                }
                links.push({ id: link.id, url: link.url })
            }
            return links
        },
    )
}

/** Removes one delivery from the inbox by its native delivery ID. */
export async function acknowledgeLink(id: string): Promise<void> {
    const nativeModule = getDeepLinksModule()
    return callNative(
        'acknowledge',
        (callback) => nativeModule.acknowledge(id, callback),
        (response) => {
            if (Object.keys(response).length !== 0)
                throw new Error('Expected an empty response map.')
        },
    )
}

export function listenForPendingLinks(listener: () => void): () => void {
    getDeepLinksModule()
    const emitter = getEventEmitter()
    try {
        emitter.addListener(pendingEvent, listener)
    } catch {
        try {
            emitter.removeListener(pendingEvent, listener)
        } catch {
            // Registration can fail before the listener is available to remove.
        }
        throw new Error('Could not subscribe to LynxDeepLinks notifications.')
    }

    return () => {
        try {
            emitter.removeListener(pendingEvent, listener)
        } catch {
            throw new Error('Could not unsubscribe from LynxDeepLinks notifications.')
        }
    }
}
