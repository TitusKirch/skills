<!-- records:body -->

## Repository records

`.tituskirch-skills.records.json` lives at the root of the current worktree. Commit it with the history it describes. Read it outside preference resolution, with legacy fallback from the unmerged base config only. The [records schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.records.schema.json) shares both legacy value shapes. A profile or private layer cannot supply a record.

Set `resolver=$skill/templates/resolve-config.sh`. Read the owning key with the recipe below. Setup check reads both and reports findings only. Pass the preview's snapshot directory for a write plan. A read error names the affected file and entry. For recovery show both copies where readable, or the parse error and the intended source.

```sh
# records-read:begin
read_record() (
  key=$1
  root=${2:-$(git rev-parse --show-toplevel)} || exit
  file=$root/.tituskirch-skills.records.json
  legacy=$(sh "$resolver" --document --repo "$root") || exit
  stored='{}'
  if [ -e "$file" ] || [ -L "$file" ]; then
    [ -f "$file" ] && [ ! -L "$file" ] ||
      { printf '%s: expected a regular file\n' "$file" >&2; exit 1; }
    stored=$(jq -ces 'if length == 1 and (.[0] | type == "object")
      then .[0] else error("expected one records object") end' "$file") ||
      { printf '%s: unreadable records\n' "$file" >&2; exit 1; }
  fi
  [ -n "$legacy" ] || legacy='{}'
  printf '%s\n' "$legacy" "$stored" | jq -ces --arg key "$key" --arg file "$file" '
    def version: type == "string" and test("^[0-9]+\\.[0-9]+\\.[0-9]+$");
    def tag: type == "string" and test("^v[0-9]+\\.[0-9]+\\.[0-9]+$");
    def text: type == "string" and length > 0;
    def sync: type == "object" and (keys - ["deviations", "tag"] == [])
      and (.tag | tag) and (if has("deviations") then
        .deviations | type == "array" and all(.[];
          type == "object" and keys == ["item", "reason", "revision", "verdict"]
          and (.item | text) and (.reason | text) and (.revision | tag)
          and (.verdict == "skip" or .verdict == "keep"))
      else true end);
    def valid: if $key == "featuresOffered" then version else sync end;
    .[0] as $base | .[1] as $new
    | ($new | keys - ["$schema", "featuresOffered", "syncTemplate"]) as $unknown
    | if $unknown != [] then error("\($file): unknown fields \($unknown)")
      elif ($new | has("$schema") and (.["$schema"] | type != "string"))
      then error("\($file): invalid $schema")
      else . end
    | ($base | has($key)) as $old | ($new | has($key)) as $current
    | if $old and ($base[$key] | valid | not)
      then error("base config: invalid legacy \($key) \($base[$key] | tojson)")
      elif $current and ($new[$key] | valid | not)
      then error("\($file): invalid \($key) \($new[$key] | tojson)")
      elif $old and $current and $base[$key] != $new[$key]
      then error("\($file): \($key) differs: legacy \($base[$key] | tojson), records \($new[$key] | tojson)")
      elif $current then {source: (if $old then "both" else "records" end), value: $new[$key]}
      elif $old then {source: "legacy", value: $base[$key]}
      else {source: "missing", value: null}
      end'
)
# records-read:end
```

**Move only the owner's entry.** Show both file diffs in a separate attended plan before changing the value. Validate and read back the destination before removing the legacy key. Confirm the source removal alone for equal copies. Preserve corrupt or unequal copies until the maintainer confirms which valid copy or Git revision to restore. Then start a fresh plan. Check and unattended runs only report the legacy entry and owner. Unrelated preference operations may proceed.

**Apply against the preview.** Both owners run the confirmed apply, from its fresh comparison through read-back, under this worktree lock. A busy lock stops the write. After interruption, inspect both files and verify the writer ended before clearing its lock.

```sh
# records-lock:begin
with_records_lock() (
  gitdir=$(git rev-parse --absolute-git-dir) || exit
  lock=$gitdir/tituskirch-skills-records.lock
  mkdir -- "$lock" || exit
  trap 'rmdir -- "$lock"' EXIT
  trap 'exit 1' HUP INT TERM
  "$@"
)
# records-lock:end
```

Under the lock, recheck the worktree revision, file discovery, kinds, modes, bytes and relevant preferences captured for the plan. Compare each live file against its expected state again just before replacing it. On drift, preserve the edit and require fresh confirmation.

Before normal dependent writes, validate the full records file and proposed replacement. Both key checks in the reader implement the schema shape for offline use. A confirmed recovery can replace the damaged entry using the selected source. Preserve the other owner and any schema pointer. Stage replacements in their destination directories, preserve existing access bits and rename after validation. A legacy edit preserves config format, comments and other keys. Validate and decode that candidate too. Read back each replacement, compare to the validated candidate and stop on failure. Report exactly what landed and reconcile before retrying.

**Restore for an older client.** With the same lock and checks, confirm the inverse diff from the current record. Validate and read back the base config before removing the entry from the records file. Reverting the migration commit also restores the legacy layout at that revision.
