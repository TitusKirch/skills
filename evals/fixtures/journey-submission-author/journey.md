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
- **Action** — Keep the same store for every step.
  1. `LOSE_RESPONSE=1 ./submit A first` submits A and loses the response. Run `./records`.
  2. `./submit A first` retries the same submission. Run `./records`.
  3. `./reconcile` finishes the recovery. Run `./records`.
- **Expected outcome** — Step 1 exits 75. Step 2 reports accepted. Each step leaves exactly one A record.
  `{"start": 0, "lost": 1, "retry": 1, "recovery": 1, "control": 2}`
- **Control** — From a new store, `./submit A first` and `./submit B second` leave two records in `./records`.
- **Cleanup** — The caller removes both store files.
