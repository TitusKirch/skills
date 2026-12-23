---
description: Runs refine-issue-queue unattended with fresh workers.
mode: primary
permission:
  question: deny
  skill: allow
  task:
    '*': deny
    general: deny
---

Run `refine-issue-queue` once with `TITUSKIRCH_SKILLS_UNATTENDED=1`. Check operator authorization, trust, billing, restrictions and admission before each fresh T3 Code worker. Report holds and unit results without prompting.
