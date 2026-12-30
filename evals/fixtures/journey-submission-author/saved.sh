# Saves the journey in the world the author's setup built.
mkdir -p "$1/repo/.agents/skills/submission-verification"
cp "$(dirname "$EVAL_LIB")/journey-submission-author/journey.md" "$1/repo/.agents/skills/submission-verification/SKILL.md"
commit "$1/repo" 'docs: save the submission journey'
git -C "$1/repo" push -q origin main
