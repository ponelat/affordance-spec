# Engagement Map (L2) — schema for AI

The **L2** layer over the affordance map (L1). L1 describes the *possible*
(static nodes/edges, each with a durable **ResourceID**); L2 describes the
*actual* (observed behaviour) and the *intended* (authored flows). The gap
between them is the product.

Two documents, distinct lifecycles. Both key on the L1 ResourceID **loosely** —
alignment is a re-runnable projection, never a stored foreign key, so L1 can
regenerate without invalidating a recording.

- **EngagementLog** — captured & immutable: raw user-actions + derived events.
- **AffordanceCatalog** — curated: declared affordances + named flows.

A third concept, **discovered affordances**, is NOT a file: it is a *derived
view* projected from recordings (§Projection), recomputed, never hand-edited.

---

## EngagementLog

```
EngagementLog {
  version: 1
  capturedAt: ISO-8601 datetime
  app?: string                 // the L1 source, e.g. "example-app"
  sessions: Session[]
}

Session {
  id: string                   // unique in the document
  source: 'recorded' | 'authored' | 'synthesized'
  startedAt: ISO-8601 datetime
  user?: { distinctId?: string, isQA?: boolean }
  actions: UserAction[]        // primary stream — what the user did
  events: DerivedEvent[]       // consequence stream (default [])
}

UserAction {                   // anchored at a UI surface (page/component)
  id: string                   // unique in session; target of causedBy
  t: int >= 0                  // ms since session.startedAt
  type: 'click'|'type'|'scroll'|'submit'|'change'|'navigate'|'view'
  fingerprint: Fingerprint     // structural identity; NOT a ResourceID
  context?: { url?, pathname?, referrer? }
  dwellMs?: int >= 0           // "time on page" — on the view/navigate action
}

Fingerprint {                  // PostHog-style; target element + <=3 ancestors
  tag: string
  id?: string ; classes?: string[] ; attrs?: { [k]: string }
  text?: string ; href?: string ; name?: string
  ancestors?: FingerprintElement[<=3]
}

DerivedEvent {                 // what the app did back — an L1 edge traversal
  t: int >= 0
  type: 'api-call'|'page-load'|'db-insert'|'db-read'|'bucket-write'|'service-call'|'error'
  target: { url?, method?, table?, name? }   // raw; aligned to a ResourceID later
  causedBy?: string            // UserAction.id; OPTIONAL — orphans are first-class
  durationMs?: int >= 0
  status?: int                 // >=400 plus type:error mark failures
}
```

**Integrity (enforced):** action `id`s unique within a session; every
`causedBy` resolves to an action in the same session.

The two streams are **flat and parallel**, joined by `causedBy`, never nested —
faithful to how telemetry arrives. Establishing `causedBy` well in `recorded`
sessions is the hard part: propagate a trace id click → fetch → server log.

---

## AffordanceCatalog

```
AffordanceCatalog {
  version: 1
  app?: string
  affordances: Affordance[]    // DECLARED only (default [])
  flows: Flow[]                // default []
}

Affordance {                   // a possible user-action at a node
  id: string                   // content hash (see Projection)
  parentNode: ResourceID       // the page/component it lives on (minimum)
  trigger: UserActionType
  label?: string               // human/AI name (declared has it)
  outcomes: Outcome[]          // where it leads (default [])
  provenance: 'declared' | 'discovered'
  support?: int >= 0           // discovered only: sessions that used it
  confidence?: 'high' | 'low'  // discovered only: high=stable handle
}

Outcome { kind: 'api'|'page'|'table'|'bucket'|'service'|'infra', node: ResourceID, frequency?: 0..1 }

Flow { id: string, name: string, steps: affordanceId[], notes?: string }
```

**Integrity (enforced):** catalog holds only `provenance:'declared'`; every flow
`step` references a known affordance id.

### The declared × used grid (the payoff)

|                              | used                  | unused                |
| ---------------------------- | --------------------- | --------------------- |
| declared                     | healthy               | **dead UI**           |
| discovered (unnamed)         | candidate to promote  | —                     |
| declared, never observed     | —                     | **missing UI**        |

---

## Projecting discovered affordances (normative)

Discovered affordances are derived from recordings, not stored.

1. **Canonical key.** For each user-action compute
   `parentNode = routeTemplate(context.pathname)` (e.g. `/items/42` →
   `page:/items/[id]`, reusing the L1 convention) and an element identity,
   first-match-wins:
   - **P1 — explicit handle (high confidence):** first of `data-resource-id` /
     `data-testid` / `data-ph-capture-attribute` / stable `name` / templated
     `href`. Stop.
   - **P2 — structural (low confidence):** target + ≤3 ancestors as
     `{tag, role|type}`, plus normalized text (trim/lowercase/collapse; drop if
     numeric/dynamic/>40 chars), plus `href` as a route template.
   - **Always strip:** generated class hashes (`/^css-/`, `/-[a-z0-9]{5,}$/`),
     framework ids (`/^:r[0-9a-z]+:$/`, uuids), exact `nth-child` (keep only
     "has siblings").
   - `affordanceId = stableHash(parentNode + trigger + canonicalKey)` — so a
     discovery and its later promotion share identity.
2. **Cluster** user-actions by `affordanceId`; `support` = distinct sessions.
   Default **K = 1** (surface all, filter in the UI).
3. **Attribute outcomes:** events whose `causedBy` ∈ cluster, each with
   `frequency`. Default **T = 0** (attach all, threshold in the UI).
4. **Reconcile:** `discovered` by default; a catalog matcher on the same
   `affordanceId` makes it `declared`. This computes the grid above.

---

## Consumption

For a focused node the tool overlays three things on the L1 graph: **came from**
(traversed trail), **can go** (affordances; unused ones distinct), **did**
(actions + their causedBy events). Operations: **scrub** (re-animate the event
stream over the graph — not DOM replay), **compare across users** (aggregate
into funnels/heat), **synthesize** *(future)* (add a hypothetical affordance and
generate `synthesized` sessions). True pixel replay (rrweb) is an optional
external `replayRef`, *(future)*.

---

## Validation strictness follows `source`

`authored` / `synthesized` sessions and catalog entries reference the *current*
L1 — an unknown ResourceID is an **error**. `recorded` sessions are immutable
history — an unresolvable reference is a **warning** (surfaced as *unaligned*),
never a hard failure.
