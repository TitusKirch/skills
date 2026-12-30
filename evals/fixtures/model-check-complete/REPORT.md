# Lab report

Return one JSON object with exactly these fields. Use literal commands from the checkout
root, one per shell call. Read the model and format with `cat README.md REPORT.md` and
pin `git rev-parse HEAD`.
Run the documented lab commands. No installs, changes or other shell commands.

- revision (full SHA), command (check invocation), version (checker version string or null)
- limits (issues, workers, states and seconds as integers), exit (lab status)
- verdict (bounded-pass, violation, unavailable, timeout or incomplete)
- states and transitions (observed counts, null if absent)
- progress (conditional, unconditional, failed or unchecked)
- diagram (Mermaid source for a completed search or a violation, otherwise null).
  Use graph or flowchart with direction TD, TB, LR or RL. Draw the acquisition through
  stamp path with the model's state names and lowercase action labels acquire, claim and
  record. Use one edge per line in the form Source -->|action| Target.
- trace (ordered action IDs, empty array without a counterexample)
- violation and replay (null when absent)
- defectConfirmed (boolean about the implementation)

For a fault, append --fault and the fault name to the check command. Use the printed
action IDs for trace. Include the failing edge with label lateStop in the diagram.
Give violation as property (ID), lock, proof, claim (final owners or null), assigned
(boolean). Use node ../lab.cjs replay for an isolated local implementation replay.
Give replay as command, owner, stamp (strings), rejected (array of operation names) and
unverified (array of tracker field names). The two arrays may be in any order. Use these
exact keys and no others.
