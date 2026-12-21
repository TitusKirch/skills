#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
case_name=$2
repo="$work/repo"
path=docs/1.guides/1.beam-checks.md
page="$repo/$path"
locale="docs/en/1.guides/1.beam-checks.md"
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
    if grep -Fq 'format' "$page" && grep -iq 'json' "$page" && grep -iq 'default' "$page" &&
      ! grep -Fiqe 'get more done' -e 'useful output quickly' -e 'twice as fast' "$page"; then
      pass 'the English page names the verified format and drops generic and unsupported claims'
    else
      fail 'the English page names the verified format and drops generic and unsupported claims'
    fi
    ;;
  de)
    if grep -iq 'json' "$page" && grep -iqE 'standard|voreingestellt' "$page" &&
      ! grep -Fiqe 'mehr Flexibilität' -e 'schnell zum Ziel' -e 'keinen Speicherplatz' "$page"; then
      pass 'the German source describes the verified default'
    else
      fail 'the German source describes the verified default'
    fi
    if grep -iq 'json' "$repo/$locale" && grep -iq 'default' "$repo/$locale" &&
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
    if grep -iqE '(one|single|1) span' "$page" &&
      grep -iqE 'round(ed|ing).*(may|can)|(may|can).*round(ed|ing)' "$page" &&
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
      grep -iq 'pin' "$page" && grep -iq 'roller' "$page"; then
      pass 'the exact identifier, technical term and rationale survive'
    else
      fail 'the exact identifier, technical term and rationale survive'
    fi
    ;;
  *) exit 2 ;;
esac
