# Reduce a snapshot of the pull request's CI evidence to one state. Input and output are described in
# GitHub evidence in ../REFERENCE.md. Run with: jq -f ci-state.jq < snapshot.json
def recorded($file): first(.[]? | select(.file == $file)) // null;
. as $p
| if $p.previous and ($p.previous.binding != $p.binding or $p.previous.anchor != $p.anchor)
  then {ci: "unreadable", next: "revalidate"}
  else
    ([($p.timeout | numbers | . + $p.anchor), $p.deadline, $p.previous.deadline] | map(numbers) | min) as $deadline
    | [.workflows[] | . as $row | ($p.previous.workflows | recorded($row.file)) as $old
      | if $old.run and .run and [$old.run, $old.attempt] > [.run, .attempt]
        then $old + {state: "unreadable", progress: null}
        elif $old.run and (.run | not)
        then $old + {state: .state, progress: null}
        elif $old and .run and .attempt then
          (if [.run, .attempt] == [$old.run, $old.attempt] then ($old.marks // []) else [] end) as $seen
          | .progress = (if (((.marks // []) | unique) - $seen | length) > 0 then "advancing"
              elif .state == "queued" then "queued" else "unchanged" end)
          | .marks = ((.marks // []) + $seen | unique)
        else . end] as $rows
    | ($rows | map(.state)) as $states
    | ((["red", "unreadable", "incomplete", "missing"] | map(select(. as $s | $states | index($s))) | first)
      // (if any($states[]; IN("queued", "running")) then "pending"
          elif ($states | length) == 0 then "none"
          elif all($states[]; . == "green") then "green" else "unreadable" end)) as $ci
    | {ci: $ci, binding: $p.binding, anchor: $p.anchor, deadline: $deadline, workflows: $rows,
       left: (if $deadline then [$deadline - $p.now, 0] | max else null end)}
  end
