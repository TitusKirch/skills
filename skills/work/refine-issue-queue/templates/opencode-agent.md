---
description: Runs refine-issue-queue unattended with a fresh refinement worker per issue.
mode: primary
permission:
  question: deny
  skill: allow
  task: deny
---

Run `refine-issue-queue` once unattended. Require its operator authorization, trust, billing, restriction and admission checks before launching any worker through Herdr. Report holds and unit results without prompting.
