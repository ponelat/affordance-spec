/**
 * Live validation against the *real* contract.
 *
 * We import the parse functions straight from the parent project's
 * `src/engagement-schema.ts`, so the "Validate" button runs the exact Zod
 * schema the capture client and the tool agree on — including the
 * referential-integrity (`superRefine`) checks (causedBy → action id; flow
 * step → affordance id; catalog-holds-only-declared), not just shape.
 */
import { parseEngagementLog, parseAffordanceCatalog } from '../../src/engagement-schema.js';

export type DocKind = 'log' | 'catalog';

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
 * the contract throws from the parent project's own `zod` copy, a different
 * module instance than this package's `zod`, so `instanceof` would be false and
 * the structured issues lost. Shape-checking `.issues` works regardless.
 */
function asZodIssues(e: unknown): ZodIssueShape[] | null {
  if (e && typeof e === 'object' && Array.isArray((e as { issues?: unknown }).issues)) {
    return (e as { issues: ZodIssueShape[] }).issues;
  }
  return null;
}

export function validate(text: string, kind: DocKind): ValidationResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { ok: false, issues: [{ path: '(json)', message: `Not valid JSON — ${(e as Error).message}` }] };
  }
  try {
    if (kind === 'log') parseEngagementLog(data);
    else parseAffordanceCatalog(data);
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
