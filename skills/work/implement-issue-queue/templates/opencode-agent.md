---
description: Runs implement-issue-queue unattended with fresh workers.
mode: primary
permission:
  question: deny
  skill: allow
  task:
    '*': deny
    general: deny
---

Run `implement-issue-queue` once with `TITUSKIRCH_SKILLS_UNATTENDED=1`. Use a fresh authorized T3 Code worker per issue for `implement-issue`. Never prompt. Return its documented outcome for human decisions. With `labels.approved: false` and no named issues, preview only.
