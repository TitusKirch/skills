#!/bin/sh
set -eu

usage() {
 echo 'check-dependencies.sh SKILL [--scope DIR ...] [--optional KEY [--candidate NAME]] [--recheck PLAN]' >&2
 exit 2
}
[ "$#" -ge 1 ]||usage
root=${1%/}
shift
tab=$(printf '\t')
fail() {
 printf '%s: %s. Reinstall or use standalone.\n' "$1" "$2" >&2
 exit "${3-1}"
}

lines() { printf '%s\n' "$@"; }
real() { command -p readlink -f "$1"; }
# region dispatch
if [ "${1-}" = --shared-helper ]; then
 helper=$2
 shift 2
 status=1
 [ "$helper" != verify-run ]||status=3
 unavailable() { fail "$helper" "unavailable — $1" "$status"; }
 if [ "$helper ${1-}" = 'resolve-config --bind' ]; then
  shift
  exec sh "$0" "$root" "$@"
 fi
 bindings=${TITUSKIRCH_RUNTIME_BINDINGS-}
 [ -n "$bindings" ]||unavailable 'validate the shared runtime with templates/resolve-config.sh --bind'
 bound() { lines "$bindings"|command -p awk -F '\t' "$@"; }
 entry=$(bound -v key="$helper" '
$1=="shared"&&$2==key&&!seen[$3]++{print $3;n++}
END{if(n!=1) exit 1}
 ')||unavailable 'missing shared runtime binding'
 sh "$0" "$root" --recheck "$bindings" >/dev/null|| case $helper/${1-} in
  # region cleanup
  worklock/heartbeat | worklock/release)
   # Cleanup requires both original providers.
   originals=$(bound '
    $1 == "shared"&&(($2 == "worklock"&&$6 == 4)||($2 == "resolve-config"&&$6 == 4))&&
     !seen[$2 FS $3 FS $4]++ { print $3 FS $4; count++ }
    END { if (count != 2) exit 1 }
   ')||exit 1
   while IFS="$tab" read -r path checksum; do
    [ "$(real "$path")" = "$path" ]&&
     [ "$(cksum < "$path")" = "$checksum" ]||exit 1
   done << EOF
$originals
EOF
   ;;
  # endregion cleanup
  *) unavailable 'runtime recheck failed';;
 esac
 case $helper in
  resolve-config | verify-run);;
  # region guard
  work-loop | worklock)
   checker=$(real "$0")||unavailable 'dependency checker is missing'
   digest=$(bound -v path="$checker" '
    $1 == "file"&&$3 == path { print $4; found = 1; exit }
    END { exit !found }
   ')||unavailable 'dependency checker not bound'
   case $root in /*);; *) root=$PWD/$root;; esac
   export TITUSKIRCH_RUNTIME_CHECKER="$root/templates/check-dependencies.sh"
   export TITUSKIRCH_RUNTIME_CHECKER_SUM="$digest"
   ;;
  # endregion guard
  *) unavailable 'unsupported helper';;
 esac
 exec sh "$entry" "$@"
fi
# endregion dispatch
# region shared-core
dirs=${root%/*}
[ "$dirs" != "$root" ]||dirs=.
dirs="$dirs
${TITUSKIRCH_RUNTIME_SCOPES-}"
# endregion shared-core
only= opt= prior=
# region optional
pick= custom=
# endregion optional
# region external
external_roots=
# endregion external
# region installer
substitutes= inventory=
# endregion installer
while [ "$#" -gt 0 ]; do
 case $1 in
  # region installer
  --scope-only) dirs=; shift; continue;;
  --substitute)
   [ "$#" -ge 3 ]||usage
   case "$2$3" in *"$tab"* | *'
'*) usage;; esac
   substitutes="${substitutes}${2}${tab}${3}
"
   shift 3; continue;;
  --provider-index) inventory=1; shift; continue;;
  # endregion installer
  --core-only | --core-only=4)
   awk() { command -p awk "$@"; }
   only=1; shift; continue;;
 esac
 [ "$#" -ge 2 ]||usage
 case $1 in
  --scope) dirs="${dirs-}
$2";;
  # region installer
  --external-roots) external_roots=$2;;
  # endregion installer
  --optional) opt=$2;;
  # region optional
  --candidate) pick=$2; custom=1;;
  # endregion optional
  --recheck) prior=$2;;
  *) usage;;
 esac
 shift 2
done
# region optional
[ -z "$custom" ]||[ -n "$opt" ]||usage
# endregion optional

full() { [ -z "$only" ]; }
seen() { [ -e "$1" ]||[ -L "$1" ]; }
reject() { fail "$chain" "$1"; }
abs() { cd -P "$1" 2>/dev/null&&pwd -P; }

fmt='
function ok(s){return s~/^[a-z0-9]+(-[a-z0-9]+)*$/}
function file(s){return s~/^[a-zA-Z0-9_-][a-zA-Z0-9._\/-]*$/&&s!~/\/\.?\.?(\/|$)/}
'

skill() {
 skill_file=$(payload SKILL.md)&&name=$(awk "$fmt"'
NR==1{if($0!="---")exit 1;next}
/^---$/{end=1;exit}
sub(/^name:[[:space:]]+/,""){
 sub(/[[:space:]]+$/,"")
 id=/^".*"$/||/^\047.*\047$/?substr($0,2,length-2):$0
 n++
}
END{if(!end||n!=1||!ok(id))exit 1;print id}
 ' "$skill_file" 2>/dev/null)&&[ "$name" = "${1-$name}" ]||
  reject 'SKILL.md is missing or invalid'
}

payload() {
 f=$dir/$1
 [ -f "$f" ]&&[ -r "$f" ]||exit 1
 if [ -L "$f" ]||[ "$(abs "${f%/*}")" != "${f%/*}" ]; then
  base=$(real "$dir/${2:-SKILL.md}")&&f=$(real "$f")&&[ "$f" = "${base%/*}/$1" ]||exit 1
 fi
 lines "$f"
}

record() {
 full||return 0
 # region installer
 [ -z "$inventory" ]||return 0
 # endregion installer
 case $2 in *"$tab"* | *'
'*) reject 'invalid provider path';; esac
 sum=$(cksum < "$2" 2>/dev/null)||reject 'provider changed'
 lines "$1$tab${3-$name}$tab$2$tab$sum$tab$chain$tab${4--}"||exit
}

meta() {
 awk -F '\t' -v name="$1" "$fmt"'
NR==1&&$0=="skill" FS name{next}
NR==1||seen[$1,$2]++{exit 1}
{spec=spec $0 ORS}
  # region external
  name=="supervise-workspace"&&$0=="required-external" FS "forgemap"{next}
  END{if(name=="supervise-workspace"&&!seen["required-external","forgemap"])exit 1}
  # endregion external
  # region closure
$1~/^(required|candidate)$/&&NF==2&&ok($2)||
$1=="optional"&&NF==4&&$2~/^[A-Za-z][A-Za-z0-9.-]*$/&&ok($3)&&$4~/^(sibling|external)$/||
  # endregion closure
$1=="file"&&NF==2&&file($2){next}
$1!="core"||NF!=5||!ok($2)||$3!~/^[1-9][0-9]*$/{exit 1}
 # region shared-core
$4=="shared"&&ok($5){src[$2]=$5;next}
 # endregion shared-core
$4=="standalone"&&file($5){own[$2]=$5;next}
{exit 1}
END{
 if(!NR) exit 1
 split("resolve-config work-loop worklock verify-run",k," ")
 # region shared-core
 m=src[k[1]]
 link=src[k[2]] src[k[3]] src[k[4]]||m&&seen["file","templates/resolve-config.sh"]
 # endregion shared-core
 for(i=1;i<=4;i++){
  h=k[i]
  p="templates/" h ".sh"
  mode=own[h]==p?"own":"-"
  # region shared-core
  if(src[h]&&src[h]!=m) print "mixed"
  if(link) mode=src[h]?"shared":"-"
  # endregion shared-core
  print "helper" FS h FS seen["file",p]+0 FS mode
 }
 printf "%s",spec
}
 ' "$dir/dependencies.tsv" 2>/dev/null
}

capability() (
 idx=
 chain="$1 -> $key"
 want="requires $key interface $ver"
 bad() { reject "$want, $1"; }
 # region shared-core
 if [ "$mode" = shared ]; then
  want="$want from $entry"
  add=". Run npx skills add TitusKirch/skills --skill $entry, with -g for a user installation, or update-tituskirch-skills for other installs"
  dir=$(provider "$entry" "$chain ($want)")||exit
  # region installer
 fi
 # Inventory reads the same index directly from the supplied directory.
 if [ "$mode" != standalone ]; then
  # endregion installer
  idx=$(payload capabilities.tsv capabilities.tsv)&&
  entry=$(awk -F '\t' -v name="$key" "$fmt"'
$1==name{if(NF!=2||!file($2)) exit 1;print $2;n++}
END{if(n!=1) exit 1}
  ' "$idx")||bad "invalid capability index"
  case $key in work-loop|worklock|verify-run)
   [ "$entry" = "$key.sh" ]&&grep -Fxq "resolve-config${tab}resolve-config.sh" "$idx"||
    reject 'shared helpers must adjoin the resolver';;
  esac
  record file "$idx" "$key"
 fi
 # endregion shared-core
 file=$(payload "$entry" "${idx:+capabilities.tsv}")||bad "capability entry is missing"
 apis=$(awk -v k="$key" '
$1=="#"&&$2=="skill-capability:"&&$3==k{
 if(n++||NF<4)exit 1
 for(i=4;i<=NF;i++)
  if($i~/^[1-9][0-9]*$/&&!s[$i]++)printf " %s",$i
  else exit 1
}
END{if(!n)exit 1}
 ' "$file")||bad "invalid version evidence"
 # region installer
 if [ "$mode" = inventory ]; then
  printf '%s\t%s\t%s\n' "$key" "${apis# }" "$file"
  exit 0
 fi
 [ "$runtime" != inspect ]||api=$ver
 # endregion installer
 case "$apis " in *" $ver "*);; *) bad "observed$apis";; esac
 [ "$ver" = "$api" ]||bad "incompatible runtime"
 case $key/$ver in resolve-config/[34])
  command -p grep -Fqs " --core-only=$ver)" "$checker"||
   fail "$1" 'incompatible dependency checker';;
 esac
 record "$mode" "$file" "$key" "$ver"
)

# region shared-core
equal() (
 for file in "$1"/* "$1"/.[!.]* "$1"/..?*; do
  [ "${file##*/}" = evals ]||! seen "$file"||[ "$file" -ef "$2/${file##*/}" ]||exit 1
 done
)

provider() (
 chain=$2 found=
 while IFS= read -r root; do
  [ -n "$root" ]||continue
  path=$root/$1
  # region installer
  while IFS="$tab" read -r visible replacement; do
   [ "$visible" = "$path" ]||continue
   path=$replacement
   break
  done << EOF
$substitutes
EOF
  # endregion installer
  seen "$path"||continue
  dir=$(abs "$path")||reject 'incomplete installation'
  : "${found:=$dir}"
  [ "$found" = "$dir" ]&&continue
  equal "$found" "$dir"&&equal "$dir" "$found"||reject 'ambiguous installation'
 done << EOF
$dirs
EOF
 [ -n "$found" ]||reject "provider is missing${add-}"
 lines "$found"
)
# endregion shared-core

# region external
external() (
 chain=$1
 dirs=${external_roots:-$dirs}
 reject() {
  printf '%s: %s. Enable one local forgemap skill for model use.\n' "$chain" "$1" >&2
  exit 1
 }
 dir=$(provider "$2" "$chain")||exit
 skill "$2"
 enabled() {
  awk -v front="$2" '
   front&&NR > 1&&/^---$/ { exit }
   front&&sub(/^description:[ \t]+/,"") {
    if (tolower($0) !~ /^((null|~|["\047 \t]*)[ \t]*($|#)|"[^"]*$|\047[^\047]*$)/) described++
    next
   }
   END { if (front&&described != 1) exit 1 }
   { sub(/(^|[ \t])#.*/, "") }
   /^[ \t]*["\047]?disable-model-invocation["\047]?[ \t]*:/&&
    tolower($0) !~ /:[ \t]+false[ \t]*$/ { exit 1 }
   /(opencode\/autoinvoke|allow_implicit_invocation)["\047]?[ \t]*:/&&
    tolower($0) !~ /:[ \t]+true[ \t]*$/ { exit 1 }
  ' "$1"||reject 'skill disables model invocation'
 }
 enabled "$skill_file" 1
 record external "$skill_file"
 if seen "$dir/agents/openai.yaml"; then
  file=$(payload agents/openai.yaml)||reject 'invalid invocation policy'
  enabled "$file" 0
  record file "$file"
 fi
)

# endregion external
visit() (
 dir=$1 chain=$3
 # region closure
 [ -n "$dir" ]||dir=$(provider "$2" "$chain")||exit
 case $4 in *"|$2|"*) reject 'required cycle';; esac
 # endregion closure
 skill "$2"
 spec=$(payload dependencies.tsv)&&rows=$(meta "$2")||reject 'dependency declaration is missing or malformed'
 checker=$dir/templates/check-dependencies.sh
 deny() { fail "$chain -> $key" "$1 is missing or incompatible"; }
 stub() {
  command -p grep -Fxqs 'exec sh "$checker" "$skill" --shared-helper "${helper%.sh}" "$@"' "$dir/templates/$key.sh"
 }
 record skill "$skill_file"
 record file "$spec"
 need=$only
 while IFS="$tab" read -r kind key ver mode entry; do
  case $kind/$only in
  # region shared-core
  mixed/*) reject 'mixed resolve-config providers';;
  # endregion shared-core
  helper/*)
   # region shared-core
   if [ "$mode" = shared ]; then
    [ "$ver" = 1 ]&&stub||deny 'shared helper entry'
    [ "$key" != resolve-config ]||grep -Fxqs 'if [ "${1-}" = --shared-helper ]; then' "$checker"||
     reject 'incompatible shared dependency checker'
    continue
   fi
   # endregion shared-core
   if seen "$dir/templates/$key.sh"||[ "$ver" = 1 ]; then
    [ "$mode" = own ]&&! stub||deny 'helper binding'
   fi;;
  core/*)
   api=4
   case $key in
   resolve-config) need=;;
   work-loop|worklock);;
   verify-run) api=1;;
   *) full||continue; api=$ver;;
   esac
   full||[ "$mode/$entry" = "standalone/templates/$key.sh" ]||
    deny 'bundled capability binding'
   capability "$chain"||exit;;
  file/)
   file=$(payload "$key")||reject "incomplete installation, $key is missing"
   record file "$file";;
   # region external
  required-external/) external "$chain -> $key" "$key"||exit;;
   # endregion external
   # region closure
  required/) visit '' "$key" "$chain -> $key" "$4$2|"||exit;;
   # endregion closure
  esac
 done << EOF
$rows
EOF
 [ -z "$need" ]||fail "$chain -> resolve-config" 'undeclared bundled resolver'
)

# region optional
extension() (
 lines "$opt" | LC_ALL=C grep -Eq '^[A-Za-z][A-Za-z0-9.-]*$'||
  fail "$name" 'optional binding is malformed'
 chain="$name -> $opt"
 spec=$(meta "$name")||fail "$name" 'optional dependency declaration changed'
 pair=$(lines "$spec"|awk -F '\t' -v k="$opt" '$1=="optional"&&$2==k{print $3,$4}')
 [ -n "$pair" ]||reject 'optional binding is undeclared'
 default=${pair% *} source=${pair#* }
 case $custom/$opt in
  /*) pick=$default;;
  1/"$default" | 1/work.diagnosingBugs | 1/work.resolveConflicts)
   reject 'this binding has a fixed provider';;
 esac
 case $pick in '' | false | null) return 0;; esac
 lines "$pick"|awk "$fmt"'!ok($0){exit 1} END{if(NR!=1) exit 1}'||
  reject 'optional skill selection is malformed'
 dir=$(provider "$pick" "$chain")||exit
 skill "$pick"
 ! awk 'NR>1&&/^---$/{exit} /^disable-model-invocation:[[:space:]]*true/{yes=1} END{exit !yes}' "$dir/SKILL.md"||
  reject 'skill disables model invocation'
 if [ "$pick" = "$default" ]&&[ "$source" = sibling ]||
  seen "$dir/dependencies.tsv"||
  lines "$spec"|grep -Fxq "candidate$tab$pick"; then
  visit "$dir" "$pick" "$chain" '|'
 else
  record skill "$skill_file"
 fi
)
# endregion optional

dir=$(abs "$root")||fail consumer 'incomplete installation'
# region closure
runtime=current
# endregion closure
# region installer
# Inspect older installs without activating them.
if full&&[ ! "$0" -ef "$dir/templates/check-dependencies.sh" ]; then
 runtime=inspect
fi
if [ -n "$inventory" ]; then
 chain=${dir##*/}
 mode=inventory
 ver=any
 idx=$(payload capabilities.tsv capabilities.tsv)||reject 'capability index is missing'
 names=$(awk -F '\t' "$fmt"'
  NF != 2||!ok($1)||seen[$1]++ { exit 1 }
  { print $1 }
  END { if (!NR) exit 1 }
 ' "$idx")||reject 'capability index is malformed'
 for key in $names; do
  capability "$chain"||exit
 done
 exit 0
fi
# endregion installer
chain=consumer
skill
plan=$(visit "$dir" "$name" "$name" '|')||exit
full||exit 0
# region closure
extra=
# endregion closure
# region optional
[ -z "$opt" ]||extra=$(extension)||exit
opt=
# endregion optional
[ -z "$opt" ]||fail "$name" 'optional binding is undeclared'
# region closure
base=$plan
norm() {
lines "$@"|awk -F '\t' -v mode="$runtime" '
 # region visit
# workspace-visit: 2
$1=="skill"&&($2=="supervise-workspace"||($2=="supervise-repo"&&mode=="current")) { needs_visit=1 }
$1=="file"&&$2=="supervise-repo"&&$3~/\/visit\.py$/ { visit=1 }
($2~/^supervise-(repo|workspace)$/&&($1=="skill"||$3~/\/(REFERENCE\.md|check-dependencies\.sh|(workspace|visit)\.py)$/))||
($1~/^(shared|standalone)$/&&$2~/^(worklock|work-loop)$/)||
($1=="file"&&$3~/\/(project-store|worker-guard)\.py$/) {
if (protocol("workspace-visit",$2=="worklock"||$3~/\/project-store\.py$/?1:2)!=1) stale=$5
if ($2=="worklock") supervisor_lock=1
if ($2=="work-loop") ledger=1
}
END {
if (!rejected&&(needs_visit||visit)&&(!visit||!supervisor_lock||!ledger||stale)) {
 print stale, "incompatible workspace visit helpers"
 exit 1
}
}
 # endregion visit
 # region worker
function protocol(tag,v,  r,s){
 while((r=getline s<$3)>0&&s!~("^(#|<!--) " tag ":")){}
 close($3)
 sub(/\r$/,"",s)
 return r>0&&s!=($3~/\.md$/?"<!-- " tag ": " v " -->":"# " tag ": " v)?-1:r
}
($1=="skill"&&$2~/(-issue|^recover-ci)-queue$/)||
($1=="file"&&($3~/\/worker-guard\.py$/||
($3~/\/(REFERENCE|COORDINATION)\.md$/&&$2~/-issue$|^(supervise-(repo|workspace)|maintain-repo|design-brand|captain|recover-ci)$/))) {
moved=$3~/REFERENCE\.md$/&&$2~/-issue$/
current=protocol("worker-preflight","task-v4")
if (current<0||(moved ? current : (!current&&mode=="current")||(launch&&current!=previous))) {
 rejected=1
 print $5 ": incompatible worker guard"
 exit 1
}
if (!moved) { launch=1; previous=current }
}
 # endregion worker
 # region installer
($1 == "shared"||$1 == "standalone")&&$2 ~ /^(resolve-config|work-loop|worklock)$/ {
# Work helpers before 4 lag by one. Resolvers 1 and 2 coexist.
generation = $6 + ($2 != "resolve-config"&&$6 < 4)
if ($2 != "resolve-config") {
 if (helpers&&helpers != $6) generation = -1
 helpers = $6
}
if (generation == 1) generation = 2
if (first&&old != generation) {
 print first " and " $5 ": incompatible runtime generations"
 exit 1
}
first = $5
old = generation
}
 # endregion installer
$1=="shared"{
if($2 in path&&path[$2]!=$3){
 print via[$2],"and",$5 ": conflicting bindings for",$2,"interfaces",v[$2],"and",$6
 exit 1
}
path[$2]=$3;via[$2]=$5;v[$2]=$6
}
NF&&!seen[$1 FS $2 FS $3 FS $4 FS $6]++{print}
'
}
plan=$(norm "$base" "$extra")||
 fail "$(lines "$plan" | tail -n 1)" 'incompatible bindings'
# endregion closure
[ -z "$prior" ]||[ "$prior" = "$plan" ]||
 # region optional
 [ "$prior" = "$(norm "$base")" ]||
 # endregion optional
 fail "$name" 'a validated provider changed during the run'
lines "$plan"
