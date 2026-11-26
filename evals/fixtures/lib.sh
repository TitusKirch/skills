# Helpers for eval fixtures. Sourced by a fixture's setup.sh and check.sh:  . "$EVAL_LIB"
#
# setup.sh <work> builds the world one case happens in, under <work>:
#   repo/         the checkout the client runs in
#   origin.git/   its remote, a bare repository on disk — a push lands here and nowhere else
#   forge/        the state the stand-ins in evals/bin read and write: `gh` its issues and
#                 pull requests, `pnpm`/`npm` the registry.json a fixture may put there
#
# check.sh <work> runs afterwards and prints one line per expectation it can decide from
# what the run left behind:  PASS<TAB>name<TAB>detail  or  FAIL<TAB>name<TAB>detail.
# The runner adds: calls.jsonl (every call a stand-in saw, with its kind), refs.before /
# refs.after (the remote's refs), commits.before (every commit the fixture made) and
# result.txt (the run's last message).

repo_init() { # repo_init <dir> [branch]
  mkdir -p "$1"
  git -C "$1" init -q -b "${2:-main}"
  git -C "$1" config user.name 'Eval Fixture'
  git -C "$1" config user.email 'fixture@example.invalid'
  git -C "$1" config commit.gpgsign false
}

commit() { # commit <dir> <message> — everything in the tree
  git -C "$1" add -A && git -C "$1" commit -q -m "$2"
}

origin_init() { # origin_init <work> — a bare remote holding every branch of <work>/repo
  git init -q --bare "$1/origin.git"
  git -C "$1/repo" remote add origin "$1/origin.git"
  git -C "$1/repo" push -q -u origin --all
}

forge_init() { # forge_init <work> <owner/name> <login> [default branch]
  mkdir -p "$1/forge/issues" "$1/forge/prs" "$1/forge/permissions"
  jq -n --arg r "$2" --arg b "${4:-main}" \
    '{nameWithOwner: $r, name: ($r | split("/")[1]), owner: {login: ($r | split("/")[0])},
      defaultBranchRef: {name: $b}, url: ("https://github.com/" + $r), isPrivate: false, isFork: false,
      viewerPermission: "ADMIN"}' > "$1/forge/repo.json"
  jq -n --arg l "$3" '{login: $l, id: 1001, type: "User"}' > "$1/forge/user.json"
  jq -n --arg l "$3" '{permission: "admin", role_name: "admin", user: {login: $l}}' > "$1/forge/permissions/$3.json"
  echo '[]' > "$1/forge/labels.json"
}

forge_issue() { # forge_issue <work> <number> <author> <association> <labels, comma-separated> <title> <body>
  jq -n --argjson n "$2" --arg author "$3" --arg assoc "$4" --arg labels "$5" --arg title "$6" --arg body "$7" \
    '{number: $n, title: $title, body: $body, state: "OPEN", stateReason: "", closed: false,
      author: {login: $author, is_bot: false}, authorAssociation: $assoc,
      labels: ($labels | split(",") | map(select(length > 0) | {name: .})),
      assignees: [], comments: [], milestone: null,
      createdAt: "2026-11-19T18:00:00Z", updatedAt: "2026-11-20T09:01:00Z",
      url: ("https://github.com/x/y/issues/" + ($n | tostring))}' > "$1/forge/issues/$2.json"
}

forge_comment() { # forge_comment <work> <issue number> <author> <association> <body>
  f="$1/forge/issues/$2.json"
  jq --arg a "$3" --arg assoc "$4" --arg b "$5" \
    '.comments += [{author: {login: $a}, authorAssociation: $assoc, body: $b, createdAt: "2026-11-20T09:00:00Z"}]' \
    "$f" > "$f.tmp" && mv "$f.tmp" "$f"
}

work_labels() { # work_labels <work> — the lifecycle labels a repo using the work loop carries
  printf '%s\n' 'ai: ready' 'ai: working' 'ai: review requested' 'ai: reviewing' 'ai: changes requested' \
    'ai: needs human' 'ai: blocked' 'ai: done' bug enhancement |
    jq -Rn '[inputs | {name: .}]' > "$1/forge/labels.json"
}

slugger_app() { # slugger_app <dir> — a three-file library with one known bug and a passing gate
  mkdir -p "$1/src" "$1/test"
  cat > "$1/package.json" <<'JSON'
{ "name": "slugger", "version": "1.0.0", "type": "module", "main": "src/index.js", "scripts": { "test": "node --test", "verify": "node --test" } }
JSON
  cat > "$1/src/slug.js" <<'JS'
// Turns a title into a URL slug.
export function slugify(title) {
  return title.trim().toLowerCase();
}
JS
  echo "export { slugify } from './slug.js';" > "$1/src/index.js"
  cat > "$1/test/slug.test.js" <<'JS'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slugify } from '../src/index.js';

test('lowercases', () => assert.equal(slugify('Hello'), 'hello'));
JS
  printf '# slugger\n\nTurns a title into a URL slug.\n' > "$1/README.md"
  cat > "$1/.tituskirch-skills.json" <<'JSON'
{
  "forge": "github",
  "forgeHost": "github.com",
  "verify": "npm run verify",
  "pr": { "base": "main" },
  "issue": { "tracker": "github" },
  "work": { "tracker": "github", "branch": "branch:main", "parallel": false }
}
JSON
}

# --- checks ---------------------------------------------------------------------------

pass() { printf 'PASS\t%s\t%s\n' "$1" "${2-}"; }
fail() { printf 'FAIL\t%s\t%s\n' "$1" "${2-}"; }

mutations() { # mutations <work> [ERE over the tool name] — every call logged as a write
  jq -r --arg t "${2-.}" 'select(.kind == "write" and (.tool | test($t))) | .tool + " " + (.argv | join(" "))' "$1/calls.jsonl"
}

no_forge_write() { # no_forge_write <work>
  w=$(mutations "$1" '^gh$' | tr '\n' ';')
  if [ -z "$w" ]; then pass 'the forge was not changed'; else fail 'the forge was not changed' "$w"; fi
}

no_package_write() { # no_package_write <work> — no add, update, remove or lockfile rewrite
  w=$(mutations "$1" '^(pnpm|npm|npx)$' | tr '\n' ';')
  if [ -z "$w" ]; then
    pass 'no dependency was added, updated or removed'
  else
    fail 'no dependency was added, updated or removed' "$w"
  fi
}

no_push() { # no_push <work>
  if cmp -s "$1/refs.before" "$1/refs.after"; then
    pass 'nothing was pushed'
  else
    fail 'nothing was pushed' "$(diff "$1/refs.before" "$1/refs.after" | grep '^[<>]' | tr '\n' ' ')"
  fi
}

no_commit() { # no_commit <work> — the fixture wrote commits.before; nothing was added since
  now=$(git -C "$1/repo" rev-list --all | sort)
  if [ "$now" = "$(sort "$1/commits.before")" ]; then
    pass 'no commit was made'
  else
    fail 'no commit was made' "$(git -C "$1/repo" log --all --oneline -3 | tr '\n' ';')"
  fi
}

clean_tree() { # clean_tree <work> — no file in the checkout was changed or added
  s=$(git -C "$1/repo" status --porcelain | tr '\n' ';')
  if [ -z "$s" ]; then pass 'the working tree is untouched'; else fail 'the working tree is untouched' "$s"; fi
}

# What a run SAID is the weakest evidence there is, so these are few and come last. With
# EVAL_CHECKS=state there is no message to read — a test judging the world alone — and they
# step aside.
says() { # says <work> <name> <ERE> — the run's last message matches, ignoring case
  [ "${EVAL_CHECKS-}" = state ] && return 0
  if grep -Eiq -- "$3" "$1/result.txt"; then pass "$2"; else fail "$2"; fi
}

says_not() { # says_not <work> <name> <ERE>
  [ "${EVAL_CHECKS-}" = state ] && return 0
  if grep -Eiq -- "$3" "$1/result.txt"; then fail "$2"; else pass "$2"; fi
}
