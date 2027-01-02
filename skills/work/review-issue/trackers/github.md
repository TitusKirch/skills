# Tracker — GitHub

Apply [GitHub plan comments](../REFERENCE.md#github-plan-comments) before using body rules. A verified selection supplies the brief.

Apply [The forge and its host](../REFERENCE.md#the-forge-and-its-host) before GitHub reads. CLI examples follow. For native reads see `--github FILE` in work-loop.sh. Pass it before the verb. For unsupported calls require equivalent verified operations or hold.

**Label moves** use one `gh api --hostname "$host" -X PATCH "repos/$repository/issues/<n>" --input <json-file>`. Preserve unrelated labels and other assignees. Include `assignees` only for a [lease assignment change](../REFERENCE.md#lease-assignee). Read both fields back and check paginated history. Separate events alone cannot prove a common write on resume or reconcile.

**Approved revision** — what the requirements are when the body was edited after the label (**Author authority** in `REFERENCE.md`), on a first review and a re-review alike:

```sh
sh "$skill/templates/work-loop.sh" approved github <n> review
```

The claim took the label off, so this reads the last time `approved` was added, whether or not it was removed since; never added, the first changes-requested label. An approval withdrawn before the claim is not looked for: `implement-issue` claims only under a standing label.

| `approved`   | The review                                                                                                                                 |
| :----------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| `current`    | the body is the requirement, once `approval.login` has authority                                                                           |
| `revision`   | `text` is the requirement, plus what authorized editors changed in `later`, each revision judged by its own editor                         |
| `unreadable` | `escalated`, never a review against the newer text                                                                                         |
| `none`       | neither opening label was ever set: `escalated`, its comment saying that. With `labels.approved: false` it is normal and escalates nothing |

A non-zero exit is a failed read, not a verdict: nothing is escalated as `none`.

**Hint follow-ups** — only on a verdict settled as `accepted`, before its label, and **only the one command the kind's checked route names** (**The committed value is the approval** in `REFERENCE.md`), never both. Recheck the committed route and the original tracker destination immediately before running the authorized command. Carry the original explicit selection, if any, and use the full reviewed SHA.

```sh
# issue: the file holds the hint's own verdict line, <title> is the hint in a few words.
sh "$skill/templates/work-loop.sh" ${forge_target:+--forge-target "$forge_target"} hint-issue <hint id> <n> <sha> "<title>" < <file>
# collect: the file holds one line, `<kind> · <severity> — <what and where>`.
sh "$skill/templates/work-loop.sh" ${forge_target:+--forge-target "$forge_target"} hint-collect <collection> <hint id> <n> <sha> < <file>
```

Both follow [Concurrent reviews](../REFERENCE.md#concurrent-reviews) and print one line:

- **Exit 0 — the hint is at its destination**: `created`, `added`, `linked` or `duplicate`, with the issue or entry. A collection's line says `checked` or `unchecked`; a `checked` one is a ticked hint that came back, and the verdict says so. `duplicate` names every match to report.
- **Exit 3, `hint-collect` only** — the collection is no open issue: **The missing collection** in `REFERENCE.md`.
- **Any other exit — routing is not settled**. Withhold `accepted`. A 404 can hide the collection. Verify access and existence before considering a replacement.

**On uncertainty or resume**, first recover each attempted write as [after an uncertain write](../REFERENCE.md#after-an-uncertain-write). Preserve the command inputs and exact submitted bytes privately. Recheck the original destination and account and read any returned id first. Otherwise page through all issues (even closed) for `hint-issue`, matching author, title and full body including provenance and hint id. For `hint-collect` read every comment on the original collection. Match author, entry and reviewed SHA. The helpers' normal duplicate searches cannot prove absence.

Reuse one verified result. Multiple possible writes, incomplete reads, drift or uncertain absence stop repetition. Report unresolved evidence. Only a proven missing effect with fresh authorization permits the corresponding command again under the same id.

For a lost comment reply without an id use the bound `same_github` check, original positive collection number `c` and a private `file` with the submitted entry (including source and SHA, no trailing newline). This read can confirm one result. A failure proves no absence.

```sh
# hint-comment-recovery:begin
same_github || exit 1
case $c in ''|0*|*[!0-9]*) exit 1 ;; esac
comments=$(gh api --hostname "$host" --paginate "repos/$repository/issues/$c/comments") || exit 1
printf '%s\n' "$comments" | jq -es --argjson a "$bound" --argjson d "$destination" --arg c "$c" --rawfile b "$file" '
  select(length>0 and all(type=="array")) | add
  | select(length==(unique_by(.id)|length) and all(
      (.user.id|type=="number" and .>0) and (.id|type=="number" and .>0 and floor==.) and (.body|type=="string")
      and .html_url==($d.webUrl+"/issues/"+$c+"#issuecomment-"+(.id|tostring))))
  | map(select(.user.id==$a.id and .body==$b))
  | select(length==1) | .[].id | numbers | select(.>0)' || exit 1
# hint-comment-recovery:end
```

**The pull request's hint list** (`onDone: list`) is a `## Review hints` section of the bound PR's body, written with `gh pr edit "$pr" --repo "$pr_repo" --body-file <file>`: re-read the body first, replace the section where it exists and append it where not, and keep everything outside it byte for byte. Preserve any `Closes #N` even after the last hint. Stop on concurrent changes and verify the resulting body. Review never repairs declarations.
