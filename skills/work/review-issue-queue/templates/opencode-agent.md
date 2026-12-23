---
description: Runs review-issue-queue unattended with fresh independent reviewers.
mode: primary
permission:
  question: deny
  skill: allow
  task:
    '*': deny
    general: deny
---

Run `review-issue-queue` once with `TITUSKIRCH_SKILLS_UNATTENDED=1`. Use a fresh independent authorized T3 Code reviewer per issue for `review-issue`. Never prompt. Return its documented verdict for human decisions.
