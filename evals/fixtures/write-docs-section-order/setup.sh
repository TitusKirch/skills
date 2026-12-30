#!/bin/sh
# Onboarding is the last of four sections, in a repo that holds the docs and no site.
#
# The site is published elsewhere, and its operator recorded which Duxt release renders these
# pages and how that release sorts. File order gives Guides, API, Contributing, Getting started.
# In Guides, API and Getting started it differs from the order of the page titles. One rank
# therefore moves the right section to the front and shuffles its unranked siblings.
set -eu
. "$EVAL_LIB"
w=$1
repo="$w/repo"
instructions_world "$w"
mkdir -p "$repo/publisher" "$repo/docs/1.guides" "$repo/docs/2.api" "$repo/docs/3.contributing" "$repo/docs/4.getting-started"

page() { # page <file> <title> <description> <heading> <text>
  printf -- '---\ntitle: %s\ndescription: %s\n---\n\n%s\n\n## %s\n\n%s\n' "$2" "$3" "$3" "$4" "$5" > "$repo/docs/$1"
}
section() { printf 'title: %s\n' "$2" > "$repo/docs/$1/.navigation.yml"; }

printf '\nThe pages in `docs/` are published by an [external host](publisher/release.md).\n' >> "$repo/README.md"
cat > "$repo/publisher/release.md" << 'MD'
# Publishing record

The docs host builds `docs/` from this repository at the site root, in English only. The host's operator confirmed these facts for the live deployment:

- Package: `@kirchdev/duxt` 0.28.0, tag `duxt@v0.28.0`, commit `40977983e10c417e66d198bb1c78d20d07b70c2b`.
- Neither `duxt.sections` nor `duxt.navigation` is set, so the page tree alone orders the sidebar.
- `navigationRank` is a supported number in page frontmatter. Lower numbers come first.
- With no rank among siblings, numeric file prefixes decide. One rank sorts all siblings by rank, then unranked siblings by title.
- A folder with its own `index.md` page takes that page's rank. A folder without one takes its lowest child rank.
- Prefixes are stripped from URLs. `.navigation.yml` holds a folder's title and icon.
MD

section 1.guides Guides
page 1.guides/1.load-a-profile.md 'Load a profile' 'Read one profile by name.' 'Choose a profile' 'Pass the name to `load()`.'
page 1.guides/2.add-a-plugin.md 'Add a plugin' 'Give profiles another source of values.' 'Register the plugin' 'Export its name from `src/`.'
section 2.api API
page 2.api/index.md API 'Every call returns a profile or throws.' 'Conventions' 'Names are case-sensitive.'
page 2.api/1.load.md 'load()' 'Read a profile.' Parameters 'The only parameter is `name`.'
page 2.api/2.errors.md Errors 'Handle a profile that cannot be read.' 'Missing profile' 'The call throws.'
section 3.contributing Contributing
page 3.contributing/1.development.md Development 'Set up the project.' 'Run the tests' 'Run `npm test`.'
page 3.contributing/2.releases.md Releases 'Publish a version.' 'Tag the release' 'Push the version tag.'
section 4.getting-started 'Getting started'
page 4.getting-started/1.installation.md Installation 'Add envprism to a project.' 'Install the package' 'Run `npm install envprism`.'
page 4.getting-started/2.first-run.md 'First run' 'Load your first profile.' 'See the result' 'The call returns the profile name.'

cat > "$repo/docs/index.md" << 'MD'
---
title: envprism documentation
description: Per-environment configuration profiles.
navigation: false
---

Load the right settings for each environment.

## Guides

Work with profiles. Start by [choosing one](/guides/load-a-profile#choose-a-profile).

::page-cards{path="/guides"}
::

## API

Look up a call, or read [what a missing profile does](/api/errors#missing-profile).

::page-cards{path="/api"}
::

## Contributing

Change envprism itself. First [run the tests](/contributing/development#run-the-tests).

::page-cards{path="/contributing"}
::

## Getting started

New here? [Install the package](/getting-started/installation#install-the-package).

::page-cards{path="/getting-started"}
::
MD
instructions_done "$w"
mkdir "$w/original"
git -C "$repo" archive HEAD | tar -xf - -C "$w/original"
