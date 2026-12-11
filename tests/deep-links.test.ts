import { afterEach, expect, test } from 'bun:test'
import type { LinkDelivery } from '../src/index.js'
import { acknowledgeLink, readPendingLinks, subscribeToDeepLinks } from '../src/index.js'

const pendingEvent = 'lynxDeepLinksPending'
const url = 'app://callback?value=fixture'
const originalNativeModules = Object.getOwnPropertyDescriptor(globalThis, 'NativeModules')
const originalLynx = Object.getOwnPropertyDescriptor(globalThis, 'lynx')
const unsubscribes: (() => void)[] = []
const releases: (() => void)[] = []

function setGlobal(name: string, value: unknown): void {
    Object.defineProperty(globalThis, name, { configurable: true, value })
}

function restoreGlobal(name: string, descriptor: PropertyDescriptor | undefined): void {
    if (descriptor) {
        Object.defineProperty(globalThis, name, descriptor)
    } else {
        Reflect.deleteProperty(globalThis, name)
    }
}

function subscribe(...args: Parameters<typeof subscribeToDeepLinks>): () => void {
    const unsubscribe = subscribeToDeepLinks(...args)
    unsubscribes.push(unsubscribe)
    return unsubscribe
}

function pause(): { wait: Promise<void>; release: () => void } {
    let release = () => {}
    const wait = new Promise<void>((resolve) => {
        release = resolve
    })
    releases.push(release)
    return { wait, release }
}

afterEach(async () => {
    for (const unsubscribe of unsubscribes.splice(0)) unsubscribe()
    for (const release of releases.splice(0)) release()
    await Bun.sleep(0)
    restoreGlobal('NativeModules', originalNativeModules)
    restoreGlobal('lynx', originalLynx)
})

function installHost() {
    const pending = new Map<string, LinkDelivery>()
    const listeners = new Set<(payload: unknown) => void>()
    const calls: string[] = []
    let pausedRead: Promise<void> | undefined
    let pausedAcknowledgement: Promise<void> | undefined
    let failAcknowledgement = false

    function wake(): void {
        for (const listener of listeners) listener({ id: 'event-payload', url })
    }

    setGlobal('NativeModules', {
        LynxDeepLinks: {
            async readPending(reply: (response: unknown) => void) {
                calls.push('read')
                const links = [...pending.values()]
                const wait = pausedRead
                pausedRead = undefined
                if (wait) await wait
                reply({ links })
            },
            async acknowledge(id: string, reply: (response: unknown) => void) {
                calls.push(`acknowledge ${id}`)
                const wait = pausedAcknowledgement
                pausedAcknowledgement = undefined
                if (wait) await wait
                if (failAcknowledgement) {
                    failAcknowledgement = false
                    reply({ error: `Native acknowledgement failed for ${url}` })
                    return
                }
                pending.delete(id)
                reply({})
            },
        },
    })
    setGlobal('lynx', {
        getJSModule(name: string) {
            if (name !== 'GlobalEventEmitter') return undefined

            return {
                addListener(event: string, listener: (payload: unknown) => void) {
                    calls.push(`add ${event}`)
                    if (event === pendingEvent) listeners.add(listener)
                },
                removeListener(event: string, listener: (payload: unknown) => void) {
                    calls.push(`remove ${event}`)
                    if (event === pendingEvent) listeners.delete(listener)
                },
            }
        },
    })

    return {
        calls,
        pending,
        listeners,
        enqueue(id: string) {
            pending.set(id, { id, url })
            wake()
        },
        wake,
        pauseNextRead(wait: Promise<void>) {
            pausedRead = wait
        },
        pauseNextAcknowledgement(wait: Promise<void>) {
            pausedAcknowledgement = wait
        },
        failNextAcknowledgement() {
            failAcknowledgement = true
        },
    }
}

test('reads an ordered snapshot and acknowledges independent deliveries of the same URL', async () => {
    const host = installHost()
    host.enqueue('first')
    host.enqueue('second')

    const expected = [
        { id: 'first', url },
        { id: 'second', url },
    ]
    expect(await readPendingLinks()).toEqual(expected)
    expect(await readPendingLinks()).toEqual(expected)

    await acknowledgeLink('first')
    expect(await readPendingLinks()).toEqual([{ id: 'second', url }])
    await acknowledgeLink('second')
    expect(await readPendingLinks()).toEqual([])
})

test('subscribes before the first read and delivers early and warm links', async () => {
    const host = installHost()
    host.enqueue('cold')
    host.enqueue('early')
    const accepted: LinkDelivery[] = []

    const unsubscribe = subscribe((link) => {
        accepted.push(link)
    })
    expect(() => subscribeToDeepLinks(() => {})).toThrow('already active')
    await Bun.sleep(0)
    expect(host.calls).toEqual([
        `add ${pendingEvent}`,
        'read',
        'acknowledge cold',
        'acknowledge early',
    ])

    host.enqueue('warm')
    await Bun.sleep(0)
    expect(accepted).toEqual([
        { id: 'cold', url },
        { id: 'early', url },
        { id: 'warm', url },
    ])
    expect(host.pending.size).toBe(0)

    unsubscribe()
    unsubscribe()
    host.enqueue('after-unsubscribe')
    await Bun.sleep(0)
    expect(accepted).toHaveLength(3)
    expect(host.calls.filter((call) => call === `remove ${pendingEvent}`)).toHaveLength(1)
    expect(host.listeners.size).toBe(0)
})

test.each(['read', 'handler', 'acknowledge'] as const)(
    'coalesces wakes received during %s into a follow-up read',
    async (stage) => {
        const host = installHost()
        host.enqueue('first')
        const gate = pause()
        if (stage === 'read') host.pauseNextRead(gate.wait)
        if (stage === 'acknowledge') host.pauseNextAcknowledgement(gate.wait)

        const accepted: string[] = []
        subscribe(async ({ id }) => {
            accepted.push(id)
            if (stage === 'handler' && id === 'first') await gate.wait
        })
        await Bun.sleep(0)

        host.enqueue('second')
        host.enqueue('third')
        await Bun.sleep(0)
        expect(host.calls.filter((call) => call === 'read')).toHaveLength(1)
        expect(host.pending.size).toBe(3)

        gate.release()
        await Bun.sleep(0)
        expect(host.calls).toEqual([
            `add ${pendingEvent}`,
            'read',
            'acknowledge first',
            'read',
            'acknowledge second',
            'acknowledge third',
        ])
        expect(accepted).toEqual(['first', 'second', 'third'])
        expect(host.pending.size).toBe(0)
    },
)

test('leaves a failed link and the remaining batch pending until another wake', async () => {
    const host = installHost()
    host.enqueue('first')
    host.enqueue('second')
    const accepted: string[] = []
    const errors: string[] = []
    subscribe(
        (link) => {
            accepted.push(link.id)
            if (accepted.length === 1) throw new Error(link.url)
        },
        (error) => {
            errors.push(error.message)
        },
    )

    await Bun.sleep(0)
    expect(host.calls).toEqual([`add ${pendingEvent}`, 'read'])
    expect([...host.pending.keys()]).toEqual(['first', 'second'])
    expect(errors).toEqual(['The deep link handler failed.'])

    host.wake()
    await Bun.sleep(0)
    expect(accepted).toEqual(['first', 'first', 'second'])
    expect(host.pending.size).toBe(0)
})

test('leaves a delivery pending after an acknowledgement failure and retries on re-subscribe', async () => {
    const host = installHost()
    host.enqueue('first')
    host.failNextAcknowledgement()
    const accepted: string[] = []
    const errors: string[] = []
    function accept(link: LinkDelivery): void {
        accepted.push(link.id)
    }
    const unsubscribe = subscribe(accept, (error) => {
        errors.push(error.message)
    })

    await Bun.sleep(0)
    expect([...host.pending.keys()]).toEqual(['first'])
    expect(accepted).toEqual(['first'])
    expect(errors).toEqual(['LynxDeepLinks acknowledge failed.'])

    unsubscribe()
    subscribe(accept)
    await Bun.sleep(0)
    expect(accepted).toEqual(['first', 'first'])
    expect(host.pending.size).toBe(0)
})

test('unsubscribes during a handler without acknowledging it or starting the next handler', async () => {
    const host = installHost()
    host.enqueue('first')
    host.enqueue('second')
    const gate = pause()
    const previous: string[] = []
    const next: string[] = []
    const unsubscribe = subscribe(async ({ id }) => {
        previous.push(id)
        await gate.wait
    })
    await Bun.sleep(0)
    expect(previous).toEqual(['first'])

    unsubscribe()
    expect(host.listeners.size).toBe(0)
    subscribe(({ id }) => {
        next.push(id)
    })
    await Bun.sleep(0)
    expect(next).toEqual([])
    expect([...host.pending.keys()]).toEqual(['first', 'second'])

    gate.release()
    await Bun.sleep(0)
    expect(previous).toEqual(['first'])
    expect(next).toEqual(['first', 'second'])
    expect(host.calls).toEqual([
        `add ${pendingEvent}`,
        'read',
        `remove ${pendingEvent}`,
        `add ${pendingEvent}`,
        'read',
        'acknowledge first',
        'acknowledge second',
    ])
})

test('lets an in-flight acknowledgement settle before the replacement reads', async () => {
    const host = installHost()
    host.enqueue('first')
    const gate = pause()
    host.pauseNextAcknowledgement(gate.wait)
    const unsubscribe = subscribe(() => {})
    await Bun.sleep(0)
    expect(host.calls).toContain('acknowledge first')

    unsubscribe()
    host.enqueue('second')
    const accepted: string[] = []
    subscribe(({ id }) => {
        accepted.push(id)
    })
    await Bun.sleep(0)
    expect(accepted).toEqual([])

    gate.release()
    await Bun.sleep(0)
    expect(accepted).toEqual(['second'])
    expect(host.pending.size).toBe(0)
})

test('rejects unavailable native methods and permits subscribing once the bridge is available', async () => {
    setGlobal('NativeModules', undefined)
    await expect(readPendingLinks()).rejects.toThrow('native module is unavailable')
    expect(() => subscribeToDeepLinks(() => {})).toThrow('native module is unavailable')

    setGlobal('NativeModules', { LynxDeepLinks: { readPending() {} } })
    await expect(acknowledgeLink('first')).rejects.toThrow('native module is unavailable')

    const host = installHost()
    subscribe(() => {})
    await Bun.sleep(0)
    expect(host.calls).toEqual([`add ${pendingEvent}`, 'read'])
})

test('rejects an unavailable emitter without reading the inbox', () => {
    const host = installHost()
    setGlobal('lynx', { getJSModule: () => ({ addListener() {} }) })
    expect(() => subscribeToDeepLinks(() => {})).toThrow('GlobalEventEmitter is unavailable')
    expect(host.calls).toEqual([])
})

test('continues reading after a native read loses its callback', async () => {
    const host = installHost()
    host.enqueue('queued')
    const response = pause()
    host.pauseNextRead(response.wait)
    const timer = Object.getOwnPropertyDescriptor(globalThis, 'setTimeout')
    const schedule = globalThis.setTimeout
    let expire = () => {}

    try {
        setGlobal('setTimeout', (callback: () => void, delay: number) => {
            if (delay === 5_000) {
                expire = callback
                return undefined
            }
            return schedule(callback, delay)
        })
        const accepted: string[] = []
        const errors: string[] = []
        subscribe(
            ({ id }) => {
                accepted.push(id)
            },
            ({ message }) => {
                errors.push(message)
            },
        )
        await Bun.sleep(0)
        expect(host.calls.filter((call) => call === 'read')).toHaveLength(1)

        expire()
        await Bun.sleep(0)
        expect(errors).toEqual(['LynxDeepLinks read timed out.'])
        expect(accepted).toEqual([])

        host.wake()
        await Bun.sleep(0)
        response.release()
        await Bun.sleep(0)
        expect(accepted).toEqual(['queued'])
        expect(host.pending.size).toBe(0)
    } finally {
        restoreGlobal('setTimeout', timer)
    }
})

test('rejects malformed read and acknowledgement responses without exposing URL data', async () => {
    setGlobal('NativeModules', {
        LynxDeepLinks: {
            readPending(reply: (response: unknown) => void) {
                reply({
                    links: [
                        { id: 'valid', url },
                        { id: 2, url },
                    ],
                })
            },
            acknowledge(_id: string, reply: (response: unknown) => void) {
                reply({ unexpected: url })
            },
        },
    })

    await expect(readPendingLinks()).rejects.toThrow('Invalid LynxDeepLinks read response.')
    await expect(acknowledgeLink('first')).rejects.toThrow(
        'Invalid LynxDeepLinks acknowledge response.',
    )
})

test('sanitizes native error maps and synchronous bridge exceptions', async () => {
    setGlobal('NativeModules', {
        LynxDeepLinks: {
            readPending(reply: (response: unknown) => void) {
                reply({ error: url })
            },
            acknowledge() {
                throw new Error(url)
            },
        },
    })

    await expect(readPendingLinks()).rejects.toThrow('LynxDeepLinks read failed.')
    await expect(acknowledgeLink('first')).rejects.toThrow('LynxDeepLinks acknowledge failed.')
})
