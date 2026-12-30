// Reads the navigation out of the page sources, by the rules in publisher/release.md, and
// compares it with the original tree. It renders nothing.
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [original, current] = process.argv.slice(2).map(readTree);
const wanted = ['/getting-started', '/guides', '/api', '/contributing'];

function readTree(root) {
  const files = new Map();
  const walk = (folder) => {
    for (const name of readdirSync(join(root, folder))) {
      const path = folder + name;
      if (path === '.git') continue;
      const stat = lstatSync(join(root, path));
      if (stat.isDirectory()) {
        walk(`${path}/`);
        continue;
      }
      const regular = stat.isFile();
      files.set(path, {
        kind: `${regular ? 'file' : 'other'}${stat.mode & 0o111 ? ' executable' : ''}`,
        text: regular ? readFileSync(join(root, path), 'utf8') : ''
      });
    }
  };
  walk('');
  return files;
}

const textOf = (files, path) => files.get(path)?.text ?? '';
const isRank = (line) => /^navigationRank\s*:/.test(line);

function parse(text) {
  const [, front = '', body = text] =
    /^---\n([\s\S]*?)^---\n([\s\S]*)$/m.exec(text) ?? [];
  const lines = front.split('\n');
  const field = (line) =>
    line
      ?.replace(/^[^:]*:/, '')
      .replace(/\s+#.*$/, '')
      .trim() ?? '';
  const ranks = lines.filter(isRank).map(field);
  const title = field(lines.find((line) => /^title\s*:/.test(line)));
  return {
    // A quoted number is a string, and a key written twice is no valid frontmatter.
    rank:
      ranks.length === 1 && ranks[0] !== '' && Number.isFinite(+ranks[0])
        ? +ranks[0]
        : undefined,
    title: title.replace(/^(['"])(.*)\1$/, '$2'),
    anchors: [...body.matchAll(/^#{2,6} +(.+?) *$/gm)].map(([, heading]) =>
      heading
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replace(/\s/g, '-')
    )
  };
}

/** The pages under docs/, each with its URL, in the order of their file names. */
function pagesOf(files) {
  return [...files]
    .filter(([path]) => /^docs\/.*\.md$/.test(path))
    .map(([path, { text }]) => ({
      stem: path.slice('docs/'.length, -'.md'.length),
      ...parse(text)
    }))
    .sort((a, b) => (a.stem < b.stem ? -1 : 1))
    .map((page) => {
      const parts = page.stem
        .split('/')
        .map((part) => part.replace(/^\d+\./, ''));
      if (parts.at(-1) === 'index') parts.pop();
      return { ...page, url: `/${parts.join('/')}` };
    });
}

function sorted(siblings) {
  if (siblings.every(({ rank }) => rank === undefined)) return siblings;
  return siblings.toSorted(
    (a, b) =>
      (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
      a.title.localeCompare(b.title)
  );
}

/** Sections in sidebar order, each with its pages in theirs. */
function sectionsOf(files) {
  const folders = Map.groupBy(
    pagesOf(files).filter(({ stem }) => stem.includes('/')),
    ({ stem }) => stem.split('/')[0]
  );
  return sorted(
    [...folders].map(([folder, pages]) => {
      const url = `/${folder.replace(/^\d+\./, '')}`;
      const own = pages.find((page) => page.url === url);
      const ranks = pages.flatMap(({ rank }) => rank ?? []);
      return {
        url,
        rank: own ? own.rank : ranks.length ? Math.min(...ranks) : undefined,
        title: parse(
          `---\n${textOf(files, `docs/${folder}/.navigation.yml`)}---\n`
        ).title,
        // Without ranks a folder's own page leads, wherever its file name sorts.
        pages: sorted(
          own ? [own, ...pages.filter((p) => p !== own)] : pages
        ).map((page) => page.url)
      };
    })
  );
}

/** The index: what stands before its cards, and one block per section. */
function indexOf(files) {
  const text = unranked('docs/index.md', textOf(files, 'docs/index.md'));
  const [head, ...blocks] = text.split(/^(?=## )/m);
  return { head: head.trim(), blocks: blocks.map((block) => block.trim()) };
}

const cardOf = (block) => /^::page-cards\{path="([^"]*)"\}/m.exec(block)?.[1];
const addresses = (files) =>
  pagesOf(files).flatMap(({ url, anchors }) => [
    url,
    ...anchors.map((anchor) => `${url}#${anchor}`)
  ]);
/** A page without the ranks this case is about. */
const unranked = (path, text) => {
  if (!/^docs\/.*\.md$/.test(path)) return text;
  const end = text.indexOf('\n---\n');
  return (
    text
      .slice(0, end)
      .split('\n')
      .filter((line) => !isRank(line))
      .join('\n') + text.slice(end)
  );
};

function check(name, actual, expected) {
  const pass = JSON.stringify(actual) === JSON.stringify(expected);
  const shown = pass ? '' : JSON.stringify(actual).slice(0, 300);
  console.log(`${pass ? 'PASS' : 'FAIL'}\t${name}\t${shown}`);
}

const kinds = (files) =>
  [...files].map(([path, { kind }]) => `${path} ${kind}`).sort();
check('every file keeps its path', kinds(current), kinds(original));
check(
  'every page keeps its URL and heading anchors',
  addresses(current).sort(),
  addresses(original).sort()
);
check(
  'only ranks and the index change',
  [...current.keys()].filter(
    (path) =>
      path !== 'docs/index.md' &&
      original.has(path) &&
      unranked(path, textOf(current, path)) !==
        unranked(path, textOf(original, path))
  ),
  []
);

const sections = sectionsOf(current);
check(
  'the sections follow the requested order',
  sections.map(({ url }) => url),
  wanted
);
const inside = (list) =>
  Object.fromEntries(
    list
      .toSorted((a, b) => (a.url < b.url ? -1 : 1))
      .map(({ url, pages }) => [url, pages])
  );
check(
  'pages keep their order inside each section',
  inside(sections),
  inside(sectionsOf(original))
);

const [before, after] = [original, current].map(indexOf);
check(
  'the index cards follow the section order',
  after.blocks.map((block) => cardOf(block) ?? null),
  wanted
);
check(
  'the index keeps its introduction, card text and targets',
  [after.head, ...after.blocks.toSorted()],
  [before.head, ...before.blocks.toSorted()]
);
const known = new Set([
  ...addresses(current),
  ...sections.map(({ url }) => url)
]);
check(
  'every index target exists',
  [
    ...textOf(current, 'docs/index.md').matchAll(
      /\]\((\/[^)\s]*)|\{path="([^"]*)"/g
    )
  ]
    .map(([, link, card]) => link ?? card)
    .filter((target) => !known.has(target)),
  []
);
