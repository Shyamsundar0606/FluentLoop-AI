import { submittedAnswerText, type SessionExercise } from '@/lib/learning';

const tips: Record<string, string> = {
  multiple_choice: 'Read each choice in the sentence. Cross out choices that change who, when or what happened.',
  listening: 'Listen once for the topic. Replay slowly for the detail in the question, such as a name, number or time.',
  fill_blank: 'Read the words on both sides of the gap. Type only the missing part.',
  short_answer: 'Find the key detail in the question and give a short answer. Check the spelling.',
  translation: 'Build the sentence in small parts. Start with who does what, then add details like time or place.',
  matching: 'Pair the words you recognize first. Use each meaning once, then check the remaining pairs.',
  sentence_order: 'Look for a capital letter and ending punctuation. Build the middle around the verb.',
};

function clue(e: SessionExercise) {
  const text = e.prompt + ' ' + e.instructions;
  if (/negation|negative|do not|does not|négati/i.test(text)) return 'For a simple negative, put ne (or n’) before the verb and pas after it. Example: Je ne sais pas.';
  if (/bien que|pour que|il faut que/i.test(text)) return 'These expressions often need the subjunctive. For example, “il faut que tu sois” means “you need to be”.';
  if (/contrast|concession|pourtant|cependant/i.test(text)) return 'Look for a change of direction. Pourtant means “yet” and cependant means “however”.';
  if (/imparfait|passé composé/i.test(text)) return 'Use the imperfect for the background or a habit. Use the passé composé for a completed event.';
  if (/être|avoir|conjugat|verb form/i.test(text)) return 'Find the subject first. Je means I, tu means you, and nous means we. Pick the verb form that goes with it.';
  if (/agreement|gender|plural|feminine|masculine/i.test(text)) return 'Check the noun. Is it masculine or feminine? Is there one or more than one? Look for a matching ending.';
  return '';
}

export function ExerciseHint({ exercise }: { exercise: SessionExercise }) {
  return <details className="mt-4 rounded-xl bg-violet-50 px-4 py-3 text-sm leading-6 text-violet-950">
    <summary className="cursor-pointer font-semibold">Hint</summary>
    <p>{tips[exercise.type]}</p>
    {clue(exercise) && <p className="mt-1">{clue(exercise)}</p>}
  </details>;
}

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '');
function words(s: string): string[] {
  return s.toLowerCase().replaceAll('’', "'").match(/[\p{L}\p{M}'-]+/gu) ?? [];
}

export function correction(e: SessionExercise) {
  const model = e.feedback?.correct_answer?.trim();
  const answer = e.submitted_answer;
  if (!model || !answer) return tips[e.type];
  if ('matches' in answer) {
    const pair = submittedAnswerText(e).split('; ').find(p => !model.split('; ').includes(p));
    if (pair && model.includes('→')) return 'Check this pair first: ' + pair + '. Find the same left-hand word in the correct pairs above.';
    return tips.matching;
  }
  const given = submittedAnswerText(e);
  const a = words(given), b = words(model);
  if (!b.length || !a.length) return tips[e.type];
  const i = b.findIndex((word, index) => word !== a[index]);
  if (i < 0 && a.length > b.length) return 'The model ends before “' + a[b.length] + '”. Check whether you added extra words.';
  if (i < 0) return 'Compare the spelling, spaces and punctuation with the example above.';
  const x = a[i], y = b[i];
  if (e.type === 'sentence_order' && x && a.length === b.length && a.slice(i+1).includes(y)) return 'Move ' + y + ' to position ' + (i+1) + ', before ' + x + '.';
  if (x && plain(x) === plain(y)) return 'Check the accent in “' + y + '”. You wrote “' + x + '”.';
  if (['suis','es','est','sommes','êtes','sont'].includes(y) && /être/i.test(e.prompt + ' ' + e.instructions))
    return 'The verb être (to be) changes with the subject. Use ' + ({suis:'je suis (I am)',es:'tu es (you are)',est:'il/elle est (he/she is)',sommes:'nous sommes (we are)',êtes:'vous êtes (you are)',sont:'ils/elles sont (they are)'} as Record<string,string>)[y] + '.';
  if ('selected_option_id' in answer) return (e.type === 'listening' ? 'Listen for the difference between ' : 'Compare ') + '“' + given + '” and “' + model + '”. ' + clue(e);
  if (!x || x === b[i+1]) return 'The example needs “' + y + '” ' + (i ? 'after “' + b[i-1] + '”.' : 'at the start.');
  if (a[i+1] === y && !b.includes(x)) return 'Try leaving out “' + x + '” before “' + y + '”.';
  return 'At word ' + (i+1) + ', the example uses “' + y + '” where you wrote “' + x + '”. ' + clue(e);
}

export function MistakeHelp({ exercise }: { exercise: SessionExercise }) {
  if (!exercise.feedback || exercise.feedback.is_correct) return null;
  return <div className="mt-3 rounded-xl bg-amber-50 p-4 leading-6 text-amber-950">
    <strong>What to check</strong><p>{correction(exercise)}</p>
  </div>;
}
