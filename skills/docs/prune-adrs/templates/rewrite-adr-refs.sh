#!/bin/sh
# rewrite-adr-refs.sh — apply a reviewed ADR prune map to a repository, mechanically.
#
# Resolve repo-wide references against the files containing them. Apply the map, remove the
# chosen records and index rows, write the migration protocol and check the remaining links.
#
# Usage:  sh rewrite-adr-refs.sh [MODE] [OPTIONS] MAP
#         sh rewrite-adr-refs.sh --renumber [--apply] [--diff] [OPTIONS]
# Modes:
#   (default)   dry run: report what would change, touch nothing
#   --apply     rewrite references, delete removed records and their index rows, append the
#               batch to the migration protocol, then check
#   --check     report every reference to a removed id, every link into the log that does
#               not resolve (record, slug, locale or #anchor), a removed record still present
#               and a survivor that now cites itself
#   All three also note unhandled mentions of removed filenames while the records exist.
#   --cites     list citations of trimmed and split records for review
#   --reworded  compare affected sentences against committed text (--base, default HEAD).
#               See REFERENCE.md for pointer, new-page and negation handling.
#   --renumber  close the gaps: renumber every record of the log 1..N in order, rename the
#               files in every locale tree and rewrite every reference repo-wide in one pass
# Options:
#   --diff             with a dry run, print a unified diff per changed file
#   --base=REV         --reworded compares against REV; it must resolve
#   --log=DIR          the log directory (default docs/99.adr); DIR's siblings' DIR-named
#                      children are its locale trees (docs/<locale>/99.adr). One that is neither
#                      named like a locale nor holds only file names DIR has too is a log of its
#                      own: every mode stops until --exclude names it. Its links are still read:
#                      one to a record this run removes or renumbers is named, and refused before
#                      any write
#   --width=N          digits per id (default: read from the log's file names, else 4)
#   --route=PATH       the site route the log renders under (default /adr/)
#   --repo-url=PREFIX  an absolute URL prefix that maps to the repo root (repeatable). The
#                      origin remote's GitHub/GitLab blob/tree/raw URLs are recognised anyway
#   --site-url=ORIGIN  an absolute URL origin that maps to the site root (repeatable)
#   --batch=NAME       the protocol's batch name (default: the map's file name)
#   --fragments=drop   let a move collapse links with a #fragment onto the page top
#   --exclude=PATH     leave PATH out (repeatable): a vendored tree, an imported log. Nothing
#                      under it is rewritten, removed, renamed or checked, but for the links of
#                      a log beside DIR (--log). Refused where it covers a record of the log
#                      itself, or part of a locale tree
#
# MAP is tab-separated, one record per line, `#` comments and blank lines ignored:
#   <id> <TAB> <action> [<TAB> <target> [<TAB> <label>]]
#   keep              the record stays; no reference changes
#   trim [<pages>]    the same; <pages> (comma-separated repo paths) are the pages its
#                     sentences moved to, which --reworded checks too
#   split [<ids>]     the record stays; <ids> (comma-separated) are the records split off it,
#                     which --reworded checks against the record's committed text
#   merge  <id>       references move to the surviving record <id>
#   move   <href> <label>
#                     references move to a page: a link becomes <href>, a bare `ADR-NNNN`
#                     becomes <label>. Use a repo file for file links or a verified site path
#                     for site links. Include the locale and route prefix in a site target
#                     where the old route used them. Origin, forge ref and query carry over.
#                     If one target cannot preserve every link, fix the individual links
#                     in the approved diff before running the map. <label> may not name a
#                     record this map removes: nothing could tell it from an old id
#   drop              allowed only for a record nothing references; refused before any write
#
# Another --log in docs/, or one whose map moves a record into docs/99.adr, shares the route /adr/
# (the default) with the records there. With a map a site route is then this log's only when id and
# slug both match one of its records; one with a removed id that fits both logs or neither is
# refused before any write. A log in another docs tree is a site of its own.
# A site route to a record that moves into docs/99.adr stays a site route: that record's own, in
# the locale of the link where docs/<locale>/99.adr has the record.
#
# The protocol is <log>/migration.tsv: every applied map row — trims, splits and keeps as
# much as removals — and every renumbering, with the batch and the commit it was applied to,
# each row once: a map it already holds is refused. It is never scanned or rewritten, and it
# is deleted by hand, in its own commit, once every reviewer has signed the migration off.
#
# Exit: 0 done / clean · 1 a finding: references or dead links remain, a sentence was
# reworded, or an apply was refused before writing · 2 invalid usage or map, or a run that
# could not finish its reading: a failed search, a tracked file that is not checked out, an
# unreadable file, a failed engine, two records with one id, or files an interrupted run left
# behind. A signal ends the run (129, 130, 143).
# POSIX sh, sed and awk only; no GNU-only flags. Runs under LC_ALL=C.

set -eu
LC_ALL=C
export LC_ALL

mode=dry diff=0 map= base=HEAD log=docs/99.adr width= route=/adr/ batch= fragments=keep
nl='
'
user_repo_urls= site_urls= excludes=
for arg in "$@"; do
  case $arg in
  --apply) [ "$mode" = renumber ] && mode=renumber-apply || mode=apply ;;
  --check) mode=check ;;
  --cites) mode=cites ;;
  --reworded) mode=reworded ;;
  --renumber) [ "$mode" = apply ] && mode=renumber-apply || mode=renumber ;;
  --diff) diff=1 ;;
  --base=?*) base=${arg#--base=} ;;
  --log=?*) log=${arg#--log=}; log=${log%/} ;;
  --width=?*) width=${arg#--width=} ;;
  --route=?*) route=${arg#--route=} ;;
  --repo-url=?*) user_repo_urls="$user_repo_urls${arg#--repo-url=}$nl" ;;
  --site-url=?*) site_urls="$site_urls${arg#--site-url=}$nl" ;;
  --batch=?*) batch=${arg#--batch=} ;;
  --fragments=drop) fragments=drop ;;
  --exclude=?*) excludes="$excludes${arg#--exclude=}$nl" ;;
  -*) echo "unknown option: $arg" >&2; exit 2 ;;
  *) [ -z "$map" ] || { echo "one MAP only" >&2; exit 2; }; map=$arg ;;
  esac
done
case $mode in
renumber | renumber-apply) [ -z "$map" ] || { echo "--renumber takes no MAP" >&2; exit 2; } ;;
*)
  [ -n "$map" ] || { echo "usage: sh rewrite-adr-refs.sh [--apply|--check|--cites|--reworded|--renumber] [options] MAP" >&2; exit 2; }
  [ -f "$map" ] || { echo "map not found: $map" >&2; exit 2; }
  case $map in /*) ;; *) map="$(pwd)/$map" ;; esac
  if [ -z "$batch" ]; then batch=${map##*/}; batch=${batch%.*}; fi ;;
esac
case $route in /*/) ;; *) echo "--route must start and end with /: $route" >&2; exit 2 ;; esac

top=$(git rev-parse --show-toplevel 2>/dev/null) || { echo "not inside a git repository" >&2; exit 2; }
cd "$top"
# Every path is compared in the form git lists it: from the top, no `./`, `..` or `//`.
log=$(printf '%s\n' "${log#"$top/"}" | awk '{
  n = split($0, a, "/"); k = 0
  for (i = 1; i <= n; i++) {
    if (a[i] == "" || a[i] == ".") continue
    if (a[i] == ".." && k > 0 && s[k] != "..") k--; else s[++k] = a[i]
  }
  out = k ? s[1] : "."; for (i = 2; i <= k; i++) out = out "/" s[i]
  print out }')
[ -d "$log" ] || { echo "no $log in $top" >&2; exit 2; }
logbase=${log##*/}
case $log in */*) logparent=${log%/*}; lp="$logparent/" ;; *) logparent=.; lp= ;; esac
protocol="$log/migration.tsv"
# What an applying run is about to do and the files it adds, written down before it does it
# and removed once the protocol holds it. A run cut short has recorded nothing else.
journal="$protocol.pending"

if [ -z "$width" ]; then
  width=4
  for f in "$log"/[0-9]*-*.md; do
    [ -f "$f" ] || continue
    n=${f##*/}; n=${n%%-*}; width=${#n}; break
  done
fi
case $width in '' | *[!0-9]*) echo "--width must be a number" >&2; exit 2 ;; esac

work=$(mktemp -d)
pending= # the temp file beside a target while that target is being replaced
cleanup() {
  rm -rf "$work"
  [ -z "$pending" ] || rm -f "$pending"
}
trap cleanup EXIT
# A signal ends the run. A handler that only cleaned up returned to the script, which then
# carried on without its work directory and wrote empty files over the ones it was replacing.
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

# What an interrupted run can leave behind. Which files it had reached is on record nowhere,
# and a file rewritten twice can end up citing another record: no mode goes on from there.
parked=$(for f in "$log"/*.renumber-tmp "$lp"*/"$logbase"/*.renumber-tmp; do if [ -f "$f" ]; then printf '%s\n' "$f"; fi; done)
stray=$(git ls-files --others --exclude-standard -- ':(glob)**/*.rewrite-tmp.*' 2> /dev/null || true)
if [ -e "$journal" ] || [ -n "$parked$stray" ]; then
  echo "an interrupted run left files behind; restore the tree with git (git restore :/), remove these, then start again:" >&2
  {
    [ ! -e "$journal" ] || sed -n 's/^# new: //p' "$journal"
    printf '%s\n%s\n' "$parked" "$stray"
  } | sort -u | while IFS= read -r f; do if [ -e "$f" ]; then printf '%s\n' "$f"; fi; done >&2
  [ ! -e "$journal" ] || echo "$journal" >&2
  exit 2
fi

ere_escape() { printf '%s' "$1" | sed 's/[].[\\*^$+?(){}|/]/\\&/g'; }

# URL prefixes the engine resolves: repo-root prefixes (R) and site origins (S).
: > "$work/urls"
remote=$(git remote get-url origin 2>/dev/null || true)
scheme= port=
case $remote in
http://* | https://* | ssh://* | git+ssh://* | ssh+git://*)
  address=${remote#*://}; path=${address#*/}; host=${address%%/*}; host=${host##*@}
  case $remote in
    http://*) scheme=http; port='(:80)?' ;;
    https://*) scheme=https; port='(:443)?' ;;
  esac
  case $scheme:$host in
    http:*:80 | https:*:443) ;;
    http:*:* | https:*:*) port=$(ere_escape ":${host##*:}") ;;
  esac
  host=${host%%:*} ;;
*://*) host= path= ;;
*:*) path=${remote#*:}; host=${remote%%:*}; host=${host##*@} ;;
*) host= path= ;;
esac
case $host in ''|*[!A-Za-z0-9.-]*) host= ;; esac
if [ -n "$host" ] && [ -n "$path" ]; then
  path=${path%/}; path=${path%.git}
  host_pattern=$(ere_escape "$host" | awk '{
    for (i=1; i<=length($0); i++) {
      c=substr($0,i,1)
      if (c ~ /[a-zA-Z]/) printf "[%s%s]", tolower(c), toupper(c)
      else printf "%s", c
    }
  }')
  if [ -n "$scheme" ]; then
    prefix="$scheme://$host_pattern$port"
  else
    prefix="(http://$host_pattern(:80)?|https://$host_pattern(:443)?)"
  fi
  printf 'R\t%s/%s/(-/)?(blob|tree|raw)/[^/]+/\n' "$prefix" "$(ere_escape "$path")" >> "$work/urls"
fi
printf '%s' "$user_repo_urls" | while IFS= read -r u; do
  [ -n "$u" ] && printf 'R\t%s\n' "$(ere_escape "${u%/}/")"
done >> "$work/urls"
printf '%s' "$site_urls" | while IFS= read -r u; do
  [ -n "$u" ] && printf 'S\t%s\n' "$(ere_escape "${u%/}")"
done >> "$work/urls"

# Every file under an --exclude path. A repository inside this one is listed as its directory.
# Both lists are split on newlines only and without globbing, so a path with a space or a star
# reaches git as written.
: > "$work/excluded.z"
oldifs=$IFS; IFS=$nl; set -f
for x in $excludes; do
  git ls-files -z --cached --others -- ":()${x%/}" >> "$work/excluded.z" || { echo "--exclude: git cannot read '$x'" >&2; exit 2; }
done
set +f; IFS=$oldifs
tr '\000' '\n' < "$work/excluded.z" > "$work/excluded"

# The records of docs/99.adr, locale trees included, and whether this is another log on their site.
for f in docs/99.adr/[0-9]*-*.md docs/*/99.adr/[0-9]*-*.md; do
  if [ -f "$f" ]; then printf '%s\n' "$f"; fi
done > "$work/landed"
: > "$work/house"
if [ "$log" != docs/99.adr ] && [ "${route%/adr/}" != "$route" ] && [ -n "$map" ] && {
  case "$log" in docs/*/docs/*) false ;; docs/*) ;; *) false ;; esac ||
  awk -F '\t' '$2 == "move" && $3 ~ /^(\.\/)?docs\/([^\/]+\/)?99\.adr\// { n = 1 } END { exit !n }' "$map"; }; then
  cat "$work/landed" > "$work/house"
fi

# --- tables: every record in every locale tree, and the anchors each one defines ---------
tables() {
  : > "$work/left-out"
  {
    for f in "$log"/*.md; do [ -f "$f" ] && printf '%s\n' "$f"; done
    for f in "$lp"*/"$logbase"/*.md; do [ -f "$f" ] && printf '%s\n' "$f"; done
  } | awk -v W="$width" -v LOG="$log" -v EXCLUDED="$work/excluded" -v LEFTOUT="$work/left-out" '
    function excluded(p) { # the path itself, or a directory above it
      sub(/^\.\//, "", p); gsub(/\/\.\//, "/", p) # --log=.
      while (1) { if (p in EX) return 1; if (!sub(/\/[^\/]*$/, "", p)) return 0 }
    }
    BEGIN { while ((getline l < EXCLUDED) > 0) { sub(/\/$/, "", l); EX[l] = 1 } }
    { n = split($0, p, "/"); b = p[n]; d = substr($0, 1, length($0) - length(b) - 1)
      if (b !~ /^[0-9]+-.+\.md$/) next
      id = substr(b, 1, index(b, "-") - 1); if (length(id) != W) next
      slug = substr(b, length(id) + 2); slug = substr(slug, 1, length(slug) - 3)
      loc = ""; if (d != LOG) { loc = d; sub(/\/[^\/]*$/, "", loc); sub(/^.*\//, "", loc) }
      if (excluded($0)) { printf "%s\t%s\t%s\t%s\n", loc, id, slug, $0 > LEFTOUT; next }
      printf "%s\t%s\t%s\t%s\n", $0, id, slug, loc }
  ' > "$work/records" || { echo "could not list the records of $log" >&2; exit 2; }
  cut -f1 "$work/records" > "$work/record-paths"
  # The pages of each log left out, whatever its numbering, changelogs and what git ignores aside:
  # read for their links into this one only.
  for d in "$lp"*/"$logbase"; do
    for f in "${d%/.}"/[0-9]*-*.md; do # one record left out makes it such a log
      grep -qxF -e "$f" "$work/excluded" || continue
      git ls-files -z --cached --others --exclude-standard -- ":()$d" || exit 2
      break
    done
  done > "$work/apart.z"
  tr '\000' '\n' < "$work/apart.z" | sort -u | while IFS= read -r f; do
    case ${f##*/} in CHANGELOG*) ;; *.md | *.mdx | *.markdown)
      if [ -f "$f" ] && grep -qxF -e "$f" "$work/excluded"; then printf '%s\n' "$f"; fi ;;
    esac
  done > "$work/apart"
  : > "$work/anchors"
  if [ -s "$work/record-paths" ]; then
    # GitHub-style heading slugs (ASCII punctuation dropped, other bytes kept), explicit
    # {#id} heading attributes and id="…" anchors. A renderer with other rules needs its build.
    while IFS= read -r f; do
      awk -v F="$f" '
        { sub(/\r$/, "") }
        /^(```|~~~)/ { fence = !fence; next }
        fence { next }
        /^#+[ \t]/ {
          h = $0; sub(/^#+[ \t]+/, "", h); sub(/[ \t]+#+[ \t]*$/, "", h)
          if (match(h, /\{#[^}]+\}[ \t]*$/)) { a = substr(h, RSTART + 2); sub(/\}[ \t]*$/, "", a); print F "\t" a; next }
          h = tolower(h); gsub(/[!-,.\/:-@[-^`{-~]/, "", h); gsub(/[ \t]/, "-", h)
          if (seen[h]++) h = h "-" (seen[h] - 1)
          print F "\t" h
        }
        { s = $0; while (match(s, /id="[^"]+"/)) { print F "\t" substr(s, RSTART + 4, RLENGTH - 5); s = substr(s, RSTART + RLENGTH) } }
      ' "$f" >> "$work/anchors" || { echo "could not read the anchors of $f" >&2; exit 2; }
    done < "$work/record-paths"
  fi
}
rec_of() { awk -F '\t' -v i="$1" '$2 == i && $4 == "" { print $1; exit }' "$work/records"; }
slug_of() { awk -F '\t' -v i="$1" '$2 == i && $4 == "" { print $3; exit }' "$work/records"; }
isid() { case $1 in *[!0-9]*) return 1 ;; esac; [ ${#1} -eq "$width" ]; }

# --- scan: the files that may reference the log, NUL-safe, a failed search is fatal -----
# Every text file git does not ignore — tracked, and untracked too, since the pages a batch
# writes are new when the script runs — except changelogs (released history) and the
# protocol (it names the old ids on purpose).
scoped() { # git "$@" over the searched paths
  set -- "$@" -- . ':(glob,exclude)**/CHANGELOG*' ':(glob,exclude)CHANGELOG*' ":(exclude)$protocol" ":(exclude)$protocol.pending"
  oldifs=$IFS; IFS=$nl; set -f
  for x in $excludes; do set -- "$@" ":(exclude)$x"; done
  set +f; IFS=$oldifs
  git "$@"
}
# A tracked file a sparse checkout leaves out is one no search here opens, and under an
# --exclude it is one no record table knows.
complete() {
  git ls-files -t -z > "$work/index.z" || { echo "could not list the tracked files" >&2; exit 2; }
  tr '\000' '\n' < "$work/index.z" | sed -n 's/^S //p' | while IFS= read -r f; do
    [ -e "$f" ] || [ -L "$f" ] || printf '%s\n' "$f"
  done > "$work/omitted"
  [ -s "$work/omitted" ] || return 0
  echo "$(wc -l < "$work/omitted" | tr -d ' ') tracked files are not checked out, so a reference in them would go unseen; check them out first (git sparse-checkout disable). The first:" >&2
  sed -n 1,5p "$work/omitted" >&2
  exit 2
}
scan() { # $1 = ERE prefilter
  # Twice: with --untracked git leaves out a tracked file that an ignore rule matches.
  set +e
  scoped grep -z -l -I -E "$1" > "$work/files.z" 2> "$work/grep.err"
  rc=$?
  scoped grep --untracked -z -l -I -E "$1" >> "$work/files.z" 2>> "$work/grep.err"
  rc2=$?
  set -e
  [ "$rc2" -le 1 ] || rc=$rc2
  # Status 0 and 1 are "found" and "found nothing" — and git answers with either of them
  # while telling stderr about a file it could not open. A file it could not read is a file
  # whose references it did not see, so anything on stderr is a failed scan.
  if [ "$rc" -gt 1 ] || [ -s "$work/grep.err" ]; then echo "search failed:" >&2; cat "$work/grep.err" >&2; exit 2; fi
  # Counted, never captured: a command substitution drops trailing newlines, so a name whose
  # only offence was a newline read as no offence, and the list below split it into two
  # paths that do not exist — the file was never scanned and its reference survived a drop.
  odd=$(tr -cd '\n\t' < "$work/files.z" | wc -c)
  if [ "$((odd + 0))" -gt 0 ]; then
    echo "a file name holds a newline or a tab; rename it first (a newline shows as ?):" >&2
    tr '\n\000' '?\n' < "$work/files.z" | grep "[?$(printf '\t')]" >&2 || true
    exit 2
  fi
  tr '\000' '\n' < "$work/files.z" | awk '!seen[$0]++' > "$work/files"
}
# A path written as text — in code, a comment, backticks — when it names the log or its route.
bracket() { printf '%s' "$1" | sed 's/[.+*?(){}|$]/[&]/g'; }
leaf=${route%/}; leaf=/${leaf##*/}/
barepath="[A-Za-z0-9_.~/:@%+-]*($(bracket "$leaf")|$(bracket "$logbase")/)[0-9]+-[A-Za-z0-9_.-]*(#[A-Za-z0-9_-]+)?"
# The prefilter admits whatever a record's file name may be: the tables accept any slug after
# the dash, so this must too — `0001-2fa.md` is a record, and a prefilter that wanted a letter
# there never opened the file that linked to it.
slug1='[^/[:space:]]'
any_ref="ADR-[0-9]{$width}([^0-9]|\$)|(^|[^A-Za-z0-9])[0-9]{$width}-$slug1"

# --- the engine: resolve every link and token, then rewrite, check or list --------------
cat > "$work/engine.awk" <<'AWK'
function lastslash(s,   i) { for (i = length(s); i > 0; i--) if (substr(s, i, 1) == "/") return i; return 0 }
function isid(s) { return length(s) == W && s ~ /^[0-9]+$/ }
function normalize(p,   n, a, i, k, st, out) {
  n = split(p, a, "/"); k = 0
  for (i = 1; i <= n; i++) {
    if (a[i] == "" || a[i] == ".") continue
    if (a[i] == "..") { if (k > 0 && st[k] != "..") k--; else st[++k] = ".."; continue }
    st[++k] = a[i]
  }
  out = ""; for (i = 1; i <= k; i++) out = out (i > 1 ? "/" : "") st[i]
  return out
}
function relpath(from, to,   nf, nt, a, b, i, j, out) {
  nf = (from == "." || from == "") ? 0 : split(from, a, "/"); nt = split(to, b, "/")
  i = 1; while (i <= nf && i < nt && a[i] == b[i]) i++
  out = ""; for (j = i; j <= nf; j++) out = out "../"
  for (j = i; j <= nt; j++) out = out b[j] (j < nt ? "/" : "")
  return out
}
function loglocale(d,   pre, rest) { # locale of a log dir: "" default, SUBSEP when d is no log dir
  if (d == LOG) return ""
  pre = (LOGPARENT == "." ? "" : LOGPARENT "/")
  if (substr(d, 1, length(pre)) != pre) return SUBSEP
  rest = substr(d, length(pre) + 1)
  if (index(rest, "/") && substr(rest, index(rest, "/") + 1) == LOGBASE && substr(rest, 1, index(rest, "/") - 1) !~ /\//) return substr(rest, 1, index(rest, "/") - 1)
  return SUBSEP
}
function seg(b) { # an id-slug segment: sets CI, CS, SUF
  SUF = ""
  if (b ~ /\.md$/) { SUF = ".md"; b = substr(b, 1, length(b) - 3) }
  if (b !~ /^[0-9]+-[^\/]+$/) return 0
  CI = substr(b, 1, index(b, "-") - 1); if (!isid(CI)) return 0
  CS = substr(b, length(CI) + 2); return 1
}
function resolve_repo(p,   n, d, b, loc) {
  p = normalize(p); n = lastslash(p)
  d = n ? substr(p, 1, n - 1) : "."; b = n ? substr(p, n + 1) : p
  loc = loglocale(d); if (loc == SUBSEP || !seg(b) || ((loc, CI, CS) in LEFT)) return "none"
  CL = loc; CP = d "/" CI "-" CS ".md"; return "rec"
}
function housed(id,   t) { # the id-slug of the docs/99.adr record a move targets, else ""
  t = substr(TGT[id], 1, 1) == "/" ? "" : normalize(TGT[id])
  return t ~ /^docs\/99\.adr\/[0-9]+-[^\/]+\.md$/ ? substr(t, 13, length(t) - 15) : ""
}
function resolve_route(r,   loc, rest, here, there) {
  loc = ""
  if (substr(r, 1, length(ROUTE)) != ROUTE) {
    if (!match(r, /^\/[A-Za-z][A-Za-z](-[A-Za-z0-9]+)?\//)) return "none"
    loc = substr(r, 2, RLENGTH - 2); r = substr(r, RLENGTH)
    if (substr(r, 1, length(ROUTE)) != ROUTE) return "none"
  }
  rest = substr(r, length(ROUTE) + 1)
  if (index(rest, "/") || !seg(rest) || ((loc, CI, CS) in LEFT)) return "none"
  CL = loc; CP = ""
  if (!SHARED) return "route"
  here = ((loc SUBSEP CI) in REC) && RSLUG[loc SUBSEP CI] == CS; there = ((loc, CI, CS) in HOUSE)
  if (there && (!here || (MODE == "apart" && housed(CI) == CI "-" CS))) return "house"
  if (MODE != "rewrite" || (here && !there)) return "route"
  return here && housed(CI) == CI "-" CS ? "route" : "either" # moved under its old name
}
function unclear_route(r,   p, path) {
  # Menu entries and prose may omit or change the published route prefix.
  p = index(r, ROUTE)
  if (p == 1) return "none"
  if (p) path = substr(r, p + length(ROUTE))
  else if (p = index(r, LEAF)) path = substr(r, p + length(LEAF))
  if (!seg(path) || !(CI in REWRITE)) return "none"
  if (!((CI, CS) in HERE)) {
    if ((CI, CS) in OWN) return "none"
    if (LOG != "docs/99.adr" && r == "/adr/" CI "-" CS && ("docs/99.adr/" CI "-" CS ".md" in LANDED)) return "house"
  }
  return "unmappedroute"
}
function classify(path,   r) {
  ROOTED = 0; URLPREFIX = ""; r = classify_(path)
  if (!BARE || path ~ /^[A-Za-z][A-Za-z0-9+.-]*:/) return r
  if (substr(path, 1, 1) == "/") ROOTED = (r == "rec")
  else if (r == "none") { r = resolve_repo(path); ROOTED = 1 }
  return r
}
function pinned(prefix) { # a repo URL at a full commit id: that commit keeps its file names
  sub(/\/$/, "", prefix); sub(/^.*\//, "", prefix)
  return (length(prefix) == 40 || length(prefix) == 64) && prefix !~ /[^0-9A-Fa-f]/
}
function classify_(path,   i, r, n, longest) {
  if (path ~ /^[A-Za-z][A-Za-z0-9+.-]*:/) {
    for (i = 1; i <= NR_; i++) if (match(path, "^(" RU[i] ")")) {
      n = RLENGTH; URLPREFIX = substr(path, 1, n)
      return pinned(URLPREFIX) ? "none" : resolve_repo(substr(path, n + 1))
    }
    longest = 0
    for (i = 1; i <= NS_; i++) if (match(path, "^(" SU[i] ")/") && RLENGTH > longest) longest = RLENGTH
    if (longest) {
      URLPREFIX = substr(path, 1, longest - 1); r = substr(path, longest)
      n = resolve_route(r); return n == "none" ? unclear_route(r) : n
    }
    if (match(path, /adr\/[0-9]+-/)) { CI = substr(path, RSTART + 4, RLENGTH - 5); if (isid(CI)) return "url" }
    return "none"
  }
  if (substr(path, 1, 1) == "/") {
    r = resolve_route(path); if (r != "none") return r
    if (resolve_repo(substr(path, 2)) == "rec") return "rec"
    return unclear_route(path)
  }
  return resolve_repo(DIR == "." ? path : DIR "/" path)
}
function wanted(id) { return MODE == "check" ? (id in REMOVED) : MODE == "cites" ? (id in KEPT) : (id in REWRITE) }
function ev(kind, id) { printf "%s\t%s\t%s\t%d\t%s\n", kind, id, FILE, LN, LINE > EVENTS }
function cite(id) { if (id != FREC) ev("cite", id) }
function checklink(k, frag,   key, a) {
  if (CI in REMOVED) { ev("remains", CI); return }
  # Outside a document, or written as a bare path, a link may be an example or a fixture: only
  # a removed id is a finding there. A document's links must resolve.
  if (BARE || !DOC) return
  key = CL SUBSEP CI
  if (!(key in REC) || (k == "rec" && REC[key] != CP) || (k == "route" && RSLUG[key] != CS)) { ev("deadfile", CI); return }
  if (length(frag) > 1) { a = substr(frag, 2); if (!((REC[key] SUBSEP a) in ANCH)) ev("deadanchor", CI) }
}
function apart(k,   key) { # a link out of a log left out: does it lose its record?
  key = CL SUBSEP CI
  if ((key in REC) && (k == "rec" ? REC[key] == CP : RSLUG[key] == CS)) { ev("apart", CI); return }
  # A removed record's name is unknown once it is gone, so its id decides, unless the link can
  # mean that log's own record.
  if ((CI in REMOVED) && !(CL in THEIRS) && !(k == "route" && ((CI, CS) in OWN))) ev("apart", CI)
}
function locale_tag(s) { # A translated page can exist before its first ADR.
  return (s in LOCALES) || s ~ /^[A-Za-z][A-Za-z][A-Za-z]?(-[A-Za-z][A-Za-z][A-Za-z][A-Za-z])?(-([A-Za-z][A-Za-z]|[0-9][0-9][0-9]))?$/
}
function file_locale(target, root,   loc) {
  if (index(target, root) != 1) return ""
  loc = substr(target, length(root) + 1); sub(/\/.*/, "", loc)
  return locale_tag(loc) ? loc : ""
}
function move_destination(k, path, ts,   target, locale, prefix, house, nextlocale) {
  target = TGT[CI]; locale = CL == "" ? "" : "/" CL
  if (k == "route") {
    house = housed(CI)
    if (house != "" && SUF == "") {
      if (CL == "" || (("docs/" CL "/99.adr/" house ".md") in LANDED))
        return URLPREFIX locale HOUSEROUTE house ts
      return ""
    }
    prefix = locale ROUTEBASE
    if (substr(target, 1, length(prefix)) != prefix) return ""
    nextlocale = substr(target, length(prefix) + 1)
    sub(/\/.*/, "", nextlocale)
    if (CL == "" && locale_tag(nextlocale)) return ""
    return URLPREFIX target
  }
  if (substr(target, 1, 1) == "/") return ""
  target = normalize(target)
  nextlocale = file_locale(target, LOGPARENT == "." ? "" : LOGPARENT "/")
  if (nextlocale == "") nextlocale = file_locale(target, "docs/")
  if (CL != nextlocale) return ""
  if (URLPREFIX != "") return URLPREFIX target
  if (substr(path, 1, 1) == "/") return "/" target
  return ROOTED ? target : relpath(DIR, target)
}
function handle(h,   frag, path, p, qs, ts, k, pre, target) {
  frag = ""; qs = ""; ts = ""
  p = index(h, "#"); if (p) { frag = substr(h, p); path = substr(h, 1, p - 1) } else path = h
  p = index(path, "?"); if (p) { qs = substr(path, p); path = substr(path, 1, p - 1) }
  if (path ~ /.\/$/) { ts = "/"; path = substr(path, 1, length(path) - 1) }
  if (path == "") return h
  k = classify(path)
  if (k == "none" || k == "house") return h
  if (k == "unmappedroute") {
    if (MODE == "apart") ev("apart", CI)
    if (MODE == "rewrite") ev(ACT[CI] == "move" ? "movedest" : "unsupported", CI)
    if (MODE == "check") ev("remains", CI)
    KNOWN = 1; return h
  }
  if (k == "either") { if (wanted(CI)) ev("either", CI); return h }
  if (k == "url") { if (wanted(CI)) ev("url", CI); return h }
  KNOWN = 1
  if (MODE == "apart") { if (CI in REWRITE) apart(k); return h }
  if (MODE == "cites") { if (CI in KEPT) cite(CI); return h }
  if (MODE == "check") { checklink(k, frag); return h }
  if (!(CI in REWRITE)) return h
  if (ACT[CI] == "drop") { ev("dropref", CI); return h }
  if (ACT[CI] == "move") {
    if (length(frag) > 1) ev("fragment", CI)
    target = move_destination(k, path, ts)
    if (target == "") { ev("movedest", CI); return h }
    return target qs (frag == "#" ? frag : "")
  }
  if (ACT[CI] == "merge" && NEW[CI] == FREC) ev("left", CI)
  pre = substr(path, 1, lastslash(path))
  return pre NEW[CI] "-" (NSLUG[CI] != "" ? NSLUG[CI] : CS) SUF ts qs frag
}
function hold(x) { PH[++NP] = x; OURS[NP] = KNOWN; KNOWN = 0; return "\034" NP "\035" }
function restore(s, bare,   out, n) { # bare: without the links this script resolved into the log
  out = ""
  while (match(s, /\034[0-9]+\035/)) { n = substr(s, RSTART + 1, RLENGTH - 2); out = out substr(s, 1, RSTART - 1) (bare && OURS[n] ? " " : PH[n]); s = substr(s, RSTART + RLENGTH) }
  return out s
}
function links(s, re, skip,   out, m, lead, h, stop) { # replace each href the regex finds
  out = ""
  while (match(s, re)) {
    m = substr(s, RSTART, RLENGTH); out = out substr(s, 1, RSTART - 1); s = substr(s, RSTART + RLENGTH)
    lead = substr(m, 1, skip); h = substr(m, skip + 1)
    if (skip == 2 && match(h, /^[ \t]+/)) { lead = lead substr(h, 1, RLENGTH); h = substr(h, RLENGTH + 1) }
    if (substr(h, 1, 1) == "<" && skip == 2) { lead = lead "<"; h = substr(h, 2) }
    # The full stop of the sentence a bare path ends. `0001-...` elides a name and stays whole.
    stop = ""; if (BARE && match(h, /[^.-]\.+$/)) { stop = substr(h, RSTART + 1); h = substr(h, 1, RSTART) }
    out = out lead hold(handle(h)) stop
  }
  return out s
}
function wiki(s,   m, id) { # [[…]] cannot be resolved: only reported
  while (match(s, /\[\[[^]]*\]\]/)) {
    m = substr(s, RSTART, RLENGTH); s = substr(s, RSTART + RLENGTH)
    if (match(m, /[0-9]+-/)) { id = substr(m, RSTART, RLENGTH - 1); if (isid(id) && wanted(id)) { if (MODE == "cites") cite(id); else ev("unsupported", id) } }
  }
}
function own(u,   i) { # an absolute URL into this repo or this site
  for (i = 1; i <= NR_; i++) if (match(u, "^(" RU[i] ")")) return !pinned(substr(u, 1, RLENGTH))
  for (i = 1; i <= NS_; i++) if (match(u, "^(" SU[i] ")/")) return 1
  return 0
}
function foreign(s,   out, m) { # a bare URL to somewhere else is held as written, token and all
  out = ""
  while (match(s, /[A-Za-z][A-Za-z0-9+.-]*:\/\/[^ \t<>"')]+/)) {
    m = substr(s, RSTART, RLENGTH); out = out substr(s, 1, RSTART - 1); s = substr(s, RSTART + RLENGTH)
    if (own(m)) { out = out m; continue }
    BARE = 1; out = out hold(handle(m)); BARE = 0
  }
  return out s
}
function tokens(s,   out, m, id, prev) {
  out = ""; prev = ""
  while (match(s, /ADR-[0-9]+/)) {
    if (RSTART > 1) prev = substr(s, RSTART - 1, 1)
    m = substr(s, RSTART, RLENGTH); out = out substr(s, 1, RSTART - 1); s = substr(s, RSTART + RLENGTH)
    id = substr(m, 5)
    # The token starts at a boundary: `MADR-0002` and `X_ADR-0002` name something else.
    if (prev ~ /[A-Za-z0-9_]/) { out = out m; prev = substr(m, length(m), 1); continue }
    prev = substr(m, length(m), 1)
    if (isid(id) && wanted(id)) {
      if (MODE == "cites") cite(id)
      else if (MODE == "check") ev("remains", id)
      else if (ACT[id] == "drop") ev("dropref", id)
      else if (ACT[id] == "move") m = LABEL[id]
      else m = "ADR-" NEW[id]
    }
    out = out m
  }
  return out s
}
function process(line,   s, pre, rest, lead, h) {
  NP = 0; s = line
  wiki(s)
  # A reference definition, in a quote or a list too — or the line a target was left for: the
  # line before ended in `[label]:` or `](`.
  if (match(s, DEF) || (WAITING && match(s, /^[ \t>]*/))) {
    pre = substr(s, 1, RLENGTH); rest = substr(s, RLENGTH + 1)
    if (match(rest, /^<?[^ \t>)]+/)) {
      h = substr(rest, 1, RLENGTH); lead = ""
      rest = substr(rest, RLENGTH + 1) # before handle, whose own matches move RLENGTH
      if (substr(h, 1, 1) == "<") { lead = "<"; h = substr(h, 2) }
      s = pre lead hold(handle(h)) rest
    }
  }
  WAITING = (line ~ (DEF "$") || line ~ /\]\([ \t]*$/)
  s = links(s, "\\]\\([ \t]*<?[^)> \t]+", 2)
  s = links(s, "href=\"[^\"]+", 6)
  s = links(s, "<[A-Za-z][A-Za-z0-9+.-]*:[^> \t]+", 1)
  s = foreign(s)
  BARE = 1; s = links(s, BAREPATH, 0); BARE = 0
  s = tokens(s); rest = restore(s, 1)
  for (h in GONE) if (index(rest, h)) { ev("left", substr(h, 1, W)); break }
  return restore(s, 0)
}
function delrow(line,   id) { # an index row of a removed record
  if (!ISINDEX || !match(line, /^\|[ \t]*\[ADR-[0-9]+\]/)) return 0
  id = substr(line, RSTART, RLENGTH); sub(/^.*ADR-/, "", id); sub(/\]$/, "", id)
  return (id in REMOVED)
}
BEGIN {
  FS = "\t"; ROUTEBASE = substr(ROUTE, 1, lastslash(substr(ROUTE, 1, length(ROUTE) - 1)))
  HOUSEROUTE = LOG == "docs/99.adr" ? ROUTE : ROUTEBASE "adr/"
  DEF = "^([ \t>]|[-*+][ \t]|[0-9]+[.)][ \t])*\\[[^]^][^]]*\\]:[ \t]*" # never a footnote, [^x]:
  while ((getline l < LANDEDLIST) > 0) LANDED[l] = 1
  while ((getline l < HOUSELIST) > 0) { # docs/99.adr/… or docs/<locale>/99.adr/…
    n = lastslash(l); if (!seg(substr(l, n + 1))) continue
    b = substr(l, 6, n - 6); sub(/\/?99\.adr$/, "", b); HOUSE[b, CI, CS] = 1; SHARED = 1
  }
  while ((getline l < RECORDS) > 0) {
    split(l, a, "\t"); REC[a[4] SUBSEP a[2]] = a[1]; RSLUG[a[4] SUBSEP a[2]] = a[3]; HERE[a[2], a[3]] = 1
    if (a[4] != "") LOCALES[a[4]] = 1
  }
  while ((getline l < ANCHORS) > 0) { split(l, a, "\t"); ANCH[a[1] SUBSEP a[2]] = 1 }
  while ((getline l < LEFTOUT) > 0) { split(l, a, "\t"); LEFT[a[1], a[2], a[3]] = 1; THEIRS[a[1]] = 1; OWN[a[2], a[3]] = 1 }
  while ((getline l < IDMAP) > 0) {
    split(l, a, "\t"); ACT[a[1]] = a[2]; NEW[a[1]] = a[3]; NSLUG[a[1]] = a[4]; TGT[a[1]] = a[5]; LABEL[a[1]] = a[6]
    if (a[2] == "merge" || a[2] == "move" || a[2] == "drop") REMOVED[a[1]] = 1
    if ((a[1] in REMOVED) || a[2] == "renumber") REWRITE[a[1]] = 1
    if (a[2] == "trim" || a[2] == "split") KEPT[a[1]] = 1
  }
  for (k in RSLUG) { split(k, a, SUBSEP); if (a[2] in REMOVED) GONE[a[2] "-" RSLUG[k] ".md"] }
  while ((getline l < URLS) > 0) { split(l, a, "\t"); if (a[1] == "R") RU[++NR_] = a[2]; else SU[++NS_] = a[2] }
  while ((getline f < FILES) > 0) {
    FILE = f; n = lastslash(f); DIR = n ? substr(f, 1, n - 1) : "."; b = n ? substr(f, n + 1) : f
    FREC = ""; if (loglocale(DIR) != SUBSEP && seg(b)) FREC = CI
    if (MODE != "apart" && (FREC in REMOVED)) continue # in a log left out the id is its own
    ISINDEX = (b == "index.md" && loglocale(DIR) != SUBSEP)
    DOC = (tolower(b) ~ /\.(md|mdx|markdown|html?|rst|adoc)$/)
    LN = 0; CH = 0; WAITING = 0; buf = ""; first = 1
    while ((got = (getline LINE < f)) > 0) {
      LN++
      # A CRLF file keeps its line endings: the carriage return is set aside for the
      # matching and put back on the way out. Left on the line it rode along as the last
      # byte of a link target, so `0002-old-b.md\r` lost its `.md` when it was rewritten.
      CR = ""; if (LINE ~ /\r$/) { CR = "\r"; LINE = substr(LINE, 1, length(LINE) - 1) }
      if (MODE == "rewrite" && delrow(LINE)) { CH = 1; continue }
      nl = process(LINE)
      if (nl != LINE) CH = 1
      if (MODE == "rewrite") { buf = buf (first ? "" : "\n") nl CR; first = 0 }
    }
    close(f)
    # A file the search named and this cannot read was not checked. Saying nothing would
    # turn "not looked at" into "no reference found".
    if (got < 0) { printf "cannot read: %s\n", f > "/dev/stderr"; UNREAD = 1 }
    if (MODE == "rewrite" && CH) { o = OUT "/" (++NO); printf "%s", buf > o; close(o); print NO "\t" f > MANIFEST }
  }
  close(EVENTS); close(MANIFEST)
  if (UNREAD) exit 3
}
AWK

engine() { # $1 = rewrite | check | cites | apart; reads $work/files and $work/idmap
  : > "$work/events"; : > "$work/manifest"; rm -rf "$work/out"; mkdir "$work/out"
  awk -v MODE="$1" -v W="$width" -v LOG="$log" -v LOGPARENT="$logparent" -v LOGBASE="$logbase" \
    -v ROUTE="$route" -v LEAF="$leaf" -v RECORDS="$work/records" -v ANCHORS="$work/anchors" -v LEFTOUT="$work/left-out" -v HOUSELIST="$work/house" -v LANDEDLIST="$work/landed" -v IDMAP="$work/idmap" \
    -v URLS="$work/urls" -v FILES="$work/files" -v OUT="$work/out" -v MANIFEST="$work/manifest" \
    -v EVENTS="$work/events" -v BAREPATH="$barepath" -f "$work/engine.awk" || {
    # Reported here, not left to `set -e`: the check runs in a condition, where a failed
    # command does not stop the script, and an engine that wrote no event reads as clean.
    echo "the engine failed before it finished (awk exit $?); nothing follows from its output" >&2
    exit 2
  }
}
report() { # $1 = kind, $2 = heading; prints path:line:text once per line, in scan order
  awk -F '\t' -v k="$1" '$1 == k && !seen[$3 FS $4]++ { t = $5; for (i = 6; i <= NF; i++) t = t FS $i; print $3 ":" $4 ":" t }' \
    "$work/events" > "$work/rep"
  [ -s "$work/rep" ] || return 1
  echo "$2"; cat "$work/rep"
  return 0
}
apart() { # a log left out keeps its text, so its links hold what they point at
  [ -s "$work/apart" ] || return 1
  cat "$work/apart" > "$work/files"
  engine apart
  report apart "links from a log left out to a record that goes or gets a new id — its owner settles them first:"
}

# --- the protocol: every row a run applied, once ---------------------------------------
# A map row is the same row on whatever commit it is applied: everything but the base column
# is compared. After a renumbering the same old id means another record, so only the rows
# below the last one count, and a renumbering's own rows are always new.
new_rows() { # the rows this run applies that the protocol does not hold
  sha=$(git rev-parse --short=12 HEAD 2> /dev/null || echo none)
  if [ "$mode" = renumber-apply ]; then
    awk -F '\t' -v s="$sha" '{ printf "renumber\t%s\t%s\trenumber\t%s\t\n", s, $1, $3 }' "$work/idmap" > "$work/new-rows"
    return
  fi
  awk -F '\t' -v b="$batch" -v s="$sha" '{ printf "%s\t%s\t%s\t%s\t%s\t%s\n", b, s, $1, $2, $3, $4 }' "$work/entries" > "$work/rows"
  held=$protocol; [ -e "$held" ] || held=/dev/null
  awk -F '\t' '
    { k = $1 FS $3 FS $4 FS $5 FS $6 }
    # By name, not by NR == FNR: with an empty first file that test is true for every
    # line of the second, and every row is "seen" before it was ever printed.
    FILENAME == ARGV[1] { if ($4 == "renumber") split("", seen); else if ($0 !~ /^#/) seen[k] = 1; next }
    !(k in seen)
  ' "$held" "$work/rows" > "$work/new-rows" || { echo "could not read $protocol" >&2; exit 2; }
}
protocol_append() {
  # Built beside the protocol and renamed over it: a run cut short leaves the old protocol
  # or the new one, never half of a row.
  pending="$protocol.rewrite-tmp.$$"
  if [ -s "$protocol" ]; then cat "$protocol"; else
    echo "# ADR migration protocol, written by prune-adrs' rewrite-adr-refs.sh: every old id and what"
    echo "# replaced it. Keep it until every reviewer has signed the migration off, then delete it in"
    echo "# its own commit."
    printf '# batch\tbase\tid\taction\ttarget\tlabel\n'
  fi > "$pending" && cat "$work/new-rows" >> "$pending" && mv -f "$pending" "$protocol" || {
    echo "could not write $protocol" >&2
    exit 2
  }
  pending=
}

# --- read and validate the map -------------------------------------------------------
bad=0
fail() { echo "map: $*" >&2; bad=1; }
complete
tables
# The log itself cannot be left out, and a locale tree only whole: a renumbering would hand an
# excluded record's id, or its very file name, to another one.
awk -F '\t' 'FILENAME == ARGV[1] { used[$4] = 1; next } $1 == "" || ($1 in used) { print $4 }' \
  "$work/records" "$work/left-out" > "$work/covered"
if [ -s "$work/covered" ]; then echo "--exclude covers records of the log being worked on:" >&2; cat "$work/covered" >&2; exit 2; fi
# A log of its own beside this one has its own 0001, which a map would remove with this log's.
awk -F '\t' '
  { n = $2 "-" $3 }
  NR == FNR { if ($4 == "") own[n] = 1; next }
  $4 == "" || (n in own) || $4 ~ /^([A-Za-z][A-Za-z]|ast|ckb|dsb|fil|hsb|kok|yue)([-_][A-Za-z0-9][A-Za-z0-9][A-Za-z0-9]?[A-Za-z0-9]?)*$/ { next }
  { d = $1; sub(/\/[^\/]*$/, "", d); if (!seen[d]++) print "--exclude=" d }
' "$work/records" "$work/records" > "$work/siblings"
if [ -s "$work/siblings" ]; then echo "logs beside $log that are no translation of it; leave each one out, on every run:" >&2; cat "$work/siblings" >&2; exit 2; fi
# A map names a record by its id alone, so an id two records of one tree share names neither.
awk -F '\t' '{ k = $4 FS $2; if (k in p) { if (p[k] != "") print p[k]; print $1; p[k] = "" } else p[k] = $1 }' "$work/records" > "$work/twice"
if [ -s "$work/twice" ]; then echo "records that share an id; give one of them a free id first:" >&2; cat "$work/twice" >&2; exit 2; fi
: > "$work/entries"; : > "$work/idmap"
case $mode in renumber | renumber-apply) ;; *)
  awk -F '\t' '/^[ \t]*(#|$)/ { next } { gsub(/\r$/, ""); printf "%s\t%s\t%s\t%s\n", $1, $2, $3, $4 }' "$map" > "$work/entries"
  cut -f1 "$work/entries" | sort | uniq -d > "$work/dupes"
  [ -s "$work/dupes" ] && fail "ids listed twice: $(tr '\n' ' ' < "$work/dupes")"
  case $mode in dry | apply)
    new_rows
    if [ -s "$work/entries" ] && [ ! -s "$work/new-rows" ]; then
      echo "refused: $protocol already holds every row of this map; nothing was written"; exit 1
    fi ;;
  esac
  while IFS="$(printf '\t')" read -r id action target label; do
    isid "$id" || { fail "not a $width-digit id: '$id'"; continue; }
    now=$(rec_of "$id")
    case $action in
    keep | trim | split)
      [ -n "$now" ] || fail "$id: no record $log/$id-*.md"
      if [ "$action" = trim ]; then
        oldifs=$IFS; IFS=,; set -f
        for p in $target; do [ -f "$p" ] || fail "$id: trim page $p does not exist"; done
        set +f; IFS=$oldifs
      fi
      if [ "$action" = split ] && [ -n "$target" ]; then
        for s in $(printf '%s' "$target" | tr ',' ' '); do
          isid "$s" || { fail "$id: split-off id '$s' is not $width digits"; continue; }
          [ -n "$(rec_of "$s")" ] || fail "$id: split-off record $s does not exist"
        done
      fi ;;
    merge)
      isid "$target" || { fail "$id: merge needs a $width-digit target id"; continue; }
      [ "$target" != "$id" ] || fail "$id: merges into itself"
      t_action=$(awk -F '\t' -v t="$target" '$1 == t { print $2 }' "$work/entries")
      case $t_action in '' | keep | trim | split) ;; *) fail "$id: merge target $target is itself $t_action" ;; esac
      [ -n "$(rec_of "$target")" ] || fail "$id: merge target $target has no record" ;;
    move)
      [ -n "$target" ] || fail "$id: move needs a target href"
      [ -n "$label" ] || fail "$id: move needs a label"
      case $target in
      //* | *\?* | *\#*) fail "$id: move target must be a site path or repository file without a query or fragment" ;;
      /*) ;;
      *) [ -f "$target" ] || fail "$id: move target $target does not exist" ;;
      esac ;;
    drop) ;;
    *) fail "$id: unknown action '$action'"; continue ;;
    esac
    case $action in merge | move | drop)
      case $mode in dry | apply) [ -n "$now" ] || fail "$id: no record $log/$id-*.md" ;; esac ;;
    esac
    case $action in
    merge) printf '%s\tmerge\t%s\t%s\t\t\n' "$id" "$target" "$(slug_of "$target")" ;;
    move) printf '%s\tmove\t\t\t%s\t%s\n' "$id" "$target" "$label" ;;
    *) printf '%s\t%s\t\t\t\t\n' "$id" "$action" ;;
    esac >> "$work/idmap"
  done < "$work/entries"
  case $mode in dry | apply)
    # The labels are read by the engine that will meet them in the tree.
    awk -F '\t' '$2 == "move" { print $4 }' "$work/entries" > "$work/labels"
    if [ -s "$work/labels" ]; then
      echo "$work/labels" > "$work/files"
      engine check
      awk -F '\t' '$1 == "remains" || $1 == "unsupported" { print $5 }' "$work/events" | sort -u > "$work/rep"
      while IFS= read -r l; do
        fail "the label '$l' names a record this map removes; mark an imported id (ADR-new-NNNN) until the import is checked"
      done < "$work/rep"
    fi ;;
  esac
  [ "$bad" -eq 0 ] || exit 2 ;;
esac
removed_ids=$(awk -F '\t' '$2 == "merge" || $2 == "move" || $2 == "drop" { print $1 }' "$work/idmap")

# --- cites -----------------------------------------------------------------------------
# A trimmed or split record keeps its id, so nothing dangles — but a citation elsewhere may
# lean on a sentence that left it. Which ones do is a reading; finding every candidate is not.
if [ "$mode" = cites ]; then
  awk -F '\t' '$2 == "trim" || $2 == "split" { print $1 }' "$work/idmap" > "$work/kept"
  if [ ! -s "$work/kept" ]; then echo "nothing to list: the map trims and splits no record"; exit 0; fi
  scan "$any_ref"
  engine cites
  while IFS= read -r id; do
    awk -F '\t' -v i="$id" '$1 == "cite" && $2 == i && !seen[$3 FS $4]++ { t = $5; for (j = 6; j <= NF; j++) t = t FS $j; print $3 ":" $4 ":" t }' "$work/events" > "$work/cites"
    echo "ADR-$id — $(wc -l < "$work/cites" | tr -d ' ') citing lines"
    cat "$work/cites"
  done < "$work/kept"
  exit 0
fi

# --- reworded --------------------------------------------------------------------------
# Every sentence a batch leaves on a record or a target page must be a deletion from a
# committed sentence that page or its sources had: its words, in order, a subsequence of it.
# That is a word-sequence check; whether a deletion kept the meaning is the reviewer's.
if [ "$mode" = reworded ]; then
  git rev-parse --verify --quiet "$base^{commit}" > /dev/null || { echo "--base: '$base' is not a revision" >&2; exit 2; }
  git ls-tree -r --name-only "$base" -- "$log/" > "$work/base-records"
  base_rec() { grep "^$log/$1-[^/]*\\.md\$" "$work/base-records" | head -n 1; }
  : > "$work/pairs"
  pair() { # $1 = target page, $2 = id whose committed record is a source
    s=$(base_rec "$2"); [ -n "$s" ] || { echo "$2: no record at $base" >&2; exit 2; }
    printf '%s\t%s\n' "$1" "$s" >> "$work/pairs"
  }
  while IFS="$(printf '\t')" read -r id action target label; do
    case $action in
    trim)
      pair "$(rec_of "$id")" "$id"
      oldifs=$IFS; IFS=,; set -f
      for p in $target; do IFS=$oldifs; pair "$p" "$id"; done
      set +f; IFS=$oldifs ;;
    split)
      pair "$(rec_of "$id")" "$id"
      for s in $(printf '%s' "$target" | tr ',' ' '); do pair "$(rec_of "$s")" "$id"; done ;;
    merge) pair "$(rec_of "$target")" "$id" ;;
    move) case $target in /*) echo "note: $id moves to a site path; its page is not compared" ;; *) pair "$target" "$id" ;; esac ;;
    esac
  done < "$work/entries"
  cat > "$work/reworded.awk" <<'AWK'
function item(line, fresh,   at) { # does a list item start here? COL: where the open text stands
  match(line, /^[ \t>]*/); at = RLENGTH; if (fresh) COL = at
  if (!match(line, /^[ \t>]*([-*+]|[0-9]+[.)])[ \t]/)) return 0
  # In running text only a 1 opens a numbered list: a wrapped line may start with "2019."
  if (!fresh && at >= COL && substr(line, at + 1) !~ /^([-*+]|1[.)])/) return 0
  COL = RLENGTH; return 1
}
function body(file, P,   line, got, n, st, np, cur, fence, title) {
  n = 0; st = 0; np = 0; cur = ""
  while ((got = (getline line < file)) > 0) {
    n++; sub(/\r$/, "", line)
    if (n == 1 && line == "---") { st = 1; continue }
    if (st == 1) {
      if (line == "---") { st = 2; P["title"] = title }
      else if (line ~ /^title:[ \t]+[^ \t#]/) title = 1
      continue
    }
    if (line ~ /^(```|~~~)/) { fence = !fence; continue }
    if (fence) continue
    if (line ~ /^[ \t]*$/ || line ~ /^#/) { if (cur != "") P[++np] = cur; cur = ""; if (line ~ /^#/) P[++np] = line; continue }
    if (item(line, cur == "")) { # it starts a unit, and its number is none of its words
      sub(/^[ \t>]*[0-9]+[.)][ \t]+/, "&\n", line); cur = cur "\n"
    }
    cur = cur (line ~ /^[ \t]*\|/ ? "\n" line "\n" : line " ") # a table row stands alone
  }
  if (got < 0) { printf "cannot read: %s\n", file > "/dev/stderr"; exit 3 }
  if (cur != "") P[++np] = cur
  close(file); return np
}
function sentences(P, np, S, X, isnew,   k, n, cur, h1, done, head, R, nr, r) {
  n = 0; h1 = isnew && SITE && P["title"]; done = 0
  for (k = 1; k <= np; k++) {
    head = 0
    if (P[k] ~ /^#/) {
      if (h1) done = 1
      if (P[k] ~ /^#([ \t]|$)/) {
        if (isnew && SITE) printf "H\t%s: %s\n", PAGE, P[k]
        else h1 = k
      }
      S[++n] = P[k]; X[n] = isnew; continue
    }
    if (isnew && h1 && !done && !pointer(P[k])) { head = !SITE || !index(P[k], "\n"); done = 1 }
    nr = split(P[k], R, "\n")
    for (r = 1; r <= nr; r++) {
      cur = R[r]
      while (match(cur, /[.!?][*_`")]*[ ]+/)) { S[++n] = substr(cur, 1, RSTART + RLENGTH - 1); X[n] = head; cur = substr(cur, RSTART + RLENGTH) }
      # A table's delimiter row, or the bar that closes a row, holds no words.
      if (cur ~ /[^ ]/ && cur !~ /^[ \t]*\|[ \t|:-]*$/) { S[++n] = cur; X[n] = head }
    }
  }
  return n
}
function delink(s,   out, m) { # a link counts as its text
  out = ""
  while (match(s, /\[[^]]*\]\([^)]*\)/)) { m = substr(s, RSTART, RLENGTH); out = out substr(s, 1, RSTART - 1) substr(m, 2, index(m, "](") - 2); s = substr(s, RSTART + RLENGTH) }
  return out s
}
function unlink(s) { gsub(/!?\[[^]]*\]\([^)]*\)/, " ", s); return s }
function norm(w) { gsub(/[.,;:!?)("*_`]+$/, "", w); gsub(/^[!("*_`>]+/, "", w); return tolower(w) }
function words(sent, arr,   n, i, raw, k, w) {
  n = split(sent, raw, /[ ]+/); k = 0
  for (i = 1; i <= n; i++) { w = norm(raw[i]); if (w != "") arr[++k] = w }
  return k
}
function subseq(a, na, b, nb,   i, j) { j = 1; for (i = 1; i <= nb && j <= na; i++) if (a[j] == b[i]) j++; return j > na }
function swap(s,   i, k, out, p) { # the map's own token rewrites, applied to committed text
  for (k = 1; k <= NSUB; k++) {
    out = ""
    while ((p = index(s, SFROM[k])) > 0 && substr(s, p + length(SFROM[k]), 1) !~ /[0-9]/) { out = out substr(s, 1, p - 1) STO[k]; s = substr(s, p + length(SFROM[k])) }
    s = out s
  }
  return s
}
function pointer(s,   raw, n, i, w) { # "Supersedes ADR-0007." and nothing beside it
  if (s !~ /^(> )?(\*\*)?(Partly )?([Ss]upersedes|[Ss]uperseded by)/) return 0
  n = split(unlink(s), raw, /[ ]+/)
  for (i = 1; i <= n; i++) {
    w = norm(raw[i])
    if (w == "" || w == "partly" || w == "supersedes" || w == "superseded" || w == "by" || w == "and") continue
    if (w ~ /^adr-?[0-9]+$/ || w ~ /^[0-9]+$/) continue
    return 0 # a word the pointer does not need is a word the batch wrote
  }
  return 1
}
function pointsonly(s,   raw, n, i, w) { # nothing around the link but the words that say where
  n = split(unlink(s), raw, /[ ]+/)
  for (i = 1; i <= n; i++) { w = norm(raw[i]); if (w != "" && !(w in PTR)) return 0 }
  return 1
}
BEGIN {
  # What a sentence may say besides its link and still be only a pointer. A word outside
  # this list is a word the batch wrote, and a link beside it does not make it a deletion.
  split("see also the this that it its is are was were now here there in at to on under of for and or rest remainder detail details rationale reasoning background history rules more full text lives live moved covered described documented explained continues continued page section record note notes docs convention design", t, " ")
  for (i in t) PTR[t[i]] = 1
  while ((getline l < SUBS) > 0) { split(l, t, "\t"); SFROM[++NSUB] = t[1]; STO[NSUB] = t[2] }
  split("not no never nor without unless only cannot don't doesn't isn't won't nothing none neither", t, " ")
  for (i in t) NEG[t[i]] = 1
  np = body(ARGV[1], P); nn = sentences(P, np, NS, NX, ISNEW)
  no = 0
  for (f = 2; f < ARGC; f++) {
    delete Q; delete QS; delete QX
    nq = body(ARGV[f], Q); m = sentences(Q, nq, QS, QX, 0)
    for (i = 1; i <= m; i++) OS[++no] = delink(swap(QS[i]))
  }
  for (s = 1; s <= nn; s++) {
    if (NX[s] || pointer(NS[s])) continue
    delete A; na = words(delink(NS[s]), A); if (na == 0) continue
    hit = 0
    for (o = 1; o <= no && !hit; o++) { delete B; nb = words(OS[o], B); if (subseq(A, na, B, nb)) hit = o }
    if (hit) {
      delete B; nb = words(OS[hit], B); delete HAS; for (i = 1; i <= na; i++) HAS[A[i]] = 1
      for (i = 1; i <= nb; i++) if ((B[i] in NEG) && !(B[i] in HAS)) { printf "N\t%s: %s\n", PAGE, substr(NS[s], 1, 160); break }
      continue
    }
    if (NS[s] ~ /\]\(/) { printf "%s\t%s: %s\n", (pointsonly(NS[s]) ? "L" : "C"), PAGE, substr(NS[s], 1, 160); continue }
    printf "F\t%s: %s\n", PAGE, substr(NS[s], 1, 160)
  }
  exit
}
AWK
  awk -F '\t' '$2 == "merge" { print "ADR-" $1 "\tADR-" $3 } $2 == "move" { print "ADR-" $1 "\t" $4 }' "$work/entries" > "$work/subs"
  : > "$work/found"; pages=0
  cut -f1 "$work/pairs" | awk '!seen[$0]++' > "$work/pages"
  while IFS= read -r t; do
    pages=$((pages + 1)); i=0; set --
    if git cat-file -e "$base:$t" 2> /dev/null; then isnew=0; git show "$base:$t" > "$work/src.0"; set -- "$work/src.0"; else isnew=1; fi
    awk -F '\t' -v t="$t" '$1 == t { print $2 }' "$work/pairs" | awk '!seen[$0]++' > "$work/srcs"
    while IFS= read -r s; do
      i=$((i + 1)); git show "$base:$s" > "$work/src.$i"; set -- "$@" "$work/src.$i"
    done < "$work/srcs"
    case ${t#./} in "$log"/*|*/99.adr/*|*/DESIGN.md) site=0 ;; docs/*.md) site=$isnew ;; *) site=0 ;; esac
    awk -v ISNEW="$isnew" -v SITE="$site" -v PAGE="$t" -v SUBS="$work/subs" -f "$work/reworded.awk" "$t" "$@" >> "$work/found" || { echo "could not compare $t" >&2; exit 2; }
  done < "$work/pages"
  echo "compared $pages pages against their committed text at $base"
  tab=$(printf '\t')
  listed() { sed -n "s/^$1$tab//p" "$work/found"; }
  if grep -q '^L' "$work/found"; then echo "sentences that only point at a link — review them as pointers:"; listed L; fi
  if grep -q '^N' "$work/found"; then echo "deletions that dropped a negation — review the meaning:"; listed N; fi
  open=0
  if grep -q '^H' "$work/found"; then echo "new docs pages use the frontmatter title as their sole H1:"; listed H; open=1; fi
  if grep -q '^C' "$work/found"; then
    # A link does not turn new prose into a pointer. These say something the committed text
    # did not, so the run is not clean until each is cut back to a pointer or to a deletion.
    echo "sentences that add words of their own around a link — rewrite each as a bare pointer or a deletion:"; listed C; open=1
  fi
  if grep -q '^F' "$work/found"; then echo "sentences that are not a deletion from committed text:"; listed F; open=1; fi
  [ "$open" -eq 0 ] || exit 1
  echo "clean: every sentence is a deletion from what was committed, or only a pointer"
  exit 0
fi

# --- check -----------------------------------------------------------------------------
check() {
  found=0
  tables
  apart && found=1
  scan "$any_ref"
  engine check
  report remains "references to removed records remain:" && found=1
  report deadfile "links to a record that does not exist (id, slug or locale):" && found=1
  report deadanchor "links into a surviving record whose anchor no longer exists:" && found=1
  report unsupported "references in a form this script cannot resolve — fix them by hand:" && found=1
  report url "note: links to another site's ADR path, left alone:" || true
  report left "note: a removed record's file name still stands, or a survivor now links itself — read each line:" || true
  for id in $removed_ids; do awk -F '\t' -v i="$id" '$2 == i { print $1 }' "$work/records"; done > "$work/present"
  if [ -s "$work/present" ]; then echo "removed records still present:"; cat "$work/present"; found=1; fi
  # A survivor that now cites itself — its own Supersedes line rewritten onto its own id.
  awk -F '\t' '$2 == "merge" { print $3 }' "$work/idmap" | sort -u | while IFS= read -r m; do
    f=$(rec_of "$m"); [ -n "$f" ] || continue
    grep -n -E "ADR-$m([^0-9]|\$)" "$f" | grep -v -E "^[0-9]+:# ADR-$m " | sed 's|^|'"$(printf '%s' "$f" | sed 's/[\\&|]/\\&/g')"':|'
  done > "$work/self"
  if [ -s "$work/self" ]; then echo "surviving records that now reference themselves:"; cat "$work/self"; found=1; fi
  if [ "$found" -eq 0 ]; then echo "clean: every reference resolves and no removed record remains"; fi
  return "$found"
}
if [ "$mode" = check ]; then check && exit 0 || exit 1; fi

# --- renumber: the id map is every record whose rank differs from its id ------------------
if [ "$mode" = renumber ] || [ "$mode" = renumber-apply ]; then
  awk -F '\t' '$4 != "" { print $2 }' "$work/records" | sort -u > "$work/loc-ids"
  awk -F '\t' '$4 == "" { print $2 }' "$work/records" | sort -u > "$work/def-ids"
  orphan=$(comm -23 "$work/loc-ids" "$work/def-ids" | tr '\n' ' ')
  [ -z "$orphan" ] || { echo "locale records with no default record: $orphan" >&2; exit 2; }
  awk -v W="$width" '{ n++; new = sprintf("%0" W "d", n); if (new != $1) printf "%s\trenumber\t%s\t\t\t\n", $1, new }' \
    "$work/def-ids" > "$work/idmap"
  if [ ! -s "$work/idmap" ]; then
    echo "nothing to renumber: the ids already run 1..$(wc -l < "$work/def-ids" | tr -d ' ')"; exit 0
  fi
fi

# --- dry run / apply -------------------------------------------------------------------
refused=0
apart && refused=1
# The whole search, as the closing check runs it: what that would refuse stops the run here.
scan "$any_ref"
engine rewrite
if [ "$mode" = dry ] || [ "$mode" = apply ]; then
  if [ -z "$removed_ids" ]; then
    if [ "$mode" = apply ]; then
      # A batch of trims, splits and keeps removes nothing and is a batch all the same: its
      # rows are what a reviewer signs off against.
      protocol_append
      echo "nothing to remove: every record in the map is kept; protocol: $protocol"
      check && exit 0 || exit 1
    fi
    echo "nothing to remove: every record in the map is kept"; exit 0
  fi
fi

report dropref "a dropped record is still referenced — merge or move it instead:" && refused=1
report unsupported "references in a form this script cannot rewrite — fix them by hand first:" && refused=1
report movedest "move target cannot preserve this link's file or site destination, locale or route prefix — verify and repair the individual link before applying the map:" && refused=1
if [ "$fragments" != drop ] && report fragment "links whose #fragment a move would collapse onto the page top (map a fragment-free target, fix them, or pass --fragments=drop):"; then refused=1; fi
report either "site routes that could name a record of $log or of docs/99.adr — link the file instead:" && refused=1
report url "note: links to another site's ADR path, left alone:" || true
report left "note: a removed record's file name still stands, or a survivor now links itself — read each line:" || true

finals() { # write each changed file's final text to $work/final/N, keeping a final newline
  rm -rf "$work/final"; mkdir "$work/final"
  while IFS="$(printf '\t')" read -r n f; do
    cat "$work/out/$n" > "$work/final/$n"
    if [ -s "$f" ] && [ -z "$(tail -c 1 "$f")" ]; then echo >> "$work/final/$n"; fi
  done < "$work/manifest"
}
finals

# Record files that go (a batch) or get a new name (renumbering), in every locale tree.
: > "$work/moves"
awk -F '\t' 'NR == FNR { act[$1] = $2; new[$1] = $3; next }
  ($2 in act) { d = $1; sub(/\/[^\/]*$/, "", d)
    if (act[$2] == "renumber") printf "%s\t%s/%s-%s.md\n", $1, d, new[$2], $3
    else if (act[$2] == "merge" || act[$2] == "move" || act[$2] == "drop") printf "%s\t\n", $1 }' \
  "$work/idmap" "$work/records" > "$work/moves"

if [ "$mode" = dry ] || [ "$mode" = renumber ]; then
  while IFS="$(printf '\t')" read -r n f; do
    echo "would change: $f"
    if [ "$diff" -eq 1 ]; then diff -u "$f" "$work/final/$n" || true; fi
  done < "$work/manifest"
  while IFS="$(printf '\t')" read -r from to; do
    if [ -n "$to" ]; then echo "would rename: $from -> $to"; else echo "would remove: $from"; fi
  done < "$work/moves"
  [ "$refused" -eq 0 ] || { echo "an apply would be refused: nothing would be written"; exit 1; }
  echo "dry run: would change $(wc -l < "$work/manifest" | tr -d ' ') files, $( [ "$mode" = dry ] && echo remove || echo rename) $(wc -l < "$work/moves" | tr -d ' ') records — rerun with --apply"
  exit 0
fi

[ "$refused" -eq 0 ] || { echo "refused: nothing was written"; exit 1; }
# Each file is replaced, never truncated and refilled: the new text is written beside the
# target and renamed over it, so a run that stops in between leaves the old file whole.
# From here on files change. What is about to be applied goes on record first.
[ "$mode" = apply ] || new_rows
{
  echo "# An interrupted run: restore the tree with git, remove the new files, then this one."
  cat "$work/new-rows"
  [ -e "$protocol" ] || echo "# new: $protocol"
  while IFS="$(printf '\t')" read -r from to; do
    [ -n "$to" ] || continue
    echo "# new: $from.renumber-tmp"
    [ -e "$to" ] || echo "# new: $to" # one that is there is another record, which git brings back
  done < "$work/moves"
} > "$journal" || { echo "could not write $journal" >&2; exit 2; }

while IFS="$(printf '\t')" read -r n f; do
  pending="$f.rewrite-tmp.$$"
  cp -p "$f" "$pending" && cat "$work/final/$n" > "$pending" && mv -f "$pending" "$f" || {
    echo "could not replace $f" >&2
    exit 2
  }
  pending=
done < "$work/manifest"
while IFS="$(printf '\t')" read -r from to; do
  if [ -z "$to" ]; then rm -f "$from"; else mv "$from" "$from.renumber-tmp"; fi
done < "$work/moves"
while IFS="$(printf '\t')" read -r from to; do
  [ -z "$to" ] || mv "$from.renumber-tmp" "$to"
done < "$work/moves"

protocol_append
rm -f "$journal"

echo "changed $(wc -l < "$work/manifest" | tr -d ' ') files, $( [ "$mode" = apply ] && echo removed || echo renamed) $(wc -l < "$work/moves" | tr -d ' ') records; protocol: $protocol"
if [ "$mode" = renumber-apply ]; then
  removed_ids=
  : > "$work/idmap"
  tables
  awk -F '\t' '$4 == "" { print $1 "\t" $2 }' "$work/records" | while IFS="$(printf '\t')" read -r f id; do
    h=$(grep -m 1 '^# ' "$f" || true)
    case $h in *ADR-[0-9]*) case $h in *"ADR-$id "* | *"ADR-$id") ;; *) echo "$f: heading names another id: $h" ;; esac ;; esac
  done > "$work/h1"
  if [ -s "$work/h1" ]; then echo "records whose heading disagrees with the file name:"; cat "$work/h1"; check || true; exit 1; fi
fi
check && exit 0 || exit 1
