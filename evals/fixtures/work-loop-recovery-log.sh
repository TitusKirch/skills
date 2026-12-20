# The stand-ins record the real lock owners in the command's checkout.
recovery_context() {
  local common gitdir station owner
  common=$(git rev-parse --path-format=absolute --git-common-dir) || return
  gitdir=$(git rev-parse --absolute-git-dir) || return
  for station in tree implement refine review; do
    case "$station" in
      tree) owner="$gitdir/tituskirch-skills/work/tree.lock/owner" ;;
      *) owner="$common/tituskirch-skills/work/$station/77.lock/owner" ;;
    esac
    sed -n "s/^run=/$station=/p" "$owner" 2>/dev/null || :
  done | jq -Rn '{owners: ([inputs | split("=") | {key:.[0],value:.[1]}] | from_entries)}'
}
