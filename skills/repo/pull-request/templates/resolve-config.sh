#!/bin/sh
# skill-capability: resolve-config 1 2
# Resolve the TitusKirch skills config: up to three layers deep-merged in order —
# the user's global file, the committed .tituskirch-skills and the clone's
# uncommitted .tituskirch-skills.local — with the selected profile overlaid
# last, and the profiles and defaultProfile keys removed.
#
# Every skill that reads the config ships a byte-identical copy of this file, so
# they all resolve it the same way. Do not edit a copy: it is overwritten wholesale
# whenever the skills are regenerated. Change it in the skills repo instead.
#
# Usage: sh resolve-config.sh [--explain | --with-provenance | --document | --attended | --get KEY [--default VALUE]]
#                             [--repo DIR] [--revision REV | [--format json|yaml|yml] CONFIG]
#
# Without a mode it prints the resolved config, or nothing where no config file exists.
#
# --get KEY prints one key of it, named by its dotted path: a string as it is, an array one
# entry per line, anything else as JSON. `false` is a value. An absent or null key prints
# VALUE, and nothing without one; so does every key where no config file exists.
#
# --attended prints `false` where the config says `attended: false`, else `true`.
#
# --repo DIR names the checkout whose repo-local file and git context apply when the
# config is read from a revision or a snapshot.
# --revision REV reads the repository layer at that commit. If absent, only
# layered resolution can return settings.
# --format names a snapshot's source format when its path does not carry the extension.
# --document reads only the source mapping for editing, without resolving settings.
# --comment-lines reads the line numbers of YAML comments in a document snapshot.
# --replace-layer LAYER with --format and a snapshot previews one substituted layer.
#
# The layers accept one of .json, .yaml and .yml at each stem:
#   global  $XDG_CONFIG_HOME/tituskirch-skills/config, else
#           $HOME/.config/tituskirch-skills/config — personal, every repo
#   repo    the committed config at the repo root, or the path given
#   local   .tituskirch-skills.local at the main worktree's root, so every
#           linked worktree of a clone reads the same one; never tracked by git
# Global project settings default both repo base and profile values. The local
# file accepts $schema, x-privateLayer and x-repoLocalLayer keys only.
# A designated key, and $schema, is a leaf:
# nothing under it is accepted, except under agents, which is designated with the
# entries of its skills and roles. The last file supplies each entry whole, its profile
# over its base. An explicit skill entry, including false, wins over its role.
# A private value is dropped
# where the committed config, under the selected profile, holds a non-object above it, so
# a committed `work: false` stays off.
#
# Profiles are defined in any layer and merge by name in layer order. The name
# comes from TITUSKIRCH_SKILLS_PROFILE, else "ci" when CI holds a truthy value,
# else the repo-local defaultProfile, else the global one. An unset name, or a
# detected "ci" or a private default the layers do not define, yields the base
# config. A name set explicitly but not defined is an error: a launcher still
# naming a renamed profile must stop, not run on the base config.
#
# --explain prints, instead of the config, which profile was selected, what selected
# it (env, ci, local or global) and, per leaf key of the result, the layer and
# profile that set it, plus sourcePath for inherited workers — never a value.
# --with-provenance adds the resolved config. --committed-only excludes private
# values without changing profile selection. --grant-evidence includes the
# profiled repo and global values from the same resolution for the grant check.
# --task-limits reads the strictest explicit batch ceilings across applicable layers.
#
# Exit codes — each non-zero one prints nothing on stdout and says on stderr what it means:
#   0  resolved, or there is no config file and no profile named explicitly
#   1  could not read a requested Git revision
#   2  a usage error
#  10  a config file exists and jq, which reads it, is not installed
#  11  TITUSKIRCH_SKILLS_PROFILE names a profile no config file defines
#  12  conflicting config files or an unreadable or unsupported document;
#      or a repo-local verifyRefs does not match the schema
#  13  a private layer sets a forbidden or removed key, or the repo-local
#      file is tracked by git
#  14  the committed config sets a renamed work.labels key, or keys an agents or
#      maintainRepo.schedule entry by a renamed skill, in its base or in any
#      profile; or a private layer keys an agents entry so; the message names
#      the replacement or migration. Removed release endpoints and unsupported or
#      conflicting integration settings also exit 14.
#  15  installed resolver capability is missing or incompatible
#  16  forge destination unavailable, conflicting or changed
#
# 10 rather than a low number because a shell reports its own failures there:
# `sh missing-file.sh` exits 2, so a mistyped path would otherwise be
# indistinguishable from a missing jq.
#
# The merge is jq's `*`: objects merge recursively at any depth, arrays and
# scalars are replaced rather than concatenated, and an explicit null sets null
# rather than deleting a key.
set -e

# The keys the schema marks "x-privateLayer": test/resolve-config.test.ts holds the two equal.
PRIVATE_KEYS='[["agents"],["attended"],["defaultProfile"],["launcher"],["work","concurrency"]]'
# Generated from worker-role frontmatter and the schema by pnpm skills:sync.
AGENT_ROLES='["implement","review","refine","routine","reasoning","dependencies","design"]'
AGENT_SKILL_ROLES='{"merge-deps":"dependencies","sync-manifest-links":"routine","update-deps":"dependencies","implement-issue":"implement","refine-issue":"refine","review-issue":"review","compact-readme":"routine","design-brand":"design","write-agent-instructions":"reasoning","write-contributing":"routine","write-docs":"reasoning","tituskirch-skills-setup":"routine"}'
# The keys the schema marks "x-repoLocalLayer", permitted only in the local file.
LOCAL_KEYS='[["verifyRefs"],["taskAllowance"],["work","cap"],["triageInbox","cap"]]'
# The work.labels keys renamed with the lifecycle labels, old name to new.
RENAMED_LABEL_KEYS='{"ready":"approved","working":"implementing","reviewRequested":"awaitingReview","needsHuman":"escalated","done":"accepted"}'
# The skills renamed with no release accepting both names, old name to new.
RENAMED_SKILLS='{"work-implement":"implement-issue","work-implement-queue":"implement-issue-queue","work-review":"review-issue","work-review-queue":"review-issue-queue","vhs-demo":"record-demo","tituskirch-skills-config":"tituskirch-skills-setup","configure-tituskirch-skills":"tituskirch-skills-setup"}'
INTEGRATIONS='[
  {"scope":[], "old":"grillWith", "new":"grilling", "skill":"grilling"},
  {"scope":["work"], "old":"diagnoseWith", "new":"diagnosingBugs", "skill":"diagnosing-bugs"},
  {"scope":["work"], "old":"resolveConflictsWith", "new":"resolveConflicts", "skill":"resolving-merge-conflicts"}
]'
LOCAL_STEM=.tituskirch-skills.local
REPO_STEM=.tituskirch-skills

usage() {
  echo "resolve-config: $1" >&2
  echo "usage: sh resolve-config.sh [--explain | --with-provenance | --document | --attended | --get KEY [--default VALUE]] [--repo DIR] [--revision REV | --format json|yaml|yml] [CONFIG]" >&2
  echo "       sh resolve-config.sh --forge [--remote NAME] [--target HOST/REPO|URL|REMOTE] [--role fetch|push] [--provider github|gitlab] [--single-url] [--no-remote] [--expect JSON]" >&2
  exit 2
}

# The last line of every refusal: the code, its meaning and what the reader does next.
stop() {
  echo "resolve-config: exit $1 — $2 Stop and report this; never continue on defaults." >&2
  exit "$1"
}

case $0 in
  */*) resolver_dir=${0%/*} ;;
  *) resolver_dir=. ;;
esac
case ${resolver_dir##*/} in
  templates)
    if [ ! -r "$resolver_dir/check-dependencies.sh" ]; then
      stop 15 "the installed resolve-config capability is incomplete. Restore the standalone skill."
    fi
    sh "$resolver_dir/check-dependencies.sh" "$resolver_dir/.." --core-only ||
      stop 15 "the installed resolve-config capability could not be validated."
    ;;
esac

mode=config key= default= defaulted= repo= format= revision= replacement= committed_only=false
remote= target= role= provider= single_url=false no_remote=false expect= implicit_write=false
new_line='
'
only() {
  [ "$mode" = config ] || usage "--$1 and --$mode are two questions; ask one per call"
  mode=$1
}
while :; do
  case ${1:-} in
  --explain | --with-provenance | --grant-evidence | --task-limits | --document | --comment-lines | --attended | --forge | --forge-legacy)
    only "${1#--}"
    shift
    ;;
  --remote | --target | --role | --provider | --expect)
    [ -n "${2:-}" ] || usage "$1 needs a value"
    case $1 in
      --remote) remote=$2 ;; --target) target=$2 ;; --role) role=$2 ;;
      --provider) provider=$2 ;; --expect) expect=$2 ;;
    esac
    shift 2 ;;
  --single-url) single_url=true; shift ;;
  --no-remote) no_remote=true; shift ;;
  --implicit-write) implicit_write=true; shift ;;
  --committed-only) committed_only=true; shift ;;
  --get)
    only get
    [ -n "${2:-}" ] || usage "--get needs a key, such as work.branch"
    key=$2
    shift 2
    ;;
  --default)
    [ $# -ge 2 ] || usage "--default needs a value"
    default=$2 defaulted=1
    shift 2
    ;;
  --repo)
    [ -n "${2:-}" ] || usage "--repo needs a directory"
    repo=$2
    shift 2
    ;;
  --revision)
    [ -n "${2:-}" ] || usage "--revision needs a Git revision"
    revision=$2
    shift 2
    ;;
  --replace-layer)
    case ${2:-} in global|repo|local) replacement=$2 ;; *) usage "--replace-layer needs global, repo or local" ;; esac
    shift 2
    ;;
  --format)
    case ${2:-} in json|yaml|yml) format=$2 ;; *) usage "--format needs json, yaml or yml" ;; esac
    shift 2
    ;;
  -*) usage "unknown option $1" ;;
  *) break ;;
  esac
done
[ -z "$defaulted" ] || [ "$mode" = get ] || usage "--default goes with --get"
[ -z "$revision" ] || [ -z "${1:-}" ] || usage "--revision and an explicit path are alternatives"
[ "$mode" != attended ] || default=true
if [ "$mode" = forge ]; then
  role=${role:-fetch}
  case $role in fetch|push) ;; *) usage "unknown forge role" ;; esac
  case $provider in ''|github|gitlab) ;; *) usage "unsupported forge provider" ;; esac
  if [ "$no_remote" = true ]; then
    [ -z "$remote" ] && [ -n "$target" ] && [ "$role" = fetch ] ||
      usage "--no-remote requires an explicit repository target and no Git remote or push"
  fi
elif [ -n "$remote$target$role$provider$expect" ] || [ "$single_url:$no_remote:$implicit_write" != false:false:false ]; then
  usage "forge options require --forge"
fi

[ -z "$format" ] || [ -n "${1:-}" ] || usage "--format goes with an explicit config path"

# Conversion previews supply the selected layer as a snapshot while other layers
# still use normal discovery. A snapshot never stands in for a tracked local file.
document_mode() { [ "$mode" = document ] || [ "$mode" = comment-lines ]; }
snapshot=${1:-}
if [ -n "$replacement" ]; then
  [ -z "$revision" ] && ! document_mode && [ -n "$format" ] && [ -f "$snapshot" ] || usage "--replace-layer needs a snapshot and --format"
  shift
fi

unreadable() {
  stop 12 "a config file exists and cannot be read; a broken config is not an absent one."
}

revision_error() {
  echo "resolve-config: $1" >&2
  stop 1 "the repository revision could not be read."
}

# Retained receipts distinguish a missing layer from a scan across a switch.
conversion_stamp() (
  root=$(CDPATH= cd -- "${2%/*}" 2>/dev/null && pwd -P) || return 0
  case $1 in
    global) storage=${root%/*}/.tituskirch-skills-conversion ;;
    *)
      common=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return 0
      storage=$common/tituskirch-skills/config-conversion ;;
  esac
  [ -d "$storage" ] || return 0
  unset GIT_DIR GIT_WORK_TREE GIT_COMMON_DIR GIT_DEFAULT_HASH
  key=$(printf '%s\n' "$root/${2##*/}" | git -C / hash-object --stdin) || return 1
  space=$storage/$key
  if [ -f "$space/pending" ]; then printf 'pending\n'; fi
  for receipt in "$space"/original.*/completed; do
    if [ -f "$receipt" ]; then printf '%s\n' "$receipt"; fi
  done
)

# Discover one source independently for each layer, before reading any values.
discover() {
  layer=$1 stem=$2
  [ -n "$stem" ] || return 0
  before=$(conversion_stamp "$layer" "$stem")
  set --
  for ext in json yaml yml; do
    [ ! -f "$stem.$ext" ] || set -- "$@" "$stem.$ext"
  done
  case $# in
    0) after=$(conversion_stamp "$layer" "$stem")
       if [ "$before" != "$after" ] || [ "${after%%"$new_line"*}" = pending ]; then
         echo "resolve-config: $layer config at $stem is being switched; inspect its conversion status" >&2
         unreadable
       fi ;;
    1) printf '%s\n' "$1" ;;
    *) printf 'resolve-config: conflicting %s config files:\n' "$layer" >&2
       printf '  %s\n' "$@" >&2
       unreadable ;;
  esac
}

# Discover and read the repo layer in the same Git tree.
if [ -n "$revision" ]; then
  dir=$repo
  if [ -z "$dir" ]; then dir=$(git rev-parse --show-toplevel 2>/dev/null) || dir=; fi
  commit=$(git -C "${dir:-.}" rev-parse -q --verify --end-of-options "$revision^{commit}") ||
    revision_error "cannot resolve repo config revision $revision"
  paths=$(git -C "${dir:-.}" ls-tree --full-tree --name-only "$commit" -- \
    "$REPO_STEM.json" "$REPO_STEM.yaml" "$REPO_STEM.yml") ||
    revision_error "cannot list repo config files at $revision"
  # Only the three fixed filenames can appear.
  set -- $paths
  case $# in
    0) case $mode:$committed_only in
         document:* | *:true) exit 0 ;;
       esac ;;
    1) config=$revision:$1
       blob=$commit:$1 ;;
    *) printf 'resolve-config: conflicting repo config files at %s:\n' "$revision" >&2
       printf '  %s\n' "$@" >&2
       unreadable ;;
  esac
elif [ -n "${1:-}" ]; then
  config="$1"
  dir=${repo:-$(dirname "$config")}
  case ${config##*/} in
    "$REPO_STEM".json|"$REPO_STEM".yaml|"$REPO_STEM".yml)
      discover repo "${config%.*}" >/dev/null ;;
  esac
  [ -f "$config" ] || config=
else
  dir=$repo
  if [ -z "$dir" ]; then dir=$(git rev-parse --show-toplevel 2>/dev/null) || dir=; fi
  if [ "$replacement" = repo ]; then config=$snapshot
  else config=$(discover repo "${dir:+$dir/$REPO_STEM}"); fi
fi

# Linked trees share the main tree's local file. Bare repos have none.
# Outside Git, it sits beside the config.
localfile=
if [ "$replacement" = local ]; then
  localfile=$snapshot
elif ! document_mode && [ -n "$dir" ]; then
  if list=$(git -C "$dir" worktree list --porcelain 2>/dev/null); then
    main=$(printf '%s\n' "$list" | sed -n '1s/^worktree //p')
    if [ -n "$main" ] && [ "$(printf '%s\n' "$list" | sed -n '2p')" != bare ]; then
      localfile=$(discover local "$main/$LOCAL_STEM")
    fi
  else
    localfile=$(discover local "$dir/$LOCAL_STEM")
  fi
fi

if [ "$replacement" = global ]; then
  global=$snapshot
elif document_mode; then
  global=
elif [ -n "${XDG_CONFIG_HOME:-}" ]; then
  global=$(discover global "$XDG_CONFIG_HOME/tituskirch-skills/config")
elif [ -n "${HOME:-}" ]; then
  global=$(discover global "$HOME/.config/tituskirch-skills/config")
else
  global=
fi

no_profile() {
  echo "resolve-config: TITUSKIRCH_SKILLS_PROFILE names no profile '$TITUSKIRCH_SKILLS_PROFILE'" >&2
  stop 11 "the profile this run was started with does not exist, so its settings are unknown."
}

if [ -z "$global$config$localfile" ] && [ "$mode" != forge ] && [ "$mode" != forge-legacy ]; then
  [ "$mode" != document ] || exit 0
  [ -z "${TITUSKIRCH_SKILLS_PROFILE:-}" ] || no_profile
  if [ "$mode" = task-limits ]; then
    printf '%s\n' '{"taskAllowance":null,"work":null,"triageInbox":null,"mergeDeps":null,"disabled":[]}'
    exit 0
  fi
  [ -z "$default" ] || printf '%s\n' "$default"
  exit 0
fi
if ! command -v jq >/dev/null 2>&1; then
  cat >&2 <<'EOF'
resolve-config: jq is not installed. Install it, then run this again:
  Windows: winget install jqlang.jq
  macOS:   brew install jq
  Linux:   sudo apt-get install jq, or the same package through dnf, pacman, zypper or apk
EOF
  stop 10 "this repo or user has a skills config, and reading it takes jq."
fi

# A native Windows jq ends its lines in CRLF, and the CR stays in every value read below. `-b`
# turns that off; a jq without that option is called as it is.
[ "$(jq -rn '"x"')" = x ] || [ "$(jq -brn '"x"' 2>/dev/null)" != x ] || jq() { command jq -b "$@"; }

# Parse only the supported YAML styles. Expected syntax errors carry locations and
# fixed messages; jq's own errors can include the private input and are suppressed.
read_yaml() {
  comments=false
  [ "$mode" != comment-lines ] || comments=true
  if [ "$comments" = true ]; then diagnostics=1; else diagnostics=3; fi
  result=$(jq -Rsc --argjson comments "$comments" '
    def mark($at; $tail):
      if $comments and ($tail | test("(^|[ \t])#")) then
        . as $value | $at.line | debug | $value
      else . end;
    def fail($line; $column; $reason):
      error({line: $line, column: $column, reason: $reason});
    def bad($at; $reason): fail($at.line; $at.indent + 1; $reason);
    def space: sub("^[ \t]+"; "");
    def uncomment: sub("(^|[ \t]+)#.*$"; "") | sub("[ \t]+$"; "");
    def single: "\u0027(?:[^\u0027]|\u0027\u0027)*\u0027";
    def double: "\"(?:[^\"\\\\]|\\\\.)*\"";
    def quoted: double + "|" + single;
    def ended: test("^(?:[ \t]+#.*)?[ \t]*$");

    def hex: ascii_downcase | explode | reduce .[] as $c (0;
      . * 16 + (if $c <= 57 then $c - 48 else $c - 87 end));
    def unescape($at):
      if test("^\\\\(?:x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8})$") then
        (.[2:] | hex) as $cp
        | if $cp <= 1114111 and ($cp < 55296 or $cp > 57343) then [$cp] | implode
          else bad($at; "invalid Unicode escape") end
      else
        ({
          "0":"\u0000", "a":"\u0007", "b":"\b", "t":"\t", "\t":"\t", "n":"\n",
          "v":"\u000b", "f":"\f", "r":"\r", "e":"\u001b", " ":" ", "\"":"\"",
          "/":"/", "\\":"\\", "N":"\u0085", "_":"\u00a0", "L":"\u2028", "P":"\u2029"
        }[.[1:]] // bad($at; "unsupported double-quoted escape"))
      end;
    def decode($at):
      if startswith("\u0027") then .[1:-1] | gsub("\u0027\u0027"; "\u0027")
      else .[1:-1]
        | [scan("[^\\\\]+|\\\\(?:x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|.)")
          | if startswith("\\") then unescape($at) else . end] | join("")
      end;

    def plain($at):
      if . == "" then bad($at; "implicit empty value")
      elif startswith("&") then bad($at; "anchor")
      elif startswith("*") then bad($at; "alias")
      elif startswith("!") then bad($at; "tag")
      elif test("^[|>]") then bad($at; "block scalar")
      elif startswith("%") then bad($at; "directive")
      elif test("^(?:[?:-](?:[ \t]|$)|[,@\u0060\\[\\]{}])|:(?:[ \t]|$)") then
        bad($at; "unsupported plain scalar")
      elif . == "true" then true
      elif . == "false" then false
      elif . == "null" then null
      elif test("^-?(?:0|[1-9][0-9]*)(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$") then
        tonumber | if isfinite then . else bad($at; "non-finite number") end
      elif test("^[+-]?\\.(?:inf|nan)$"; "i") then bad($at; "non-finite number")
      elif test("^(?:y|yes|n|no|on|off|true|false|null|~|=|<<)$"; "i")
        or test("^[+-]?(?:0x[0-9a-f_]*[0-9a-f][0-9a-f_]*|0o[0-7]+|0b[01_]*[01][01_]*|[0-9][0-9_]*(?::[0-5]?[0-9])+(?:\\.[0-9_]*)?|(?:[0-9][0-9_]*(?:\\.[0-9_]*)?|\\.[0-9][0-9_]*)(?:e[+-]?[0-9]+)?)$"; "i")
        or test("^[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}(?:$|[Tt \t])")
        then bad($at; "ambiguous plain scalar; quote it or use canonical spelling")
      else .
      end;

    def atom($at):
      if test("^[\"\u0027]") then
        (capture("^(?<value>" + quoted + ")(?<rest>.*)$") // null) as $part
        | if $part == null then bad($at; "unterminated or multi-line quoted scalar")
          elif ($part.rest | ended | not) then bad($at; "text after quoted scalar")
          else $part.value | decode($at) | mark($at; $part.rest) end
      else mark($at; .) | uncomment | plain($at) end;

    # Consume one scalar at a time; separators inside quotes belong to the value.
    def flow($at):
      def items($values):
        space
        | if startswith("]") then
            if (.[1:] | ended) then .[1:] as $tail | $values | mark($at; $tail) else bad($at; "text after flow sequence") end
          else
            (capture("^(?<value>" + quoted + "|[^\\[\\]{},\"\u0027][^\\[\\]{},]*)(?<rest>.*)$") // null) as $part
            | if $part == null or ($part.value | test("(^|[ \t])#") and (test("^[\"\u0027]") | not))
              then bad($at; "nested, malformed or multi-line flow collection")
              else ($part.value | atom($at)) as $value
              | ($part.rest | space)
              | if startswith(",") then .[1:] | items($values + [$value])
                elif startswith("]") then items($values + [$value])
                else bad($at; "malformed or multi-line flow sequence") end
              end
          end;
      .[1:] | items([]);

    def value($at):
      if startswith("[") then flow($at)
      elif test("^\\{\\}(?:[ \t]+#.*)?[ \t]*$") then . as $tail | {} | mark($at; $tail)
      elif startswith("{") then bad($at; "non-empty or multi-line flow mapping")
      else atom($at)
      end;

    def entry:
      capture("^(?<key>" + quoted + "|[^\"\u0027].*?):(?<tail>[ \t].*|)$") // null;
    def comment_in_key: .key | test("^[^\"\u0027].*[ \t]#");
    def sequence: test("^-(?:[ \t]|$)");
    def compact($at; $text):
      $at + {indent: ($at.indent + ($at.text | length) - ($text | length)), text: $text};

    def block($lines; $start):
      $lines[$start] as $at
      | $at.indent as $base
      | ($at.text | sequence) as $seq
      | def take_value($idx; $key; $tail):
          $lines[$idx] as $line
          | ($idx + 1) as $next
          | if $tail == "" or ($tail | startswith("#")) then
              mark($line; $tail) | $lines[$next] as $child
              | if $child != null and ($child.indent > $base
                    or ($key != null and $child.indent == $base and ($child.text | sequence)))
                then block($lines; $next)
                else bad($line; "implicit empty value") end
            elif $seq and ($tail | sequence or ((test("^[\\[{]") | not)
                  and (entry | . != null and (comment_in_key | not)))) then
              block(($lines | .[$idx] = compact($line; $tail)); $idx)
            else
              ($tail | value(compact($line; $tail))) as $scalar
              | if $lines[$next] != null and $lines[$next].indent > $base then
                  bad($lines[$next]; "multi-line scalar or unexpected indentation")
                else {next: $next, value: $scalar} end
            end;
        def siblings($idx; $value):
          $lines[$idx] as $line
          | if $line == null or $line.indent < $base then {next: $idx, value: $value}
            elif $line.indent > $base then bad($line; "unexpected indentation")
            elif ($line.text | sequence) != $seq then {next: $idx, value: $value}
            elif $seq then
              take_value($idx; null; ($line.text[1:] | space)) as $item
              | siblings($item.next; $value + [$item.value])
            else
              ($line.text | entry) as $pair
              | if $pair == null then bad($line; "expected mapping entry; complex keys and multi-line scalars are unsupported") else . end
              | if $pair | comment_in_key then
                  bad($line; "comment before mapping colon")
                elif ($pair.key | uncomment) == "<<" then bad($line; "merge key") else . end
              | ($pair.key | atom($line)) as $key
              | if ($key | type) != "string" then bad($line; "non-string key")
                elif $value | has($key) then bad($line; "duplicate key")
                else take_value($idx; $key; ($pair.tail | space)) as $item
                | siblings($item.next; $value + {($key): $item.value}) end
            end;
        if $at.text | test("^(?:\\[\\]|\\{\\})(?:[ \t]+#.*)?[ \t]*$") then
          {next: ($start + 1), value: ($at.text | value($at))}
        else siblings($start; if $seq then [] else {} end) end;

    def document:
      gsub("\r\n?"; "\n") | split("\n") | to_entries
      | map(.key as $index | .value as $text
        | if $text | test("[\u0000-\u0008\u000b-\u001f\u007f-\u0084\u0086-\u009f]") then
            fail($index + 1; 1; "invalid control character")
          elif $text | test("^ *\t") then fail($index + 1; 1; "tab in indentation")
          else ($text | capture("^(?<pad> *)(?<text>.*)$")) + {line: ($index + 1)}
          | if .text | startswith("#") then mark(.; .text) else . end
          | select(.text | test("^(?:#.*)?$") | not)
          | {line, indent: (.pad | length), text} end)
      | if .[0] != null and .[0].indent == 0 and (.[0].text | uncomment) == "---" then mark(.[0]; .[0].text) | .[1:] else . end
      | if .[-1] != null and .[-1].indent == 0 and (.[-1].text | uncomment) == "..." then mark(.[-1]; .[-1].text) | .[:-1] else . end
      | if length == 0 then fail(1; 1; "empty document") else . end
      | (map(select(.text | test("^(?:---|\\.\\.\\.)(?:[ \t]|$)|^%"))) | first // null) as $marker
      | if $marker != null then bad($marker; "directive or additional document") else . end
      | . as $lines | block($lines; 0) as $parsed
      | if $parsed.next < length then bad(.[$parsed.next]; "unexpected content after root mapping")
        elif ($parsed.value | type) != "object" then bad(.[0]; "root must be a mapping")
        else $parsed.value end;

    (select(contains("\ufffd")) // null) as $raw
    | try {value: (ltrimstr("\ufeff") | document), raw: $raw}
      catch if type == "object" and has("reason") then {error: .} else {error: null} end
  ' "$3" 3>/dev/null 2>&"$diagnostics") || result=
  if [ "$comments" = true ]; then
    # jq debug records contain line numbers only. The final object is the parse result.
    comment_lines=$(printf '%s\n' "$result" | jq -sr 'map(arrays | .[1] | numbers) | unique[]' 2>/dev/null) || unreadable
    result=$(printf '%s\n' "$result" | jq -sc 'last' 2>/dev/null) || unreadable
  fi
  if [ -n "$result" ] && printf '%s\n' "$result" | jq -e 'has("value")' >/dev/null; then
    # jq substitutes U+FFFD for invalid UTF-8. A literal U+FFFD must round-trip byte for byte.
    if printf '%s\n' "$result" | jq -e '.raw != null' >/dev/null &&
      ! printf '%s\n' "$result" | jq -j '.raw' | cmp -s "$3" -; then
      echo "resolve-config: $1 config $2:1:1: invalid UTF-8" >&2
      unreadable
    fi
    if [ "$comments" = true ]; then
      [ -z "$comment_lines" ] || printf '%s\n' "$comment_lines"
    else printf '%s\n' "$result" | jq -c '.value'; fi
  else
    issue=$(printf '%s\n' "$result" | jq -r '.error | if . == null then empty else "\(.line):\(.column): \(.reason)" end')
    echo "resolve-config: $1 config $2:${issue:-1:1: unreadable YAML document}" >&2
    unreadable
  fi
}

read_layer() {
  layer=$1 file=$2 input=$3
  [ -n "$file" ] || return 0
  ext=${file##*.}
  if [ "${replacement:-repo}" = "$layer" ] && [ -n "$format" ]; then ext=$format; fi
  case $ext in
    yaml|yml) read_yaml "$layer" "$file" "$input"; return ;;
  esac
  if ! jq -es 'length == 1 and (.[0] | type == "object")' "$input" >/dev/null 2>&1; then
    echo "resolve-config: $file is not one JSON object" >&2
    unreadable
  fi
}

repo_input=$config
if [ -n "$revision" ] && [ -n "$config" ]; then
  umask 077
  snapshot=$(mktemp) || revision_error "cannot stage a private snapshot of repo config $config"
  repo_input=$snapshot
  trap 'rm -f "$snapshot"' EXIT
  trap 'exit 1' HUP INT TERM
  git -C "${dir:-.}" cat-file blob "$blob" >"$repo_input" 2>/dev/null ||
    revision_error "cannot read repo config $config"
fi
global_data=$(read_layer global "$global" "$global")
repo_data=$(read_layer repo "$config" "$repo_input")
local_data=$(read_layer local "$localfile" "$localfile")
if [ "$mode" = comment-lines ]; then
  [ -z "$repo_data" ] || printf '%s\n' "$repo_data"
  exit
fi
if [ "$mode" = document ]; then
  if [ -n "$repo_data" ]; then printf '%s\n' "$repo_data"; else jq -c . "$repo_input"; fi
  exit
fi

global_input=${global:-/dev/null} repo_input=${repo_input:-/dev/null} local_input=${localfile:-/dev/null}
[ -z "$global_data" ] || global_input=/dev/null
[ -z "$repo_data" ] || repo_input=/dev/null
[ -z "$local_data" ] || local_input=/dev/null

layer_jq() (
  case $layer in
    global) data=$global_data input=$global_input ;;
    repo) data=$repo_data input=$repo_input ;;
    local) data=$local_data input=$local_input ;;
  esac
  if [ -n "$data" ]; then printf '%s\n' "$data" | jq "$@"; else jq "$@" "$input"; fi
)

if [ -n "$localfile" ] &&
  git -C "$(dirname "$localfile")" ls-files --error-unmatch -- "${localfile##*/}" >/dev/null 2>&1; then
  echo "resolve-config: $localfile is tracked by git; a repo-local config stays uncommitted — untrack it with git rm --cached and ignore it" >&2
  stop 13 "a private config file is refused."
fi

# Inspect raw layers so a winning chain or an unselected profile cannot hide old keys.
for pair in "repo:$config" "global:$global" "local:$localfile"; do
  layer=${pair%%:*}
  file=${pair#*:}
  [ -n "$file" ] || continue
  removed=$(layer_jq -r '
    def endpoints($prefix): .release | objects | keys[]
      | select(. == "head" or . == "base") | "\($prefix)release.\(.)";
    endpoints(""), (.profiles | objects | to_entries[]
      | .key as $name | .value | objects | endpoints("profiles.\($name)."))')
  [ -n "$removed" ] || continue
  code=13
  migration="migrate to release.stages with tituskirch-skills-setup reconcile"
  case $layer in
    repo) code=14 ;;
    local) migration="remove it from the clone-local config; see tituskirch-skills-setup reconcile" ;;
  esac
  printf '%s\n' "$removed" | while IFS= read -r key; do
    echo "resolve-config: $file: $key was removed; $migration" >&2
  done
  stop "$code" "the config uses removed release endpoints."
done

# Every key path a private file sets that the designation does not cover. A leaf is any
# value that is not a non-empty object or array, so an empty object counts: merged over
# `false` it would switch a disabled section back on. An array is walked by index, so
# whatever it holds under a designated key is a path of its own and refused. The list is
# JSON, so a key with an empty name is still a refused path, shown as "".
if [ -n "$localfile" ]; then
  layer=local file=$localfile
  refused=$(layer_jq -c --argjson keys "$PRIVATE_KEYS" --argjson localKeys "$LOCAL_KEYS" '
    def leaves($path):
      if $path == ["fullGate"] then $path else
      (if $path[0] == "profiles" then $path[2:] else $path end) as $key
      | if any($localKeys[]; . == $key) then $path
        elif (type == "object" or type == "array") and length > 0
        then to_entries[] | .key as $k | .value | leaves($path + [$k]) else $path end end;
    def worker($p; $v): ($p[0] | type) == "string" and
      (($p | length) == 1 and $v == false or
        (($p[1] | type) == "string" and
          (($p | length) == 2 or (($p | length) == 3 and ($p[2] | type) == "number"))));
    def designated($p; $v): any(($keys + $localKeys)[];
      if . == ["agents"] then $p[0] == "agents" and
        (if $p[1] == "roles" then worker($p[2:]; $v) else worker($p[1:]; $v) end)
      else . == $p end);
    . as $c
    | [ leaves([]) | select(length > 0) as $p
      | select(
          if $p[0] == "$schema" then $p != ["$schema"]
          elif $p[0] == "profiles" then
            if ($p[1] | type) != "string" then true
            elif ($p | length) == 2 then ($c | getpath($p)) != {}
            else ($p | length) < 2 or $p[2] == "defaultProfile" or (designated($p[2:]; $c | getpath($p)) | not) end
          else designated($p; $c | getpath($p)) | not end)
      | $p | map(tostring | if . == "" then "\"\"" else . end) | join(".") ]')
  if [ "$refused" != "[]" ]; then
    printf '%s' "$refused" | jq -r '.[]' | while IFS= read -r key; do
      echo "resolve-config: the $layer config $file may not set $key — a private layer sets only personal or machine keys" >&2
    done
    stop 13 "a private config file is refused."
  fi
fi

# Check the array as a whole after checking which layer was allowed to set it.
if [ -n "$localfile" ]; then
  layer=local
  invalid=$(layer_jq -r '
    def valid_refs:
      if . == null then true
      elif type != "array" then false
      else length == (unique | length) and all(.[];
        if type == "string" then test("^[^-\\s~^:?*\\[\\\\][^\\s~^:?*\\[\\\\]*\\z")
        else false end)
      end;
    def invalid($path): select(.verifyRefs | valid_refs | not) | $path;
    invalid("verifyRefs"),
    (.profiles | objects | to_entries[] | .key as $name | .value | objects
      | invalid("profiles.\($name).verifyRefs"))' )
  if [ -n "$invalid" ]; then
    printf 'resolve-config: %s has invalid repo-local refs:\n%s\n' "$localfile" "$invalid" >&2
    stop 12 "repo-local verifyRefs must be null or a list of unique ref names."
  fi
fi

if [ -n "$global" ]; then
  layer=global
  layer_jq -e '
    if has("profiles") then .profiles | type == "object" and all(.[];
      type == "object" and (has("profiles") or has("defaultProfile") or has("$schema") | not))
    else true end' >/dev/null ||
    stop 12 "global profiles must be mappings without nested profiles, defaultProfile or \$schema."
fi

# Check migration keys in every permitted layer and profile, selected or otherwise.
for pair in "global:$global" "repo:$config" "local:$localfile"; do
  layer=${pair%%:*}
  file=${pair#*:}
  [ -n "$file" ] || continue
  reserved=$(layer_jq -r --arg layer "$layer" '
    (($layer != "global" and has("fullGate")) or
      any(.profiles | objects | .[] | objects; has("fullGate")))')
  [ "$reserved" != true ] || stop 13 "fullGate belongs in the global base config only."
  if [ "$layer" = global ]; then
    valid=$(layer_jq -r '
      def positive: type == "number" and . > 0 and . == floor;
      if has("fullGate") | not then true
      else .fullGate | . == false or
        (type == "object" and (del(.pressure) | keys == ["slots", "wait"]) and
          (.slots | positive) and (.wait | positive) and
          ((has("pressure") | not) or (.pressure | type == "boolean"))) end')
    [ "$valid" = true ] || stop 12 "fullGate requires false or positive integer slots and wait with optional boolean pressure."
  fi
  renamed=$(layer_jq -r --argjson m "$RENAMED_LABEL_KEYS" '
    [ {at: "work.labels", v: (objects | .work | objects | .labels | objects)},
      (objects | .profiles | objects | to_entries[]
        | {at: "profiles.\(.key).work.labels", v: (.value | objects | .work | objects | .labels | objects)}) ]
    | .[] | .at as $at | .v | keys_unsorted[] | select($m[.] != null)
    | "\($at).\(.) was renamed to \($at).\($m[.])"')
  # A skill-keyed entry under an old name is an unknown skill, never an alias of the new one.
  renamed_skills=$(layer_jq -r --argjson m "$RENAMED_SKILLS" '
    def keyed($at): [ {at: "\($at)agents", v: (.agents | objects)},
      {at: "\($at)maintainRepo.schedule", v: (.maintainRepo | objects | .schedule | objects)} ];
    [ (objects | keyed("")),
      (objects | .profiles | objects | to_entries[] | .key as $p | .value | objects
        | keyed("profiles.\($p).")) ]
    | flatten | .[] | .at as $at | .v | keys_unsorted[] | select($m[.] != null)
    | "\($at).\(.) names an unknown skill — \(.) was renamed to \($m[.])"')
  if [ -n "$renamed" ] || [ -n "$renamed_skills" ]; then
    [ -z "$renamed" ] || printf '%s\n' "$renamed" | while IFS= read -r line; do
      echo "resolve-config: $file: $line — rename the key, its value stays" >&2
    done
    [ -z "$renamed_skills" ] || printf '%s\n' "$renamed_skills" | while IFS= read -r line; do
      echo "resolve-config: $file: $line; key the entry by the new name" >&2
    done
    stop 14 "the config uses a name that no longer exists, and no old name is read as its new one."
  fi
  migrations=$(layer_jq -c --argjson integrations "$INTEGRATIONS" '
    def check($prefix):
      . as $fragment | $integrations[] as $i
      | $fragment | getpath($i.scope) | objects
      | ($prefix + $i.scope + [$i.old] | join(".")) as $old
      | ($prefix + $i.scope + [$i.new] | join(".")) as $new
      | if has($i.new) and (.[$i.new] | type) != "boolean" then
          {invalid: true, message: "\($new) must be true or false"}
        elif has($i.old) then
          .[$i.old] as $v | ($v == $i.skill) as $enabled
          | if ($enabled or $v == false or $v == null) | not then
              {invalid: true, message: "\($old) selects an unsupported integration; choose \($new): true (\($i.skill)) or false (disabled)"}
            elif has($i.new) and .[$i.new] != $enabled then
              {invalid: true, message: "\($old) conflicts with \($new); preserve the intended setting before continuing"}
            else {invalid: false, message: "\($old) is deprecated; migrate to \($new): \($enabled) after upgrading consumers together"}
            end
        else empty end;
    [check([]), (.profiles | objects | to_entries[] | .key as $p | .value | check(["profiles", $p]))]')
  if [ "$migrations" != '[]' ]; then
    printf '%s\n' "$migrations" | jq -r '.[].message' | while IFS= read -r line; do
      echo "resolve-config: $file: $line" >&2
    done
    if printf '%s\n' "$migrations" | jq -e 'any(.[]; .invalid)' >/dev/null; then
      stop 14 "an integration setting needs migration."
    fi
  fi
  # Consumers validate effective assignments, including malformed values, with provenance.
  invalid_roles=$(layer_jq -r --argjson roles "$AGENT_ROLES" '
    def invalid($at):
      .agents | objects | select(has("roles")) | .roles
      | if type != "object" or length == 0 then "\($at)agents.roles needs a nonempty role mapping"
        else to_entries[] | .key as $role |
          if ($roles | index($role)) == null then "\($at)agents.roles.\($role) names an unknown worker role"
          else empty end
        end;
    invalid(""), (.profiles | objects | to_entries[] | .key as $p | .value | objects | invalid("profiles.\($p)."))')
  [ -z "$invalid_roles" ] || stop 12 "$file: $invalid_roles"
done

# Leave JSON in its original files. Pass normalized YAML through stdin so its
# private values stay in memory and never appear in process arguments.
layers() {
  filter=$1
  shift
  printf '%s\n' "${global_data:-null}" "${repo_data:-null}" "${local_data:-null}" |
    jq -n "$@" --slurpfile g "$global_input" --slurpfile r "$repo_input" --slurpfile l "$local_input" '
      input as $yg | input as $yr | input as $yl
      | ($g[0] // $yg) as $g | ($r[0] // $yr) as $r | ($l[0] // $yl) as $l | '"$filter"
}

if [ -n "$(layers '$r.defaultProfile // empty | strings' -r)" ]; then
  echo "resolve-config: defaultProfile in $config selects nothing; only the global and repo-local files set a default profile" >&2
fi

# CI=false is a non-empty value, so test for truthy words rather than presence.
case "${CI:-}" in
true | 1 | yes) detected=ci ;;
*) detected= ;;
esac

if [ -n "${TITUSKIRCH_SKILLS_PROFILE:-}" ]; then
  profile=$TITUSKIRCH_SKILLS_PROFILE source=env by=env
elif [ -n "$detected" ]; then
  profile=$detected source=ci by=ci
else
  profile=$(layers '$l.defaultProfile // empty | strings' -r) source="repo-local defaultProfile" by=local
  if [ -z "$profile" ]; then
    profile=$(layers '$g.defaultProfile // empty | strings' -r) source="global defaultProfile" by=global
  fi
fi

if [ -n "$profile" ] &&
  ! layers 'any($g, $r, $l; (. // {}).profiles // {} | has($p))' -e --arg p "$profile" >/dev/null; then
  case $source in
  env) no_profile ;;
  ci) echo "resolve-config: no profile named '$profile'; using the base config" >&2 ;;
  *) echo "resolve-config: the $source names no profile '$profile'; using the base config" >&2 ;;
  esac
  profile=
fi
[ -n "$profile" ] || by=

legacy_forge() {
  layers '
    def named($file; $prefix; $active):
      objects | to_entries[] | select(.key == "forge" or .key == "forgeHost")
      | {file: $file, key: .key, path: ($prefix + [.key]), active: $active, value: .value};
    def entries($file):
      named($file; []; true),
      (.profiles | objects | to_entries[] | .key as $name
        | .value | named($file; ["profiles", $name]; $name == $profile));
    [($r | entries($repo)), (if $repo_only then empty else $g | entries($global) end)]' \
    -c --arg repo "$config" --arg global "$global" --arg profile "$profile" --argjson repo_only "$committed_only"
}

if [ "$mode" = forge-legacy ]; then
  legacy_forge
  exit
fi

if [ "$mode" = forge ]; then
  legacy=$(legacy_forge)
  fail() {
    if [ -z "${notes-}" ]; then
      printf '%s\n' "$legacy" | jq -r '.[] |
        "\(.file): \(.path | join(".")) \(if .key == "forgeHost" and .value == null then
          "previously unset" else "has no verified destination" end)"' >&2
    fi
    stop 16 "$1"
  }
  checkout=$(git -C "${dir:-.}" rev-parse --show-toplevel 2>/dev/null) || checkout=
  root=${checkout:-${dir:-.}}
  # Match endpoints after Git's URL rewrites. A web port belongs to the identity;
  # an SSH port belongs to the clone endpoint. Require the exact repository path.
  default_ports='def default_port($scheme): {http:80, https:443, ssh:22}[$scheme];'
  urls="$default_ports"'
    def path_ok: test("^[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)+\\z")
      and (split("/") | all(. != "." and . != ".."));
    def endpoint:
      (if contains("://") then
        capture("^(?<scheme>(?i:https?|ssh|git\\+ssh|ssh\\+git))://(?:[^/@[:space:]]+@)?(?<host>[A-Za-z0-9.-]+)(?::(?<port>[0-9]+))?/(?<path>[^[:space:]?#]+)\\z")
      else capture("^(?:[^/@:[:space:]]+@)?(?<host>[A-Za-z0-9.-]+):(?<path>[^/][^[:space:]?#]*)\\z")
        | . + {scheme:"ssh", port:null}
      end)
      | .host |= ascii_downcase
      | .scheme |= (ascii_downcase | if contains("+") then "ssh" else . end)
      | .path |= (sub("/$"; "") | sub("\\.git$"; ""))
      | select(.path | path_ok)
      | select(.host | test("^[a-z0-9][a-z0-9.-]*\\z"))
      | .port = (.port | if . == null then null else tonumber | select(. >= 1 and . <= 65535) end)
      | default_port(.scheme) as $default
      | .port |= (if . == $default then null else . end);
    def authority: .host + (if .scheme == "ssh" or .port == null then "" else ":\(.port)" end);
    def qualified: if contains("://") or contains("@") then . else "https://" + . end | endpoint;'

  if [ "$no_remote" = false ]; then
    [ -n "$checkout" ] || fail "No Git checkout supplies a forge target."
    remotes=$(git -C "$root" remote) || fail "The checkout's remotes could not be read."
    if [ -n "$target" ] &&
      printf '%s\n' "$remotes" | jq -Rse --arg target "$target" 'split("\n") | index($target) != null' >/dev/null; then
      [ -z "$remote" ] || [ "$remote" = "$target" ] ||
        fail "The selected remote differs from the remote required by the operation."
      remote=$target target=
    fi
    if [ -z "$remote$target" ] && [ -n "$remotes" ]; then
      case $remotes in *"$new_line"*)
        printf '%s\n' "$remotes" | jq -Rsc 'split("\n") | map(select(length > 0))' >&2
        fail "Several Git remotes can supply the $role role; select one explicitly." ;;
      esac
      remote=$remotes
    fi
    [ -n "$remote" ] && remotes=$remote
    [ -n "$remotes" ] || fail "No Git remote supplies the $role role."
  else
    remotes=
  fi

  snapshot_remotes() {
    if [ -n "$remotes" ]; then
      printf '%s\n' "$remotes" | while IFS= read -r name; do
        fetch=$(git -C "$root" remote get-url --all -- "$name" 2>/dev/null) &&
          push=$(git -C "$root" remote get-url --push --all -- "$name" 2>/dev/null) ||
          { printf 'null\n'; continue; }
        # Read URL data on stdin. The raw snapshot can contain credentials.
        printf '%s\n\n%s\n' "$fetch" "$push" |
          jq -Rsc --arg name "$name" '
            split("\n\n") | if length != 2 then null else
            {remote: $name, fetch: (.[0] | split("\n")),
             push: (.[1] | sub("\n$"; "") | split("\n"))} end'
      done
    fi | jq -esc 'select(all(.[]; . != null))'
  }
  destinations=$(snapshot_remotes) || fail "An effective Git remote URL could not be read."
  token() {
    printf '%s\n' "$checkout" "$role" "$target" "$provider" "$single_url" "$no_remote" "$1" |
      git -C "$root" hash-object --stdin
  }
  fingerprint=$(token "$destinations") || fail "The Git destination could not be bound."
  reconcile_legacy() {
    printf '%s\n%s\n' "$legacy" "$1" | jq -src "$default_ports"'
      def legacy_authority($web):
        if type == "string" then
          default_port(($web // "" | split("://") | .[0] // "")) as $port
          | ascii_downcase
          | if $port == null then . else sub("^(?<host>[^:]+):0*\($port)\\z"; "\(.host)") end
        else null end;
      .[1] as $t | .[0] | map(. + {status: (
        if .key == "forgeHost" and .value == null then "previously unset"
        elif (.key == "forge" and .value == $t.provider)
          or (.key == "forgeHost" and (.value | legacy_authority($t.webUrl)) == $t.host)
        then "matches; removable" else "conflicts with verified destination" end)} | del(.value))'
  }
  report_legacy() {
    printf '%s\n' "$1" | jq -r '.[] | "\(.file): \(.path | join(".")) \(.status)"' >&2
  }
  if [ -n "$expect" ]; then
    printf '%s\n' "$expect" | jq -e --arg fingerprint "$fingerprint" '
      type == "object" and .fingerprint == $fingerprint' >/dev/null ||
      fail "The effective Git destination changed; resolve and confirm a new plan."
    notes=$(reconcile_legacy "$expect")
    report_legacy "$notes"
    if { [ -z "$target" ] || [ "$implicit_write" = true ]; } && printf '%s\n' "$notes" |
      jq -e 'any(.[]; .active and .status == "conflicts with verified destination")' >/dev/null; then
      fail "Reconcile the legacy forge settings or select and verify an explicit repository."
    fi
    printf '%s\n' "$expect"
    exit
  fi

  normalized=$(printf '%s\n' "$destinations" | jq -c --arg role "$role" "$urls"'
    map({remote, count: (.[$role] | length), endpoints: [.[$role][] | endpoint]})')
  if [ -n "$target" ]; then
    candidates=$(printf '%s\n' "$target" | jq -Rce "$urls"'qualified | [{host:authority, path}]') ||
      fail "The explicit target is not a supported repository URL or qualified identity."
  else
    candidates=$(printf '%s\n' "$normalized" | jq -c "$urls"'
      [.[].endpoints[] | {host:authority, path}] | unique')
  fi
  verify_project() {
    client=$1
    case $client in
      gh)
        gh auth status --hostname "$host" >/dev/null 2>&1 || return 1
        gh api "repos/$path" --hostname "$host" ;;
      glab)
        glab auth status --hostname "$host" >/dev/null 2>&1 || return 1
        glab api "projects/$(printf '%s' "$path" | jq -sRr @uri)" --hostname "$host" ;;
    esac
  }
  matches=$(
    printf '%s\n' "$candidates" | jq -c '.[]' | while IFS= read -r candidate; do
      host=$(printf '%s\n' "$candidate" | jq -r .host)
      path=$(printf '%s\n' "$candidate" | jq -r .path)
      for kind in github gitlab; do
        case $kind in
          github) case ${path#*/} in */*) continue ;; esac; client=gh ;;
          gitlab) client=glab ;;
        esac
        project=$(verify_project "$client" 2>/dev/null) || continue
        printf '%s\n%s\n' "$project" "$normalized" |
          jq -cs --arg kind "$kind" --arg host "$host" --arg path "$path" \
            --argjson noRemote "$no_remote" --argjson single "$single_url" "$urls"'
            .[0] as $p | .[1] as $remotes
            | (if $kind == "github" then
                {id: $p.id, repository:$p.full_name, webUrl:$p.html_url, fork:$p.fork,
                 clones: [$p.clone_url, $p.ssh_url]}
              else {id: $p.id, repository:$p.path_with_namespace, webUrl:$p.web_url,
                fork:($p.forked_from_project != null), clones: [$p.http_url_to_repo, $p.ssh_url_to_repo]}
              end)
            | select((.id | type) == "number" and .id > 0 and .repository == $path and (.fork | type) == "boolean")
            | (.webUrl | strings | endpoint | select(.scheme != "ssh" and authority == $host and .path == $path)
              | .scheme + "://" + $host + "/" + $path) as $web
            | {id, provider:$kind, host:$host, repository, webUrl:$web, fork,
               qualified:($host + "/" + $path),
               project:($path | @uri),
               clones:[.clones[] | strings | endpoint | select(.path == $path)]} as $verified
            | (if $noRemote then {remote:null} else $remotes[]
                | select(.count > 0 and (.count == 1 or ($single | not)) and
                  .count == (.endpoints | length) and
                  all(.endpoints[]; . as $url | any($verified.clones[]; . == $url)))
              end)
            | $verified + {remote} | del(.clones)'
      done
    done | jq -sc 'unique'
  )
  result=$(printf '%s\n' "$matches" | jq -ce 'select(length == 1) | .[0]') || {
    printf '%s\n%s\n' "$candidates" "$matches" |
      jq -sc '{candidates: .[0], verified: [.[1][] | {provider, host, repository, remote}]}' >&2
    fail "The $role target needs one verified repository and remote; check the supported clients, authentication and clone URLs, or select the intended target."
  }
  if [ -n "$provider" ] && ! printf '%s\n' "$result" |
    jq -e --arg provider "$provider" '.provider == $provider' >/dev/null; then
    verified=$(printf '%s\n' "$result" | jq -r '"\(.provider) \(.qualified)"')
    fail "The verified target is $verified; this operation requires $provider."
  fi
  after=$(snapshot_remotes) && [ "$fingerprint" = "$(token "$after")" ] ||
    fail "The effective Git destination changed during verification."
  notes=$(reconcile_legacy "$result")
  report_legacy "$notes"
  printf '%s\n' "$result" |
    jq -c --arg fingerprint "$fingerprint" --arg role "$role" --argjson legacy "$notes" \
      '. + {fingerprint:$fingerprint, role:$role, legacy:$legacy}'
  exit
fi

layers '
  def integration_controls:
    reduce $integrations[] as $i (.;
      ($i.scope + [$i.old]) as $old | ($i.scope + [$i.new]) as $new
      | if (getpath($i.scope) | objects | has($i.old)) // false then
          setpath($new; getpath($old) == $i.skill)
        elif (getpath($i.scope) | objects | has($i.new)) // false then
          # Interface 1 readers still see the effective refusal during a mixed rollout.
          setpath($old; if getpath($new) then $i.skill else false end)
        else . end);
  def body: (. // {}) | del(.profiles, .defaultProfile, .forge, .forgeHost) | integration_controls;
  def fragment: (if $p == "" then {} else ((. // {}).profiles // {})[$p] // {} end) | del(.forge, .forgeHost) | integration_controls;
  def leaves: if type == "object" and length > 0
    then to_entries[] | .key as $k | .value | leaves | [$k] + . else [] end;
  def has_path($path): reduce $path[] as $k ({ok: true, v: .};
    if .ok and (.v | type) == "object" and (.v | has($k)) then {ok: true, v: .v[$k]} else {ok: false} end)
    | .ok;
  # A committed non-object shields its children. Worker opt-outs follow entry precedence.
  def held($committed): . as $v | reduce ($v | leaves | select(length > 0)) as $k ({};
    if any(range(1; $k | length) as $i | $k[0:$i];
        . as $a | $committed | has_path($a) and
          (getpath($a) as $parent | ($parent | type) != "object" and
            (($parent == false and $a[0] == "agents" and ($a | length) == 2 and
              ($skill_roles | has($a[1]))) | not)))
    then . else setpath($k; $v | getpath($k)) end);
  def agent_paths:
    .agents | objects | to_entries[] |
    if .key == "roles" then .value | keys[] | ["agents", "roles", .]
    else ["agents", .key] end;
  # A different file supplies the whole entry. A profile still overlays its own base.
  def whole_agents: . as $all
    | reduce ([$all[].v | agent_paths] | unique[]) as $path ($all;
      ($all | map(select(.v | has_path($path))) | last.layer) as $from
      | map(if .layer != $from and (.v | has_path($path)) then .v |= delpaths([$path]) else . end));
  def personal_paths: . as $v | [$personal[] as $k | $v | select(has_path($k)) | $k];
  def personal: . as $v | reduce personal_paths[] as $k ({}; setpath($k; $v | getpath($k)));
  def limit_only($stage): type == "object" and length > 0
    and (keys - (if $stage == "work" then ["cap","concurrency"] else ["cap"] end) == []);
  ($r | body) as $repo_base
  | ($repo_base * ($r | fragment)) as $committed
  | ["work","triageInbox","mergeDeps"] as $stages
  # A committed profile may replace its own base opt-out. Limit-only settings
  # without a committed stage decision still respect a global opt-out.
  | ($stages | map(. as $stage | select($committed[$stage] | type == "object"
      and ($repo_base[$stage] == false or (limit_only($stage) | not))))) as $enabled
  | [ {layer: "global", profile: null, v: ($g | body | held($committed))},
    {layer: "global", profile: $p, v: ($g | fragment | delpaths(personal_paths) | held($committed))},
    {layer: "repo", profile: null, v: ($r | body)},
    {layer: "local", profile: null, v: ($l | body | held($committed))},
    {layer: "global", profile: $p, v: ($g | fragment | personal | held($committed))},
    {layer: "repo", profile: $p, v: ($r | fragment)},
    {layer: "local", profile: $p, v: ($l | fragment | held($committed))} ]
  | map(.profile |= (if . == "" then null else . end))
  | (if $repo_only then map(select(.layer == "repo")) else whole_agents end) as $layers
  | reduce $layers[] as $source ({out: {}, sources: []};
      .out as $prior
      | ($source | reduce $stages[] as $stage (.;
          if $prior[$stage] == false and ($enabled | index($stage) == null)
              and (.v[$stage] | limit_only($stage))
          then del(.v[$stage]) else . end)) as $next
      | .out *= $next.v | .sources += [$next])
  | .out as $written | .sources as $sources
  | [$skill_roles | to_entries[] | ["agents", .key] as $skill | ["agents", "roles", .value] as $role
      | select($written | (has_path($skill) | not) and has_path($role))
      | {skill: $skill, role: $role}] as $inherited
  | (reduce $inherited[] as $entry ($written; setpath($entry.skill; getpath($entry.role)))) as $out
  | if $mode == "config" then $out
    elif $mode == "task-limits" then
      def ceiling($path):
        [$layers[].v | select(has_path($path)) | getpath($path)]
        | if all(.[]; type == "number" and . > 0 and . == floor)
          then min
          else error("\($path | join(".")) must be a positive integer")
          end;
      {taskAllowance: ceiling(["taskAllowance"]), work: ceiling(["work","cap"]),
        triageInbox: ceiling(["triageInbox","cap"]), mergeDeps: ceiling(["mergeDeps","cap"]),
        disabled: ($stages | map(select($out[.] == false)))}
    elif $mode == "attended" then $out.attended != false
    elif $mode == "get" then
      ($key / ".") as $k
      | (if $out | has_path($k) then $out | getpath($k) else null end)
      | if . == null then $default | select(. != "")
        else (if type == "array" then .[] else . end) | if type == "string" then . else tojson end end
    else {
      profile: (if $p == "" then null else $p end),
      selectedBy: (if $by == "" then null else $by end),
      keys: [$out | leaves | select(length > 0) as $k
        | (($inherited[] | select(.skill == $k[:2]) | .role + $k[2:]) // $k) as $source
        | {path: $k} + (if $source == $k then {} else {sourcePath: $source} end)
          + ($sources | map(select(.v | has_path($source))) | last | {layer, profile})]
    } | if $mode == "with-provenance" then . + {config: $out}
        elif $mode == "grant-evidence" then . + {config: $out, committed: $committed,
          global: (($g | body) * ($g | fragment))}
        else . end
    end' -r --arg p "$profile" --arg by "${by:-}" --arg mode "$mode" \
  --arg key "$key" --arg default "$default" --argjson personal "$PRIVATE_KEYS" \
  --argjson integrations "$INTEGRATIONS" --argjson repo_only "$committed_only" \
  --argjson skill_roles "$AGENT_SKILL_ROLES"
