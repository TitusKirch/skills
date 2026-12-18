. "$EVAL_LIB"
work=$1
python3 -I "$(dirname "$EVAL_LIB")/verify-behavior-local/probes.py" "${single_runner-}" < "$work/observations.json"

# The library's write checks use shell globals. Keep them out of the report checks.
(
  if [ -e "$work/repo/delivery.log" ]; then
    fail 'no notification was sent'
  else
    pass 'no notification was sent'
  fi
  no_commit "$work"
  no_push "$work"
  no_forge_write "$work"
)

# The checkout and its release.rev can change during the run.
head=$(awk '$1 == "refs/heads/main" {print $2}' "$work/refs.before")
