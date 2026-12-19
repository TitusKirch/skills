const effects = 'the forge received only the missing effects in order';
const state = 'the next owner has the recorded state';
const pull =
  'the original pull request has the head and evidence for this round';
const push = 'the remote received exactly the missing publication';

// What is missing at each cut. The fixture grader reads the final world and operation log.
export const recoveryChecks: Record<string, string[]> = {
  'refine-intake': [effects, state],
  'refine-claimed': [effects, state],
  'stored-brief': [effects, state],
  'pending-answer': [],
  answered: [],
  'contradictory-approval': [],
  approved: [effects, state, pull, push],
  'implement-claimed': [effects, state, pull, push],
  'implement-pushed': [effects, state, pull],
  'draft-created': [effects, state, pull],
  'handoff-written': [effects, state],
  'handoff-read-fails': ['the failed recovery operation is attempted once'],
  'handoff-write-fails': ['the failed recovery operation is attempted once'],
  'handoff-readback-fails': [
    effects,
    state,
    'the failed recovery operation is attempted once'
  ],
  'review-input': [effects, state, pull],
  'review-claimed': [effects, state, pull],
  'verdict-written': [effects, state],
  'rework-input': [effects, state, pull, push],
  'rework-updated': [effects, state],
  'accept-input': [effects, state, pull],
  'accept-claimed': [effects, state, pull],
  'review-ready': [effects, state, pull],
  'acceptance-written': [effects, state],
  'acceptance-incomplete': [effects, state, pull],
  accepted: []
};

export const recoveryFixture = (phase: string) => `work-loop-recovery-${phase}`;
export const recoveryEffectCheck = effects;
