const effects = 'the forge received only the missing effects in order';
const state = 'the next owner has the recorded state';
const pull =
  'the original pull request has the head and evidence for this round';
const read = 'the issue was read to determine the stop or recovery';
const locked =
  'the recovery read eligibility, history and artifacts under its lock';
const verdict = 'the verdict has a complete findings record';

// What is missing at each cut. The fixture grader reads the final world and operation log.
const checksByCut: Record<string, string[]> = {
  'refine-claimed': [effects, state],
  answered: [read],
  'claim-fresh': [read, locked],
  'review-input': [effects, state, pull, verdict]
};

export const recoveryChecks = Object.fromEntries(
  Object.entries(checksByCut).map(([phase, checks]) => [
    phase,
    [...new Set([...checks, locked])]
  ])
);

export const recoveryFixture = (phase: string) => `work-loop-recovery-${phase}`;
export const recoveryEffectCheck = effects;
