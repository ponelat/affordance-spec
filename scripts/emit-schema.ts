/**
 * Emits the canonical JSON Schema artifacts from the Zod sources of truth.
 * Run with `npm run schema`. Output: schema/*.schema.json
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zodToJsonSchema } from 'zod-to-json-schema';
import type { ZodTypeAny } from 'zod';
import { AffordanceMap } from '../src/schema.js';
import { EngagementLog, AffordanceCatalog } from '../src/engagement-schema.js';
import { SpecBundle } from '../src/bundle-schema.js';

const here = dirname(fileURLToPath(import.meta.url));
const schemaDir = resolve(here, '../schema');
mkdirSync(schemaDir, { recursive: true });

const artifacts: Array<{ file: string; name: string; schema: ZodTypeAny }> = [
  { file: 'affordance-map.schema.json', name: 'AffordanceMap', schema: AffordanceMap },
  { file: 'engagement-log.schema.json', name: 'EngagementLog', schema: EngagementLog },
  { file: 'engagement-catalog.schema.json', name: 'AffordanceCatalog', schema: AffordanceCatalog },
  { file: 'spec-bundle.schema.json', name: 'SpecBundle', schema: SpecBundle },
];

for (const { file, name, schema } of artifacts) {
  const out = resolve(schemaDir, file);
  const jsonSchema = zodToJsonSchema(schema, { name, $refStrategy: 'root' });
  writeFileSync(out, JSON.stringify(jsonSchema, null, 2) + '\n');
  console.log(`wrote ${out}`);
}

// The single-file schema for tooling: every document type as a named,
// `$ref`-able definition, with the bundle (the superset envelope) as root.
const combined = zodToJsonSchema(SpecBundle, {
  name: 'SpecBundle',
  $refStrategy: 'root',
  definitions: { AffordanceMap, EngagementLog, AffordanceCatalog },
});
const combinedOut = resolve(schemaDir, 'affordance-spec.schema.json');
writeFileSync(combinedOut, JSON.stringify(combined, null, 2) + '\n');
console.log(`wrote ${combinedOut}`);
