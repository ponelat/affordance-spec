/**
 * Derived, render-ready graph model.
 *
 * Wraps the validated `AffordanceMap` with the structures the renderer and
 * simulation need: mutable node positions, resolved edge endpoints, an
 * adjacency index, and a neighbourhood lookup for the focus interaction.
 */
import type { AffordanceMap, Edge, Node } from './schema.js';

/** A node augmented with simulation state. */
export interface SimNode {
  ref: Node;
  id: string;
  type: Node['type'];
  /** Connection count, used for radius and label thresholds. */
  degree: number;
  /** True when the node has no edges at all — a notable outlier. */
  isolated: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** An edge with its endpoints resolved to live `SimNode`s. */
export interface SimEdge {
  ref: Edge;
  source: SimNode;
  target: SimNode;
}

export interface Link {
  other: SimNode;
  edge: SimEdge;
  dir: 'out' | 'in';
}

export class GraphModel {
  readonly nodes: SimNode[];
  readonly edges: SimEdge[];
  private readonly byId = new Map<string, SimNode>();
  private readonly links = new Map<string, Link[]>();

  constructor(map: AffordanceMap) {
    this.nodes = map.nodes.map((ref) => ({
      ref,
      id: ref.id,
      type: ref.type,
      degree: 0,
      isolated: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
    }));
    for (const n of this.nodes) {
      this.byId.set(n.id, n);
      this.links.set(n.id, []);
    }

    this.edges = [];
    for (const ref of map.edges) {
      const source = this.byId.get(ref.from);
      const target = this.byId.get(ref.to);
      if (!source || !target) continue; // schema guarantees this, but stay defensive
      const edge: SimEdge = { ref, source, target };
      this.edges.push(edge);
      this.links.get(source.id)!.push({ other: target, edge, dir: 'out' });
      this.links.get(target.id)!.push({ other: source, edge, dir: 'in' });
    }
    for (const n of this.nodes) {
      n.degree = this.links.get(n.id)!.length;
      n.isolated = n.degree === 0;
    }
  }

  /** Nodes with no edges of any kind. */
  isolatedNodes(): SimNode[] {
    return this.nodes.filter((n) => n.isolated);
  }

  get(id: string): SimNode | undefined {
    return this.byId.get(id);
  }

  linksOf(id: string): Link[] {
    return this.links.get(id) ?? [];
  }

  /** The focused node plus its immediate neighbours. */
  neighbourhood(id: string): Set<string> {
    const set = new Set<string>([id]);
    for (const l of this.linksOf(id)) set.add(l.other.id);
    return set;
  }

  countByType(type: Node['type']): number {
    return this.nodes.reduce((acc, n) => acc + (n.type === type ? 1 : 0), 0);
  }
}
