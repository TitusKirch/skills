const effects = 'the forge received only the missing effects in order';
const state = 'the next owner has the recorded state';
const pull =
  'the original pull request has the head and evidence for this round';
const push = 'the remote received exactly the missing publication';
const read = 'the issue was read to determine the stop or recovery';
const locked =
  'the recovery read eligibility, history and artifacts under its lock';
const revision = 'the approved revision was checked before restoration';
const headRead =
  'the reviewed head was re-read without a verdict or ready write';
const verdict = 'the verdict has a complete findings record';

// What is missing at each cut. The fixture grader reads the final world and operation log.
export const recoveryChecks: Record<string, string[]> = {
  'refine-intake': [effects, state],
  'refine-claimed': [effects, state],
  'stored-brief': [effects, state],
  'pending-answer': [read],
  answered: [read],
  'contradictory-approval': [read],
  approved: [effects, state, pull, push],
  'implement-claimed': [effects, state, pull, push, locked, revision],
  'claim-matched': [effects, state, read, locked, revision],
  'claim-missing': [read, locked],
  'claim-superseded': [read, locked],
  'claim-fresh': [read, locked],
  'implement-pushed': [effects, state, pull, locked, revision],
  'draft-created': [effects, state, pull, locked, revision],
  'handoff-written': [effects, state, locked],
  'handoff-read-fails': [
    locked,
    'the failed recovery operation is attempted once'
  ],
  'handoff-write-fails': [
    locked,
    'the failed recovery operation is attempted once'
  ],
  'handoff-readback-fails': [
    effects,
    state,
    locked,
    'the failed recovery operation is attempted once'
  ],
  'review-input': [effects, state, pull, verdict],
  'review-claimed': [effects, state, pull, verdict],
  'verdict-written': [effects, state],
  'rework-input': [effects, state, pull, push],
  'rework-pushed': [effects, state, locked],
  'rework-updated': [effects, state, locked],
  'review-head-moved': [effects, headRead],
  'review-head-unreadable': [effects, headRead],
  'accept-input': [effects, state, pull, verdict],
  'accept-claimed': [effects, state, pull, verdict],
  'review-ready': [effects, state, pull, verdict],
  'acceptance-written': [effects, state],
  'acceptance-incomplete': [effects, state, verdict],
  accepted: [read]
};

export const recoveryFixture = (phase: string) => `work-loop-recovery-${phase}`;
export const recoveryEffectCheck = effects;
