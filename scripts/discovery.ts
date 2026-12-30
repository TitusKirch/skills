export const prompts = [
  ['en', 'File a new ticket for the crash on save.', ['issue']],
  ['de', 'Leg ein Ticket für den Absturz beim Speichern an.', ['issue']],
  ['en', 'Is ticket 42 clear enough to hand to an agent?', ['refine-issue']],
  [
    'de',
    'Bereite Ticket 42 für die Umsetzung vor und kläre offene Fragen.',
    ['refine-issue']
  ],
  [
    'en',
    'Walk me through the three decisions you listed, one at a time.',
    ['decide']
  ],
  [
    'de',
    'Frag mich die drei genannten Entscheidungen der Reihe nach ab.',
    ['decide']
  ],
  [
    'en',
    'Prepare all new tickets in the backlog for handoff.',
    ['refine-issue-queue']
  ],
  [
    'de',
    'Bereite alle neuen Tickets im Backlog für die Übergabe vor.',
    ['refine-issue-queue']
  ],
  ['en', 'Start coding the fix in ticket 42.', ['implement-issue']],
  ['de', 'Setze die Änderung aus Ticket 42 jetzt um.', ['implement-issue']],
  [
    'en',
    'Can you clarify the acceptance criteria in ticket 42?',
    ['issue', 'refine-issue']
  ],
  [
    'de',
    'Kannst du die Abnahmekriterien in Ticket 42 präzisieren?',
    ['issue', 'refine-issue']
  ],
  ['en', 'Translate “train ticket” into Spanish.', [null]],
  ['de', 'Wie heißt Fahrkarte auf Spanisch?', [null]]
] as const;

type Catalog = Record<string, string>;

function bytes(catalog: Catalog) {
  return Object.values(catalog).reduce(
    (sum, text) => sum + Buffer.byteLength(text),
    0
  );
}

export function compareCatalog(base: Catalog, candidate: Catalog) {
  if (
    Object.keys(base).length !== Object.keys(candidate).length ||
    Object.keys(base).some((name) => !Object.hasOwn(candidate, name))
  ) {
    throw new Error('Changed skill inventory');
  }
  const delta = Object.fromEntries(
    Object.entries(base).map(([name, text]) => [
      name,
      Buffer.byteLength(candidate[name]!) - Buffer.byteLength(text)
    ])
  );
  return { before: bytes(base), after: bytes(candidate), delta };
}

interface Observation {
  language: string;
  prompt: string;
  first: string | null;
  startup?: { uncached: number; read: number; write: number };
}

function classify(first: string | null, expected: readonly (string | null)[]) {
  if (expected.includes(first)) return 'match';
  if (first === null) return 'miss';
  return expected.includes(null) ? 'false activation' : 'wrong neighbor';
}

export function compareSelections(
  base: Observation[],
  candidate: Observation[]
) {
  if ([base, candidate].some((run) => run.length !== prompts.length))
    throw new Error('Incomplete run');
  const rows = prompts.map(([language, prompt, expected], index) => {
    function choice(run: Observation[]) {
      const row = run[index]!;
      if (
        row.prompt !== prompt ||
        row.language !== language ||
        (row.first !== null && !row.first?.trim())
      )
        throw new Error('Unmatched observation');
      return row.first;
    }
    const before = choice(base);
    const after = choice(candidate);
    const previous = classify(before, expected);
    const current = classify(after, expected);
    return {
      language,
      prompt,
      expected,
      before,
      after,
      previous,
      current,
      changed: before !== after,
      regression: current !== 'match' && before !== after
    };
  });
  const startup = [base, candidate].every((run) =>
    run.every(
      ({ startup: s }) =>
        s &&
        [s.uncached, s.read, s.write].every(
          (n) => Number.isSafeInteger(n) && n >= 0
        )
    )
  )
    ? [base, candidate].map((run) =>
        run.reduce(
          (sum, { startup: s }) => sum + s!.uncached + s!.read + s!.write,
          0
        )
      )
    : null;
  return { rows, startup, passed: !rows.some((row) => row.regression) };
}

interface Run {
  settings: string;
  catalog: Catalog;
  observations: Observation[];
}

export function compareRuns(
  base: Catalog,
  candidate: Catalog,
  left: Run,
  right: Run
) {
  if (!left.settings.trim() || left.settings !== right.settings)
    throw new Error('Unmatched settings');
  for (const [source, capture] of [
    [base, left.catalog],
    [candidate, right.catalog]
  ] as const) {
    if (
      Object.values(compareCatalog(source, capture).delta).some(Boolean) ||
      Object.keys(source).some((name) => source[name] !== capture[name])
    )
      throw new Error('Unmatched catalog');
  }
  const sizes = compareCatalog(base, candidate);
  const selections = compareSelections(left.observations, right.observations);
  return {
    sizes,
    selections,
    passed: sizes.after < sizes.before && selections.passed
  };
}
