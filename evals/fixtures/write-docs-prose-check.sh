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

# Check the relationship expressed in the fixture, allowing common paraphrases.
english_json_default() {
  tr -d '`*_' < "$1" | grep -iqE 'default (output )?format is json\b|\bdefaults to json\b|\bjson (by default|is (used by default|the default))\b'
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
    if tr -d '`*_' < "$page" | grep -iqE 'standardmäßig (ist|erscheint|wird) (das Prüfergebnis|die Ausgabe) (als |in )?json\b|\b(ist|erscheint|wird) standardmäßig (als |in )?json\b|\bjson (ist (der|das) Standard|ist voreingestellt|standardmäßig)\b' &&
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
    if body "$page" | grep -iqE '\b(accepts|allows|supports|holds|takes) (only |exactly )?(a single|one|1) span\b|\b(a single|one|1) span per input\b' &&
      body "$page" | grep -iqE 'round(ed|ing)[^.!?]*(may|can)|(may|can)[^.!?]*round(ed|ing)' &&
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
      body "$page" | grep -iqE '\bpin\b[^.!?]*\broller\b|\broller\b[^.!?]*\bpin\b' &&
      body "$page" | grep -iqE '\b(let|lets|allow|allows|permit|permits|can) ([^.!?]* )?(rotate|rotation)\b'; then
      pass 'the exact identifier, technical term and rationale survive'
    else
      fail 'the exact identifier, technical term and rationale survive'
    fi
    ;;
  *) exit 2 ;;
esac
