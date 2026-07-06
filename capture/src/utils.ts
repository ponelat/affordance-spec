/**
 * Minimal utility subset copied/adapted from posthog-js
 * (packages/browser/src/utils/index.ts, packages/browser/src/utils/globals.ts,
 * packages/browser/src/utils/request-utils.ts, packages/core/src/utils/*)
 * at commit e480a3e23ecff45d2f9cf50332f6f59c54a7c736.
 * SPDX-License-Identifier: (Apache-2.0 AND MIT) — see ../LICENSE
 */

// Guarded references to the browser globals, so importing this module is safe
// in non-browser environments (SSR, tests).
export const window: (Window & typeof globalThis) | undefined =
    typeof globalThis !== 'undefined' && typeof globalThis.window !== 'undefined' ? globalThis.window : undefined
export const document: Document | undefined = window?.document

export const logger = {
    info: (...args: any[]): void => console.info('[capture]', ...args),
    warn: (...args: any[]): void => console.warn('[capture]', ...args),
    error: (...args: any[]): void => console.error('[capture]', ...args),
}

// eslint-disable-next-line no-restricted-syntax
const nativeIsArray = Array.isArray
const ObjProto = Object.prototype
export const hasOwnProperty = ObjProto.hasOwnProperty
const toString = ObjProto.toString

export const isArray =
    nativeIsArray ||
    function (obj: any): obj is any[] {
        return toString.call(obj) === '[object Array]'
    }

export const isFunction = (x: unknown): x is (...args: any[]) => any => {
    return typeof x === 'function'
}

export const isObject = (x: unknown): x is Record<string, any> => {
    return x === Object(x) && !isArray(x)
}

export const isUndefined = (x: unknown): x is undefined => x === void 0

export const isString = (x: unknown): x is string => {
    return toString.call(x) == '[object String]'
}

export const isNull = (x: unknown): x is null => {
    return x === null
}

export const isNullish = (x: unknown): x is null | undefined => isUndefined(x) || isNull(x)

export const isBoolean = (x: unknown): x is boolean => {
    return toString.call(x) === '[object Boolean]'
}

export function includes(str: string, needle: string): boolean
export function includes<T>(arr: T[], needle: T): boolean
export function includes(str: unknown[] | string, needle: unknown): boolean {
    return (str as any).indexOf(needle) !== -1
}

export const trim = function (str: string): string {
    return str.trim()
}

export function stripUrlHash<T extends string | undefined>(url: T): T extends string ? string : undefined {
    if (!url) {
        return url as any
    }

    return url.split('#')[0] as any
}

export function each(obj: any, iterator: (value: any, key: any) => void): void {
    if (isNullish(obj)) {
        return
    }
    if (isArray(obj)) {
        obj.forEach(iterator)
        return
    }
    // array-likes such as NamedNodeMap and NodeList
    for (const key in obj) {
        if (hasOwnProperty.call(obj, key)) {
            iterator(obj[key], key)
        }
    }
}

export const extend = function (obj: Record<string, any>, ...args: Record<string, any>[]): Record<string, any> {
    for (const source of args) {
        for (const prop in source) {
            if (source[prop] !== void 0) {
                obj[prop] = source[prop]
            }
        }
    }
    return obj
}

/**
 * Object.entries() polyfill
 * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/entries
 */
export function entries<T = any>(obj: Record<string, T>): [string, T][] {
    const ownProps = Object.keys(obj)
    let i = ownProps.length
    const resArray = new Array(i) // preallocate the Array

    while (i--) {
        resArray[i] = [ownProps[i], obj[ownProps[i]]]
    }
    return resArray
}

// Properly implements the default options for passive event listeners.
// Adapted from upstream to return an unsubscribe function so capture can be stopped.
export function addEventListener(
    element: Window | Document | Element | undefined,
    event: string,
    callback: EventListener,
    options?: AddEventListenerOptions
): () => void {
    const { capture = false, passive = true } = options ?? {}

    element?.addEventListener(event, callback, { capture, passive })
    return () => element?.removeEventListener(event, callback, { capture })
}

/**
 * IE11 doesn't support `new URL`
 * so we can create an anchor element and use that to parse the URL
 * there's a lot of overlap between HTMLHyperlinkElementUtils and URL
 * meaning useful properties like `pathname` are available on both
 */
export const convertToURL = (url: string): HTMLAnchorElement | null => {
    const location = document?.createElement('a')
    if (isUndefined(location)) {
        return null
    }

    location.href = url
    return location
}
