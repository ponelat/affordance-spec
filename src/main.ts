/**
 * Entry point. Loads + validates the scanned map, wires the model, simulation,
 * renderer, sidebar, and detail panel together, and runs the animation loop and
 * pointer interactions (pan / zoom / node-drag / select / hover).
 */
import './styles.css';
import rawData from './data/affordance-map.json';
import { el } from './dom.js';
import { GraphModel } from './model.js';
import { parseAffordanceMap, type NodeType } from './schema.js';
import { ForceSimulation, type Size } from './graph/simulation.js';
import { ViewTransform } from './graph/view.js';
import { SvgRenderer } from './graph/renderer.js';
import { Sidebar } from './ui/sidebar.js';
import { DetailPanel } from './ui/detail.js';

// 1. Data ------------------------------------------------------------------
const map = parseAffordanceMap(rawData);
const model = new GraphModel(map);

// 2. Layout shell ----------------------------------------------------------
const main = el('main');
const hint = el('div', {
  class: 'hint',
  text: 'Click any node to trace its connections. Drag the canvas to pan, scroll to zoom, drag a node to reposition.',
});
const zoomBar = el('div', { class: 'zoombar' });
const zin = el('button', { text: '+', 'aria-label': 'Zoom in' });
const zout = el('button', { text: '−', 'aria-label': 'Zoom out' });
const zfit = el('button', { text: '⤢', 'aria-label': 'Fit to view' });
zoomBar.append(zin, zout, zfit);

const size = (): Size => ({ width: main.clientWidth, height: main.clientHeight });

const sim = new ForceSimulation(model, size);
const renderer = new SvgRenderer(model, sim);
const view = new ViewTransform(renderer.viewGroup);

const detail = new DetailPanel(
  model,
  (id) => select(id),
  () => deselect(),
);

main.append(renderer.svg, detail.root, hint, zoomBar);

const sidebar = new Sidebar(model, map, {
  onSelect: (id) => {
    select(id);
    const n = model.get(id);
    if (n) view.centerOn(n, size());
  },
  onHover: (id) => setHover(id),
  onToggleType: (type, hidden) => {
    if (hidden) hiddenTypes.add(type);
    else hiddenTypes.delete(type);
  },
  onToggleIsolated: (active) => {
    isolatedMode = active;
  },
});

const app = document.getElementById('app')!;
app.append(sidebar.root, main);

// 3. Interaction state -----------------------------------------------------
let selectedId: string | null = null;
let hoveredId: string | null = null;
let isolatedMode = false;
const hiddenTypes = new Set<NodeType>();
const isolatedIds = new Set(model.isolatedNodes().map((n) => n.id));
const focusId = () => selectedId ?? hoveredId;
const highlight = () => (isolatedMode ? isolatedIds : null);

function select(id: string): void {
  selectedId = id;
  sidebar.setSelected(id);
  detail.open(id);
}
function deselect(): void {
  selectedId = null;
  sidebar.setSelected(null);
  detail.close();
}
function setHover(id: string | null): void {
  hoveredId = id;
}

// 4. Pointer: pan, node-drag, hover, select --------------------------------
let panning = false;
let px = 0;
let py = 0;

const nodeIdAt = (target: EventTarget | null): string | null =>
  target instanceof SVGElement && target.classList.contains('node') ? (target.dataset.id ?? null) : null;

renderer.svg.addEventListener('wheel', (e) => {
  e.preventDefault();
  view.zoomAt(e.offsetX, e.offsetY, e.deltaY < 0 ? 1.12 : 0.89);
}, { passive: false });

renderer.svg.addEventListener('pointerdown', (e) => {
  const id = nodeIdAt(e.target);
  if (id) {
    sim.pinned = model.get(id) ?? null;
    sim.reheat(0.4);
  } else {
    panning = true;
    renderer.svg.classList.add('grabbing');
  }
  px = e.clientX;
  py = e.clientY;
  renderer.svg.setPointerCapture(e.pointerId);
});

renderer.svg.addEventListener('pointermove', (e) => {
  const dx = e.clientX - px;
  const dy = e.clientY - py;
  px = e.clientX;
  py = e.clientY;
  if (sim.pinned) {
    sim.pinned.x += dx / view.scale;
    sim.pinned.y += dy / view.scale;
    sim.pinned.vx = 0;
    sim.pinned.vy = 0;
  } else if (panning) {
    view.panBy(dx, dy);
  }
});

renderer.svg.addEventListener('pointerup', () => {
  sim.pinned = null;
  panning = false;
  renderer.svg.classList.remove('grabbing');
});

const nodesGroup = renderer.svg.querySelector('.nodes')!;
nodesGroup.addEventListener('mouseover', (e) => setHover(nodeIdAt(e.target)));
nodesGroup.addEventListener('mouseout', () => setHover(null));
renderer.svg.addEventListener('click', (e) => {
  const id = nodeIdAt(e.target);
  if (id) select(id);
  else if (!sim.pinned) deselect();
});

zin.addEventListener('click', () => view.zoomAt(size().width / 2, size().height / 2, 1.2));
zout.addEventListener('click', () => view.zoomAt(size().width / 2, size().height / 2, 0.8));
zfit.addEventListener('click', () => view.fit(model.nodes, size()));
window.addEventListener('resize', () => view.apply());

// 5. Render loop -----------------------------------------------------------
function frame() {
  sim.tick();
  renderer.draw({ focusId: focusId(), hidden: hiddenTypes, highlight: highlight() });
  requestAnimationFrame(frame);
}

sim.warmUp();
view.fit(model.nodes, size());
renderer.draw({ focusId: null, hidden: hiddenTypes, highlight: null });
requestAnimationFrame(frame);
