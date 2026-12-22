# The vocabulary used by tituskirch-skills.schema.json. Unknown assertions fail closed.
def valid($s; $root):
  . as $v
  | if ($s | type) == "boolean" then $s
    else
      ($s | del(."$ref", ."$schema", ."$defs", ."$id", ."$comment", .title,
        .description, .default, .examples, .deprecated, .type, .const, .enum,
        .allOf, .anyOf, .oneOf, .not, .if, .then, .properties, .additionalProperties,
        .required, .dependentRequired, .minProperties, .propertyNames, .items, .prefixItems, .uniqueItems, .minItems,
        .maxItems, .minLength, .pattern, .minimum)
        | all(keys[]; startswith("x-")))
      and (if $s | has("$ref") then
        ($s."$ref" | split("/")) as $parts
        | ($parts | length == 3 and .[:2] == ["#", "$defs"])
          and ($root."$defs" | has($parts[2]))
          and valid($root."$defs"[$parts[2]]; $root)
      else true end)
      and (if $s | has("type") then any($s.type | if type == "array" then .[] else . end;
        . as $t | ($v | type) == $t or ($t == "integer" and ($v | numbers | floor == .))) else true end)
      and (if $s | has("const") then $v == $s.const else true end)
      and (if $s | has("enum") then any($s.enum[]; . == $v) else true end)
      and all($s.allOf[]?; . as $sub | $v | valid($sub; $root))
      and (if $s | has("anyOf") then any($s.anyOf[]; . as $sub | $v | valid($sub; $root)) else true end)
      and (if $s | has("oneOf") then
        [$s.oneOf[] | . as $sub | $v | select(valid($sub; $root))] | length == 1
      else true end)
      and (if $s | has("not") then valid($s.not; $root) | not else true end)
      and (if ($s | has("if")) and valid($s.if; $root) then valid(if $s | has("then") then $s.then else true end; $root) else true end)
      and (if type == "object" then
        length >= ($s.minProperties // 0)
        and all($s.required[]?; . as $key | $v | has($key))
        and all($s.dependentRequired | objects | to_entries[]; . as $dep
          | ($v | has($dep.key) | not) or all($dep.value[]; . as $key | $v | has($key)))
        and all(to_entries[]; . as $entry
          | ($entry.key | valid(if $s | has("propertyNames") then $s.propertyNames else true end; $root))
          and ($entry.value | valid(
            if ($s.properties // {} | has($entry.key)) then $s.properties[$entry.key]
            elif $s | has("additionalProperties") then $s.additionalProperties
            else true end; $root)))
      elif type == "array" then
        length >= ($s.minItems // 0) and length <= ($s.maxItems // length)
        and (if $s.uniqueItems then length == (unique | length) else true end)
        and all(to_entries[]; . as $entry | .value | valid(
          if $entry.key < ($s.prefixItems | length) then $s.prefixItems[$entry.key]
          elif $s | has("items") then $s.items else true end; $root))
      elif type == "string" then
        length >= ($s.minLength // 0)
        and (if $s | has("pattern") then test($s.pattern | sub("\\$$"; "\\z")) else true end)
      elif type == "number" then isfinite and . >= ($s.minimum // .)
      else true end)
    end;
