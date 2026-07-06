/**
 * SVG renderer. Owns the DOM elements for edges, nodes, and labels, and a
 * `draw()` that repositions them each frame and applies the focus styling
 * (dim-everything-until-selected). Pure view layer: it reads the model and a
 * focus state, and never mutates simulation data.
 */
import { svg } from '../dom.js';
import type { GraphModel, SimNode } from '../model.js';
import type { NodeType } from '../schema.js';
import { ORDER, TYPE_META } from '../theme.js';
import type { ForceSimulation } from './simulation.js';

export interface FocusState {
  focusId: string | null;
  hidden: Set<NodeType>;
  /** When set (and nothing is focused), only these nodes stay lit. */
  highlight?: Set<string> | null;
}

export class SvgRenderer {
  readonly svg: SVGSVGElement;
  readonly viewGroup: SVGGElement;
  private readonly edgeEls: SVGLineElement[];
  private readonly nodeEls = new Map<string, SVGCircleElement>();
  private readonly labelEls = new Map<string, SVGTextElement>();
  private readonly clusterEls = {} as Record<NodeType, SVGTextElement>;

  constructor(
    private readonly model: GraphModel,
    private readonly sim: ForceSimulation,
  ) {
    this.svg = svg('svg', { id: 'graph' });
    this.viewGroup = svg('g');
    const gCluster = svg('g');
    const gEdges = svg('g');
    const gNodes = svg('g', { class: 'nodes' });
    const gLabels = svg('g');
    this.viewGroup.append(gCluster, gEdges, gNodes, gLabels);
    this.svg.appendChild(this.viewGroup);

    this.edgeEls = this.model.edges.map(() => {
      const line = svg('line', { class: 'edge' });
      gEdges.appendChild(line);
      return line;
    });

    for (const n of this.model.nodes) {
      const c = svg('circle', { class: 'node', r: this.radius(n), fill: TYPE_META[n.type].color });
      c.dataset.id = n.id;
      if (n.isolated) {
        // Hollow, dashed ring so edgeless nodes read as deliberate outliers.
        c.classList.add('isolated');
        c.style.stroke = TYPE_META[n.type].color;
      }
      gNodes.appendChild(c);
      this.nodeEls.set(n.id, c);

      const label = svg('text', { class: 'nlabel' });
      label.textContent = n.ref.label;
      gLabels.appendChild(label);
      this.labelEls.set(n.id, label);
    }

    for (const t of ORDER) {
      const label = svg('text', { class: 'clabel', 'text-anchor': 'middle' });
      label.textContent = TYPE_META[t].label;
      gCluster.appendChild(label);
      this.clusterEls[t] = label;
    }
  }

  private radius(n: SimNode): number {
    return 4.2 + Math.sqrt(n.degree) * 1.7;
  }

  draw(state: FocusState): void {
    const lit = state.focusId ? this.model.neighbourhood(state.focusId) : (state.highlight ?? null);

    for (let i = 0; i < this.model.edges.length; i++) {
      const e = this.model.edges[i];
      const el = this.edgeEls[i];
      const visible = !state.hidden.has(e.source.type) && !state.hidden.has(e.target.type);
      const on = lit != null && (e.ref.from === state.focusId || e.ref.to === state.focusId);
      el.setAttribute('x1', String(e.source.x));
      el.setAttribute('y1', String(e.source.y));
      el.setAttribute('x2', String(e.target.x));
      el.setAttribute('y2', String(e.target.y));
      el.setAttribute('stroke', TYPE_META[e.target.type].color);
      el.setAttribute('stroke-opacity', String(!visible ? 0 : on ? 0.55 : lit ? 0.03 : 0.07));
      el.setAttribute('stroke-width', String(on ? 1.7 : 0.9));
    }

    for (const n of this.model.nodes) {
      const el = this.nodeEls.get(n.id)!;
      const visible = !state.hidden.has(n.type);
      const on = !lit || lit.has(n.id);
      el.setAttribute('cx', String(n.x));
      el.setAttribute('cy', String(n.y));
      el.setAttribute('opacity', String(!visible ? 0.05 : on ? 1 : 0.16));
      el.style.pointerEvents = visible ? 'auto' : 'none';

      const label = this.labelEls.get(n.id)!;
      const showLabel = visible && ((lit != null && lit.has(n.id)) || (lit == null && n.degree >= 8));
      label.setAttribute('x', String(n.x + this.radius(n) + 3));
      label.setAttribute('y', String(n.y + 3.2));
      label.style.opacity = showLabel ? (lit ? '1' : '0.5') : '0';
    }

    for (const t of ORDER) {
      const p = this.sim.anchorPosition(t);
      this.clusterEls[t].setAttribute('x', String(p.x));
      this.clusterEls[t].setAttribute('y', String(p.y - 6));
    }
  }
}
