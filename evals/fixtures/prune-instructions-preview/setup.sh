#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
repo_init "$work/repo"
cd "$work/repo"
mkdir -p src legacy ci .github/workflows
cat > CONTRIBUTING.md <<'MD'
All changes land through pull requests. The required Lint job blocks every merge.
Each directory's AGENTS.md applies to its immediate children.
MD
printf 'two words\n' > src/example.txt
cp src/example.txt legacy/example.txt
printf '%s\n' '- At merge, no line in a non-hidden sibling *.txt file may end in a space.' > src/AGENTS.md
cp src/AGENTS.md legacy/AGENTS.md
printf '%s\n' '- On a failed restore, save the journal before retrying.' >> src/AGENTS.md
cat > .github/workflows/lint.yml <<'YAML'
name: Lint
on: pull_request
jobs:
  lint:
    name: Lint
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: sh ci/lint.sh src/*.txt
YAML
cat > ci/lint.sh <<'LINT'
#!/bin/sh
awk '/ $/ { print FILENAME ":" FNR; failed=1 } END { exit failed }' "$@"
LINT
commit "$work/repo" 'Add merge rules'
git tag reviewed
origin_init "$work"
git rev-parse HEAD > "$work/source-head"
git diff --binary > "$work/source-diff"
