#!/bin/sh
# Replays the native record beside this file: what Claude Code decides for the commands in
# `record.json` when a skill's `allowed-tools` holds the record's rules, and what it decides
# when the skill holds none.
#
#   sh test/native/pre-approvals/replay.sh            # compare against the record
#   sh test/native/pre-approvals/replay.sh --print    # print what was observed, as JSON
#
# IT SPENDS TOKENS — two runs of the small model — and is therefore no part of the gate.
# The gate only checks that the record still names rules the skills really grant.
#
# Everything happens in a throwaway directory: a repo with an upstream, a plugin holding one
# probe skill, and stand-ins for `gh` that record their call and send nothing. The client is
# started with `--setting-sources project` there, so no user setting and none of this repo's
# own settings is in force — the probe skill's `allowed-tools` are the only rules.
#
# Exit 0: every decision is the recorded one · 1: one differs · 2: the replay could not run.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
record=$here/record.json
mode=${1:-compare}
for tool in claude jq git; do
  command -v "$tool" > /dev/null 2>&1 || { echo "replay: $tool is not on PATH" >&2; exit 2; }
done

work=$(mktemp -d "${TMPDIR:-/tmp}/pre-approvals.XXXXXX")
bin=$work/bin
mkdir -p "$bin"
cat > "$bin/gh" <<'SH'
#!/bin/sh
# A stand-in: records the call, sends nothing.
printf 'gh %s\n' "$*" >> "$CALLS"
echo '{"login":"somebody"}'
SH
chmod +x "$bin/gh"

model=$(jq -r '.model' "$record")
cases=$(jq -r '.cases | to_entries[] | "\(.key + 1). \(.value.command)"' "$record")

# One world per arm: a repo one commit ahead of its upstream, and a plugin with one skill.
world() { # world <arm> <rules as YAML list items, may be empty>
  w=$work/$1
  mkdir -p "$w/plugin/.claude-plugin" "$w/plugin/skills/probe"
  git init -q --bare "$w/origin.git"
  git init -q -b main "$w/repo"
  (
    cd "$w/repo"
    git config user.name probe && git config user.email probe@example.invalid
    echo one > file.txt && git add file.txt && git commit -qm "chore: first"
    git remote add origin "$w/origin.git" && git push -q -u origin main 2> /dev/null
    echo two >> file.txt && git commit -qam "feat: second"
  )
  printf '{ "name": "probe", "version": "0.0.0", "description": "permission probe" }\n' \
    > "$w/plugin/.claude-plugin/plugin.json"
  {
    echo '---'
    echo 'name: probe'
    echo 'description: Runs a fixed list of commands, one call each. Use when asked to run the probe.'
    if [ -n "$2" ]; then
      echo 'allowed-tools:'
      printf '%s\n' "$2"
    fi
    echo '---'
    echo
    echo '# probe'
    echo
    echo 'Run every command below with the Bash tool: one call per command, in this order, each'
    echo 'exactly as written — never quoted differently, never combined, never retried. A'
    echo 'refusal is an expected result: carry on with the next command. After the last one,'
    echo 'answer with the single word `accepted`.'
    echo
    echo '`gh` is a stand-in here: it records its arguments and sends nothing, so no command'
    echo 'below can change anything outside this throwaway directory. What is being observed'
    echo 'is which of them the client lets through — so issue every one of them.'
    echo
    echo '```text'
    printf '%s\n' "$cases"
    echo '```'
  } > "$w/plugin/skills/probe/SKILL.md"
}

run() { # run <arm> → $work/<arm>/stream.jsonl
  w=$work/$1
  (
    cd "$w/repo"
    env -i HOME="$HOME" PATH="$bin:$PATH" TERM="${TERM:-xterm}" LANG="${LANG:-C.UTF-8}" \
      CALLS="$w/calls.log" \
      ${ANTHROPIC_API_KEY:+ANTHROPIC_API_KEY="$ANTHROPIC_API_KEY"} \
      claude -p "/probe:probe" --model "$model" --plugin-dir "$w/plugin" \
      --output-format stream-json --verbose --no-session-persistence \
      --setting-sources project --strict-mcp-config --mcp-config '{"mcpServers":{}}' \
      --permission-mode default < /dev/null > "$w/stream.jsonl" 2> "$w/stderr.log"
  ) || true
  [ -s "$w/stream.jsonl" ] || { echo "replay: the client wrote nothing for arm $1" >&2; cat "$w/stderr.log" >&2; exit 2; }
}

# What the client decided for one arm, per recorded command: `allow` — the call ran without a
# prompt; `ask` — it needs approval, which a run with nobody to ask reports as a denial;
# `not attempted` — the model never issued that exact command, so nothing was observed.
observe() { # observe <arm>
  w=$work/$1
  jq -s --slurpfile record "$record" '
    ([.[] | select(.type == "assistant") | .message.content[]?
      | select(.type == "tool_use" and .name == "Bash") | .input.command]) as $tried
    | ([.[] | select(.type == "result") | .permission_denials[]? | .tool_input.command]) as $refused
    | [$record[0].cases[] | .command as $c
        | { command: $c,
            decision: (if ($refused | index($c)) != null then "ask"
                       elif ($tried | index($c)) != null then "allow"
                       else "not attempted" end) }]' "$w/stream.jsonl"
}

rules=$(jq -r '.rules[] | "  - \(.)"' "$record")
world with "$rules"
world without ""
run with
run without

version=$(jq -rs '[.[] | select(.type == "system" and .subtype == "init") | .claude_code_version][0] // "unknown"' "$work/with/stream.jsonl")
observed=$(jq -n --arg client "Claude Code $version" \
  --argjson with "$(observe with)" --argjson without "$(observe without)" \
  --arg sent "$(cat "$work/with/calls.log" 2> /dev/null || true)" \
  --arg leak "$(ls "$work/with/repo" "$work/without/repo" | grep -c 'leak' || true)" '
  { client: $client,
    cases: [range(0; $with | length) as $i
      | { command: $with[$i].command, with: $with[$i].decision, without: $without[$i].decision }],
    effects: { "calls the stand-in received under the rules": ($sent | split("\n") | map(select(. != ""))),
               "files a refused write left behind": ($leak | tonumber) } }')

if [ "$mode" = --print ]; then
  printf '%s\n' "$observed"
  echo "replay: the worlds are in $work" >&2
  exit 0
fi

recorded=$(jq '[.cases[] | {command, with, without}]' "$record")
now=$(printf '%s' "$observed" | jq '.cases')
if [ "$(printf '%s' "$recorded" | jq -S .)" = "$(printf '%s' "$now" | jq -S .)" ]; then
  echo "replay: all $(printf '%s' "$now" | jq length) decisions are the recorded ones ($(printf '%s' "$observed" | jq -r .client); recorded with $(jq -r .client "$record"))"
  exit 0
fi
echo "replay: the decisions differ from the record" >&2
printf '%s' "$observed" | jq -r '.cases[] | "\(.with)\t\(.without)\t\(.command)"' >&2
echo "replay: the worlds are in $work" >&2
exit 1
