# capture

A standalone, dependency-free browser tool that records a website's user
actions — clicks, form changes, form submits, rageclicks, and (optionally)
copy/cut — as structured events. It exists to produce the raw material for
recorded flows in this repo's [`ENGAGEMENT-SPEC.md`](../ENGAGEMENT-SPEC.md)
(L2): each event carries an *element chain* describing the clicked element and
its ancestry, plus the current URL and a timestamp.

## Provenance & license

The capture strategy is **PostHog's autocapture** — the lightweight DOM-event
approach, deliberately *not* their rrweb-based session replay. The core modules
are copied from [posthog-js](https://github.com/PostHog/posthog-js) at commit
`e480a3e23ecff45d2f9cf50332f6f59c54a7c736` (v1.396.6), which is licensed
`(Apache-2.0 AND MIT)`. The upstream `LICENSE` file is included verbatim as
[`LICENSE`](./LICENSE); each copied file carries an SPDX header noting its
upstream path and what changed.

| file | upstream | changes |
| --- | --- | --- |
| `src/autocapture.ts` | `packages/browser/src/autocapture.ts` | PostHog instance → `CaptureOptions` + `onEvent` sink; remote-config/persistence/toolbar/element-selector plumbing removed; `stop()` added |
| `src/autocapture-utils.ts` | `packages/browser/src/autocapture-utils.ts` | URL targeting reads `window.location.href`; dead-click helpers omitted |
| `src/rageclick.ts` | `packages/browser/src/extensions/rageclick.ts` | verbatim (import paths only) |
| `src/element-utils.ts` | `packages/browser/src/utils/element-utils.ts` | toolbar helper omitted |
| `src/utils.ts` | `packages/browser/src/utils/*`, `packages/core/src/utils/*` | minimal subset; `addEventListener` returns an unsubscribe |
| `src/types.ts` | `packages/types/src/posthog-config.ts` | `AutocaptureConfig`/`RageclickConfig` kept; `CaptureOptions` is new |
| `src/index.ts` | — | original entry point |

The `ph-*` opt-out conventions are kept as-is (`.ph-no-capture`,
`.ph-sensitive`, `.ph-include`, `.ph-no-autocapture`, `.ph-no-rageclick`,
`data-ph-capture-attribute-*`) so upstream documentation still applies.

## What it captures

For every qualifying DOM event it emits `($eventName, properties, rawEvent)`:

- `$autocapture` — clicks on "interesting" elements (native interactive tags,
  anything with `cursor: pointer`, contenteditable), `change` on inputs,
  `submit` on forms
- `$rageclick` — 3+ clicks within 30px / 1s (configurable)
- `$copy_autocapture` — copy/cut, when `capture_copied_text` is enabled

Properties include `$event_type`, `$elements` (structured ancestor list),
`$elements_chain` (PostHog's serialized form), `$el_text`,
`$external_click_url`, and — added by `startCapture` — `$current_url` and
`$timestamp`.

The upstream privacy heuristics are intact: password/hidden inputs are never
read, values that look like credit-card or SSN numbers are scrubbed, sensitive
field names (`cvv`, `pass`, …) are skipped, and input values are never captured
(only safe attributes and text).

## Usage

```ts
import { startCapture } from './src/index'

const events: any[] = []

const handle = startCapture({
    onEvent: (name, properties) => {
        events.push({ name, properties })
    },
    // optional:
    // autocapture: { url_allowlist: ['example.com/.*'], capture_copied_text: true },
    // rageclick: { threshold_px: 30, click_count: 3, timeout_ms: 1000 },
    // maskAllText: true,
    // maskAllElementAttributes: true,
})

// later
handle.stop()
```

Try it live: run `npm run dev` at the repo root and open
[`/capture/demo.html`](./demo.html) — captured events render on the page
and log to the console.

## Checks

```sh
npx tsc --noEmit -p capture
```
