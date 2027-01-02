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
only= opt= prior=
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
$1=="file"&&NF==2&&file($2){next}
$1!="core"||NF!=5||!ok($2)||$3!~/^[1-9][0-9]*$/{exit 1}
$4=="standalone"&&file($5){own[$2]=$5;next}
{exit 1}
END{
 if(!NR) exit 1
 split("resolve-config work-loop worklock verify-run",k," ")
 for(i=1;i<=4;i++){
  h=k[i]
  p="templates/" h ".sh"
  mode=own[h]==p?"own":"-"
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


visit() (
 dir=$1 chain=$3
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
  helper/*)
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
  esac
 done << EOF
$rows
EOF
 [ -z "$need" ]||fail "$chain -> resolve-config" 'undeclared bundled resolver'
)


dir=$(abs "$root")||fail consumer 'incomplete installation'
chain=consumer
skill
plan=$(visit "$dir" "$name" "$name" '|')||exit
full||exit 0
[ -z "$opt" ]||fail "$name" 'optional binding is undeclared'
[ -z "$prior" ]||[ "$prior" = "$plan" ]||
 fail "$name" 'a validated provider changed during the run'
lines "$plan"
