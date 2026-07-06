/** Visual language: a light, gentle palette keyed by node type. */
import type { AuthLevel, NodeType } from './schema.js';

export interface TypeMeta {
  /** Primary accent for nodes/edges of this type. */
  color: string;
  /** Soft tint used for chips and the active sidebar row. */
  tint: string;
  /** Plural label shown in legend, sidebar headings, and cluster labels. */
  label: string;
}

/** Render/cluster order, left-to-right around the ring. */
export const ORDER: NodeType[] = ['page', 'api', 'component', 'table', 'bucket', 'service', 'infra'];

export const TYPE_META: Record<NodeType, TypeMeta> = {
  page: { color: '#5b8def', tint: '#e9f0fe', label: 'Pages' },
  api: { color: '#8b6fe0', tint: '#efeafe', label: 'API routes' },
  component: { color: '#34b3c2', tint: '#e1f6f8', label: 'Components' },
  table: { color: '#36a978', tint: '#e3f6ee', label: 'DB tables' },
  bucket: { color: '#df9b3c', tint: '#fcf0df', label: 'Storage buckets' },
  service: { color: '#df6b9a', tint: '#fde8f1', label: 'External services' },
  infra: { color: '#7b8190', tint: '#eef0f3', label: 'Infrastructure' },
};

export const AUTH_META: Record<AuthLevel, { label: string; fg: string; bg: string }> = {
  public: { label: 'public', fg: '#6b7280', bg: '#eef0f4' },
  auth: { label: 'auth-gated', fg: '#3a64b0', bg: '#e9f0fe' },
  admin: { label: 'admin only', fg: '#b03a6e', bg: '#fde8f1' },
};

export const VERB_COLOR: Record<string, string> = {
  GET: '#36a978',
  POST: '#5b8def',
  PUT: '#df9b3c',
  PATCH: '#8b6fe0',
  DELETE: '#df6b9a',
  HEAD: '#6b7280',
  OPTIONS: '#6b7280',
};

/** Human-readable verb for each edge kind, shown in the detail panel. */
export const EDGE_VERB: Record<string, string> = {
  'page-api': 'calls',
  'comp-api': 'calls',
  'api-table': 'reads/writes',
  'api-bucket': 'stores in',
  'api-service': 'uses',
  'page-service': 'uses',
  'comp-service': 'uses',
  'api-infra': 'depends on',
  'page-infra': 'depends on',
  'comp-infra': 'depends on',
};
