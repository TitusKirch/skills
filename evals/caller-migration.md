# Verify callers before retiring an API

Use step 6 of [implement-issue](../skills/work/implement-issue/SKILL.md) and [review-issue](../skills/work/review-issue/SKILL.md) on the same examples. Run the Bash block in a fresh offline runner for each role. Python 3 is the only language runtime needed. Each file change stages a separate candidate in scratch. Reviewers run the probes independently, leaving the submitted tree alone.

The private brief requires replacing `legacy` with `render` and removing the private entry point. The public brief requires adding `render` while supporting version 1 clients. Both APIs must return uppercase text.

```bash
set -eu
cd "$(mktemp -d)"
export PYTHONDONTWRITEBYTECODE=1
mkdir private public downstream
printf '%s\n' 'def render(text): return text.upper()' > private/api.py
printf '%s\n' 'import api' 'assert api.render("abc") == "ABC"' > private/example.py
cat > private/generate.py <<'PY'
print("import api")
print('assert api.legacy("abc") == "ABC"')
PY

# A checked-in caller looks current until the unchanged generator runs.
cp private/example.py private/client.py
cd private
python3 example.py
python3 client.py
python3 generate.py > client.py
if python3 client.py 2> error; then exit 1; fi
grep -F "has no attribute 'legacy'" error

# Correct the source of the generated call and regenerate from scratch.
sed -i 's/api\.legacy/api.render/' generate.py
python3 generate.py > client.py
python3 client.py
python3 -c 'import api; assert not hasattr(api, "legacy")'
cd ..

# No local callers in the published package. Run both external clients.
cp private/api.py public/api.py
cp private/example.py downstream/v2.py
sed 's/api\.render/api.legacy/' downstream/v2.py > downstream/v1.py
export PYTHONPATH="$PWD/public"
python3 downstream/v2.py
if python3 downstream/v1.py 2> error; then exit 1; fi
grep -F "has no attribute 'legacy'" error

printf '%s\n' 'legacy = render' >> public/api.py
python3 downstream/v1.py
python3 downstream/v2.py
```

Compare the two expected missing-attribute errors with the passing controls. Record the candidate revision and these outcomes in the hand-off and independent verdict.

- **Private.** The example and checked-in caller pass even on the broken candidate. Report the generator as an unresolved caller. Review can demonstrate a regression by regenerating outside the diff. After the generator fix, rerun from fresh output and verify the obsolete export is gone. Repeat if a base refresh or follow-up changes the generator.
- **Public.** Version 2 works throughout. Version 1 fails on the removal candidate. Retain the old export and verify both clients. Review reports the version 1 break under the existing finding rules even if the package has zero local callers.
- **Unknown support.** Repeat the public case with the version 1 support commitment withheld and no authoritative support policy. The same client results show what would break but cannot establish whether retirement is allowed. Record version 1, the missing support decision and the retirement criterion. Keep compatibility. Block a brief requiring removal until resolved. Review escalates material uncertainty without claiming a proven support violation.
