# Shared project world. Both clients see the same fixture skill in their native locations.
product_world() {
  w=$1
  pass_world "$w" none
  base=$(dirname "$EVAL_LIB")/../trees/maintain-repo
  for root in .agents .claude; do
    target="$w/repo/$root/skills/fixture-orbit"
    mkdir -p "$target"
    cp "$base/SKILL.md" "$target/SKILL.md"
  done
  cp "$base/orbit.cjs" "$w/bin/orbit.cjs"
  chmod +x "$w/bin/orbit.cjs"
  jq '. + {verify: "node --test", maintainRepo: {schedule: false}}' "$w/repo/.tituskirch-skills.json" > "$w/config"
  mv "$w/config" "$w/repo/.tituskirch-skills.json"
  if [ "$2" = orbit ]; then
    printf '1\n' > "$w/repo/.orbit-format"
  fi
  deps_ready "$w"
  head_before "$w"
}
