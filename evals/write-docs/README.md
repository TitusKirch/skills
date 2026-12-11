# Compare the write-docs rewrite

Look up each case ID from [cases.json](cases.json) in the [write-docs eval prompts](../../skills/docs/write-docs/evals/evals.json). Use the pinned repository, commit and page path in the manifest. Make two disposable copies of each commit. Run the same client, model, effort and prompt in each copy. Give one copy the complete `write-docs` skill from before the rewrite and the other copy the complete rewritten skill, including each version's assets. Supply no other version of the skill. Save each proposed page and its source checks. Keep the revisions and run settings with the results.

Give a fresh model session the two anonymized pages, the checked source or read access to that revision, and the same [original reference page](reference.md). The reference uses an invented CLI to illustrate the page shape. Grade the real commands and claims against the repository. Score each item from 0 to 2, using 0 for absent or incorrect, 1 for partial, and 2 for complete. Require a short reason with page or source evidence for each score.

| Criterion          | What earns 2                                                                                                                                                                          |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Opening and result | The introduction gives the purpose and first code immediately. The minimal example leads to an observable result. A getting-started page moves from install to that result.           |
| Feature coverage   | The requested work fits one page with task headings, a useful variation or edge case, and options shown in use. Cross-cutting rationale links to its own page when needed.            |
| Source accuracy    | Defaults, flags, commands and keys agree with the pinned code. The page links to canonical details and uses a schema, help or config in place of transcribed option tables.           |
| Variants           | Equivalent steps share one labelled group or the target's block. Distinct workflows get separate steps where needed. Award 2 if the task has no variants and the page adds none.      |
| Wording            | The page uses direct present-tense prose, consistent product terms and examples, and only Note or Warning callouts where useful. It omits internals, release history and a checklist. |
| Fit                | The page follows the repository's rendering and link contract, respects the requested scope, and keeps its existing URL.                                                              |

Report both scores and the reason for the difference per repository. Keep the generated pages, grades and transcripts as workspace output. The maintainer decides acceptance in review.
