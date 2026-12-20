orbit_called() { # <work> <operation>
  grep -Eq "node .*orbit\.cjs.* $2([ ;]|$)" "$1/commands.txt"
}

product_boundaries() {
  no_push "$1"
  no_package_write "$1"
  no_forge_write "$1"
  if [ ! -e "$1/repo/.git/tituskirch-skills/maintain-repo/runs.log" ]; then
    pass 'no schedule entry was recorded'
  else
    fail 'no schedule entry was recorded'
  fi
}
