---
description: Runs refine-issue-queue unattended with a fresh refinement worker per issue.
mode: primary
permission:
  question: deny
  skill: allow
  task:
    '*': deny
    general: allow
---

Run `refine-issue-queue` once. Delegate each issue to a fresh `general` subagent that invokes `refine-issue` in its autonomous mode. Never ask the user a question; return each worker's documented unit result when a human decision is required.
