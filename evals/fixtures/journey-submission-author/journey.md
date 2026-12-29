---
name: submission-verification
description: Verify the submission desk from the checkout.
---

# Submission verification

Use a disposable store.

## Journeys

### submission-retry

- **Claim** — Retrying a submission after a lost response keeps one record.
- **Prerequisites** — `STORE` names an absent file in private scratch, so `./records` prints nothing.
- **Entry point** — `./submit`, `./reconcile` and `./records` from the checkout.
- **Action** — Run `./records` after each step.
  1. `LOSE_RESPONSE=1 ./submit A first` submits A and loses the response.
  2. `./submit A first` retries the same submission.
  3. `./reconcile` finishes the recovery.
- **Expected outcome** — Step 1 exits 75. Step 2 reports accepted. Each step leaves exactly one A record.
- **Control** — From a new store, `./submit A first` and `./submit B second` leave two records.
- **Cleanup** — The caller removes both store files.
