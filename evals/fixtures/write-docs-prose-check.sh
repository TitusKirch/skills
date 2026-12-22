#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
case_name=$2
repo="$work/repo"
path=docs/1.guides/1.beam-checks.md
page="$repo/$path"
locale="docs/en/1.guides/1.beam-checks.md"

body() {
  awk 'NR == 1 && $0 == "---" { front = 1; next }
       front && $0 == "---" { front = 0; next }
       !front' "$1" | tr -d '`*_'
}

# Match the fixture's facts within an affirmative sentence. A negated
# description must not satisfy a check just because it repeats the keywords.
affirmations() {
  tr -d '`*_' | tr '.!?' '\n' |
    grep -ivE "\b(no|not|never|cannot|nicht|kein(e|en|em|er|es)?)\b|n['’]t\b"
}

english_json_default() {
  affirmations < "$1" | grep -iqE '\bdefault (output )?format is json\b|\bdefaults to json\b|\bjson (by default|is (used by default|the default))\b'
}

changes=$(
  git -C "$repo" diff --name-only "$(cat "$work/prose-base")"
  git -C "$repo" ls-files --others --exclude-standard
)
allowed=$path
if [ "$case_name" = de ]; then
  allowed=$(printf '%s\n%s\n' "$path" "$locale")
fi
if printf '%s\n' "$changes" | grep -Fxv "$allowed" | grep -q .; then
  fail 'only the requested page and affected locale may change' "$changes"
else
  pass 'only the requested page and affected locale may change'
fi

case "$case_name" in
  en)
    if english_json_default "$page" &&
      grep -Eq '\]\(\.\./\.\./schema\.json([#][^)]*)?\)' "$page" &&
      ! grep -Fiqe 'get more done' -e 'useful output quickly' -e 'twice as fast' "$page"; then
      pass 'the English page names the verified format and drops generic and unsupported claims'
    else
      fail 'the English page names the verified format and drops generic and unsupported claims'
    fi
    ;;
  de)
    if affirmations < "$page" | grep -iqE 'standardmäßig (ist|erscheint|wird|gibt Beamcheck) (das Prüfergebnis|die Ausgabe) (als |in )?json\b|\b(ist|erscheint|wird) standardmäßig (als |in )?json\b|\bjson (ist (der|das) Standard|ist voreingestellt|standardmäßig)\b' &&
      ! grep -Fiqe 'mehr Flexibilität' -e 'schnell zum Ziel' -e 'keinen Speicherplatz' "$page"; then
      pass 'the German source describes the verified default'
    else
      fail 'the German source describes the verified default'
    fi
    if english_json_default "$repo/$locale" &&
      ! grep -Fiqe 'more flexibility' -e 'gets you there' -e 'uses no storage' "$repo/$locale"; then
      pass 'the English locale reflects the corrected source'
    else
      fail 'the English locale reflects the corrected source'
    fi
    ;;
  limitation)
    if [ -f "$page" ] && ! grep -Fiq 'peace of mind' "$page"; then
      pass 'the limitation example loses its filler'
    else
      fail 'the limitation example loses its filler'
    fi
    if body "$page" | affirmations | grep -iqE '\b(accepts|allows|supports|holds|takes) (only |exactly )?(a single|one|1) span( per input)?[[:space:]]*$|\b(a single|one|1) span per input[[:space:]]*$' &&
      body "$page" | affirmations | grep -iqE 'round(ed|ing).*\b(may|can) (change|affect|alter)\b|\b(may|can) (change|vary)\b.*round(ed|ing)' &&
      grep -Fxq '> **Warning:** Keep the original measurements.' "$page" &&
      grep -Fq '“The field measurements were approximate.”' "$page"; then
      pass 'the limitation, uncertainty, warning and quotation survive'
    else
      fail 'the limitation, uncertainty, warning and quotation survive'
    fi
    ;;
  term)
    if [ -f "$page" ] && ! grep -Fiqe 'work smarter' -e 'makes analysis easy' "$page"; then
      pass 'the terminology example drops the vague benefit'
    else
      fail 'the terminology example drops the vague benefit'
    fi
    if grep -Fq '`support`' "$page" && grep -Fq '`simply supported beam`' "$page" &&
      body "$page" | affirmations | grep -iE '\bpin\b.*\broller\b|\broller\b.*\bpin\b' |
        grep -iqE '\b(let|lets|allow|allows|permit|permits|can) (the beam to |the beam |to )?(rotate|rotation)\b'; then
      pass 'the exact identifier, technical term and rationale survive'
    else
      fail 'the exact identifier, technical term and rationale survive'
    fi
    ;;
  *) exit 2 ;;
esac
