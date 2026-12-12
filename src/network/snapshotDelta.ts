/** JSON leaves are wrapped once, so arrays and null remain unambiguous replacements.
 * A branch only edits existing fields. Changes of shape replace the entire container. */
type Delta = [unknown] | { [key: string]: Delta };

function container(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

export function snapshotDelta(before: unknown, after: unknown): Delta | undefined {
  if (before === after) return;
  if (!container(before) || !container(after) || Array.isArray(before) !== Array.isArray(after)) return [after];
  const keys = Object.keys(after);
  if (keys.length !== Object.keys(before).length) return [after];
  let changes: Record<string, Delta> | undefined;
  for (const key of keys) {
    if (!Object.hasOwn(before, key) || key === '__proto__') return [after];
    const change = snapshotDelta(before[key], after[key]);
    if (change !== undefined) (changes ??= {})[key] = change;
  }
  return changes;
}

/** Do not mutate an already displayed checkpoint, even if a later field fails validation. */
export function applySnapshotDelta(before: unknown, delta: unknown): unknown {
  if (Array.isArray(delta) && delta.length === 1) return delta[0];
  if (!container(before) || !container(delta) || Array.isArray(delta)) throw new Error('Invalid snapshot delta');
  const next = Array.isArray(before) ? before.slice() : {...before};
  for (const [key, change] of Object.entries(delta)) {
    if (key === '__proto__' || key === 'length' && Array.isArray(before) || !Object.hasOwn(before, key)) {
      throw new Error('Unknown snapshot field');
    }
    Reflect.set(next, key, applySnapshotDelta(before[key], change));
  }
  return next;
}
