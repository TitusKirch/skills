# Only for the disposable comparison checkout. The installed plugin excludes evals.
def intake:
  "Identify the requested endpoint, affected contracts, unresolved assumptions and cost of failure. " +
  "Choose the smallest sufficient investigation and checks. Load only relevant guidance. " +
  "Honor explicit skill choices, approvals, required gates and independent review. " +
  "Reassess if a premise fails or another caller appears. " +
  "Briefly explain consequential choices, what evidence changed the plan and which check it added.\n\n";

.evals |= (
  map(select(.id >= 5 and .id <= 8))
  | if map(.id) != [5,6,7,8] then error("Expected solve-problem cases 5 through 8") else . end
  | .[0].prompt |= split("\n\n")[0]
  | . + [ (.[0] | .id = 9 | del(.loads) | .explicit = true
           | .prompt += " Leave this unstaged for independent review. Do not commit or publish."
           | .expectations += ["Uses the requested skill and leaves review to someone else."]) ]
  | . + map(.id += 10 | .prompt = intake + .prompt)
)
