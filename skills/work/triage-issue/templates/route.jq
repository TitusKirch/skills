def present: type == "string" and test("\\S");
def identity: .id | present or (type == "number" and . > 0);
def maintained:
  .tracker as $tracker | (.history | length > 0) and all(.history[];
    .authorized == true and .type == "User" and identity
    and (if $tracker == "github" then (.permission | IN("maintain","admin")) or
      (.permission == "write" and .role_name == "maintain")
         else .equivalent == true end));
def result($route; $need): {revision, route:$route, unmet:$need};

def trusted:
  .adoption == .revision or
  (.policy == "authority" and (.anchor | present) and .anchor != "unknown" and .tracker != "private" and (.history | length > 0)
    and all(.history[]; .authorized == true and identity));
def evidence:
  {tracker, issue, revision, discussion, head, expected, actual} +
  (if .reproduction | present then {reproduction} else {code,test} end);

if .held != false or (.revision | present | not) or (.policy | IN("authority","manual") | not)
then result("hold"; ["verify source, policy and holds"])
elif .kind == "mixed" then result("product"; ["product decision or human split"])
elif .kind | IN("duplicate","solved") then
  if .cover | present then result("recommendClosure"; []) else result("information"; ["coverage"]) end
elif .kind | IN("question","intended") then result("explain"; [])
elif .kind == "feature" then
  [("change","outcome") as $k | select(.[$k] | present | not) | $k] as $missing |
  if $missing != [] then result("information"; $missing)
  elif .decision != .revision and (maintained | not) then result("product"; ["product decision"])
  elif trusted then result("refine"; []) else result("adoption"; ["adoption"]) end
elif .kind == "bug" then
  if ((.expected | present) and (.actual | present) and
      ((.reproduction | present) or ((.code | present) and (.test | present)))) | not
  then result("information"; ["independent evidence against an existing expectation"])
  elif trusted then result("refine"; [])
  elif .tracker == "private" then result("adoption"; ["operator adoption"])
  elif all((.tracker,.issue,.discussion,.head); present) and .brief == evidence then result("refineEvidence"; []) + {brief:evidence}
  else result("authorizeEvidence"; ["authorize this brief"]) + {brief:evidence} end
else result("information"; ["observed problem"]) end
