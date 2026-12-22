<!-- records:body -->

## Repository records

Ordinarily commit [`.tituskirch-skills.records.json`](https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.records.schema.json) at the worktree root. External projects use main HEAD records as per-key defaults. Write only beside external config or, for tracker alone, in private project state. No checkout or Git writes for external records.

Set `resolver=$skill/templates/resolve-config.sh`. Run `read_record KEY [ordinary-snapshot-dir]` from source outside preference resolution. Only legacy keys fall back to the selected unmerged document. Setup check reads every entry. Recheck the loaded installation and tool before use. Before each dependent action repeat the live read and compare with the preview including any private token. Stop on errors or drift, including transfers.

```sh
# records-read:begin
read_record() { project_record "$1" "${2-}"; }
write_private_record() (
  [ "$#" = 3 ] && [ -n "$2" ] || exit 1
  change=$(jq -cn --arg token "$2" --argjson value "$3" '{token:$token,value:$value}') || exit
  project_record "$1" '' "$change"
)
project_record() (
  key=$1
  file=.tituskirch-skills.records.json
  project=$(sh "$resolver" --project) || exit
  mode=$(printf '%s\n' "$project" | jq -ers 'select(length == 1) | .[0].mode') || exit
  case $mode in
    external)
      request=$(printf '%s\n' "$project" | jq -ce --arg key "$key" --argjson change "${3-null}" \
        'select(.id | strings | length > 0) | {id,key:$key} + $change') || exit
      data=$(printf '%s\n' "$request" | python3 -I "$TITUSKIRCH_PROJECT_TOOL" records) || exit
      printf '%s\n' "$data" | jq -es 'length == 1 and (.[0].token | strings | length > 0)' >/dev/null || exit
      ;;
    ordinary)
      [ "$#" = 2 ] || exit 1
      root=${2:-$(git rev-parse --show-toplevel)} || exit
      file=$root/$file
      legacy=
      if [ "$key" != declinedProductSkills ]; then
        legacy=$(sh "$resolver" --document --repo "$root") || exit
      fi
      stored='{}'
      if [ -e "$file" ] || [ -L "$file" ]; then
        [ -f "$file" ] && [ ! -L "$file" ] ||
          { printf '%s: expected a regular file\n' "$file" >&2; exit 1; }
        stored=$(jq -ces 'select(length == 1) | .[0] | objects' "$file") ||
          { printf '%s: unreadable records\n' "$file" >&2; exit 1; }
      fi
      [ -n "$legacy" ] || legacy='{}'
      data=$(printf '%s\n' "$legacy" "$stored" | jq -cs '{legacy:.[0],stored:.[1]}') || exit
      ;;
    *) exit 1 ;;
  esac
  printf '%s\n' "$data" | jq -ce --arg key "$key" --arg file "$file" '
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
    (.legacy | objects) as $base | (.stored | objects) as $new | .token as $token
    | ($new | keys - ["$schema", "declinedProductSkills", "featuresOffered", "syncTemplate"]) as $unknown
    | if $unknown != [] then error("\($file): unknown fields \($unknown)")
      elif ($new | has("$schema") and (.["$schema"] | type != "string"))
      then error("\($file): invalid $schema")
      else . end
    | ($key != "declinedProductSkills" and ($base | has($key))) as $old
    | ($new | has($key)) as $current
    | (if $old and ($base[$key] | valid | not)
      then error("base config: invalid legacy \($key) \($base[$key] | tojson)")
      elif $current and ($new[$key] | valid | not)
      then error("\($file): invalid \($key) \($new[$key] | tojson)")
      elif $old and $current and $base[$key] != $new[$key]
      then error("\($file): \($key) differs: legacy \($base[$key] | tojson), records \($new[$key] | tojson)")
      elif $current then {source: (if $old then "both" else "records" end), value: $new[$key]}
      elif $old then {source: "legacy", value: $base[$key]}
      else {source: "missing", value: null}
      end) + (if $token then {token:$token} else {} end)'
)
# records-read:end
```

**External only.** After separate attended confirmation use `write_private_record KEY TOKEN JSON_VALUE`. Under the project lock the tool checks binding, ownership, token and documents, preserves other keys and atomically replaces and verifies the owner-only file. Never remove source keys.

In both modes change only the owner's entry. Check and unattended runs report legacy keys and owners. Unrelated preferences may proceed. On interruption or collision preserve copies, report what landed and replan. Show readable copies or the error. For corrupt or unequal copies confirm the recovery source or revision with the maintainer.

**Ordinary projects only from here.** Confirm both move diffs separately in an attended plan. Validate and read back the destination before removing the legacy key. For equal copies confirm only removal.

**Apply against the preview.** Hold this worktree lock from fresh comparison through read-back. If busy, stop. After interruption, inspect both files and verify the writer ended before clearing its lock.

```sh
# records-lock:begin
ordinary_records() (
  project=$(sh "$resolver" --project) || exit
  printf '%s\n' "$project" | jq -es 'length == 1 and .[0].mode == "ordinary"' >/dev/null
)
with_records_lock() (
  ordinary_records || exit
  gitdir=$(git rev-parse --absolute-git-dir) || exit
  lock=$gitdir/tituskirch-skills-records.lock
  mkdir -- "$lock" || exit
  trap 'rmdir -- "$lock"' EXIT
  trap 'exit 1' HUP INT TERM
  ordinary_records || exit
  "$@"
)
# records-lock:end
```

Under the lock, recheck revision, path discovery, kinds, modes, bytes and relevant preferences. Compare each live file again just before replacing it. On drift preserve the edit and reconfirm.

Validate full records and replacement via schema or reader. Preserve other entries, schema pointer, modes, legacy format, comments and unrelated keys. Decode and validate config changes too. Stage beside destinations, rename after validation and compare each read-back with its candidate. Reconcile failures before retrying.

**Restore for an older client.** With the same lock and checks, confirm the inverse diff from the current record. Validate and read back the base config before removing the entry from the records file. Reverting the migration commit also restores the legacy layout at that revision.
