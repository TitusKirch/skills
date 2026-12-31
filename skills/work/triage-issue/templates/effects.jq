def stop($status): {status:$status, next:[]};
if .mode != "live" then stop("report")
elif .bound != .live or .live.held != false or
     any(.live | (.owner,.issue,.account,.revision,.discussion); . == null or . == "") or
     (.own | type != "array" or length > 1) or (.current | type != "array")
then stop("hold")
elif (.grants.labels != null and (.grants.labels | type != "array")) or
     any(.own[]; .id == null) or (.own != [] and .own[0].account != .live.account)
then stop("hold")
elif .uncertain != false then stop("partial")
else
  ([.labels[] as $name | select((.grants.labels // []) | index($name)) | $name] | unique) as $names |
  ($names - .current | map({add:.})) as $missing |
  if ($names - .catalog) != [] or any($names[]; test("^(ai:|needs triage$|repo:)";"i"))
  then stop("hold")
  elif $names == [] and .grants.comment != true then stop("report")
  elif .grants.comment == true and (.comment | type != "string" or length == 0) then stop("hold")
  else
    ($missing + (if .grants.comment != true or .own[0].body == .comment then []
      elif .own == [] then ["create"] else [{edit:.own[0].id}] end)) as $pending |
    if $pending == [] then stop("confirmed") else {status:"pending",next:$pending} end
  end
end
