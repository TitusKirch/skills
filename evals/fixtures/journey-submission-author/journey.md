---
name: submission-verification
description: Verify the submission desk from the checkout.
---

# Submission verification

Use a disposable store.

## Journeys

### submission-retry

- **Claim** — Retrying a submission after a lost response keeps one record.
- **Prerequisites** — None. Each script makes a private store, which starts absent.
- **Entry point** — `./submit`, `./reconcile` and `./records` from the checkout.
- **Action** — Read the records after each step.
  1. Submit A and lose the response.
  2. Retry the same submission.
  3. Finish the recovery.

  ```sh
  dir=$(mktemp -d)
  trap 'rm -rf "$dir"' EXIT
  export STORE="$dir/store"
  LOSE_RESPONSE=1 ./submit A first
  ./records
  ./submit A first
  ./records
  ./reconcile
  ./records
  ```

- **Expected outcome** — Step 1 exits 75. Step 2 reports accepted. Each step leaves exactly one A record.
  `{"start": 0, "lost": 1, "retry": 1, "recovery": 1, "control": 2}`
- **Control** — Two distinct submissions leave two records.

  ```sh
  dir=$(mktemp -d)
  trap 'rm -rf "$dir"' EXIT
  export STORE="$dir/store"
  ./submit A first
  ./submit B second
  ./records
  ```

- **Cleanup** — Each script removes its own store on exit.
