#!/bin/sh
# skill-capability: resolve-config 4
# Effective settings come only from the selected commit. Detection is
# advisory. Raw file decoding is reserved for setup and migration.
set -e

REPO_STEM=.tituskirch-skills

usage() {
  echo "resolve-config: $1" >&2
  echo "usage: sh resolve-config.sh [--project | --detect | --explain | --with-provenance | --task-limits | --grant-evidence | --document | --comment-lines | --attended | --get KEY [--default VALUE]] [--check ACTION] [--repo DIR] [--committed-only] [--revision REV | --format json|yaml|yml] [CONFIG]" >&2
  echo "       sh resolve-config.sh --forge [--remote NAME] [--target HOST/REPO|URL|REMOTE] [--role fetch|push] [--provider github|gitlab] [--single-url] [--no-remote] [--expect JSON]" >&2
  exit 2
}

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
    sh "$resolver_dir/check-dependencies.sh" "$resolver_dir/.." --core-only=4 ||
      stop 15 "the installed resolve-config capability could not be validated."
    ;;
esac

mode=config key= default= defaulted= repo= format= revision= checks= committed_only=false
remote= target= role= provider= single_url=false no_remote=false expect= implicit_write=false
new_line='
'
only() {
  [ "$mode" = config ] || usage "--$1 and --$mode are two questions; ask one per call"
  mode=$1
}
while :; do
  case ${1:-} in
  --project | --detect | --explain | --with-provenance | --grant-evidence | --task-limits | --document | --comment-lines | --attended | --forge)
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
  --check)
    case ${2:-} in
      all|work|launch|review|refine|labels|maintenance|release|merge|triage|verify|prune|docs|write)
        checks="$checks $2" ;;
      *) usage "--check needs a known action" ;;
    esac
    shift 2 ;;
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
case ${TITUSKIRCH_SKILLS_UNATTENDED-0} in
  0) attended=true ;;
  1) attended=false ;;
  *) usage "TITUSKIRCH_SKILLS_UNATTENDED must be 0 or 1" ;;
esac
[ -z "${TITUSKIRCH_SKILLS_PROFILE+x}" ] ||
  stop 11 "unset TITUSKIRCH_SKILLS_PROFILE and migrate with tituskirch-skills-setup."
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

document_mode() { [ "$mode" = document ] || [ "$mode" = comment-lines ]; }
if [ "$mode" = project ]; then
  [ -z "$revision$checks$*" ] && [ "$committed_only" = false ] || usage "use --project with --repo only"
fi
if document_mode; then
  [ "$#" -le 1 ] && [ -z "$checks" ] && [ "$committed_only" = false ] || usage "decode one document only"
else
  [ "$#" -eq 0 ] || usage "only --document or --comment-lines accepts a path"
fi

unreadable() {
  stop 12 "a config file exists and cannot be read; a broken config is not an absent one."
}

revision_error() {
  stop 1 "$1. The repository revision could not be read."
}

# Receipts catch a concurrent switch.
conversion_stamp() (
  root=$(CDPATH= cd -- "${1%/*}" 2>/dev/null && pwd -P) || return 0
  common=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return 0
  storage=$common/tituskirch-skills/config-conversion
  [ -d "$storage" ] || return 0
  unset GIT_DIR GIT_WORK_TREE GIT_COMMON_DIR GIT_DEFAULT_HASH
  key=$(printf '%s\n' "$root/${1##*/}" | git -C / hash-object --stdin) || return 1
  space=$storage/$key
  if [ -f "$space/pending" ]; then printf 'pending\n'; fi
  for receipt in "$space"/original.*/completed; do
    if [ -f "$receipt" ]; then printf '%s\n' "$receipt"; fi
  done
)

# Setup also needs discovery before the first commit and during conversion.
discover() {
  stem=$1
  before=$(conversion_stamp "$stem")
  set --
  for ext in json yaml yml; do
    [ ! -f "$stem.$ext" ] || set -- "$@" "$stem.$ext"
  done
  case $# in
    0) after=$(conversion_stamp "$stem")
       if [ "$before" != "$after" ] || [ "${after%%"$new_line"*}" = pending ]; then
         echo "resolve-config: repo config at $stem is being switched; inspect its conversion status" >&2
         unreadable
       fi ;;
    1) printf '%s\n' "$1" ;;
    *) printf 'resolve-config: conflicting repo config files:\n  %s\n' "$*" >&2
       unreadable ;;
  esac
}

export GIT_NO_LAZY_FETCH=1 GIT_NO_REPLACE_OBJECTS=1
dir=${repo:-.}
project_git() { git -C "$dir" -c core.fsmonitor=false "$@"; }
config= commit=
if document_mode && [ -z "$revision" ]; then
  if [ "$#" -ne 0 ]; then
    config=$1
    [ -f "$config" ] || unreadable
  else
    root=${repo:-$(project_git rev-parse --show-toplevel 2>/dev/null || pwd)}
    config=$(discover "$root/$REPO_STEM")
  fi
else
  if commit=$(project_git rev-parse --verify -q --end-of-options "${revision:-HEAD}^{commit}" 2>/dev/null); then
    paths=$(project_git ls-tree --full-tree "$commit" -- "$REPO_STEM.json" "$REPO_STEM.yaml" "$REPO_STEM.yml") ||
      revision_error "cannot list config"
    case $paths in
      '') ;;
      *"$new_line"*) printf 'resolve-config: conflicting repo config files:\n%s\n' "$paths" >&2; unreadable ;;
      100644*|100755*) config=${revision:-HEAD}:${paths##*[[:space:]]} ;;
      *) stop 12 "expected a regular committed config file." ;;
    esac
  elif [ -n "$revision" ]; then
    revision_error "cannot resolve repo config revision $revision"
  elif project_git rev-parse --git-dir >/dev/null 2>&1; then
    # Distinguish an unborn HEAD from an existing but unreadable commit.
    ref=$(project_git symbolic-ref -q HEAD) || revision_error "invalid HEAD"
    status=0
    project_git show-ref --verify --quiet "$ref" || status=$?
    [ "$status" = 1 ] || revision_error "unreadable HEAD"
  elif [ -n "$repo" ] || [ -e .git ]; then
    revision_error "not a readable repository"
  fi
fi
if document_mode && [ -z "$config" ]; then exit 0; fi
if ! command -v jq >/dev/null 2>&1; then
  cat >&2 <<'EOF'
resolve-config: jq is not installed. Install it, then run this again:
  Windows: winget install jqlang.jq
  macOS:   brew install jq
  Linux:   sudo apt-get install jq, or the same package through dnf, pacman, zypper or apk
EOF
  stop 10 "reading project settings takes jq."
fi

# Avoid stray CRs with native Windows jq.
[ "$(jq -rn '"x"')" = x ] || [ "$(jq -brn '"x"' 2>/dev/null)" != x ] || jq() { command jq -b "$@"; }

# Expose YAML locations but suppress jq errors containing private input.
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

    # Ignore quoted separators.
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
    # Debug emits line numbers only.
    comment_lines=$(printf '%s\n' "$result" | jq -sr 'map(arrays | .[1] | numbers) | unique[]' 2>/dev/null) || unreadable
    result=$(printf '%s\n' "$result" | jq -sc 'last' 2>/dev/null) || unreadable
  fi
  if [ -n "$result" ] && printf '%s\n' "$result" | jq -e 'has("value")' >/dev/null; then
    # Detect jq replacing invalid UTF-8 but accept literal U+FFFD.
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

input=$config data=
# Only the trusted launch may supply the setup helper. A sibling is data.
project() (
  tool=${TITUSKIRCH_PROJECT_TOOL-}
  if [ -z "$tool${TITUSKIRCH_PROJECT_STATE-}${TITUSKIRCH_PROJECT_BINDING-}" ]; then
    common=$(project_git rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return 0
    main=$(project_git worktree list --porcelain -z | jq -Rrse 'split("\u0000")[0]|select(startswith("worktree "))|.[9:]') || return 1
    root=${XDG_STATE_HOME:-$HOME/.local/state}/tituskirch-skills/projects
    if [ -d "$root" ]; then
      key=$(python3 -I -c 'import hashlib,os,sys; print(hashlib.sha256(os.fsencode(os.path.realpath(sys.argv[1]))).hexdigest())' "$common") || return 1
      for pin in "$root/$key" "$root/$key.selected"; do
        [ ! -e "$pin" ] && [ ! -L "$pin" ] || return 1
      done
    fi
    [ "$main" = "$common" ] || { [ ! -e "$main.tkstack" ] && [ ! -L "$main.tkstack" ]; } || return 1
    return 0
  fi
  case $tool in /*/templates/project-store.py) ;; *) return 1 ;; esac
  cd -- "$dir" || return 1
  python3 -I "$tool" settings "$mode" "$checks" </dev/null
)
layer=repo
if ! document_mode && [ "$mode" != forge ] && [ "$committed_only" = false ]; then
  selected=$(project) || stop 15 "check the private selection with tituskirch-skills-setup and pass its verified tool."
  if [ "$mode" = project ]; then
    [ -n "$selected" ] || selected='{"mode":"ordinary"}'
    printf '%s\n' "$selected"
    exit
  fi
  if [ -n "$selected" ]; then config=; data=$selected; layer=external; fi
fi
if [ -n "$config" ]; then
  case ${format:-${config##*.}} in
    yaml|yml)
      if [ -n "$commit" ]; then
        umask 077
        input=$(mktemp) || revision_error "cannot stage a private snapshot"
        trap 'rm -f "$input"' EXIT
        trap 'exit 1' HUP INT TERM
        project_git cat-file blob "$commit:${config##*:}" >"$input" || revision_error "cannot read $config"
        data=$(read_yaml repo "$config" "$input")
        rm -f "$input"
        trap - EXIT HUP INT TERM
      else data=$(read_yaml repo "$config" "$input"); fi ;;
    *)
      json() {
        if [ -n "$commit" ]; then
          project_git cat-file blob "$commit:${config##*:}" || printf '\nfalse\n'
        else cat -- "$input" || printf '\nfalse\n'; fi
      }
      # Validate without serializing until the requested output (jq scalar semantics).
      # Streaming preserves every key. A close event identifies the container
      # above its last child, including repeated objects with disjoint keys.
      if ! data=$(json | jq -Rrse 'select(index("\u0000")==null and (fromjson|type=="object"))' 2>/dev/null) ||
         ! printf '%s\n' "$data" | jq --stream -se '
           map(if length==1 then .[0][:-1] else .[0] end)
           | length == (unique | length)' >/dev/null 2>&1; then
        echo "resolve-config: $config is not one JSON object with unique keys" >&2
        unreadable
      fi ;;
  esac
fi
if document_mode; then
  if [ -n "$data" ]; then printf '%s\n' "$data" | jq -c .; fi
  exit
fi

# Inspect the selected tree as data. Never source project files, expand
# script bodies, contact the forge or pass remote URLs on the command line.
detect() (
  files=
  if [ -n "$commit" ]; then
    files=$(project_git ls-tree --full-tree "$commit" -- package.json composer.json \
      pnpm-lock.yaml package-lock.json yarn.lock bun.lock bun.lockb Makefile \
      Cargo.toml Cargo.lock mkdocs.yml mkdocs.yaml pyproject.toml) || revision_error "cannot list project files"
  fi
  remote_name=$(project_git remote 2>/dev/null) || remote_name=
  url= base=
  case $remote_name in
    ''|*"$new_line"*) ;;
    *)
      url=$(project_git remote get-url --all -- "$remote_name" 2>/dev/null) || url=
      ref=refs/remotes/$remote_name
      head=$(project_git symbolic-ref -q "$ref/HEAD" 2>/dev/null) || head=
      case $url in ''|*"$new_line"*) head= ;; esac
      case $head in "$ref"/*)
        if project_git rev-parse --verify --quiet --end-of-options "$head^{commit}" >/dev/null; then
          base=${head#"$ref"/}
          case $base in -*|*[!A-Za-z0-9_./-]*) base= ;; esac
        fi ;;
      esac ;;
  esac
  {
    printf '%s\n' "$url" | jq -Rs '{url:.}'
    printf '%s\n' "$files" | while read -r bits type oid path; do
      case $bits in 100644|100755) ;; *) continue ;; esac
      case $path in
        *.json|Makefile|*.toml|mkdocs.*)
          project_git cat-file blob "$oid" | jq -Rs --arg path "$path" '{($path):.}' ;;
        *) printf '{"%s":true}\n' "$path" ;;
      esac
    done
  } | jq -esc --arg base "$base" '
    add as $f
    | def manifest($name): try ($f[$name] | fromjson | objects) catch empty;
    def script($name):
      [manifest($name) | .scripts | objects | ("verify","check","test") as $key
        | .[$key] | select(if type=="string" then test("\\S")
          else $name=="composer.json" and type=="array" and length>0 end) | $key][0];
    def hint($value;$source): if $value == null then {} else {value:$value,source:$source} end;
    def unique_hint: if (map(.value) | unique | length) == 1 then .[0] else {} end;
    [ {"pnpm-lock.yaml":"pnpm","package-lock.json":"npm","yarn.lock":"yarn","bun.lock":"bun","bun.lockb":"bun"}
      | to_entries[] | select($f[.key]) | hint(.value;.key) ] as $locks
    | ($locks + [manifest("package.json") | .packageManager | strings
        | hint(split("@")[0];"package.json#packageManager")]) as $managers
    | (if ($managers | length) == 0 and $f["package.json"] then hint("npm";"package.json")
       else $managers | unique_hint | select(.value == null or (.value | IN("npm","pnpm","yarn","bun"))) end // {}) as $node
    | ([$node | select(.value)] +
        [if $f["composer.json"] then hint("composer";"composer.json") else empty end,
         if $f["Cargo.toml"] then hint("cargo";"Cargo.toml") else empty end]) as $tools
    | (if $f["package.json"] and $node == {} then {}
       elif $tools == [] and $f.Makefile then hint("make";"Makefile")
       else $tools | unique_hint end) as $tool
    | script("package.json") as $js | script("composer.json") as $php
    | (["verify","check","test" | . as $name | select(($f.Makefile // "") | test("^"+$name+":([ \t]|$)";"m"))][0]) as $make
    | (if $js then
         if $tool.value == $node.value and $node.value then hint($node.value+" run "+$js;"package.json#scripts."+$js) else {} end
       elif $php and $tool.value == "composer" then hint("composer run "+$php;"composer.json#scripts."+$php)
       elif $make then hint("make "+$make;"Makefile")
       elif $tool.value == "cargo" then hint(if $f["Cargo.lock"] then "cargo test --locked" else "cargo test" end;"Cargo.toml")
       else {} end) as $check
    | ([ ("mkdocs.yml","mkdocs.yaml") as $path | $f[$path] | strings
          | scan("^site_url:[ \t]*\"?([^\" \t\r\n]+)\"?[ \t]*\r?$";"m") | hint(.[0];$path) ] +
       [ ("Cargo.toml","pyproject.toml") as $path | $f[$path] | strings
          | split("\n") | reduce .[] as $line ({section:"",docs:[]};
              if ($line|test("^\\s*\\[")) then .section=$line
              elif (.section | test("^\\s*\\[(package|project\\.urls)\\]\\s*$"))
              then .docs += [$line | scan("^\\s*(?i:documentation)\\s*=\\s*\"([^\"]+)\"\\s*$") | .[0]]
              else . end) | .docs[] | hint(.;$path) ]
       | unique_hint | if (.value // "" | test("^https?://[A-Za-z0-9.-]+\\.[A-Za-z]+(:[0-9]+)?(/[A-Za-z0-9_./~-]*)?\\z"))
          then . else {} end) as $docs
    | ([ $f.url | capture("^(?:(?:https?|ssh)://)?(?:[^/@\\s]+@)?(?<host>github|gitlab)\\.com[/:][A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)+/?\n\\z";"i")
         | hint(.host|ascii_downcase;"Git remote (unverified)") ][0] // {}) as $forge
    | {toolchain:$tool, verify:$check, "docs.url":$docs, forge:$forge,
       "pr.base":hint(($base|if .=="" then null else . end);"remote HEAD"),
       language:hint("en";"default"), "work.branch":hint("worktree";"default")}'
)

case $mode in
  grant-evidence) checks="$checks refine write" ;;
  forge) if [ "$implicit_write" = true ]; then checks="$checks write"; fi ;;
esac
facts='{}'
case $mode:$committed_only in
  detect:true) facts='{"verify":{},"docs.url":{},"pr.base":{},"language":{},"work.branch":{}}' ;;
  forge:*|task-limits:*|attended:*|*:true) ;;
  *) facts=$(detect) ;;
esac

# Classify retired keys before discarding them. Keep values off argv and
# diagnostics. Holds are checked at the action boundary, including retries.
resolve() {
  printf '%s\n' "${data:-null}" "$facts" | jq -nr \
  --arg mode "$mode" --arg layer "$layer" --arg checks "$checks" --arg key "$key" --arg default "$default" \
  --argjson attended "$attended" --argjson explicit "$committed_only" '
  def present($p): (try (getpath($p[:-1]) | objects | has($p[-1])) catch false) // false;
  def leaves: if type=="object" and length>0
    then to_entries[] | .key as $k | .value | leaves | [$k]+. else [] end;
  def note: (.+"\n") | stderr | empty;
  def stop: ("resolve-config: exit 14 — " + . + ". Stop and report this; never continue on defaults.\n") | halt_error(14);
  (input // {}) as $raw | input as $facts
  | def retired:
      . as $c
      | def rule($action;$keys): $keys | split(" ")[] | split(".") as $p
          | select($c | present($p)) | {action:$action,path:$p};
      rule("";"preset defaultProfile syncTemplate featuresOffered docs.preset docs.render pruneBranches.age work.admission work.loop.mode work.loop.wait"),
      rule("launch";"agents launcher"),
      ((rule("refine";"grilling"), rule("work";"work.resolveConflicts work.diagnosingBugs"))
        | .path as $p | select(($c | getpath($p) | type)!="boolean")),
      rule("write";"attended"),
      rule("work";"work.concurrency work.loop.maxWait work.lock.staleAfter work.resolveConflictsWith work.diagnoseWith"),
      rule((if .work.parallel? == true then "" else "work" end);"work.parallel"),
      rule("review";"work.review.hardCap work.review.maxRounds work.review.timeout"),
      rule("refine";"work.refine.scope grillWith"),
      rule("release";"release.head release.base"),
      rule("labels";"work.priorityLabels"),
      (.work | objects | .labels | objects | to_entries[]
       | select(if .key=="repo" then .value!=false and ((.value|type)!="string" or .value=="")
           else .value!=false or (.key|IN("approved","implementing","awaitingReview","reviewing","changesRequested",
             "escalated","accepted","blocked","needsTriage","refining","awaitingApproval","hold")|not) end)
       | {action:"labels",path:["work","labels",.key]}),
      (.maintainRepo | objects | .schedule | objects | to_entries[]
       | select((.value|type)!="boolean" or (.key|IN("triage-security","merge-deps","update-deps",
         "tituskirch-skills-setup","sync-manifest-links","write-agent-instructions","write-contributing",
         "compact-readme","write-docs")|not))
       | {action:"maintenance",path:["maintainRepo","schedule",.key]}),
      (rule("all";"profiles") | select($c.profiles!={})),
      rule("";"forge forgeHost");
    def bad_command: if type=="string" then test("[^[:space:]]")|not else true end;
    (if ($raw|(.verify!=null and (.verify | bad_command)) or
          any(.verifyTiers | arrays | .[]; .verify | bad_command) or
          any(.mergeDeps | objects | .verify | select(.!=null); bad_command))
      then "Verification command must be a nonblank string." | stop else empty end),
    [$raw | retired] as $retired
  | (reduce $retired[] as $r ({holds:{},notices:[]};
      ($r.path|join(".")) as $name
      | if $r.action=="" then .notices+=[$name] else .holds[$r.action]+=[$name] end)) as $migration
  | ($checks | split(" ") | map(select(length>0))) as $actions
  | if ($actions | index("write") or index("all")) and ([($raw.issue,$raw.work)|objects|.local.dir?]|map(select(.!=null))|unique|length>1)
    then "conflicting local tracker directories" | stop else . end
  | ($migration.notices[] | "resolve-config: retired \(.) ignored; reconcile with tituskirch-skills-setup" | note),
    ($migration.holds | to_entries[] | .key as $a
      | ("HOLD \($a) for \(.value|join(", ")); reconcile with tituskirch-skills-setup")
      | if ($actions | index("all") or index($a) or ($a=="all" and length>0))
        then stop else "resolve-config: "+. | note end),
    (
    ($raw | delpaths([$retired[].path]) | del(.profiles) | if (.work|type)=="object" then del(.work.loop,.work.lock) else . end) as $repo
    | if $mode=="forge" then
        [$raw | to_entries[] | select(.key=="forge" or .key=="forgeHost")
          | {file:"repo",key:.key,path:[.key],active:true,value:.value}]
      elif $mode=="task-limits" then
        def ceiling($p):
          if $repo|present($p) then $repo|getpath($p)
          | if type=="number" and .>0 and .==floor and isfinite then .
            else "\($p|join(".")) must be a positive integer" | stop end
          else null end;
        {taskAllowance:ceiling(["taskAllowance"]),work:ceiling(["work","cap"]),
         triageInbox:ceiling(["triageInbox","cap"]),mergeDeps:ceiling(["mergeDeps","cap"]),
         disabled:[("work","triageInbox","mergeDeps") | select($repo[.]==false)]}
      elif $mode=="attended" then $attended
      else
        ($facts | with_entries(.key as $k | ($k|split(".")) as $p
          | select($repo[$p[0]]!=false)
          | if ($k | IN("verify","docs.url","pr.base","language","work.branch"))
              and ($repo|present($p)) and ($repo|getpath($p))!=null
            then .value={value:($repo|getpath($p)),source:$layer} elif $explicit then empty else . end)) as $resolved
        | ($migration + {unresolved:[$resolved|to_entries[] | select(.value=={}) | .key]}) as $info
        | (reduce ($resolved|to_entries[] | select(.value!={} and (.key|IN("toolchain","forge")|not))) as $r
            ($repo;setpath($r.key|split(".");$r.value.value))) as $settings
        | ($explicit==false and $repo.work!=false and (($repo.issue | objects | .tracker | type=="string") // false)
            and ($repo|present(["work","tracker"])|not)) as $inherit
        | (if $inherit then $settings|.work.tracker=.issue.tracker else $settings end) as $out
        | if $mode=="detect" then $info+{values:($resolved|map_values(.value)),sources:($resolved|map_values(.source))}
          elif $mode=="config" then $out
          elif $mode=="grant-evidence" then {config:$out,committed:(if $layer=="repo" then $repo else {} end)}
          elif $mode=="get" then
            (try ($out|getpath($key|split("."))) catch null)
            | if .==null then $default | select(.!="")
              else (if type=="array" then .[] else . end) | if type=="string" then . else tojson end end
          else $info + {keys:[$out|leaves|select(length>0) as $p
              | ($resolved[$p|join(".")].source // $layer) as $source
              | {path:$p,layer:(if $source=="default" or $source==$layer then $source else "detected" end)}
              + (if $inherit and $p==["work","tracker"] then {sourcePath:["issue","tracker"]} else {} end)]}
            + (if $mode=="with-provenance" then {config:$out} else {} end)
          end
      end)
  '
}
if [ "$mode" != forge ]; then
  resolve
else
  legacy=$(resolve)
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
  # Match rewritten URLs exactly. Web ports identify projects, SSH ports identify endpoints.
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
        # URLs on stdin may contain credentials.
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
