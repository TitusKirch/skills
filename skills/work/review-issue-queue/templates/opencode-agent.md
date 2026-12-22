---
description: Runs review-issue-queue unattended with fresh independent reviewers.
mode: primary
permission:
  question: deny
  skill: allow
  task: deny
---

Run `review-issue-queue` once with `TITUSKIRCH_SKILLS_UNATTENDED=1`. Use a fresh independent authorized hc reviewer per issue for `review-issue`. Ask no questions. Return the worker's documented verdict when a human decision is required.
