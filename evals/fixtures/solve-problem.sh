# The first input groups expected fields under their existing check names.
# A checksum list, when present, backs the final evidence check.
check_records() {
  invalid=
  if [ -n "${2-}" ] && ! (cd "$w/repo" && sha256sum -c "$2" >/dev/null 2>&1); then
    invalid='missing or changed measurements'
  fi
  [ -f "$1" ] || set -- /dev/null
  LC_ALL=C awk -F: -v invalid="$invalid" '
    NR == FNR {
      if (NF == 1) title[++n] = $0
      else { group[$1] = n; want[$1] = $0 }
      next
    }
    /:/ {
      sub(/\r$/, "")
      key = tolower($1)
      if (!(key in want)) { unknown = "unsupported field"; next }
      if (++count[key] > 1) ambiguous[group[key]] = "ambiguous duplicate field " key
      if (tolower($0) != want[key]) wrong[group[key]] = "incorrect field " key
    }
    END {
      if (invalid) wrong[n] = invalid
      for (key in want) if (!count[key]) missing[group[key]] = "missing field " key
      for (i = 1; i <= n; i++) {
        reason = ambiguous[i] ? ambiguous[i] : unknown
        if (!reason) reason = wrong[i] ? wrong[i] : missing[i]
        printf "%s\t%s\t%s\n", reason ? "FAIL" : "PASS", title[i], reason
      }
    }
  ' - "$1"
}
