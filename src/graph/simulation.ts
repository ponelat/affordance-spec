/**
 * A small, dependency-free force-directed layout.
 *
 * Three forces, cooled by an `alpha` that decays each tick:
 *   - pairwise repulsion (keeps nodes apart)
 *   - spring along edges (pulls connected nodes together)
 *   - per-type gravity toward a category anchor on a ring (forms clusters)
 *
 * O(n²) repulsion is fine at this scale (~300 nodes); the sim freezes once
 * `alpha` decays, and `reheat()` wakes it on interaction.
 */
import type { SimNode } from '../model.js';
import { GraphModel } from '../model.js';
import { ORDER } from '../theme.js';
import type { NodeType } from '../schema.js';

export interface Size {
  width: number;
  height: number;
}

const PARAMS = {
  repulsion: 2700,
  springLength: 78,
  springStrength: 0.012,
  clusterStrength: 0.022,
  centerStrength: 0.0006,
  damping: 0.82,
  ringRadiusX: 0.4,
  ringRadiusY: 0.34,
  alphaDecay: 0.992,
  alphaMin: 0.005,
};

export class ForceSimulation {
  private alpha = 1;
  /** Unit-circle anchor direction per type. */
  private readonly anchors: Record<NodeType, { ax: number; ay: number }>;
  /** Node currently dragged by the user; excluded from integration. */
  pinned: SimNode | null = null;

  constructor(
    private readonly model: GraphModel,
    private readonly size: () => Size,
  ) {
    this.anchors = {} as Record<NodeType, { ax: number; ay: number }>;
    ORDER.forEach((t, i) => {
      const a = (i / ORDER.length) * Math.PI * 2 - Math.PI / 2;
      this.anchors[t] = { ax: Math.cos(a), ay: Math.sin(a) };
    });
    this.seed();
  }

  /** Initial scatter around each type's anchor so clusters start roughly placed. */
  private seed(): void {
    const { width, height } = this.size();
    for (const n of this.model.nodes) {
      const a = this.anchors[n.type];
      n.x = width / 2 + a.ax * 240 + (Math.random() - 0.5) * 120;
      n.y = height / 2 + a.ay * 200 + (Math.random() - 0.5) * 120;
      n.vx = 0;
      n.vy = 0;
    }
  }

  reheat(to = 0.6): void {
    this.alpha = Math.max(this.alpha, to);
  }

  get settled(): boolean {
    return this.alpha < PARAMS.alphaMin;
  }

  /** Advance one frame. No-op once settled (until reheated). */
  tick(): void {
    if (this.settled) return;
    const { width, height } = this.size();
    const cx = width / 2;
    const cy = height / 2;
    const ringR = Math.min(width, height);
    const nodes = this.model.nodes;

    // Pairwise repulsion.
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 1) d2 = 1;
        const d = Math.sqrt(d2);
        const f = PARAMS.repulsion / d2;
        const fx = (dx / d) * f;
        const fy = (dy / d) * f;
        a.vx += fx;
        a.vy += fy;
        b.vx -= fx;
        b.vy -= fy;
      }
    }

    // Edge springs.
    for (const e of this.model.edges) {
      const a = e.source;
      const b = e.target;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = (d - PARAMS.springLength) * PARAMS.springStrength;
      const fx = (dx / d) * f;
      const fy = (dy / d) * f;
      a.vx += fx;
      a.vy += fy;
      b.vx -= fx;
      b.vy -= fy;
    }

    // Cluster + centering gravity, then integrate.
    for (const n of nodes) {
      const a = this.anchors[n.type];
      const tx = cx + a.ax * ringR * PARAMS.ringRadiusX;
      const ty = cy + a.ay * ringR * PARAMS.ringRadiusY;
      n.vx += (tx - n.x) * PARAMS.clusterStrength;
      n.vy += (ty - n.y) * PARAMS.clusterStrength;
      n.vx += (cx - n.x) * PARAMS.centerStrength;
      n.vy += (cy - n.y) * PARAMS.centerStrength;
      if (n === this.pinned) continue;
      n.vx *= PARAMS.damping;
      n.vy *= PARAMS.damping;
      n.x += n.vx * this.alpha * 2.2;
      n.y += n.vy * this.alpha * 2.2;
    }

    this.alpha *= PARAMS.alphaDecay;
  }

  /** Run the layout to near-equilibrium synchronously (for first paint). */
  warmUp(iterations = 280): void {
    for (let i = 0; i < iterations; i++) this.tick();
  }

  /** World-space anchor position for a type (used to place cluster labels). */
  anchorPosition(type: NodeType): { x: number; y: number } {
    const { width, height } = this.size();
    const ringR = Math.min(width, height);
    const a = this.anchors[type];
    return {
      x: width / 2 + a.ax * ringR * PARAMS.ringRadiusX,
      y: height / 2 + a.ay * ringR * PARAMS.ringRadiusY,
    };
  }
}
