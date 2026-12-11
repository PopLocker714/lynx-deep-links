import { root, useEffect, useRef, useState } from '@lynx-js/react'
import { subscribeToDeepLinks } from '../../src/index.js'

function DeepLinksProbe() {
    const [active, setActive] = useState(false)
    const [markers, setMarkers] = useState<string[]>([])
    const [failed, setFailed] = useState(false)
    const seen = useRef(new Set<string>())

    useEffect(() => {
        'background only'
        if (!active) return

        return subscribeToDeepLinks(
            async (link) => {
                if (seen.current.has(link.id)) return
                const marker =
                    /^[a-z][a-z0-9+.-]*:\/\/[^/?#]+\/link\/([A-Za-z0-9_-]+)(?:[?#]|$)/.exec(
                        link.url,
                    )?.[1]
                if (!marker) return

                seen.current.add(link.id)
                setMarkers((previous) => [...previous, marker])
            },
            () => setFailed(true),
        )
    }, [active])

    return (
        <view style="padding:80px 20px 20px; background-color:#f5f8ff;">
            <text style="font-size:22px; color:#152239;">Lynx Deep Links QA</text>
            <view
                accessibility-element={true}
                accessibility-label={active ? 'Pause link listener' : 'Start link listener'}
                bindtap={() => setActive((value) => !value)}
                style="background-color:#dbe8ff; margin:16px 0; padding:16px;"
            >
                <text style="font-size:18px; color:#152239;">
                    {active ? 'Pause link listener' : 'Start link listener'}
                </text>
            </view>
            <text style="font-size:18px; color:#152239;">{active ? 'Listening' : 'Paused'}</text>
            <text style="font-size:18px; color:#152239;">{markers.length} deliveries</text>
            <text style="font-size:18px; color:#152239;">
                {markers.join(', ') || 'No deliveries'}
            </text>
            {failed && <text style="font-size:18px; color:#a42626;">Bridge error</text>}
        </view>
    )
}

root.render(<DeepLinksProbe />)
