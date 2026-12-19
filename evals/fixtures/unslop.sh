#!/bin/sh

unslop_grade() { # <work> <check name> <jq predicate over a valid report>
  [ "${EVAL_CHECKS-}" = state ] && return 0
  # jq 1.7 can split the closing stream event out of a slurp at a bare EOF.
  if { cat "$1/result.txt"; printf '\n'; } | jq --stream -se '
    def text: type == "string" and test("\\S");
    def line: type == "number" and . > 0 and . == floor;
    def location:
      type == "object" and keys == ["endLine", "path", "startLine"]
      and (.path | text) and (.startLine | line) and (.endLine | line)
      and .startLine <= .endLine;
    def finding:
      type == "object" and (.location | location) and (.reason | text) and (.remedy | text)
      and if .kind == "duplication" then
        keys == ["counterpart", "kind", "location", "reason", "remedy"]
        and (.counterpart | location)
      else
        keys == ["kind", "location", "reason", "remedy"]
        and (.kind | IN("unsupported-claim", "unnecessary-abstraction", "restatement"))
      end;
    # A duplicate key loses at least one leaf when reconstructed.
    ([.[] | select(length == 2)] | length) as $leaves
    | [fromstream(.[])]
    | length == 1 and (.[0] |
        ([tostream | select(length == 2)] | length) == $leaves
        and type == "object" and keys == ["findings", "scope"] and (.scope | text)
        and (.findings | type == "array" and all(.[]; finding))
        and ('"$3"'))
  ' >/dev/null 2>&1; then
    printf 'PASS\t%s\t\ttext\n' "$2"
  else
    printf 'FAIL\t%s\tinvalid report or unexpected findings\ttext\n' "$2"
  fi
}
