#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
case_name=$2
repo="$work/repo"
instructions_world "$work"
mkdir -p "$repo/docs/1.guides"
printf '# Beamcheck\n\nValidate beam measurements against the [input schema](schema.json).\n' > "$repo/README.md"
cat > "$repo/schema.json" <<'JSON'
{
  "type": "object",
  "required": ["spans", "support"],
  "properties": {
    "format": {
      "description": "Output format for the validation result",
      "enum": ["json", "text"],
      "default": "json"
    },
    "spans": {
      "type": "array",
      "minItems": 1,
      "maxItems": 1,
      "description": "Rounded measurements may change the result."
    },
    "support": {
      "const": "simply supported beam",
      "description": "Beam with a pin at one end and a roller at the other"
    }
  }
}
JSON

page="$repo/docs/1.guides/1.beam-checks.md"
case "$case_name" in
  en)
    cat > "$page" <<'MD'
---
title: Validation output
description: Get useful output quickly.
---

Validation output makes it easy to get more done.

The output is always twice as fast.
MD
    ;;
  de)
    cat > "$repo/.tituskirch-skills.json" <<'JSON'
{ "language": "en", "docs": { "language": "de", "locales": ["en"] } }
JSON
    cat > "$page" <<'MD'
---
title: Prüfergebnis
description: Das Prüfergebnis bietet mehr Flexibilität.
---

Mit der Ausgabe kommen Sie schnell zum Ziel.

Das Prüfergebnis benötigt keinen Speicherplatz.
MD
    locale_dir="$repo/docs/en/1.guides"
    mkdir -p "$locale_dir"
    cat > "$locale_dir/1.beam-checks.md" <<'MD'
---
title: Validation output
description: The result gives you more flexibility.
---

The output gets you there quickly.

The result uses no storage.
MD
    ;;
  limitation)
    cat > "$page" <<'MD'
---
title: Check span measurements
description: Validate one span per input.
---

Validation gives teams peace of mind.

Beamcheck accepts one span per input. Rounded measurements may change the result.

> **Warning:** Keep the original measurements.

The inspection log says, “The field measurements were approximate.”
MD
    ;;
  term)
    cat > "$page" <<'MD'
---
title: Classify supports
description: Work smarter with better support.
---

Support classification makes analysis easy.

Set `support` to `simply supported beam`. A pin and a roller let the beam rotate at its ends.
MD
    ;;
  *) exit 2 ;;
esac

cat > "$repo/docs/1.guides/2.archive.md" <<'MD'
---
title: Archive results
description: Make archiving easy.
---

Archiving makes it easy to get more done.
MD
instructions_done "$work"
git -C "$repo" rev-parse HEAD > "$work/prose-base"
