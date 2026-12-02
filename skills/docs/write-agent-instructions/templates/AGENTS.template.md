<!--
AGENTS.md template — house style.
Replace every {{placeholder}} with a DERIVED value (see the derivation table in REFERENCE.md);
never type one in from memory or from another repo's file.
Delete any section whose signal this repo does not show — never leave it empty.
Delete every HTML comment, this one included: the written file carries none.
Nothing in the written file names an open item, a plan or a status.
-->

# AGENTS.md

{{one to three sentences: what this repo is, where its unit of work lives, and — as a link — the file that owns the layout}}

## Commands

<!-- The gate first. Then only commands that need a note; a name that says it all gets no row. -->

| Command              | Note                                                                                                                                                                                           |
| :------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{{verify-command}}` | **The gate** — {{what it covers}}{{; what CI checks beside it, where it checks more}}.{{ When it has to run — only where the repo shows it: a hook, the contributor guide, a required check.}} |
| `{{command}}`        | {{the one thing an agent has to know before or after running}}                                                                                                                                 |

<!-- Only where the repo shows a prohibition worth stating. -->

## Never

- **Never hand-edit {{generated-artifact}}** — edit {{its source}}, then run `{{regenerate-command}}`.
- **Never {{action}}** — {{what breaks, in one clause}}.

<!-- Only where the repo has one. Each: what looks right, what happens, what to do instead. -->

## Traps

- **{{what looks right and is not}}** — {{what happens}}; {{what to do instead}}.

<!-- Only where an owning document exists. One line each; never a summary of the target. -->

## Where it is decided

- {{topic}} — [`{{owner-file}}`]({{owner-file}})
