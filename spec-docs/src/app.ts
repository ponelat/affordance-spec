/**
 * Renders the unified spec doc site: both contracts — the L1 affordance map
 * (the static catalog) and the L2 engagement map (users flowing through it) —
 * and the narrow overlap between them, on one page.
 *
 * Framework-free DOM, matching the parent map's vanilla-TS style and reusing
 * the sidecar sites' stylesheet so all three reference sites feel like one.
 * Reference content is imported from the sibling doc sites' `model.ts` files
 * (written once, rendered here too); the live validators run the parent's real
 * Zod contracts; downloads are Blobs of the bundled artifacts.
 */
import mapSchemaJson from '../../schema/affordance-map.schema.json?raw';
import logSchemaJson from '../../schema/engagement-log.schema.json?raw';
import catalogSchemaJson from '../../schema/engagement-catalog.schema.json?raw';
import allSchemaJson from '../../schema/affordance-spec.schema.json?raw';
import llmMd from './content/llm-spec.md?raw';
import * as L1 from '../../schema-docs/src/model.js';
import * as L2 from '../../engagement-docs/src/model.js';
import { validate, type DocKind } from './validator.js';
import { startCapture } from '../../capture/src/index.js';

// ---------- tiny DOM helper ----------
type Child = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v);
  }
  for (const c of children) if (c) el.append(typeof c === 'string' ? document.createTextNode(c) : c);
  return el;
}

// ---------- JSON syntax highlighter ----------
function highlightJson(value: unknown): string {
  const json = JSON.stringify(value, null, 2);
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc(json).replace(
    /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
    (m) => {
      let cls = 'tok-num';
      if (/^"/.test(m)) cls = /:$/.test(m) ? 'tok-key' : 'tok-str';
      else if (/true|false|null/.test(m)) cls = 'tok-bool';
      return `<span class="${cls}">${m}</span>`;
    },
  );
}

function codeBlock(value: unknown): HTMLElement {
  const raw = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  const pre = h('pre', { html: typeof value === 'string' ? raw : highlightJson(value) });
  const btn = h('button', { class: 'copy' }, 'Copy');
  btn.addEventListener('click', async () => {
    await navigator.clipboard.writeText(raw);
    btn.textContent = 'Copied';
    btn.classList.add('done');
    setTimeout(() => {
      btn.textContent = 'Copy';
      btn.classList.remove('done');
    }, 1100);
  });
  return h('div', { class: 'code' }, pre, btn);
}

function download(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

interface FieldLike {
  name: string;
  type: string;
  required: 'yes' | 'no' | 'derived';
  notes: string;
}

function fieldsTable(fields: FieldLike[]): HTMLElement {
  return h(
    'table',
    { class: 'fields' },
    ...fields.map((f) =>
      h(
        'tr',
        {},
        h(
          'td',
          { class: 'fn' },
          f.name,
          h('span', { class: `req ${f.required}`, title: f.required === 'yes' ? 'required' : f.required === 'derived' ? 'derived/target' : 'optional' }),
        ),
        h('td', { class: 'ft' }, f.type),
        h('td', { class: 'fnote' }, f.notes),
      ),
    ),
  );
}

function fieldCard(title: string, subtitle: string, fields: FieldLike[], accent: string): HTMLElement {
  return h(
    'div',
    { class: 'card' },
    h(
      'div',
      { class: 'top' },
      h('span', { class: 'swatch', style: `background:${accent}` }),
      h('div', {}, h('h3', {}, title), h('p', { class: 'what' }, subtitle)),
    ),
    h('div', { class: 'body' }, fieldsTable(fields)),
  );
}

function sectionHead(k: string, title: string, desc: string): HTMLElement {
  return h('div', { class: 'sec-head' }, h('div', { class: 'k' }, k), h('h2', {}, title), h('p', {}, desc));
}

function note(icon: string, html: string): HTMLElement {
  return h('div', { class: 'note' }, h('span', { class: 'ni' }, icon), h('span', { html }));
}

// ---------- enum helpers ----------
interface EnumLike {
  name: string;
  what: string;
  values: { value: string; meaning: string; fg?: string; bg?: string }[];
}

function enumPills(en: EnumLike): HTMLElement {
  return h(
    'div',
    { class: 'pillrow' },
    ...en.values.map((v) =>
      h(
        'span',
        { class: 'pill', style: `background:${v.bg ?? '#eef0f4'};color:${v.fg ?? '#6b7280'};border-color:transparent` },
        v.value,
        v.meaning ? h('span', { class: 'pmeaning' }, `· ${v.meaning}`) : null,
      ),
    ),
  );
}
function enumBlock(en: EnumLike): HTMLElement {
  return h(
    'div',
    { style: 'margin-top:18px' },
    h('div', { class: 'flabel' }, en.name),
    h('p', { style: 'font-size:13.5px;color:#555a66;margin:0 0 10px' }, en.what),
    enumPills(en),
  );
}

// ---------- hero & overview ----------
function hero(): HTMLElement {
  const dl = (icBg: string, icFg: string, ic: string, t: string, s: string, fn: () => void) => {
    const b = h(
      'button',
      { class: 'dl' },
      h('span', { class: 'ic', style: `background:${icBg};color:${icFg}` }, ic),
      h('span', {}, h('div', { class: 't' }, t), h('div', { class: 's' }, s)),
      h('span', { class: 'arrow' }, '↓'),
    );
    b.addEventListener('click', fn);
    return b;
  };

  return h(
    'header',
    { class: 'hero' },
    h('div', { class: 'eyebrow' }, 'Affordance Spec · L1 + L2'),
    h('h1', {}, 'Two specs, one id space'),
    h(
      'p',
      { class: 'lead' },
      'The L1 affordance map is the static catalog of a codebase — the pages, APIs, tables, and services that exist, and the edges between them. The L2 engagement map is a user flowing through that structure — immutable recordings and a curated catalog of affordances and flows. They meet at exactly one seam: the ResourceID, keyed loosely. For shipping, a spec bundle wraps any subset of the three documents in one file.',
    ),
    h(
      'div',
      { class: 'meta' },
      h('span', { class: 'badge' }, h('span', { class: 'b-dot' }), 'version 1'),
      h('span', { class: 'badge' }, '2 layers · 3 documents · 1 bundle'),
      h('span', { class: 'badge' }, '7 node types · 10 edge kinds'),
      h('span', { class: 'badge' }, 'joined by the ResourceID'),
    ),
    h(
      'div',
      { class: 'downloads' },
      dl('#e1f6f8', '#34b3c2', '✦', 'Spec for AI', 'Markdown · both specs + overlap', () =>
        download('affordance-spec.md', llmMd, 'text/markdown'),
      ),
      dl('#e9f0fe', '#3a64b0', '{ }', 'Map schema', 'JSON Schema · AffordanceMap (L1)', () =>
        download('affordance-map.schema.json', mapSchemaJson, 'application/json'),
      ),
      dl('#e3f6ee', '#2a9568', '{ }', 'Recording schema', 'JSON Schema · EngagementLog (L2)', () =>
        download('engagement-log.schema.json', logSchemaJson, 'application/json'),
      ),
      dl('#efeafe', '#8b6fe0', '{ }', 'Catalog schema', 'JSON Schema · AffordanceCatalog (L2)', () =>
        download('engagement-catalog.schema.json', catalogSchemaJson, 'application/json'),
      ),
      dl('#fcf0df', '#9a6a1c', '❒', 'One schema for tooling', 'JSON Schema · every document + the bundle', () =>
        download('affordance-spec.schema.json', allSchemaJson, 'application/json'),
      ),
    ),
  );
}

function ltag(text: string, bg: string, fg: string): HTMLElement {
  return h('span', { class: 'ltag', style: `background:${bg};color:${fg}` }, text);
}

function overviewSection(): HTMLElement {
  const diagram = h(
    'div',
    { class: 'diagram' },
    h(
      'div',
      { class: 'dl2row' },
      h(
        'div',
        { class: 'dlayer' },
        h('div', { class: 'dt' }, ltag('captured', '#e3f6ee', '#2a9568'), 'EngagementLog'),
        h('div', { class: 'ds' }, 'Raw user-actions + the events they caused. Immutable history — appended, never edited.'),
      ),
      h(
        'div',
        { class: 'dlayer' },
        h('div', { class: 'dt' }, ltag('curated', '#efeafe', '#6b54c0'), 'AffordanceCatalog'),
        h('div', { class: 'ds' }, 'Declared affordances + named flows. Hand-written (or AI-written), never clobbered by a machine.'),
      ),
      h(
        'div',
        { class: 'dlayer dashed' },
        h('div', { class: 'dt' }, ltag('derived', '#fcf0df', '#9a6a1c'), 'Discovered affordances'),
        h('div', { class: 'ds' }, 'Not a file — a view projected from the recordings, recomputed on demand.'),
      ),
    ),
    h(
      'div',
      { class: 'dbridge' },
      h('span', { class: 'bl' }),
      h('span', {}, 'keys on the ResourceID — loosely: a re-runnable projection, never a stored foreign key'),
      h('span', { class: 'bl' }),
    ),
    h(
      'div',
      { class: 'dlayer' },
      h('div', { class: 'dt' }, ltag('generated', '#e9f0fe', '#3a64b0'), 'Affordance map (L1)'),
      h('div', { class: 'ds' }, 'The static catalog — regenerated by a scanner on every run. Mints every ResourceID that the layer above keys on.'),
      h(
        'div',
        { class: 'dchips' },
        ...L1.TYPES.map((t) =>
          h('span', { class: 'dchip' }, h('span', { class: 'swatch', style: `background:${L1.TYPE_META[t.type].color}` }), t.singular),
        ),
      ),
    ),
  );

  const rows = L2.ARTIFACTS.map((a) =>
    h(
      'tr',
      {},
      h('td', {}, h('span', { class: 'pair' }, h('span', { class: 'pdot', style: `background:${a.accent}` }), a.name)),
      h('td', {}, h('span', { class: 'kind' }, a.file)),
      h('td', {}, h('span', { class: 'verb', style: 'font-style:normal' }, a.lifecycle)),
      h('td', {}, a.holds),
    ),
  );
  const bundleRow = h(
    'tr',
    {},
    h('td', {}, h('span', { class: 'pair' }, h('span', { class: 'pdot', style: 'background:#df9b3c' }), 'Spec bundle')),
    h('td', {}, h('span', { class: 'kind' }, '*.bundle.json')),
    h('td', {}, h('span', { class: 'verb', style: 'font-style:normal' }, 'transport')),
    h('td', {}, 'any subset of the three, wrapped for single-file import — the lifecycles above are unchanged (§11)'),
  );
  const artifacts = h(
    'div',
    { class: 'matrix' },
    h(
      'table',
      { class: 'edges' },
      h('thead', {}, h('tr', {}, h('th', {}, 'artifact'), h('th', {}, 'shape'), h('th', {}, 'lifecycle'), h('th', {}, 'holds'))),
      h('tbody', {}, ...rows, bundleRow),
    ),
  );

  return h(
    'section',
    { id: 'overview' },
    sectionHead(
      '01 · Overview',
      'Two layers, three documents',
      'L1 describes the possible — the static structure. L2 describes the actual (observed behaviour) and the intended (authored flows). The gap between them is the product. The three files have three lifecycles, kept apart so a machine-generated artifact never clobbers a hand-curated one and an immutable record never rots.',
    ),
    diagram,
    artifacts,
  );
}

// ---------- L1 sections ----------
function l1DocSection(): HTMLElement {
  return h(
    'section',
    { id: 'l1-doc' },
    sectionHead('02 · L1 — Shape', 'The map document', 'A map is one JSON object. These six fields wrap the nodes and edges.'),
    h('div', { class: 'card' }, h('div', { class: 'body' }, fieldsTable(L1.DOC_FIELDS))),
  );
}

function typeCard(t: L1.TypeSpec): HTMLElement {
  const color = L1.TYPE_META[t.type].color;
  return h(
    'div',
    { class: 'card', id: `type-${t.type}` },
    h(
      'div',
      { class: 'top' },
      h('span', { class: 'swatch', style: `background:${color}` }),
      h(
        'div',
        {},
        h(
          'h3',
          {},
          t.singular,
          h('code', { style: 'font-size:12px;color:var(--muted);font-weight:500' }, t.type),
          t.sink ? h('span', { class: 'tag sink' }, 'sink') : h('span', { class: 'tag source' }, 'source'),
        ),
        h('p', { class: 'what' }, t.what),
      ),
    ),
    h(
      'div',
      { class: 'body' },
      h('div', { class: 'flabel' }, 'Fields'),
      fieldsTable(t.fields),
      h('div', { class: 'flabel' }, 'Identity'),
      h('span', { class: 'idform' }, t.idForm),
      h('div', { class: 'flabel' }, 'How to create'),
      h('div', { class: 'howto', html: t.howToCreate.replace(/`([^`]+)`/g, '<b>$1</b>') }),
      h('div', { class: 'flabel' }, 'Example'),
      codeBlock(t.example),
    ),
  );
}

function l1NodesSection(): HTMLElement {
  const chips = h(
    'div',
    { class: 'chips' },
    ...L1.TYPES.map((t) =>
      h(
        'a',
        { class: 'chip', href: `#type-${t.type}` },
        h('span', { class: 'swatch', style: `background:${L1.TYPE_META[t.type].color}` }),
        t.singular,
      ),
    ),
  );
  return h(
    'section',
    { id: 'l1-nodes' },
    sectionHead(
      '03 · L1 — Nodes',
      'Seven node types',
      'type is a discriminated union — its value decides which extra fields a node carries. Each card shows the fields, the id form, how one is produced, and a valid example.',
    ),
    chips,
    h('div', { class: 'grid' }, ...L1.TYPES.map(typeCard)),
    ...L1.ENUMS.map(enumBlock),
  );
}

function l1EdgesSection(): HTMLElement {
  const rows = L1.EDGES.map((e) => {
    const fc = L1.TYPE_META[e.from].color;
    const tc = L1.TYPE_META[e.to].color;
    return h(
      'tr',
      {},
      h('td', {}, h('span', { class: 'kind' }, e.kind)),
      h(
        'td',
        {},
        h(
          'span',
          { class: 'pair' },
          h('span', { class: 'pdot', style: `background:${fc}` }),
          e.from,
          h('span', { class: 'arr' }, '→'),
          h('span', { class: 'pdot', style: `background:${tc}` }),
          e.to,
        ),
      ),
      h('td', {}, h('span', { class: 'verb' }, e.verb)),
      h('td', {}, h('span', { class: 'ex' }, `${e.example.from} → ${e.example.to}`)),
    );
  });
  const table = h(
    'div',
    { class: 'matrix' },
    h(
      'table',
      { class: 'edges' },
      h('thead', {}, h('tr', {}, h('th', {}, 'kind'), h('th', {}, 'source → target'), h('th', {}, 'reads as'), h('th', {}, 'example'))),
      h('tbody', {}, ...rows),
    ),
  );
  return h(
    'section',
    { id: 'l1-edges' },
    sectionHead(
      '04 · L1 — Edges',
      'Ten directed edges',
      'Every edge is directed, source → target, with one of ten kinds. Zod validates the kind string; the legal endpoint types below are a convention the scanner must follow. Resource nodes (table / bucket / service / infra) are pure sinks — no edge ever starts at one.',
    ),
    table,
    note('⊘', 'A node with <b>no</b> incident edges is <b>isolated</b> — a static page, a presentational component, or a pure-logic route. It is derived, not stored, and is spotlightable in the map.'),
  );
}

function identitySection(): HTMLElement {
  const idlist = h(
    'div',
    { class: 'idlist' },
    ...L1.ID_FORMS.map((f) => {
      const meta = L1.TYPE_META[f.type as keyof typeof L1.TYPE_META];
      const ex = h('span', { class: 'iex', title: 'click to copy' }, f.example);
      ex.addEventListener('click', () => navigator.clipboard.writeText(f.example));
      return h(
        'div',
        { class: 'idrow' },
        h('span', { class: 'it' }, meta ? h('span', { class: 'pdot', style: `width:9px;height:9px;border-radius:50%;background:${meta.color}` }) : null, f.type),
        h('span', { class: 'isrc' }, f.source),
        ex,
      );
    }),
  );
  return h(
    'section',
    { id: 'identity' },
    sectionHead(
      '05 · L1 — Identity',
      'The ResourceID',
      'A node id is a durable logical identity — it must survive refactors, because it is the one thing L2 keys on. Resolve it first-match-wins: semantic key, then explicit annotation, then a path-hash fallback. Every id is type-namespaced.',
    ),
    idlist,
    note(
      '◆',
      'Identity and provenance are <b>separate fields</b>. The git sha is the most accurate record of a build but the least stable identity — it rides along as <b>revision</b>, never as the id itself. api and table ids are <b>templates</b> (<b>/api/case/[id]</b>), never instances — the convention the overlap (§9) hangs on.',
    ),
  );
}

// ---------- L2 sections ----------
function l2RecordingSection(): HTMLElement {
  return h(
    'section',
    { id: 'l2-recording' },
    sectionHead(
      '06 · L2 — Recording',
      'The EngagementLog',
      'A captured recording is a batch of sessions. Each session carries two flat, parallel streams — primary user-actions and the derived events they cause — joined by causedBy, never nested. Capture is architecture-agnostic: it records a PostHog-style fingerprint, not a ResourceID; alignment happens later, so a recording survives an L1 regeneration.',
    ),
    h(
      'div',
      { class: 'two' },
      fieldCard('Document', 'EngagementLog — the batch envelope.', L2.LOG_DOC_FIELDS, '#36a978'),
      fieldCard('Session', 'One continuous visit.', L2.SESSION_FIELDS, '#36a978'),
    ),
    h(
      'div',
      { class: 'two', style: 'margin-top:16px' },
      fieldCard('UserAction', 'One thing the user did — the primary stream.', L2.USER_ACTION_FIELDS, '#5b8def'),
      fieldCard('Fingerprint', 'Structural element identity — what alignment keys on.', L2.FINGERPRINT_FIELDS, '#5b8def'),
    ),
    h('div', { style: 'margin-top:16px' }, fieldCard('DerivedEvent', 'What the app did back — an L1 edge traversal, the consequence stream.', L2.DERIVED_EVENT_FIELDS, '#df9b3c')),
    ...[L2.ENUMS[0], L2.ENUMS[1], L2.ENUMS[2]].map(enumBlock),
    note('⊘', 'An <b>orphan</b> event — background polling, an async webhook, a page-load with no single click behind it — is first-class: it simply omits <b>causedBy</b>, never an error.'),
  );
}

// ---------- capture tool ----------
function capturePlayground(): HTMLElement {
  const EVENT_TONE: Record<string, { bg: string; fg: string }> = {
    $autocapture: { bg: '#e3f6ee', fg: '#2a9568' },
    $rageclick: { bg: '#fde8f1', fg: '#b03a6e' },
    $copy_autocapture: { bg: '#e9f0fe', fg: '#3a64b0' },
  };

  const feed = h('div', { class: 'idlist', style: 'margin-top:14px' });
  const empty = h('div', { class: 'isrc', style: 'padding:10px 12px' }, 'no events yet — interact with the targets above');
  feed.append(empty);

  const select = h(
    'select',
    { class: 'btn ghost', style: 'appearance:auto' },
    h('option', {}, 'vanilla'),
    h('option', {}, 'chocolate'),
  );
  const area = h(
    'div',
    { class: 'aex', style: 'align-items:center;margin-top:0' },
    h('button', { class: 'btn primary' }, 'Add item ', h('span', {}, '(nested span)')),
    h('button', { class: 'btn ghost' }, 'Refresh'),
    h('button', { class: 'btn ghost ph-no-capture' }, '.ph-no-capture'),
    select,
    h('input', { placeholder: 'type, then blur', style: 'flex:1;min-width:160px;width:auto' }),
  );

  const push = (name: string, props: Record<string, unknown>) => {
    empty.remove();
    const tone = EVENT_TONE[name] ?? { bg: '#eef0f4', fg: '#6b7280' };
    const chainHead = String(props['$elements_chain'] ?? '').split(';')[0];
    const text = props['$el_text'] ? ` · “${String(props['$el_text'])}”` : '';
    feed.prepend(
      h(
        'div',
        { class: 'idrow', style: 'grid-template-columns: 160px 1fr' },
        h('span', {}, h('span', { class: 'pill', style: `background:${tone.bg};color:${tone.fg};border-color:transparent` }, name)),
        h('span', { class: 'iex', style: 'cursor:default' }, chainHead + text),
      ),
    );
    while (feed.children.length > 8) feed.lastChild?.remove();
  };

  startCapture({
    autocapture: { capture_copied_text: true },
    onEvent: (name, props, event) => {
      // capture listens document-wide; the playground displays only its own events
      const origin = (event.composedPath?.()[0] ?? event.target) as Node | null;
      if (origin && area.contains(origin)) push(name, props);
    },
  });

  return h(
    'div',
    { class: 'align' },
    h(
      'div',
      { class: 'ahead' },
      h('div', { class: 'vt' }, 'Capture, live'),
      h(
        'div',
        { class: 'vs' },
        'The real tool is running on this page, scoped to this panel. Click the buttons, change the select, blur the input — then triple-click a button for a $rageclick, or select this sentence and copy it. The .ph-no-capture button stays silent.',
      ),
    ),
    h('div', { class: 'abody' }, area, feed),
  );
}

function captureSection(): HTMLElement {
  const install = codeBlock(
    '# in your app — the entry point is TypeScript source,\n# consumed directly by Vite, esbuild, Bun, and tsx\nnpm install ../path/to/affordance-spec/capture',
  );
  const use = codeBlock(
    "import { startCapture } from '@affordance-spec/capture'\n\nconst handle = startCapture({\n  onEvent: (name, properties) => {\n    // one prospective EngagementLog user-action:\n    // $elements → fingerprint · $current_url → context\n    navigator.sendBeacon('/flow-events',\n      JSON.stringify({ name, properties }))\n  },\n})\n\n// end of the recording session\nhandle.stop()",
  );

  const OPTIONS: FieldLike[] = [
    { name: 'onEvent', type: '(name, properties, event) => void', required: 'yes', notes: 'The sink — called once per captured interaction. Replaces posthog\'s instance.capture().' },
    { name: 'autocapture', type: 'AutocaptureConfig | boolean', required: 'no', notes: 'URL / element / CSS-selector allow- and ignore-lists; capture_copied_text. false disables entirely.' },
    { name: 'rageclick', type: 'RageclickConfig | boolean', required: 'no', notes: 'Distance / count / timeout thresholds plus content and selector ignore-lists. Defaults on.' },
    { name: 'maskAllText', type: 'boolean', required: 'no', notes: 'Never capture element text.' },
    { name: 'maskAllElementAttributes', type: 'boolean', required: 'no', notes: 'Never capture element attributes.' },
    { name: 'disableCaptureUrlHashes', type: 'boolean', required: 'no', notes: 'Strip #fragment from $current_url and captured hrefs.' },
    { name: 'elementsChainAsString', type: 'boolean', required: 'no', notes: 'Emit only the serialized $elements_chain and omit the structured $elements array.' },
  ];

  return h(
    'section',
    { id: 'capture' },
    sectionHead(
      '07 · L2 — Capture tool',
      'Recording real sessions',
      'The repo ships capture/ — a standalone, dependency-free recorder built on PostHog’s autocapture strategy: document-level click / change / submit listeners plus rageclick detection, deliberately not rrweb session replay. Each event carries exactly the raw material an EngagementLog user-action needs — the element ancestry for the fingerprint, the URL for the context, a timestamp — delivered to a callback you own; nothing is sent anywhere.',
    ),
    h(
      'div',
      { class: 'two' },
      h('div', {}, h('div', { class: 'flabel' }, 'Install — a file: dependency (or just copy the folder)'), install),
      h('div', {}, h('div', { class: 'flabel' }, 'Use'), use),
    ),
    h('div', { class: 'flabel', style: 'margin-top:20px' }, 'Options — startCapture(options)'),
    h('div', { class: 'card' }, h('div', { class: 'body' }, fieldsTable(OPTIONS))),
    enumBlock({
      name: 'Events emitted',
      what: 'Three event names, PostHog-compatible. Properties include $event_type, $elements, $elements_chain, $el_text, $external_click_url, $current_url, $timestamp.',
      values: [
        { value: '$autocapture', meaning: 'click · change · submit', bg: '#e3f6ee', fg: '#2a9568' },
        { value: '$rageclick', meaning: '3 clicks within 30px / 1s', bg: '#fde8f1', fg: '#b03a6e' },
        { value: '$copy_autocapture', meaning: 'copy / cut — opt-in', bg: '#e9f0fe', fg: '#3a64b0' },
      ],
    }),
    capturePlayground(),
    note(
      '◆',
      'Privacy heuristics are inherited from posthog-js and stay on: password and hidden inputs are never read, values that look like credit-card or SSN numbers are scrubbed, sensitive field names (<b>cvv</b>, <b>pass</b>, …) are skipped, and <b>.ph-no-capture</b> opts an element and its subtree out entirely. Provenance: copied from posthog-js v1.396.6 (<b>Apache-2.0 AND MIT</b>) — see <b>capture/README.md</b>.',
    ),
  );
}

function gridBlock(): HTMLElement {
  const tone: Record<string, { bg: string; fg: string }> = {
    good: { bg: '#e3f6ee', fg: '#2a9568' },
    bad: { bg: '#fde8f1', fg: '#b03a6e' },
    neutral: { bg: '#e9f0fe', fg: '#3a64b0' },
    empty: { bg: '#fafaf8', fg: '#b6bac4' },
  };
  const head = h('tr', {}, h('th', {}, ''), ...L2.GRID.cols.map((c) => h('th', { style: 'text-align:center' }, c)));
  const body = L2.GRID.rows.map((r, ri) =>
    h(
      'tr',
      {},
      h('td', { style: 'font-weight:600;font-size:12.5px;color:#3a3d48' }, r),
      ...L2.GRID.cells[ri].map((cell) => {
        const t = tone[cell.tone];
        return h(
          'td',
          { style: 'text-align:center;padding:10px 12px' },
          h(
            'div',
            { style: `background:${t.bg};color:${t.fg};border-radius:9px;padding:9px 8px` },
            h('div', { style: 'font-weight:680;font-size:13px' }, cell.label),
            cell.detail ? h('div', { style: 'font-size:11.5px;opacity:.85;margin-top:1px' }, cell.detail) : null,
          ),
        );
      }),
    ),
  );
  return h('div', { class: 'matrix' }, h('table', { class: 'edges' }, h('thead', {}, head), h('tbody', {}, ...body)));
}

function l2AffordancesSection(): HTMLElement {
  return h(
    'section',
    { id: 'l2-affordances' },
    sectionHead(
      '08 · L2 — Affordances',
      'The joint between structure and behaviour',
      'An affordance is a possible user-action at a node — “a button here that calls /ask.” Its parentNode and outcomes are L1 ResourceIDs. Declared affordances and named flows live in the curated catalog; crossing declared? with used? is the payoff — the two failure directions are dead UI and missing UI.',
    ),
    h(
      'div',
      { class: 'two' },
      fieldCard('Affordance', 'A possible action at a node.', L2.AFFORDANCE_FIELDS, '#8b6fe0'),
      fieldCard('Outcome', 'Where an affordance leads.', L2.OUTCOME_FIELDS, '#8b6fe0'),
    ),
    h('div', { class: 'flabel', style: 'margin-top:20px' }, 'The declared × used grid'),
    gridBlock(),
    h(
      'div',
      { class: 'two', style: 'margin-top:16px' },
      fieldCard('AffordanceCatalog', 'The curated document.', L2.CATALOG_DOC_FIELDS, '#8b6fe0'),
      fieldCard('Flow', 'A named ordered list of affordance ids.', L2.FLOW_FIELDS, '#8b6fe0'),
    ),
    h('div', { class: 'two', style: 'margin-top:16px' }, h('div', {}, enumBlock(L2.ENUMS[4])), h('div', {}, enumBlock(L2.ENUMS[5]))),
    note('⊘', 'Overlaying a flow on the recordings yields a <b>funnel</b>: per step, how many sessions matched and the drop-off between steps. A step may name a <b>declared-but-unobserved</b> affordance — that is a coverage assertion.'),
  );
}

function l2ProjectionSection(): HTMLElement {
  const canonRows = L2.CANON.map((c) =>
    h(
      'tr',
      {},
      h('td', {}, h('span', { class: 'kind' }, c.tier)),
      h(
        'td',
        {},
        h(
          'span',
          { class: 'pill', style: `background:${c.confidence === 'high' ? '#e3f6ee' : '#fcf0df'};color:${c.confidence === 'high' ? '#2a9568' : '#9a6a1c'};border-color:transparent` },
          c.confidence,
        ),
      ),
      h('td', {}, c.rule),
    ),
  );
  const canonTable = h(
    'div',
    { class: 'matrix' },
    h(
      'table',
      { class: 'edges' },
      h('thead', {}, h('tr', {}, h('th', {}, 'tier (first match wins)'), h('th', {}, 'confidence'), h('th', {}, 'rule'))),
      h('tbody', {}, ...canonRows),
    ),
  );

  const stripList = h(
    'div',
    { class: 'idlist' },
    ...L2.STRIP.map((s) =>
      h(
        'div',
        { class: 'idrow', style: 'grid-template-columns: 200px 1fr' },
        h('span', { class: 'it' }, s.what),
        h('span', { class: 'iex', style: 'cursor:default' }, s.why),
      ),
    ),
  );

  const projRows = L2.PROJECTION.map((p, i) =>
    h(
      'div',
      { class: 'idrow', style: 'grid-template-columns: 28px 130px 1fr' },
      h('span', { class: 'it', style: 'justify-content:center' }, String(i + 1)),
      h('span', { class: 'it' }, p.step),
      h('span', { class: 'isrc' }, p.detail),
    ),
  );

  return h(
    'section',
    { id: 'l2-projection' },
    sectionHead(
      '09 · L2 — Projection',
      'How discovered affordances are derived',
      'Discovered affordances are not stored — they are recomputed from the recordings. One canonicalization rule does double duty: clustering raw events and matching declared affordances. The content-hash id makes a discovery and its later promotion share identity.',
    ),
    h('div', { class: 'flabel' }, 'Canonical key'),
    canonTable,
    h('div', { class: 'flabel', style: 'margin-top:18px' }, 'Always stripped (volatile noise)'),
    stripList,
    h('div', { class: 'flabel', style: 'margin-top:18px' }, 'The projection'),
    h('div', { class: 'idlist' }, ...projRows),
    note('◆', 'The defaults are the simplest, most PostHog-like choice: <b>K = 1</b>, <b>T = 0</b> — surface every fingerprint and every outcome with its count, and let the <b>UI</b> filter, rather than hiding data behind a constant.'),
  );
}

// ---------- overlap ----------
const DEMO_PAGES = ['/dashboard', '/items/[id]'];
const DEMO_APIS = ['/api/items', '/api/items/[id]'];

function templateMatches(template: string, path: string): boolean {
  const ts = template.split('/').filter(Boolean);
  const ps = path.split('/').filter(Boolean);
  if (ts.length !== ps.length) return false;
  return ts.every((seg, i) => /^\[.+\]$/.test(seg) || seg === ps[i]);
}

function toTemplate(path: string): string {
  return (
    '/' +
    path
      .split('/')
      .filter(Boolean)
      .map((seg) => (/^\d+$/.test(seg) || /^[0-9a-fA-F-]{6,}$/.test(seg) ? '[id]' : seg))
      .join('/')
  );
}

function alignDemo(): HTMLElement {
  const input = h('input', { spellcheck: 'false', placeholder: 'a captured pathname (/items/42) or API target (POST /api/items)' }) as HTMLInputElement;
  const result = h('div', { class: 'aresult' });

  const render = () => {
    result.replaceChildren();
    const raw = input.value.trim();
    if (!raw) return;
    const verbMatch = raw.match(/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(\S+)$/i);
    const url = verbMatch ? verbMatch[2] : raw;
    if (!url.startsWith('/')) {
      result.append(h('span', { class: 'aid miss' }, 'paths start with /'));
      return;
    }
    const isApi = url.startsWith('/api/');
    const templates = isApi ? DEMO_APIS : DEMO_PAGES;
    const matched = templates.find((t) => templateMatches(t, url));
    const template = matched ?? toTemplate(url);
    const resourceId = matched ? (isApi ? matched : `page:${matched}`) : null;

    result.append(
      h('span', { class: 'alabel' }, 'captured'),
      h('span', { class: 'astep' }, raw),
      h('span', { class: 'aarr' }, '→'),
      h('span', { class: 'alabel' }, 'template'),
      h('span', { class: 'astep' }, isApi ? template : `page:${template}`),
      h('span', { class: 'aarr' }, '→'),
      resourceId
        ? h('span', { class: 'aid ok' }, `✓ ${resourceId}`)
        : h('span', { class: 'aid miss' }, '⊘ unaligned — kept raw, surfaced as a warning'),
    );
  };
  input.addEventListener('input', render);

  const examples = ['/items/42', 'POST /api/items', '/api/items/9f3ca2', '/pricing'];
  const exRow = h(
    'div',
    { class: 'aex' },
    h('span', { class: 'alabel', style: 'align-self:center' }, 'try'),
    ...examples.map((e) => {
      const c = h('a', { class: 'chip' }, h('code', { style: 'font-size:12px' }, e));
      c.addEventListener('click', () => {
        input.value = e;
        render();
      });
      return c;
    }),
  );

  const panel = h(
    'div',
    { class: 'align' },
    h(
      'div',
      { class: 'ahead' },
      h('div', { class: 'vt' }, 'Alignment, live'),
      h(
        'div',
        { class: 'vs' },
        'How a raw L2 capture re-aligns to an L1 ResourceID — against a demo id space of page:/dashboard · page:/items/[id] · /api/items · /api/items/[id]',
      ),
    ),
    h('div', { class: 'abody' }, input, exRow, result),
  );

  input.value = examples[0];
  render();
  return panel;
}

function overlapSection(): HTMLElement {
  const mapping: [string, string][] = [
    ['context.pathname', 'page:<route template>'],
    ['target.url + method', '/api/<route template> — the template is the id'],
    ['target.table', 'table:<name>'],
    ['target.name', 'bucket:<name> · svc:<name> · infra:<name>'],
  ];
  const mappingList = h(
    'div',
    { class: 'idlist', style: 'margin-top:10px' },
    ...mapping.map(([from, to]) =>
      h(
        'div',
        { class: 'idrow', style: 'grid-template-columns: 170px 1fr' },
        h('span', { class: 'iex', style: 'cursor:default;white-space:normal' }, from),
        h('span', { class: 'isrc' }, `→ ${to}`),
      ),
    ),
  );

  const looseCard = h(
    'div',
    { class: 'card' },
    h(
      'div',
      { class: 'top' },
      h('span', { class: 'swatch', style: 'background:#5b8def' }),
      h('div', {}, h('h3', {}, 'One id space, keyed loosely'), h('p', { class: 'what' }, 'L1 mints the ids; L2 references them without storing them.')),
    ),
    h(
      'div',
      { class: 'body' },
      h('p', { style: 'font-size:13.5px;color:#555a66;margin:10px 0 0' },
        'Catalog entries (parentNode, outcomes[].node) name L1 ResourceIDs directly. Recordings store none at all — a raw fingerprint and pathname re-align on every projection:'),
      mappingList,
    ),
  );

  const templateCard = h(
    'div',
    { class: 'card' },
    h(
      'div',
      { class: 'top' },
      h('span', { class: 'swatch', style: 'background:#8b6fe0' }),
      h('div', {}, h('h3', {}, 'Templates, never instances'), h('p', { class: 'what' }, 'The one convention both layers must share exactly.')),
    ),
    h(
      'div',
      { class: 'body' },
      h('p', { style: 'font-size:13.5px;color:#555a66;margin:10px 0 12px' },
        'L1 requires api and table ids to be route templates so there is no per-value id explosion. L2 reuses the identical routeTemplate() rule when canonicalizing captures — which is why the two layers meet in one id space:'),
      h('div', { class: 'pillrow' },
        h('span', { class: 'pill', style: 'background:#fde8f1;color:#b03a6e' }, '/items/123', h('span', { class: 'pmeaning' }, '· never')),
        h('span', { class: 'pill', style: 'background:#e3f6ee;color:#2a9568' }, 'page:/items/[id]', h('span', { class: 'pmeaning' }, '· always')),
      ),
    ),
  );

  const envelope = h(
    'div',
    { class: 'matrix' },
    h(
      'table',
      { class: 'edges' },
      h('thead', {}, h('tr', {}, h('th', {}, 'convention'), h('th', {}, 'L1 · map'), h('th', {}, 'L2 · log & catalog'))),
      h(
        'tbody',
        {},
        h('tr', {}, h('td', {}, h('span', { class: 'kind' }, 'version')), h('td', {}, 'literal 1 — bump only on a breaking shape change'), h('td', {}, 'same policy, per document')),
        h('tr', {}, h('td', {}, h('span', { class: 'kind' }, 'timestamps')), h('td', {}, h('span', { class: 'ex' }, 'generatedAt'), ' — ISO-8601, UTC'), h('td', {}, h('span', { class: 'ex' }, 'capturedAt / startedAt'), ' — ISO-8601, UTC')),
        h('tr', {}, h('td', {}, h('span', { class: 'kind' }, 'app pointer')), h('td', {}, h('span', { class: 'ex' }, 'source'), ' names the scanned root'), h('td', {}, h('span', { class: 'ex' }, 'app'), ' names the L1 source it targets')),
      ),
    ),
  );

  const strictness = h(
    'div',
    { class: 'matrix' },
    h(
      'table',
      { class: 'edges' },
      h('thead', {}, h('tr', {}, h('th', {}, 'L2 data'), h('th', {}, 'unknown ResourceID is'), h('th', {}, 'why'))),
      h(
        'tbody',
        {},
        h(
          'tr',
          {},
          h('td', {}, h('span', { class: 'pair' }, h('span', { class: 'pdot', style: 'background:#5b8def' }), 'authored / synthesized · catalog entries')),
          h('td', {}, h('span', { class: 'pill', style: 'background:#fde8f1;color:#b03a6e;border-color:transparent' }, 'error')),
          h('td', {}, 'Written against the current L1 — a miss is a mistake.'),
        ),
        h(
          'tr',
          {},
          h('td', {}, h('span', { class: 'pair' }, h('span', { class: 'pdot', style: 'background:#36a978' }), 'recorded sessions')),
          h('td', {}, h('span', { class: 'pill', style: 'background:#fcf0df;color:#9a6a1c;border-color:transparent' }, 'warning')),
          h('td', {}, 'Immutable history, surfaced as unaligned — L1 may simply have moved on.'),
        ),
      ),
    ),
  );

  return h(
    'section',
    { id: 'overlap' },
    sectionHead(
      '10 · Overlap',
      'Where L1 and L2 meet',
      'The shared surface is deliberately narrow — the ResourceID space, the route-template convention, and the envelope conventions. Everything below is inherited from L1; L2 adds nothing to it. The consequence: L1 can regenerate, ids can drift, and nothing in L2 breaks.',
    ),
    h('div', { class: 'two' }, looseCard, templateCard),
    h('div', { class: 'flabel', style: 'margin-top:20px' }, 'Shared envelope conventions'),
    envelope,
    h('div', { class: 'flabel', style: 'margin-top:18px' }, 'Validation strictness follows source'),
    strictness,
    alignDemo(),
  );
}

// ---------- bundle ----------
// The catalog example declares an affordance on page:/items/[id], which the L1
// worked example does not have — a bundle cross-checks catalog ⇄ map, so the
// bundled map carries that extra page (and "Break it" removes it again).
const BUNDLE_EXAMPLE = {
  version: 1,
  kind: 'spec-bundle',
  bundledAt: '2026-07-05T12:00:00.000Z',
  app: 'example-app',
  map: {
    ...L1.WORKED_EXAMPLE,
    nodes: [
      ...L1.WORKED_EXAMPLE.nodes,
      { id: 'page:/items/[id]', type: 'page', label: '/items/[id]', route: '/items/[id]', auth: 'auth', counts: {} },
    ],
    summary: { ...L1.WORKED_EXAMPLE.summary, pages: 2 },
  },
  engagement: L2.LOG_EXAMPLE,
  catalog: L2.CATALOG_EXAMPLE,
};

function bundleSection(): HTMLElement {
  const ENVELOPE_FIELDS: FieldLike[] = [
    { name: 'version', type: '1 (literal)', required: 'yes', notes: 'Versions the envelope only — each part is versioned by its own spec.' },
    { name: 'kind', type: '"spec-bundle"', required: 'yes', notes: 'Discriminator: lets an importer sniff a bundle vs a bare artifact before parsing.' },
    { name: 'bundledAt', type: 'ISO-8601 datetime', required: 'yes', notes: 'When the bundle was written. Transport metadata — parts keep their own generatedAt / capturedAt.' },
    { name: 'app', type: 'string', required: 'no', notes: 'The app all parts describe. Informational.' },
    { name: 'map', type: 'AffordanceMap', required: 'no', notes: 'L1 — the generated structural map.' },
    { name: 'engagement', type: 'EngagementLog', required: 'no', notes: 'L2 — captured recordings. sessions[] holds any number of journeys.' },
    { name: 'catalog', type: 'AffordanceCatalog', required: 'no', notes: 'L2 — curated affordances + flows. flows[] holds any number of named flows.' },
  ];

  const integrity = h(
    'div',
    { class: 'matrix' },
    h(
      'table',
      { class: 'edges' },
      h('thead', {}, h('tr', {}, h('th', {}, 'check'), h('th', {}, 'verdict'), h('th', {}, 'why'))),
      h(
        'tbody',
        {},
        h(
          'tr',
          {},
          h('td', {}, h('span', { class: 'kind' }, 'empty envelope')),
          h('td', {}, h('span', { class: 'pill', style: 'background:#fde8f1;color:#b03a6e;border-color:transparent' }, 'error')),
          h('td', {}, 'A bundle must carry at least one of map / engagement / catalog.'),
        ),
        h(
          'tr',
          {},
          h('td', {}, h('span', { class: 'kind' }, 'catalog ⇄ map')),
          h('td', {}, h('span', { class: 'pill', style: 'background:#fde8f1;color:#b03a6e;border-color:transparent' }, 'error')),
          h('td', {}, 'When both travel together, every parentNode and outcome node must be an id the bundled map has — the one place this can be checked.'),
        ),
        h(
          'tr',
          {},
          h('td', {}, h('span', { class: 'kind' }, 'recordings ⇄ map')),
          h('td', {}, h('span', { class: 'pill', style: 'background:#fcf0df;color:#9a6a1c;border-color:transparent' }, 'exempt')),
          h('td', {}, 'Sessions key on fingerprints and re-align by projection — immutable history never fails because the map regenerated.'),
        ),
      ),
    ),
  );

  return h(
    'section',
    { id: 'bundle' },
    sectionHead(
      '11 · Bundle',
      'One file, all documents',
      'The spec bundle is a transport envelope — not a fourth data model. It wraps any subset of { map, engagement, catalog } in a single JSON for one-file import, leaves the three lifecycles untouched, and is where cross-artifact integrity gets checked. Splitting a bundle back into its parts is lossless.',
    ),
    h('div', { class: 'card' }, h('div', { class: 'body' }, fieldsTable(ENVELOPE_FIELDS))),
    h('div', { class: 'flabel', style: 'margin-top:20px' }, 'Integrity — what the envelope adds'),
    integrity,
    note(
      '◆',
      'Multiplicity lives <b>inside the parts</b>: merge several recordings into one EngagementLog (<b>sessions[]</b>) and ship a whole flow library in one catalog (<b>flows[]</b>) rather than shipping several bundles. Overlaying flows on sessions — the funnel — is computed at consumption time, never stored.',
    ),
    h('div', { class: 'flabel', style: 'margin-top:20px' }, 'Worked example — all three parts, mutually consistent'),
    codeBlock(BUNDLE_EXAMPLE),
    note(
      '⊘',
      'For tooling there is a <b>single JSON Schema</b> covering everything — <b>schema/affordance-spec.schema.json</b> (the “One schema for tooling” download above): every document type as a named definition (<b>#/definitions/AffordanceMap · EngagementLog · AffordanceCatalog</b>) with <b>SpecBundle</b> as root.',
    ),
  );
}

// ---------- validator ----------
function validatorSection(): HTMLElement {
  const EXAMPLES: Record<DocKind, unknown> = { map: L1.WORKED_EXAMPLE, log: L2.LOG_EXAMPLE, catalog: L2.CATALOG_EXAMPLE, bundle: BUNDLE_EXAMPLE };
  let kind: DocKind = 'map';

  const ta = h('textarea', { spellcheck: 'false' }) as HTMLTextAreaElement;
  ta.value = JSON.stringify(EXAMPLES[kind], null, 2);

  const result = h('span', { class: 'vresult' });
  const issues = h('div', { class: 'issues' });

  const run = () => {
    issues.replaceChildren();
    const r = validate(ta.value, kind);
    if (r.ok) {
      result.className = 'vresult ok';
      result.replaceChildren(document.createTextNode('✓ valid against the schema'));
    } else {
      result.className = 'vresult bad';
      result.replaceChildren(document.createTextNode(`✕ ${r.issues.length} issue${r.issues.length === 1 ? '' : 's'}`));
      for (const iss of r.issues) {
        issues.append(h('div', { class: 'issue' }, h('span', { class: 'ipath' }, iss.path), h('span', { class: 'imsg' }, iss.message)));
      }
    }
  };

  const select = h(
    'select',
    { class: 'btn ghost', style: 'appearance:auto;padding:8px 12px', 'aria-label': 'document kind' },
    h('option', { value: 'map' }, 'AffordanceMap (L1)'),
    h('option', { value: 'log' }, 'EngagementLog (L2 recording)'),
    h('option', { value: 'catalog' }, 'AffordanceCatalog (L2)'),
    h('option', { value: 'bundle' }, 'SpecBundle (transport)'),
  ) as HTMLSelectElement;
  select.addEventListener('change', () => {
    kind = select.value as DocKind;
    ta.value = JSON.stringify(EXAMPLES[kind], null, 2);
    run();
  });

  const validateBtn = h('button', { class: 'btn primary' }, 'Validate');
  validateBtn.addEventListener('click', run);
  const resetBtn = h('button', { class: 'btn ghost' }, 'Reset example');
  resetBtn.addEventListener('click', () => {
    ta.value = JSON.stringify(EXAMPLES[kind], null, 2);
    run();
  });
  const breakBtn = h('button', { class: 'btn ghost' }, 'Break it');
  breakBtn.addEventListener('click', () => {
    const broken = JSON.parse(JSON.stringify(EXAMPLES[kind]));
    if (kind === 'map') {
      // A bad enum on the page's auth, and an edge pointed at a node that does
      // not exist — the latter trips referential integrity.
      broken.nodes[0].auth = 'wizard';
      broken.edges[0].to = 'table:ghost';
    } else if (kind === 'log') {
      // An event blaming an action that does not exist — trips the causedBy
      // referential-integrity check (the headline superRefine for a recording).
      broken.sessions[0].events[0].causedBy = 'a99';
    } else if (kind === 'bundle') {
      // Drop the page the catalog declares an affordance on — trips the
      // catalog ⇄ map cross-check only a bundle can perform.
      broken.map.nodes = broken.map.nodes.filter((n: { id: string }) => n.id !== 'page:/items/[id]');
      broken.map.summary.pages = 1;
    } else {
      // A discovered affordance in the catalog, and a flow step with no match.
      broken.affordances[0].provenance = 'discovered';
      broken.flows[0].steps[1] = 'h_ghost';
    }
    ta.value = JSON.stringify(broken, null, 2);
    run();
  });

  const panel = h(
    'div',
    { class: 'validator' },
    h(
      'div',
      { class: 'vhead' },
      h(
        'div',
        {},
        h('div', { class: 'vt' }, 'Live validator'),
        h('div', { class: 'vs' }, 'Runs the real Zod contracts from src/schema.ts, src/engagement-schema.ts, and src/bundle-schema.ts — shape and referential integrity'),
      ),
    ),
    ta,
    h('div', { class: 'vbar' }, select, validateBtn, resetBtn, breakBtn, result),
    issues,
  );

  setTimeout(run, 0);

  return h(
    'section',
    { id: 'validate' },
    sectionHead(
      '12 · Try it',
      'Validate any document',
      'Pick a document kind, edit it, and validate against the exact schema producers and consumers share. “Break it” introduces a bad enum and a dangling reference so you can watch the integrity checks fire.',
    ),
    panel,
  );
}

// ---------- chrome ----------
function footer(): HTMLElement {
  return h(
    'footer',
    {},
    h('span', {}, 'Affordance Spec · L1 + L2 · schema v1 — Zod is the single source of truth (src/schema.ts, src/engagement-schema.ts, src/bundle-schema.ts).'),
    h(
      'span',
      { class: 'legend' },
      h('span', { class: 'lg' }, h('span', { class: 'req yes' }), 'required'),
      h('span', { class: 'lg' }, h('span', { class: 'req no' }), 'optional'),
      h('span', { class: 'lg' }, h('span', { class: 'req derived' }), 'target / derived'),
    ),
  );
}

function topbar(): HTMLElement {
  const links: [string, string][] = [
    ['#overview', 'Overview'],
    ['#l1-nodes', 'Nodes'],
    ['#l1-edges', 'Edges'],
    ['#identity', 'Identity'],
    ['#l2-recording', 'Recording'],
    ['#capture', 'Capture'],
    ['#l2-affordances', 'Affordances'],
    ['#l2-projection', 'Projection'],
    ['#overlap', 'Overlap'],
    ['#bundle', 'Bundle'],
    ['#validate', 'Validate'],
  ];
  return h(
    'div',
    { class: 'topbar' },
    h('div', { class: 'brand' }, h('span', { class: 'dot' }), 'Affordance Spec', h('span', { style: 'color:var(--muted);font-weight:500' }, '/ L1 + L2')),
    h('nav', {}, ...links.map(([href, label]) => h('a', { href }, label))),
  );
}

export function mount(root: HTMLElement): void {
  root.append(
    topbar(),
    h(
      'div',
      { class: 'wrap' },
      hero(),
      overviewSection(),
      l1DocSection(),
      l1NodesSection(),
      l1EdgesSection(),
      identitySection(),
      l2RecordingSection(),
      captureSection(),
      l2AffordancesSection(),
      l2ProjectionSection(),
      overlapSection(),
      bundleSection(),
      validatorSection(),
    ),
    footer(),
  );
}
