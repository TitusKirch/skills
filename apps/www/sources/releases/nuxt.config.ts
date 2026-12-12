import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveLatestRefs } from '@kirchdev/duxt/sources-git';
import {
  compareVersionTags,
  resolveSources,
  versionTagName,
  type DuxtSource
} from '@kirchdev/duxt/sources-resolve';
import { defineNuxtConfig } from 'nuxt/config';
import { rewriteReleaseLinks } from './links';

const repo = 'TitusKirch/skills';
const source: DuxtSource = {
  repo,
  path: 'docs',
  generated: [
    {
      type: 'changelog',
      path: 'CHANGELOG.md',
      label: 'Releases',
      navigation: 'navigation'
    }
  ],
  releases: { select: 'line' },
  refs: [{ branch: 'main', status: 'upcoming' }]
};
const sourceOptions = { showRepo: false };

// The repository's earlier tags have no docs/ tree. Resolve the release policy
// on the build side so every reader of app.config sees the same filtered refs.
const [{ releases: _selection, refs, releaseAliases, ...resolved }] =
  resolveLatestRefs([source]);
const releaseSource = {
  ...resolved,
  refs: refs?.filter(
    (ref) =>
      typeof ref !== 'object' ||
      !('tag' in ref) ||
      compareVersionTags(ref.tag, 'v0.15.0') <= 0
  ),
  releaseAliases
};
const data = new URL('../../.data/', import.meta.url);
mkdirSync(data, { recursive: true });
writeFileSync(
  new URL('release-source.json', data),
  JSON.stringify({ sources: [releaseSource], sourceOptions })
);

const editions = resolveSources([releaseSource], sourceOptions);
const historicalEditions = new Map(
  editions
    .filter(
      ({ ref, refKind }) =>
        ref && refKind === 'tag' && compareVersionTags(ref, 'v0.25.0') > 0
    )
    .map((edition) => [edition.collection, edition])
);
const redirects = editions.flatMap(({ ref, version, prefix, isDefault }) => {
  const tags = ref ? (releaseAliases?.[ref] ?? []) : [];
  const aliases = tags.map(versionTagName);
  if (isDefault && version) aliases.push(version);
  return aliases.flatMap((alias) => [
    `/${alias} ${prefix || '/'} 301`,
    `/${alias}/* ${prefix}/:splat 301`
  ]);
});

export default defineNuxtConfig({
  hooks: {
    'content:file:beforeParse'({ collection, file, parserOptions }) {
      const edition = historicalEditions.get(collection.name);
      const { markdown } = parserOptions;
      if (!edition?.ref || !file.path?.endsWith('.md') || !markdown) return;
      const tag = edition.ref;
      const relativeFile = file.id.slice(
        `${edition.collection}${edition.prefix}/`.length
      );
      markdown.remarkPlugins = {
        ...markdown.remarkPlugins,
        'skills-release-links': {
          instance: () => (tree: Parameters<typeof rewriteReleaseLinks>[0]) =>
            rewriteReleaseLinks(tree, relativeFile, repo, tag)
        }
      };
    }
  },
  nitro: {
    prerender: {
      // The version switcher is the only link to some of these pages.
      routes: editions.map(({ prefix }) => prefix || '/'),
      // Nuxt prerenders the plain payload and preloads it with _b in HTML.
      ignore: [/\/_payload\.json\?_b=/]
    },
    hooks: {
      compiled(nitro) {
        if (!nitro.options.static) return;
        // Duxt's alias middleware only runs when a server handles the request.
        // Cloudflare Workers Static Assets reads its redirects from this file.
        writeFileSync(
          join(nitro.options.output.publicDir, '_redirects'),
          redirects.join('\n') + '\n'
        );
      }
    }
  }
});
