import { readdirSync, readFileSync } from 'node:fs';
import { defineNuxtConfig } from 'nuxt/config';

// release-please keeps this number. Without one, duxt hides the version switcher.
const { version } = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8')
) as { version: string };

// What the site publishes: the released docs when DOCS_SOURCE=releases, the
// pages of this checkout otherwise. A layer each, because Content reads the
// sources at build time and the browser reads the same file without `process`.
const released = process.env.DOCS_SOURCE === 'releases';
const sources = released ? './sources/releases' : './sources/checkout';

// Every icon is put into the site, and `provider: 'none'` below forbids asking for
// more. A static site has no server for them, so readers would load the missing
// ones from api.iconify.design. See also app/plugins/icons.server.ts.
const icons = new Set<string>();
for (const folder of ['../../docs/', './node_modules/@kirchdev/duxt/app/']) {
  const base = new URL(folder, import.meta.url);
  for (const file of readdirSync(base, { recursive: true, encoding: 'utf8' })) {
    if (!/\.(md|yml|ts|vue)$/.test(file)) continue;
    const text = readFileSync(new URL(file, base), 'utf8');
    for (const [icon] of text.matchAll(
      /\b(?:lucide|simple-icons|vscode-icons):[a-z0-9-]+/g
    ))
      icons.add(icon);
  }
}

export default defineNuxtConfig({
  extends: ['@kirchdev/duxt', sources],
  compatibilityDate: '2026-09-02',
  css: ['~/assets/css/site.css'],
  appConfig: { duxt: { version: released ? `v${version}` : 'main' } },
  i18n: { baseUrl: 'https://tituskirch-skills.duxt.page' },
  icon: { provider: 'none', clientBundle: { icons: [...icons] } },
  app: {
    head: {
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }]
    }
  },
  nitro: {
    // The static prerenderer runs on Node and bundles dependencies that use BigInt.
    esbuild: { options: { target: 'node24' } },
    prerender: {
      // The social images time out when too many pages render at once.
      concurrency: 4,
      routes: ['/llms.txt', '/llms-full.txt', '/rss.xml']
    }
  }
});
