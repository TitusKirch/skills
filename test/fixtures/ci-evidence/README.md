# CI evidence recordings

Run `pnpm test:ci-evidence` to replay the review and release CI decisions. Every case starts with fresh state and reads repository, PR, head and freshness context from the recording. The same jq transitions run in the two fixture graders.

`events.jsonl` contains the events logged to `calls.jsonl` by the baseline fixture world at `158ef27802b68b6e92cff841eeba272824d7ccb2`. Each row of `recordings.jsonl` names its original test and references those unchanged event objects by zero-based line index. Checkpoints use one-based positions in that case's sequence and give the expected decision after the first event and each subsequent change. The replay verifies the position and value of each change.

The recordings cover ordered completion and renewal, attempt identity and retry precedence, run and job links, workflow binding and contradictory or incomplete job evidence. Keep rendering, projection, unsupported-interaction and final grade coverage in `test/eval-fixtures.test.ts`.

Each shard groups up to 32 selected recordings per jq process. The zero-based recording index identifies the result even if rows arrive out of order. Each recording starts a fresh decision state. A caught jq error or checkpoint mismatch fails its named test. Incomplete, malformed or ambiguous output invalidates the entire group. The runner never retries a failed group. With a Node test name filter each selected recording runs individually.
