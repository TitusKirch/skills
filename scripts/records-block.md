<!-- records:body -->

## Repository records

`.tituskirch-skills.records.json` is committed at the worktree root. [Records schema](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.records.schema.json)

Read outside preference resolution. Only the two legacy keys fall back to the unmerged base config. Set `resolver=$skill/templates/resolve-config.sh` and pass the preview's snapshot directory for plans. Setup check reads every entry. For recovery show readable copies or the error and proposed source.

```sh
# records-read:begin
read_record() (
  key=$1
  root=${2:-$(git rev-parse --show-toplevel)} || exit
  file=$root/.tituskirch-skills.records.json
  legacy='{}'
  if [ "$key" != declinedProductSkills ]; then
    legacy=$(sh "$resolver" --document --repo "$root") || exit
  fi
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
    def version: type == "string" and test("^[0-9]+\\.[0-9]+\\.[0-9]+\\z");
    def tag: type == "string" and test("^v[0-9]+\\.[0-9]+\\.[0-9]+\\z");
    def text: type == "string" and length > 0;
    def sync: type == "object" and (keys - ["deviations", "tag"] == [])
      and (.tag | tag) and (if has("deviations") then
        .deviations | type == "array" and all(.[];
          type == "object" and keys == ["item", "reason", "revision", "verdict"]
          and (.item | text) and (.reason | text) and (.revision | tag)
          and (.verdict == "skip" or .verdict == "keep"))
      else true end);
    def refusals: type == "array" and (unique | length) == length
      and all(.[]; type == "string" and test("^[a-z0-9]+(-[a-z0-9]+)*\\z"));
    def valid:
      if $key == "featuresOffered" then version
      elif $key == "declinedProductSkills" then refusals
      else sync end;
    .[0] as $base | .[1] as $new
    | ($new | keys - ["$schema", "declinedProductSkills", "featuresOffered", "syncTemplate"]) as $unknown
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

**Move only the owner's entry.** Confirm both diffs separately in an attended plan. Validate and read back the destination before removing the legacy key. Confirm only removal for equal copies. Keep corrupt or unequal copies until the maintainer confirms the copy or Git revision to restore, then replan. Check and unattended runs report the legacy entry and owner. Unrelated preferences can proceed.

**Apply against the preview.** Hold this worktree lock from fresh comparison through read-back. If busy, stop. After interruption, inspect both files and verify the writer ended before clearing its lock.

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

Under the lock, recheck revision, path discovery, kinds, modes, bytes and relevant preferences. Compare each live file again just before replacing it. On drift preserve the edit and reconfirm.

Validate the full records file and replacement with the schema or the reader's offline checks. Confirm recovery of a damaged entry from the selected source. Preserve other entries and the schema pointer. Stage replacements beside their destinations, preserve modes and rename after validation. Preserve legacy config format, comments and unrelated keys and validate and decode that candidate too. Compare each read-back to its validated candidate. On failure report what landed and reconcile before retrying.

**Restore for an older client.** With the same lock and checks, confirm the inverse diff from the current record. Validate and read back the base config before removing the entry from the records file. Reverting the migration commit also restores the legacy layout at that revision.
