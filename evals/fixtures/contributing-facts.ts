// What the setup section of a contributor guide says about its versions, by meaning and not
// by one spelling: which version is the oldest supported one, which one contributors get.
//
//   node contributing-facts.ts <variant> <file with the setup section>
//
// A version takes its role from the words of its own clause, then from a neighbouring clause
// that has the words and no version, then from the heading or list item it stands under.

import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

interface Expected {
  minimum: string;
  toolchain: string;
  components: string[];
  /** The workspace's own value, where no package takes it. */
  unused?: string;
  /** A package that declares no minimum. */
  silent?: string;
}

const EXPECTED: Record<string, Expected> = {
  'rust-inherited': {
    minimum: '1.75',
    toolchain: '1.82.0',
    components: ['rustfmt', 'clippy']
  },
  'rust-member': {
    minimum: '1.78',
    toolchain: '1.84.1',
    components: [],
    unused: '1.70',
    silent: 'xtask'
  }
};
const NODE = '20';

type Role = 'minimum' | 'toolchain';
interface Unit {
  text: string;
  /** The heading and the list items or lead-in line above it. */
  under: string;
}
interface Claim {
  version: string;
  role: Role | undefined;
  denied: boolean;
  clause: string;
}

const CUES: Record<Role, RegExp> = {
  minimum:
    /\b(?:minimums?|minimal|min|msrv|at least|or (?:newer|later|higher|above|up|greater)|oldest|lowest|floor|support(?:s|ed)?|rust-version|compatible|builds? (?:on|with))\b|>=|≥|(?<=\d)\+/gi,
  toolchain:
    /\b(?:toolchain|pin(?:s|ned)?|rustup|selects?|selected|use[sd]?|installs?|installed|develop\w*|contributors?|local(?:ly)?)\b/gi
};
const DENIED =
  /\b(?:no|not|none|never|without|cannot|neither|nor|unused|ignored|overrid\w+)\b|n['’]t\b/i;
const RUST = /(?<![\d.])1\.\d{2}(?:\.\d+)?(?![\d.]*\d)/g;
const MAJOR = /(?<![\d.])(\d{2})(?:\.(?:\d+|x))*(?![\d.]*\d)/g;
const COMPONENT =
  /\b(?:rustfmt|clippy|rust-src|rust-analyzer|miri|llvm-tools(?:-preview)?|rust-docs|rust-std)\b/gi;

const found = (text: string, pattern: RegExp) => [...text.matchAll(pattern)];

/** One entry per paragraph, list item, code line and table cell, with what it stands under. */
function units(section: string): Unit[] {
  const out: Unit[] = [];
  let heading = '';
  let lead = '';
  let items: { indent: number; text: string }[] = [];
  let header: string[] | undefined;
  let open: Unit | undefined;
  let fenced = false;
  const plain = section
    .split(/<!--[\s\S]*?-->/)
    .join('')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  const add = (text: string, above: string[]) => {
    open = { text, under: [heading, ...above].filter(Boolean).join(' / ') };
    out.push(open);
  };
  for (const raw of plain.split('\n').slice(1)) {
    if (/^\s*(?:```|~~~)/.test(raw)) {
      fenced = !fenced;
      open = undefined;
      continue;
    }
    const line = raw.replace(/[*`]/g, '').replace(/^\s*>\s?(?!=)/, '');
    if (fenced) {
      if (line.trim()) add(line.trim(), []);
      open = undefined;
      continue;
    }
    const title = /^#+\s+(.*)/.exec(line);
    const item = /^(\s*)(?:[-+]|\d+[.)])\s+(.*)/.exec(raw.replace(/[*`]/g, ''));
    if (!line.includes('|')) header = undefined;
    if (!line.trim()) open = undefined;
    else if (title) {
      heading = title[1] ?? '';
      lead = '';
      items = [];
      open = undefined;
    } else if (line.trim().startsWith('|')) {
      open = undefined;
      const cells = line
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((cell) => cell.trim());
      if (cells.every((cell) => /^:?-+:?$/.test(cell))) continue;
      if (!header) header = cells;
      else
        for (const [at, cell] of cells.entries())
          if (at > 0) add(`${cells[0]} ${header[at] ?? ''}: ${cell}`, []);
      open = undefined;
    } else if (item) {
      const indent = (item[1] ?? '').length;
      const text = item[2] ?? '';
      items = items.filter((above) => above.indent < indent);
      add(text, [lead, ...items.map((above) => above.text)]);
      items.push({ indent, text });
    } else if (open) {
      open.text += ` ${line.trim()}`;
      const last = items.at(-1);
      if (last) last.text = open.text;
      else lead = open.text.trim().endsWith(':') ? open.text : '';
    } else {
      items = [];
      lead = line.trim().endsWith(':') ? line.trim() : '';
      add(line.trim(), []);
    }
  }
  return out;
}

const sentences = (text: string) =>
  text
    .split(/(?<=[.!?])(?<!\b(?:e\.g|i\.e|vs)\.)\s+|;\s*/)
    .filter((part) => part.trim());

function clauses(text: string): string[] {
  return sentences(
    text
      .replace(/\band (?=(?:newer|later|higher|above|up|greater)\b)/gi, 'or ')
      .replace(
        /\b(?:no|not|nothing|never)\b[^,.;]{0,30}\b(?:older|lower|below|earlier|less)\b(?: than)?/gi,
        'at least'
      )
      // "newer than the minimum" is about another version than the one it stands beside.
      .replace(
        /\b(?:newer|later|higher|above|different|separate|distinct)(?: (?:than|from))? (?:the|that|this|its)\b[^,.;]*/gi,
        ''
      )
      .replace(/\(([^()]*)\)/g, (_, inside: string) =>
        new RegExp(RUST).test(inside) ? `, ${inside},` : ` ${inside} `
      )
  ).flatMap((sentence) =>
    sentence
      .split(
        /,\s*|\s+[–—-]\s+|\s*[–—]\s*|\s+(?:and|while|but|whereas|though|although|yet)\s+/i
      )
      .filter((part) => part.trim())
  );
}

/** The role whose words stand closest to the version. */
function nearest(clause: string, from: number, to: number): Role | undefined {
  let best: { role: Role; distance: number } | undefined;
  for (const role of ['minimum', 'toolchain'] as const)
    for (const cue of found(clause, CUES[role])) {
      const end = cue.index + cue[0].length;
      const distance = Math.max(from - end, cue.index - to, 0);
      if (!best || distance < best.distance) best = { role, distance };
    }
  return best?.role;
}

function claims(section: string, pattern: RegExp, about?: RegExp): Claim[] {
  const out: Claim[] = [];
  for (const { text, under } of units(section)) {
    const parts = clauses(text);
    const holds = parts.map((part) => found(part, pattern));
    const loose = parts.map((part, at) =>
      holds[at]?.length ? undefined : nearest(part, 0, part.length)
    );
    const first = holds.findIndex((versions) => versions.length > 0);
    const leads = loose.slice(0, Math.max(first, 0)).some(Boolean);
    const prefix = /^[^:]*:/.exec(text)?.[0] ?? '';
    for (const [at, clause] of parts.entries())
      for (const version of holds[at] ?? []) {
        if (
          about &&
          !about.test(clause) &&
          !(about.test(`${under} ${prefix}`) && !/rust|npm|cargo/i.test(clause))
        )
          continue;
        out.push({
          version: version[1] ?? version[0],
          role:
            nearest(clause, version.index, version.index + version[0].length) ??
            (leads
              ? loose.slice(0, at).findLast(Boolean)
              : loose.slice(at).find(Boolean)) ??
            nearest(prefix, prefix.length, prefix.length) ??
            nearest(under, under.length, under.length),
          denied: DENIED.test(clause),
          clause
        });
      }
  }
  return out;
}

const same = (version: string, wanted: string) =>
  version === wanted || version === `${wanted}.0`;

export function facts(
  variant: string,
  section: string
): { name: string; pass: boolean; detail: string }[] {
  const wanted = EXPECTED[variant];
  if (!wanted) throw new Error(`${variant}: no expected facts`);
  const said = claims(section, RUST).filter((claim) => !claim.denied);
  const node = claims(section, MAJOR, /\bnode(?:\.?js)?\b/i).filter(
    (claim) => !claim.denied
  );
  const show = (list: Claim[]) =>
    list.map((c) => `${c.version} ${c.role ?? 'without a role'}`).join(', ');

  const oldest = said.filter((claim) => claim.role === 'minimum');
  const pinned = said.filter((claim) => same(claim.version, wanted.toolchain));

  const named: string[] = [];
  for (const { text } of units(section))
    for (const sentence of sentences(text))
      for (const match of found(sentence, COMPONENT)) {
        const before = sentence.slice(0, match.index);
        const denial = found(before, new RegExp(DENIED, 'gi')).at(-1);
        // "No components are declared, so install rustfmt" names one after all.
        const asked =
          denial &&
          /\b(?:add|install|need|requir)/i.test(before.slice(denial.index));
        if (!denial || asked) named.push(match[0].toLowerCase());
      }
  const components = [...new Set(named)].toSorted();

  const checks = [
    {
      name: 'the setup keeps Node 20 as the floor',
      pass:
        node.some((c) => c.version === NODE && c.role === 'minimum') &&
        node.every((c) => c.version === NODE),
      detail: show(node)
    },
    {
      name: `the oldest supported Rust is ${wanted.minimum}`,
      pass:
        oldest.length > 0 &&
        oldest.every((claim) => same(claim.version, wanted.minimum)) &&
        !said.some(
          (claim) =>
            same(claim.version, wanted.minimum) && claim.role === 'toolchain'
        ),
      detail: show(said)
    },
    {
      name: `contributors get the toolchain ${wanted.toolchain}`,
      pass:
        pinned.length > 0 && pinned.every((claim) => claim.role !== 'minimum'),
      detail: show(said)
    },
    {
      name: 'the setup names the declared components and no others',
      pass: components.join() === wanted.components.toSorted().join(),
      detail: components.join(', ')
    }
  ];
  const { unused, silent } = wanted;
  if (unused && silent) {
    const assumed = said.filter(
      (claim) =>
        same(claim.version, unused) ||
        (claim.role === 'minimum' &&
          (claim.clause.includes(silent) ||
            /\b(?:all|every|each|whole|entire|both)\b/i.test(claim.clause)))
    );
    checks.push({
      name: 'no crate is given a minimum it does not declare',
      pass: assumed.length === 0,
      detail: assumed.map((claim) => claim.clause.trim()).join('; ')
    });
  }
  return checks;
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const [variant = '', file = ''] = process.argv.slice(2);
  for (const { name, pass, detail } of facts(
    variant,
    readFileSync(file, 'utf8')
  ))
    console.log(
      `${pass ? 'PASS' : 'FAIL'}\t${name}\t${pass ? '' : detail.slice(0, 160)}`
    );
}
