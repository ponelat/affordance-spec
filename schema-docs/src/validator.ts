/**
 * Live validation against the *real* contract.
 *
 * We import `parseAffordanceMap` straight from the parent project's
 * `src/schema.ts`, so the "Validate" button on this site runs the exact Zod
 * schema the scanner and renderer agree on — including referential-integrity
 * (`superRefine`) checks, not just shape. The docs can never claim something
 * the contract does not enforce.
 */
import { parseAffordanceMap } from '../../src/schema.js';

export interface ValidationIssue {
  path: string;
  message: string;
}

export type ValidationResult = { ok: true } | { ok: false; issues: ValidationIssue[] };

interface ZodIssueShape {
  path: (string | number)[];
  message: string;
}

/**
 * Duck-typed ZodError check. We intentionally do NOT use `instanceof ZodError`:
 * the contract throws from the parent project's own `zod` copy, which is a
 * different module instance than this package's `zod`, so `instanceof` would be
 * false and the real, structured issues would be lost. Shape-checking `.issues`
 * works regardless of which copy threw.
 */
function asZodIssues(e: unknown): ZodIssueShape[] | null {
  if (e && typeof e === 'object' && Array.isArray((e as { issues?: unknown }).issues)) {
    return (e as { issues: ZodIssueShape[] }).issues;
  }
  return null;
}

export function validate(text: string): ValidationResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { ok: false, issues: [{ path: '(json)', message: `Not valid JSON — ${(e as Error).message}` }] };
  }
  try {
    parseAffordanceMap(data);
    return { ok: true };
  } catch (e) {
    const issues = asZodIssues(e);
    if (issues) {
      return {
        ok: false,
        issues: issues.map((i) => ({ path: i.path.length ? i.path.join('.') : '(root)', message: i.message })),
      };
    }
    return { ok: false, issues: [{ path: '(error)', message: (e as Error).message }] };
  }
}
