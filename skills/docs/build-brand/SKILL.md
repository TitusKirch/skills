---
name: build-brand
metadata:
  summary: Builds wordmark SVGs and a favicon from brand.json.
description: Builds light and dark wordmark SVGs and an adaptive favicon from brand.json, a pinned font and an optional image mark. Use when the user wants to create, rebuild or recolor a wordmark or favicon, or says "build the wordmark", "Logo bauen", "Wortmarke erstellen".
allowed-tools:
  - Read
  - Edit
  - Write
---

# build-brand

Run [brand.py](templates/brand.py) from the repo root:

```bash
python3 <skill>/templates/brand.py docs/_assets/brand/brand.json
```

Read `--help` for every `brand.json` field and layout rule before editing the config.

- **Sources** live in `docs/_assets/brand/`: `brand.json` and optional light and dark image marks. A model or a person supplies the marks; never invent one.
- **Pin the npm font** with `integrity` and `sha256`. List every destination in `outputs`, with `apps/www/public` where present.
- **Never hand-edit a generated SVG.** Change the sources and rerun.

Check the outputs on light and dark backgrounds; report them with their sources as one commit to make, committing nothing. Offer `write-docs` and `write-readme` to document them.
