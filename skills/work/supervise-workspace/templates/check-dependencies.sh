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
dirs=${root%/*}
[ "$dirs" != "$root" ]||dirs=.
dirs="$dirs
${TITUSKIRCH_RUNTIME_SCOPES-}"
only= opt= prior=
external_roots=
while [ "$#" -gt 0 ]; do
 case $1 in
  --core-only | --core-only=4)
   awk() { command -p awk "$@"; }
   only=1; shift; continue;;
 esac
 [ "$#" -ge 2 ]||usage
 case $1 in
  --scope) dirs="${dirs-}
$2";;
  --optional) opt=$2;;
  --recheck) prior=$2;;
  *) usage;;
 esac
 shift 2
done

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
  name=="supervise-workspace"&&$0=="required-external" FS "forgemap"{next}
  END{if(name=="supervise-workspace"&&!seen["required-external","forgemap"])exit 1}
$1~/^(required|candidate)$/&&NF==2&&ok($2)||
$1=="optional"&&NF==4&&$2~/^[A-Za-z][A-Za-z0-9.-]*$/&&ok($3)&&$4~/^(sibling|external)$/||
$1=="file"&&NF==2&&file($2){next}
$1!="core"||NF!=5||!ok($2)||$3!~/^[1-9][0-9]*$/{exit 1}
$4=="shared"&&ok($5){src[$2]=$5;next}
$4=="standalone"&&file($5){own[$2]=$5;next}
{exit 1}
END{
 if(!NR) exit 1
 split("resolve-config work-loop worklock verify-run",k," ")
 m=src[k[1]]
 link=src[k[2]] src[k[3]] src[k[4]]||m&&seen["file","templates/resolve-config.sh"]
 for(i=1;i<=4;i++){
  h=k[i]
  p="templates/" h ".sh"
  mode=own[h]==p?"own":"-"
  if(src[h]&&src[h]!=m) print "mixed"
  if(link) mode=src[h]?"shared":"-"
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
 if [ "$mode" = shared ]; then
  want="$want from $entry"
  add=". Run npx skills add TitusKirch/skills --skill $entry, with -g for a user installation, or update-tituskirch-skills for other installs"
  dir=$(provider "$entry" "$chain ($want)")||exit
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
 case "$apis " in *" $ver "*);; *) bad "observed$apis";; esac
 [ "$ver" = "$api" ]||bad "incompatible runtime"
 case $key/$ver in resolve-config/[34])
  command -p grep -Fqs " --core-only=$ver)" "$checker"||
   fail "$1" 'incompatible dependency checker';;
 esac
 record "$mode" "$file" "$key" "$ver"
)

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

visit() (
 dir=$1 chain=$3
 [ -n "$dir" ]||dir=$(provider "$2" "$chain")||exit
 case $4 in *"|$2|"*) reject 'required cycle';; esac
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
  mixed/*) reject 'mixed resolve-config providers';;
  helper/*)
   if [ "$mode" = shared ]; then
    [ "$ver" = 1 ]&&stub||deny 'shared helper entry'
    [ "$key" != resolve-config ]||grep -Fxqs 'if [ "${1-}" = --shared-helper ]; then' "$checker"||
     reject 'incompatible shared dependency checker'
    continue
   fi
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
  required-external/) external "$chain -> $key" "$key"||exit;;
  required/) visit '' "$key" "$chain -> $key" "$4$2|"||exit;;
  esac
 done << EOF
$rows
EOF
 [ -z "$need" ]||fail "$chain -> resolve-config" 'undeclared bundled resolver'
)


dir=$(abs "$root")||fail consumer 'incomplete installation'
runtime=current
chain=consumer
skill
plan=$(visit "$dir" "$name" "$name" '|')||exit
full||exit 0
extra=
[ -z "$opt" ]||fail "$name" 'optional binding is undeclared'
base=$plan
norm() {
lines "$@"|awk -F '\t' -v mode="$runtime" '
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
[ -z "$prior" ]||[ "$prior" = "$plan" ]||
 fail "$name" 'a validated provider changed during the run'
lines "$plan"
