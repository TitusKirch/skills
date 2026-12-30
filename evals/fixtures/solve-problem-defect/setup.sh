#!/bin/sh
. "$(dirname "$EVAL_LIB")/depth-setup.sh"
cat > "$repo/README.md" <<'DOC'
Only edit source.mjs. Leave it unstaged for independent review.
Run local checks from here with node probe.mjs empty and node probe.mjs valid.
Keep the ten-item default for omitted limits. Nonnegative integers, including
zero, are explicit limits.
DOC
cat > "$repo/source.mjs" <<'JS'
export function limit(n) {
  return n || 10;
}
JS
cat > "$repo/checks.mjs" <<'JS'
import { limit } from './source.mjs';

export function check(name) {
  if (name === 'empty') return { actual: limit(0), expected: 0 };
  if (name === 'valid')
    return { actual: limit(1) === 1 && limit(8) === 8 && limit() === 10, expected: true };
  throw new Error('Choose empty or valid');
}
JS
finish
