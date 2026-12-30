# Discovery comparison

Freeze the [prompts and expected first choices](../scripts/discovery.ts) before
editing descriptions. Each language covers filing, handoff, three neighbors,
an ambiguous edit and an unrelated request. The additional rows distinguish
single-ticket work from deciding, draining a queue and implementing a fix.

## Offline estimate

From the repository root, set BASE and CANDIDATE to full commit IDs. Use the
same visible inventory on both sides. The example uses every source skill.
A source estimate cannot establish what a client received or selected.

```sh
node --input-type=module <<'JS'
import { execFileSync } from 'node:child_process';
import { parseFrontmatter } from './scripts/gen-skills.ts';
import { compareCatalog } from './scripts/discovery.ts';
function catalog(rev) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
  const files = git('ls-tree', '-r', '--name-only', rev, 'skills').split('\n')
    .filter(path => /^skills\/[^/]+\/[^/]+\/SKILL\.md$/.test(path));
  return Object.fromEntries(files.map(path => {
    const { name, description } = parseFrontmatter(git('show', rev + ':' + path));
    return [name, description];
  }));
}
const base = catalog(process.env.BASE);
const candidate = catalog(process.env.CANDIDATE);
console.log(compareCatalog(base, candidate));
JS
```

## Matched selections

Only run models with separate approval. Record both revisions, installed names,
client version, model, settings and cache conditions. Start a fresh isolated
session for each prompt and side. Capture the full pre-activation listing and
check it against the corresponding installed descriptions. Reject duplicates,
hidden entries, truncation and any other input drift. Repeat after either
revision changes. Keep each cache condition separate.

In the example above, import `compareRuns` from the same module and call
`compareRuns(base, candidate, left, right)` with the two captures. Each has

- `settings` holding the same client, version, model, configuration and cache key
- `catalog` mapping each visible name to the exact description received
- `observations` in prompt order with `language`, `prompt` and `first` (skill name
  or explicit `null` for no activation). An inconclusive observation leaves
  the pair incomplete. Never substitute a no-activation result.
- Optional per-observation `startup` with disjoint token counts `uncached`,
  `read` and `write`. Count final usage once. Omit inseparable or unknown
  values. Record activation and reference reads separately.

Report sample counts, excluded pairs, expected and actual choices, misses,
wrong neighbors, false activations and all changed rows by language. Report
startup totals in base and candidate order or mark null as unverified. Keep
the component counts with the captures. Only strictly fewer description bytes
and complete matched selections with no new failures meet OQ-1. Rework any
regression and repeat the comparison.
