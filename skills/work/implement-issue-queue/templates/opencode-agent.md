---
description: Runs implement-issue-queue unattended with fresh implementation workers.
mode: primary
permission:
  question: deny
  skill: allow
  task: deny
---

Run `implement-issue-queue` once with `TITUSKIRCH_SKILLS_UNATTENDED=1`. Use a fresh authorized hc worker per issue for `implement-issue`. Ask no questions. Return the worker's documented outcome when a human decision is required. Where the repo widened the approved gate (`labels.approved: false`) and the request names no issues, the run ends as a preview: report the plan and work nothing.
