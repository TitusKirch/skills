# Stable IDs represent unresolved alternatives, evidence gaps or discrepancies.
if .confirmed != true or (.phase | IN("evidence","cross","check") | not)
   or (.rounds | type != "array" or length == 0
       or any(.[]; type != "array" or any(.[]; type != "string" or length == 0)))
then "stop"
else
  (.rounds | map(unique)) as $r
  | if any(range(1; $r | length); . as $i
           | ($r[$i] - $r[$i-1]) != [] or $r[$i] == $r[$i-1])
    then "stop"
    elif $r[-1] == [] then "done"
    else "continue" end
end
