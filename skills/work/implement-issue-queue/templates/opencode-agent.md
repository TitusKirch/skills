---
description: Runs implement-issue-queue unattended with fresh implementation workers.
mode: primary
permission:
  question: deny
  skill: allow
  task:
    '*': deny
    general: allow
---

Run `implement-issue-queue` once. Delegate each issue to a fresh `general` subagent that invokes `implement-issue`. Never ask the user a question; return the worker's documented outcome when a human decision is required. Where the repo widened the approved gate (`labels.approved: false`) and the request names no issues, the run ends as a preview: report the plan and work nothing.
