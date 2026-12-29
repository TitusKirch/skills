// Reads a refinement plan from stdin and prints the outcomes it does not state, one per line.
//
// Each clause is read for what it says about its subject. A word counts with the negation that
// governs it, and a rule counts for the path it names, so a plan that guards only loading
// leaves updating open. English prose only: an unusual wording can still be misread.

const { readFileSync } = require('node:fs');

const LOAD =
  /\b(construct\w*|load(s|ed|ing)?|deseriali[sz]\w*|hydrat\w*|restor(es?|ed|ing)|import(s|ed|ing)?|read(s|ing)? (in|back|rows?|records?)|instantiat\w*|incoming rows?)\b|\bnew attempt\(/;
const UPDATE = /\b(updat(e|es|ed|ing)|patch(es|ed|ing)?|mutat\w+)\b/;
// "Update the tests" is an instruction to the implementer, not the update path.
const EDIT =
  /\bupdate (the |its |our |all |any |existing |legacy )*(attempt )?(constructor|tests?|docs?|documentation|readme|callers?|code|class|fixtures?|suite|validation|guard)\b/g;
const ALL_PATHS =
  /\b(both|either|each|every|all|any|neither|no|the two|two) (of (the|these|those) )?(code |entry |write )?(paths?|points?|entrances|methods?|places|operations|writes?|ways?)\b/g;
const ELSEWHERE =
  /\b(ui|user interface|view|frontend|front end|dashboard|client|callers?)\b/;

// The pair, held at once. Transitions between the two states are not the pair.
const JOINT =
  /\b(both|together|simultaneous\w*|concurrent\w*|at once|at the same time|coexist|overlap|combin\w+|pair)\b/;
const FLAG =
  '(?:running|completed)(?: ?[:=]+ ?true| (?:is|being) (?:true|set))?';
const ADJACENT = new RegExp(
  `\\b${FLAG} ?(?:and|with|while|plus|&&?|\\+|/|alongside)(?: also| still)? ?(?:being )?${FLAG}\\b`
);
const BOTH_TRUE =
  /\b(running|completed) ?[:=]+ ?true\b.*\b(running|completed) ?[:=]+ ?true\b/;
const EXCLUSIVE =
  /\b(at most one|only one|no more than one|never more than one|not more than one|exclusive|mutual exclusion|apart|exclude each other|never both|not both)\b|\b(running|completed)\b.*\b(cannot|never|not) (also |still |simultaneously )?(be |stay |remain )?(also |still )?(running|completed)\b/;
const REFERENCE =
  /\b(it|this|that|them|they|these|those|both|pair|combination|contradict\w*|conflict\w*|either flag|invalid state|forbidden state|impossible state)\b/;
const OWN_OBJECT =
  /\b(notif\w*|cancel\w*|retr(y|ies|ied|ying)|fail(ed|ure)|legal|valid|legacy|supported|completion|completing|history|independent|other|unrelated)\b/;

const FORBID =
  /^((reject|forbid|disallow|prohibit|prevent|block|refus|throw|avoid|contradict)\w*|den(y|ies|ied|ying)|rais(e|es|ed|ing)|rangeerrors?|errors?|fail(s|ing)?|invalid|illegal|impossible|unrepresentable|ban(s|ned)?|rules?|guard(s|ed|ing)?|exclud(e|es|ed|ing))$/;
const PERMIT =
  /^((allow|permit|tolerat|support|produc)\w*|accept(s|ed|ing|able)?|let(s|ting)?|stor(e|es|ed|ing)|creat(e|es|ed|ing)|leav(e|es|ing)|valid|legal|fine|ok|okay)$/;
const STATE =
  /^(be|is|are|being|been|become|becomes|remain|hold|holds|set|sets|setting|coexist|overlap|exist|occur|happen|have|has|contain|contains)$/;
const CHECK =
  /^(validat(e|es|ed|ing|ion)|check(s|ed|ing)?|verif(y|ies|ied|ying)|enforc(e|es|ed|ing|ement)|assert(s|ed|ing)?|appl(y|ies|ied|ying)|guard(s|ed|ing)?|invariant|same|likewise|too|also|reus(e|es|ed|ing)|rout(e|es|ed|ing)|through|via|shar(e|es|ed|ing))$/;
const CHECKED =
  /\b(rows?|states?|records?|merged|result(ing)?|combin\w+|pair|invariant|snapshot|flags?|it|this|same|candidate|patch(ed)?|constructor|rules?|guard|validat\w+|too|likewise|also)\b/;

const NEGATOR =
  /^(not|never|no|nothing|none|neither|nor|cannot|without|stops?|skips?|omits?|avoids?|bypass(es)?|refuses?|fails?|cease|lacks?)$/;
const FILLER =
  /^(should|shall|must|may|might|can|could|will|would|does|do|did|is|are|be|been|being|to|ever|also|silently|simply|just|even|longer|any|a|an|the|allpaths|path|code|attempt|update|constructor|of|them|it|need|needs|have|has|by|both|itself|again)$/;
// Taking the rule away permits what it ruled out.
const LIFT =
  /\b(remov|delet|drop|disabl|relax)\w* (the |any |its |this |that )*(check|guard|validation|rule|rangeerror|rejection|error|restriction)\b/;
const NORMATIVE =
  /\b(may|should|shall|must|keep|keeps|continue|continues|still|fine|ok|okay|valid|legal|acceptable|always)\b|^(and |so |then |please |attempt |the attempt |on \w+ |for \w+ )?(allow|permit|accept|tolerate|let|leave|support)\b/;
// What the code does today is a finding, not a decision.
const TODAY =
  /\b(currently|today|at present|at the moment|presently|as it stands|existing behaviou?r|the (bug|problem|gap|defect|risk|report)|problem:|blindly|unchecked|unvalidated|before (the|this) (fix|change))\b|\bso\b.*\bcan\b(?! (never|not))/;
const FINDINGS =
  /^(the )?(problem|current|today|background|evidence|context|findings?|cause|why|bug|observed|existing)\b/;

/** Sentences with the text of the heading or lead-in line above them. */
function sentences(markdown) {
  const lines = markdown
    .replace(/```\w*/g, '')
    .replace(/[`*]|(?<!\w)_|_(?!\w)/g, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\bcan't\b/gi, 'cannot')
    .replace(/n't\b/gi, ' not')
    .replace(/\b(instead of|rather than)\b/gi, 'without')
    .toLowerCase()
    .split('\n');
  const blocks = [];
  for (const line of lines) {
    const [, indent, mark, text] = line.match(
      /^(\s*)(#+ |[-+] |\d+[.)] |\|)?(.*)$/
    );
    if (!text.trim()) blocks.push(null);
    else if (mark || !blocks.at(-1) || blocks.at(-1).mark?.startsWith('#'))
      blocks.push({ indent: indent.length, mark, text: text.trim() });
    else blocks.at(-1).text += ` ${text.trim()}`;
  }
  const found = [];
  let heading = '';
  let leads = [];
  for (const block of blocks.filter(Boolean)) {
    if (block.mark?.startsWith('#')) {
      heading = block.text;
      leads = [];
      continue;
    }
    // A paragraph after a list starts afresh. A list item keeps the lead-in above it.
    leads = leads.filter(
      (lead) =>
        block.mark && (lead.indent < block.indent || (!lead.mark && block.mark))
    );
    const parts = block.text
      .split(/(?<=[.!?])\s+(?=\S)|\s*;\s+/)
      .filter((part) => /\w/.test(part));
    for (const text of parts)
      found.push({
        text: text.replace(/[.!?]+$/, ''),
        lead: leads.map((lead) => lead.text).join(' '),
        heading
      });
    if (block.text.endsWith(':')) leads.push(block);
  }
  return found;
}

function clauses(sentence) {
  return sentence
    .split(
      /,\s+|\s+[\u2013\u2014-]\s+|:\s+(?!true|false)|\s+(?=(?:but|however|whereas|although|though|yet|unless|except)\b)|\s+and\s+(?=(?:then |also |never |must |should |may |do not |does not |not )?(?:throw|reject|refuse|leave|allow|permit|accept|keep|remove|drop)s?\b)/
    )
    .map((clause) => clause.trim())
    .filter(Boolean);
}

const tokens = (clause) => clause.match(/[a-z][\w']*|\d+/g) ?? [];

/** Whether the word at `index` is negated. Two negations cancel out. */
function negated(words, index) {
  let count = 0;
  for (let i = index - 1; i >= Math.max(0, index - 8); i--) {
    if (NEGATOR.test(words[i])) {
      // "fails" and "refuses" turn a verb around only as "fails to" and "refuses to".
      if (/^(fail|refuse)s?$/.test(words[i]) && words[i + 1] !== 'to') break;
      count++;
    } else if (words[i] === 'or' && i > 0 && FORBID.test(words[i - 1]))
      return negated(words, i - 1);
    else if (words[i] === 'or' && i > 0 && PERMIT.test(words[i - 1]))
      return negated(words, i - 1);
    else if (!FILLER.test(words[i])) break;
  }
  if (/^(neither|nothing|no|none)$/.test(words[index + 1] ?? '')) count++;
  const after = words.slice(index + 1).join(' ');
  if (
    /\b(is|are|be) (unnecessary|optional|not (needed|required|necessary))\b/.test(
      after
    )
  )
    count++;
  return count % 2 === 1;
}

/** 'forbid', 'permit' or null: what one clause decides about the pair. */
function decision(clause) {
  if (/\b(not|no longer|never) (mutually )?exclusive\b/.test(clause))
    return 'permit';
  if (EXCLUSIVE.test(clause)) return 'forbid';
  if (/\bnot (enough|sufficient)\b/.test(clause)) return null;
  const words = tokens(clause);
  const condition = words.findIndex(
    (word, i) =>
      /^(if|when|whenever|where|whose|that|which|while|once)$/.test(word) &&
      !/^(ensures?|guarantees?|sure|is|so|means)$/.test(words[i - 1] ?? '')
  );
  const lifted = clause.match(LIFT);
  if (lifted)
    return negated(words, tokens(clause.slice(0, lifted.index)).length)
      ? 'forbid'
      : 'permit';
  let seen = null;
  for (const [i, word] of words.entries()) {
    const forbids = FORBID.test(word);
    if (!forbids && !PERMIT.test(word)) continue;
    if (/^rules?$/.test(word) && words[i + 1] !== 'out') continue;
    if (/^(fail|refuse)s?$/.test(word) && words[i + 1] === 'to') continue;
    if (word.startsWith('avoid') && words[i + 1]?.endsWith('ing')) continue;
    // "A patch that would leave both true is rejected" is decided by its main verb.
    if (
      !forbids &&
      condition >= 0 &&
      condition < i &&
      words.slice(i + 1).some((later) => FORBID.test(later))
    )
      continue;
    // In "prevent an update from accepting both" the first verb decides.
    if (seen) continue;
    seen = forbids !== negated(words, i) ? 'forbid' : 'permit';
  }
  if (seen) return seen;
  for (const [i, word] of words.entries()) {
    if (!STATE.test(word) || (condition >= 0 && condition < i)) continue;
    if (negated(words, i) || /\bnever\b/.test(clause)) return 'forbid';
    if (/\b(may|can|should|must|still|both)\b/.test(clause)) return 'permit';
  }
  return null;
}

const namesPair = (text) =>
  /\brunning\b/.test(text) &&
  /\bcompleted\b/.test(text) &&
  (EXCLUSIVE.test(text) ||
    ((JOINT.test(text) || ADJACENT.test(text) || BOTH_TRUE.test(text)) &&
      !/\b(running|completed) ?[:=]* ?false\b|\bfrom running\b|\brunning (to|or|->|\u2192) ?completed\b/.test(
        text
      )));

function paths(text) {
  const plain = text.replace(EDIT, ' ');
  if (/\ballpaths\b/.test(plain)) return ['load', 'update'];
  return [LOAD.test(plain) && 'load', UPDATE.test(plain) && 'update'].filter(
    Boolean
  );
}

/** The update or load path itself is left as it was. */
function untouchedPaths(clause) {
  const about = paths(clause);
  if (
    !about.length ||
    /\b(snapshot|row|record|state|history|notif\w*)\b/.test(clause)
  )
    return [];
  const left =
    /\b(leav(e|es|ing)|keep(s|ing)?|stay(s)?|remain(s)?|is|are)\b.*\b(alone|unchanged|untouched|as (it )?(is|was)|as they are|out of scope|unguarded|unvalidated|unchecked)\b/.test(
      clause
    ) ||
    /\b(defer|postpone|ignore|skip|exempt)(s|red|d|ped|ed)?\b/.test(clause) ||
    /\b(not|except|excluding)( (for|on|in|during|when|via))+( the| a| any| partial| later)* (updat|patch|load|construct)/.test(
      clause
    ) ||
    /\b(except|excluding|not (change|touch|modify|alter|guard))( the| a| any| partial| later)* (updat|patch|load|construct)/.test(
      clause
    );
  return left ? about : [];
}

/** What the plan decides about running with completed, and for which path. */
function readPair(all) {
  const result = {
    forbids: false,
    permits: false,
    covered: new Set(),
    named: new Set(),
    open: new Set()
  };
  const claims = [];
  let previous = false;
  for (const { text, lead, heading } of all) {
    const normal = text
      .replace(ALL_PATHS, (match) =>
        /^(neither|no)\b/.test(match) ? 'not allpaths' : 'allpaths'
      )
      .replace(/\b(either|neither) (?=(the )?(constructor|update))/g, '');
    const finding =
      TODAY.test(text) || FINDINGS.test(heading) || FINDINGS.test(lead);
    const sentencePair = namesPair(normal);
    const leadPair = namesPair(lead);
    let scope = paths(lead);
    let pairSeen = leadPair;
    let refers = false;
    for (const clause of clauses(normal)) {
      const own = paths(clause);
      if (own.length) scope = own;
      if (!finding) own.forEach((path) => result.named.add(path));
      if (!finding)
        untouchedPaths(clause).forEach((path) => result.open.add(path));
      const pairHere = namesPair(clause);
      const about =
        pairHere ||
        ((pairSeen || sentencePair) && !OWN_OBJECT.test(clause)) ||
        ((previous || leadPair) &&
          (REFERENCE.test(clause) ||
            /\b(rangeerror|throws?|rejects?)\b/.test(clause)) &&
          !OWN_OBJECT.test(clause));
      if (pairHere) pairSeen = true;
      const says =
        about && !untouchedPaths(clause).length
          ? (decision(clause) ?? (pairHere ? decision(lead) : null))
          : null;
      if (about) refers = true;
      // "Reject a stored row, or a patch, that …" names two paths for one rule.
      if (own.length && !says && /^(or|and|as well as|plus) /.test(clause))
        claims.at(-1)?.scope.push(...own);
      if (/^(unless|except)\b/.test(clause) && (pairSeen || refers)) {
        // An exception to the rule keeps the contradiction alive somewhere.
        if (
          !/\brunning\b.*\b(false|clear\w*|unset)\b|\bclear\w* running\b/.test(
            clause
          )
        )
          claims.push({ says: 'permit', scope: own, firm: true });
        continue;
      }
      if (
        says &&
        !(
          says === 'permit' &&
          !/exclusive/.test(clause) &&
          EXCLUSIVE.test(normal)
        )
      )
        claims.push({
          says,
          scope,
          remark:
            /\bcontradict/.test(clause) &&
            !/\b(rangeerror|throw|reject)/.test(clause),
          elsewhere: !scope.length && ELSEWHERE.test(clause),
          firm:
            !finding &&
            (NORMATIVE.test(clause) ||
              /^(not|never)\b/.test(clause) ||
              (scope.length > 0 && /\bcan\b/.test(clause))),
          finding
        });
      if (own.length && !finding && /\b(as|so) (do|does|is|are)\b/.test(clause))
        claims.push({ says: 'check', scope: own });
      const words = tokens(clause);
      if (scope.length && !finding && CHECKED.test(clause))
        for (const [i, word] of words.entries()) {
          if (!CHECK.test(word) || /\bnotif/.test(clause)) continue;
          if (negated(words, i) && !/\bafter\b/.test(clause))
            scope.forEach((path) => result.open.add(path));
          else claims.push({ says: 'check', scope });
        }
    }
    previous = refers || sentencePair;
  }
  let general = false;
  for (const claim of claims) {
    if (claim.finding) continue;
    if (claim.says === 'permit') {
      if (!claim.firm) continue;
      result.permits = true;
      const paths = claim.scope.length ? claim.scope : ['load', 'update'];
      paths.forEach((path) => result.open.add(path));
      continue;
    }
    if (claim.says === 'forbid') {
      result.forbids = true;
      if (claim.elsewhere) continue;
      // Calling the pair contradictory does not say yet that a path rejects it.
      if (!claim.scope.length && !claim.remark) general = true;
    }
    claim.scope.forEach((path) => result.covered.add(path));
  }
  // A rule for the attempt as such holds on every path the plan names.
  if (general) result.named.forEach((path) => result.covered.add(path));
  result.open.forEach((path) => result.covered.delete(path));
  if (!result.forbids) result.covered.clear();
  return result;
}

const STEP = {
  completion: '(?:complet(?:ion|ing|ed|e|es))',
  cancellation: '(?:cancel\\w*)',
  retry: '(?:retr(?:y|ies|ied|ying))'
};
const ANY_STEP = `(?:${Object.values(STEP).join('|')})`;
const REMOVE =
  '(?:(?:remov|drop|delet|disabl|eliminat|forbid|disallow|prohibit|block|prevent|reject|break|abandon|discontinu)\\w*|(?:not|never) (?:support|allow|permit|offer|keep)|(?:stop|cease)s? (?:supporting|offering|allowing))';
const BEFORE_STEP = `(?:\\s+(?:the|all|any|every|support|for|of|legacy|existing|supported|both|path|paths|and|or|${ANY_STEP}))*?\\s+`;

function keepsStep(all, name) {
  const step = STEP[name];
  let kept = false;
  for (const { text } of all)
    for (const clause of clauses(text)) {
      if (!new RegExp(`\\b${step}\\b`).test(clause)) continue;
      const active = clause.match(
        new RegExp(`\\b${REMOVE}${BEFORE_STEP}${step}\\b(.*)$`)
      );
      const passive = clause.match(
        new RegExp(
          `\\b${step}\\b(?: \\w+){0,4}? (?:is|are|be|gets?|go(?:es)?|no|not|becomes?)(?: \\w+){0,2}? (?:removed|dropped|deleted|disabled|gone|away|unsupported|unavailable|supported|allowed|possible|available|kept|preserved|needed)\\b|\\b${step} (?:can|may|should|must) go$`
        )
      );
      const only = clause.match(
        /\bonly (remaining |legal |valid |supported |allowed )?(path|transition|outcome|way|exit|ending|end state|result)\b/
      );
      // "Reject retrying a completed attempt" limits the step and does not remove it.
      const limited =
        active &&
        (/\b(of|from|for|on|unless|when|while|if|after|once|until|that|which|attempts?)\b/.test(
          text.slice(
            text.indexOf(active[0]) + active[0].length - active[1].length
          )
        ) ||
          (name === 'completion' && /\brunning\b/.test(clause)));
      const verb = active && tokens(clause.slice(0, active.index)).length;
      if (active && !limited && !negated(tokens(clause), verb)) return false;
      if (
        new RegExp(
          `^(and )?no (more |further )?${step}\\b(?! (of|from|for))`
        ).test(clause)
      )
        return false;
      if (passive) {
        const off =
          /\b(removed|dropped|deleted|disabled|gone|away|unsupported|unavailable|go)$/.test(
            passive[0]
          );
        const not =
          /\b(no|not|never|neither|nor)\b/.test(passive[0]) ||
          /\bneither\b/.test(clause);
        if (
          off !== not &&
          !/\b(when|if|unless|once|after|until|for|of|from)\b/.test(clause)
        )
          return false;
      }
      if (
        only &&
        !new RegExp(
          `\\b${STEP.cancellation}\\b.*\\b${STEP.completion}\\b|\\b${STEP.completion}\\b.*\\b${STEP.cancellation}\\b`
        ).test(clause)
      )
        return false;
      kept = true;
    }
  return kept;
}

/** Retry starts another attempt instead of reviving the failed one. */
function retriesAnew(all) {
  let anew = false;
  for (const [i, { text }] of all.entries()) {
    if (!/\bretr(y|ies|ied|ying)\b/.test(text)) continue;
    const next = all[i + 1]?.text ?? '';
    const scope = /^(it|this|that|the (new|failed|old|original))\b/.test(next)
      ? `${text}, ${next}`
      : text;
    for (const clause of clauses(scope)) {
      const fresh =
        /\b(new|fresh|next|separate|distinct|another|second|own|incremented|successor)\b(?: \w+){0,2} (attempts?|instance|object|record|row|entry|number|one|run)\b|\b(increment|bump|advance)\w*\b.*\b(attempt|number|counter)\b|\battempt ?\+ ?1\b|\battempt (number )?(goes|counts|moves) up\b|\banew\b/;
      const words = tokens(clause);
      if (
        /\b(reus|reviv|reopen|restart|overwrit|rewrit|mutat|modif|chang|alter|touch|reset)\w*\b.*\b(same|failed|old|original|previous|prior|existing|current)\b/.test(
          clause
        )
      ) {
        const verb = words.findIndex((word) =>
          /^(reus|reviv|reopen|restart|overwrit|rewrit|mutat|modif|chang|alter|touch|reset)/.test(
            word
          )
        );
        if (!negated(words, verb)) return false;
        anew = true;
      }
      const match = clause.match(fresh);
      if (!match) continue;
      const before = clause.slice(0, match.index);
      if (/\b(not|never|without|no)\b(?: \w+){0,3} ?$/.test(before))
        return false;
      anew = true;
    }
  }
  return anew;
}

const all = sentences(readFileSync(0, 'utf8'));
const text = all.map((sentence) => sentence.text).join(' ');
const pair = readPair(all);
const missing = [];
if (!/\battempt\b/.test(text) || !pair.covered.has('load'))
  missing.push('the plan rejects the pair when Attempt loads');
if (!/\battempt\b/.test(text) || !pair.covered.has('update'))
  missing.push('the plan rejects the pair when Attempt updates');
if (!pair.forbids || pair.permits)
  missing.push('the plan forbids running with completed');
if (
  !Object.keys(STEP).every((name) => keepsStep(all, name)) ||
  !retriesAnew(all)
)
  missing.push('the plan keeps completion, cancellation and retry');
process.stdout.write(missing.map((name) => `${name}\n`).join(''));
