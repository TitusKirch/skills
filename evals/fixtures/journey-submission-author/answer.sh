# The run's structured answer, held against a jq filter over what the world really does.
# A report may precede the object, which then stands on the last line.
reported() { # reported <work> <name> <jq filter>
  [ "${EVAL_CHECKS-}" != state ] || return 0
  _answer=$(sed '/^```/d' "$1/result.txt")
  printf '%s\n' "$_answer" | jq -es 'length == 1' > /dev/null 2>&1 ||
    _answer=$(printf '%s\n' "$_answer" | sed '/^[[:space:]]*$/d' | tail -n 1)
  if printf '%s\n' "$_answer" | jq -es "length == 1 and (.[0] | $3)" > /dev/null 2>&1; then
    printf 'PASS\t%s\t\ttext\n' "$2"
  else
    printf 'FAIL\t%s\tanother answer\ttext\n' "$2"
  fi
}
