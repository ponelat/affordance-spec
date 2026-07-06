/**
 * Public entry point for the standalone capture tool. This file is original to
 * this repo; the modules it wires together are copied/adapted from posthog-js
 * — see ../README.md for provenance and ../LICENSE for license terms.
 */

import { Autocapture } from './autocapture'
import type { CaptureOptions, EventName, Properties } from './types'
import { stripUrlHash, window } from './utils'

export { Autocapture } from './autocapture'
export { autocapturePropertiesForElement, getPropertiesFromElement } from './autocapture'
export { getElementsChainString, shouldCaptureDomEvent, shouldCaptureElement } from './autocapture-utils'
export type {
    AutocaptureConfig,
    CaptureOptions,
    EventName,
    Properties,
    RageclickConfig,
} from './types'

/** A captured event, as delivered to the `onEvent` sink of `startCapture`. */
export interface CapturedEvent {
    event: EventName
    properties: Properties
    timestamp: string
}

export interface CaptureHandle {
    stop: () => void
}

/**
 * Start capturing DOM interactions (clicks, changes, submits, rageclicks, and
 * optionally copy/cut) on the current page. Each captured event is enriched
 * with `$current_url` and an ISO timestamp before being handed to `onEvent`.
 */
export function startCapture(options: CaptureOptions): CaptureHandle {
    const autocapture = new Autocapture({
        ...options,
        onEvent: (eventName, properties, event) => {
            const url = window?.location?.href
            if (url) {
                properties['$current_url'] = options.disableCaptureUrlHashes ? stripUrlHash(url) : url
            }
            properties['$timestamp'] = new Date().toISOString()
            options.onEvent(eventName, properties, event)
        },
    })
    autocapture.start()
    return { stop: () => autocapture.stop() }
}
