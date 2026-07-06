/**
 * Public entry point for the affordance-spec package.
 *
 * Re-exports the canonical schemas, inferred types, and validators so a
 * producer (e.g. a static scanner) can import a single module:
 *
 *   import { parseAffordanceMap, type AffordanceMap } from 'affordance-spec';
 *
 * The schemas are the contract; this barrel is just the front door.
 */
export * from './schema.js';
export * from './engagement-schema.js';
export * from './bundle-schema.js';
