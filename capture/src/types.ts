/**
 * Types copied/adapted from posthog-js (packages/types/src/posthog-config.ts and
 * @posthog/types common types) at commit e480a3e23ecff45d2f9cf50332f6f59c54a7c736.
 * SPDX-License-Identifier: (Apache-2.0 AND MIT) — see ../LICENSE
 */

export type Properties = Record<string, any>

export type EventName = '$autocapture' | '$rageclick' | '$copy_autocapture'

export type AutocaptureCompatibleElement = 'a' | 'button' | 'form' | 'input' | 'select' | 'textarea' | 'label'
export type DomAutocaptureEvents = 'click' | 'change' | 'submit'

/**
 * If an array is passed for an allowlist, autocapture events will only be sent for elements matching
 * at least one of the elements in the array. Multiple allowlists can be used
 */
export interface AutocaptureConfig {
    /**
     * List of URLs to allow autocapture on, can be strings to match
     * or regexes e.g. ['https://example.com', 'test.com/.*']
     * this is useful when you want to autocapture on specific pages only
     *
     * if you set both url_allowlist and url_ignorelist,
     * we check the allowlist first and then the ignorelist.
     * the ignorelist can override the allowlist
     */
    url_allowlist?: (string | RegExp)[]

    /**
     * List of URLs to not allow autocapture on, can be strings to match
     * or regexes e.g. ['https://example.com', 'test.com/.*']
     * this is useful when you want to autocapture on most pages but not some specific ones
     *
     * if you set both url_allowlist and url_ignorelist,
     * we check the allowlist first and then the ignorelist.
     * the ignorelist can override the allowlist
     */
    url_ignorelist?: (string | RegExp)[]

    /**
     * List of DOM events to allow autocapture on e.g. ['click', 'change', 'submit']
     */
    dom_event_allowlist?: DomAutocaptureEvents[]

    /**
     * List of DOM elements to allow autocapture on
     * e.g. ['a', 'button', 'form', 'input', 'select', 'textarea', 'label']
     *
     * We consider the tree of elements from the root to the target element of the click event
     * so for the tree `div > div > button > svg`
     * if the allowlist has `button` then we allow the capture when the `button` or the `svg` is the click target
     * but not if either of the `div`s are detected as the click target
     */
    element_allowlist?: AutocaptureCompatibleElement[]

    /**
     * List of CSS selectors to allow autocapture on
     * e.g. ['[ph-capture]']
     * we consider the tree of elements from the root to the target element of the click event
     *
     * Everything is allowed when there's no allowlist
     */
    css_selector_allowlist?: string[]

    /**
     * List of CSS selectors to ignore autocapture on
     * e.g. ['[data-ph-no-autocapture]']
     * we consider the tree of elements from the root to the target element of the click event
     *
     * Nothing is ignored when there's an empty ignorelist, e.g. []
     * If no ignorelist is set, we default to ignoring .ph-no-autocapture and [data-ph-no-autocapture]
     * Note: providing any custom list fully replaces the defaults — include .ph-no-autocapture
     * and [data-ph-no-autocapture] explicitly if you still want them honoured.
     */
    css_selector_ignorelist?: string[]

    /**
     * Exclude certain element attributes from autocapture
     * E.g. ['aria-label'] or [data-attr-pii]
     */
    element_attribute_ignorelist?: string[]

    /**
     * When set to true, autocapture will capture the text of any element that is cut or copied.
     */
    capture_copied_text?: boolean
}

export interface RageclickConfig {
    /**
     * List of CSS selectors to ignore rageclicks on
     * e.g. ['.my-calendar-button']
     *
     * Nothing is ignored when there's an empty ignorelist, e.g. []
     * If no ignorelist is set, we default to ignoring .ph-no-rageclick
     * If an element has .ph-no-capture, it will always be ignored by rageclick and autocapture
     */
    css_selector_ignorelist?: string[]

    /**
     * Controls automatic exclusion of elements by text content from rageclick detection.
     * Useful for pagination buttons, loading spinners, and other repeatedly-clicked UI elements.
     * - `true`: Use default keywords ['next', 'previous', 'prev', '>', '<']
     * - `false`: Disable content-based exclusion
     * - `string[]`: Use custom keywords (max 10 items, otherwise use css_selector_ignorelist)
     *
     * Checks if element text content or aria-label matches any of the keywords (case-insensitive).
     * Word keywords match as substrings; symbol-only keywords (e.g. '+', '-', '>') match exactly,
     * so they don't suppress text like "sign-up", "5 > 3", or "C++".
     */
    content_ignorelist?: boolean | string[]

    /**
     * Excludes text-editing surfaces (textarea, text-like inputs, and contenteditable elements)
     * from rageclick detection, since rapid repeated clicks there are double/triple-click text
     * selection rather than rage.
     * @default false
     */
    ignore_text_selection?: boolean

    /**
     * Maximum pixel distance between clicks to still be considered a rage click.
     * @default 30
     */
    threshold_px?: number

    /**
     * Number of consecutive clicks within the timeout to qualify as a rage click.
     * @default 3
     */
    click_count?: number

    /**
     * Maximum time window (in milliseconds) between the first and last click.
     * @default 1000
     */
    timeout_ms?: number
}

/** Options for this standalone capture tool (replaces the PostHog instance config). */
export interface CaptureOptions {
    /** Sink for every captured event. This replaces posthog's `instance.capture()`. */
    onEvent: (eventName: EventName, properties: Properties, event: Event) => void

    /** Autocapture behaviour config, or `false` to disable entirely. @default true */
    autocapture?: AutocaptureConfig | boolean

    /** Rageclick detection config, or `false` to disable. @default true */
    rageclick?: RageclickConfig | boolean

    /** Don't capture any element attributes. @default false */
    maskAllElementAttributes?: boolean

    /** Don't capture any element text. @default false */
    maskAllText?: boolean

    /** Strip `#fragment` from captured URLs and hrefs. @default false */
    disableCaptureUrlHashes?: boolean

    /**
     * When true, only the serialized `$elements_chain` string is emitted;
     * when false the structured `$elements` array is included too.
     * @default false
     */
    elementsChainAsString?: boolean
}
