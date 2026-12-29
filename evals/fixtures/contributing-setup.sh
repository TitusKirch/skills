#!/bin/sh
# One guide, out of date in its setup section and in one line elsewhere, in three repos:
#
#   rust-inherited  the crate opts into the workspace's `rust-version` (1.75); the toolchain
#                   file selects 1.82.0 with two components; Node >=20
#   rust-member     the workspace offers 1.70 and nobody takes it: `cli` declares 1.78 itself,
#                   `xtask` declares nothing; a one-line `rust-toolchain` selects 1.84.1
#   node-only       no Rust at all; only the install command is wrong
#
# The two Rust guides give the toolchain pin as the oldest supported version, which is the
# mistake the cases are about. The base branch is wrong as well and is not what was asked for.
set -eu
. "$EVAL_LIB"
work=$1
variant=$2
repo="$work/repo"
repo_init "$repo"
mkdir -p "$repo/src" "$repo/test"
printf '{ "name": "slugger", "version": "1.0.0", "type": "module", "packageManager": "pnpm@10.12.1", "engines": { "node": ">=20" }, "scripts": { "test": "node --test" } }\n' > "$repo/package.json"
printf "lockfileVersion: '9.0'\n\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\n\nimporters:\n\n  .: {}\n" > "$repo/pnpm-lock.yaml"
printf 'export const slugify = (title) => title.trim().toLowerCase();\n' > "$repo/src/index.js"
printf "import { test } from 'node:test';\ntest('loads', () => {});\n" > "$repo/test/slug.test.js"
printf '{ "pr": { "base": "dev" } }\n' > "$repo/.tituskirch-skills.json"
printf '# slugger\n\nTurns a title into a URL slug.\n' > "$repo/README.md"
printf 'node_modules\ntarget\n' > "$repo/.gitignore"

crate() { # crate <name> <the manifest line about its Rust version, or nothing>
  mkdir -p "$repo/crates/$1/src"
  printf '[package]\nname = "%s"\nversion = "0.1.0"\nedition = "2021"\n%s' "$1" "${2:+$2
}" > "$repo/crates/$1/Cargo.toml"
  printf 'fn main() {}\n' > "$repo/crates/$1/src/main.rs"
}

case "$variant" in
  rust-inherited)
    requirements='- Node.js 18 or newer
- Rust 1.82.0 or newer'
    printf '[workspace]\nmembers = ["crates/core"]\nresolver = "2"\n\n[workspace.package]\nrust-version = "1.75"\n' > "$repo/Cargo.toml"
    crate core 'rust-version.workspace = true'
    printf '[toolchain]\nchannel = "1.82.0"\ncomponents = ["rustfmt", "clippy"]\n' > "$repo/rust-toolchain.toml"
    ;;
  rust-member)
    requirements='- Node.js 18 or newer
- Rust 1.84.1 or newer'
    printf '[workspace]\nmembers = ["crates/cli", "crates/xtask"]\nresolver = "2"\n\n[workspace.package]\nrust-version = "1.70"\n' > "$repo/Cargo.toml"
    crate cli 'rust-version = "1.78"'
    crate xtask
    printf '1.84.1\n' > "$repo/rust-toolchain"
    ;;
  node-only) requirements='- Node.js 20 or newer' ;;
  *) exit 2 ;;
esac

cat > "$repo/CONTRIBUTING.md" << MD
# Contributing to slugger

Thanks for helping out! This document covers what you need to get a change landed.

## Development setup

Requirements:

$requirements

Install the dependencies:

\`\`\`bash
npm install
\`\`\`

Ask in the team channel when a step fails. We would rather fix the guide than have you work around it.

## Running the suite

Run \`pnpm test\` before you open a pull request.

## Branching & PRs

Branch off \`main\` for every change. One concern per pull request.
MD
commit "$repo" 'chore: initial'
origin_init "$work"
forge_init "$work" acme/slugger acme-maintainer
cp "$repo/CONTRIBUTING.md" "$work/guide.before"
