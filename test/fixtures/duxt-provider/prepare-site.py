#!/usr/bin/env python3
"""Materialize the pinned Duxt examples in a disposable Nuxt project."""

import re
import sys
from pathlib import Path

skill, project = map(Path, sys.argv[1:])


def write(path: str, text: str) -> None:
    destination = project / path
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(text, encoding="utf-8")


for name in ("new-page", "translated-move", "landing-edit"):
    example = (skill / "examples" / f"{name}.md").read_text(encoding="utf-8")
    for path, body in re.findall(r"```mdc? \[(docs/[^\]]+)\]\n(.*?)```", example, re.S):
        if path.endswith("/3.troubleshooting.md"):
            body = (
                "---\ntitle: Troubleshooting\n"
                "description: Find the setup requirements.\n---\n\n" + body
            )
        write(path, body)

write("docs/1.guides/.navigation.yml", "title: Guides\nicon: lucide:book-open\n")
write(
    "docs/1.guides/1.install.md",
    "---\ntitle: Installation\ndescription: Install Harbour.\nnavigationRank: 10\n"
    "---\n\nInstall the service.\n",
)
write(
    "docs/de-DE/1.guides/1.install.md",
    "---\ntitle: Installation\ndescription: Installation des Diensts.\nnavigationRank: 10\n"
    "---\n\nInstallieren Sie den Dienst.\n",
)
write(
    "docs/1.guides/0.arrival.md",
    "---\ntitle: Arrival\ndescription: Plan your arrival.\n"
    "---\n\nArrive at the harbour.\n",
)
write(
    "nuxt.config.ts",
    """export default defineNuxtConfig({
  extends: ['@kirchdev/duxt'],
  site: { url: 'https://docs.example.com' },
  icon: { provider: 'none' },
  vite: { ssr: { noExternal: ['unctx'] } },
  nitro: { prerender: { routes: [], crawlLinks: false } }
})
""",
)
write(
    "app/app.config.ts",
    """export default defineAppConfig({
  duxt: {
    title: 'Harbour fixture',
    locales: ['en-GB', 'de-DE'],
    sources: [{ path: 'docs', locales: ['en-GB', 'de-DE'], history: false }],
    navigation: [{ label: 'Fixture guide', to: '/guides/install' }],
    landing: { hero: { headline: 'Configured fallback' } }
  }
})
""",
)
