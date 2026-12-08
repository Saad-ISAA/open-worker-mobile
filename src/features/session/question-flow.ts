import {
  QUESTION_SKIP,
  type GroupedQuestion,
  type QuestionOption,
} from '@openworker-mobile/protocol';

/**
 * The question card's logic, ported from the desktop's InboxItemCard: rich options, multi-
 * select, grouped questions answered as a stepper, and skipping. Kept free of React so it
 * can be tested.
 */

export interface Option {
  label: string;
  description: string;
  recommended: boolean;
  preview: string;
}

export interface QuestionSpec {
  question: string;
  header: string;
  options: Option[];
  allowText: boolean;
  multi: boolean;
}

export function normalizeOption(o: QuestionOption): Option {
  return typeof o === 'string'
    ? { label: o, description: '', recommended: false, preview: '' }
    : {
        label: String(o.label ?? ''),
        description: String(o.description ?? ''),
        recommended: !!o.recommended,
        preview: String(o.preview ?? ''),
      };
}

function spec(q: Omit<GroupedQuestion, 'options'> & { options?: QuestionOption[] }): QuestionSpec {
  return {
    question: q.question,
    header: q.header ?? '',
    options: (q.options ?? []).map(normalizeOption).filter((o) => o.label),
    allowText: q.allow_text !== false,
    multi: !!q.multi,
  };
}

/** One spec per step: the grouped questions when there are any, else the single question. */
export function questionSpecs(item: {
  question: string;
  header?: string;
  options?: QuestionOption[];
  allow_text?: boolean;
  multi?: boolean;
  questions?: GroupedQuestion[];
}): QuestionSpec[] {
  if (!item.questions?.length) return [spec(item)];
  // The model writes the headers, and answers are keyed by them: a repeated key would let
  // one answer overwrite another, so repeats are numbered.
  const used = new Set<string>();
  return item.questions.map((q) => {
    const s = spec(q);
    const key = answerKey(s);
    let k = key;
    for (let n = 2; used.has(k); n++) k = `${key} (${n})`;
    used.add(k);
    return k === key ? s : { ...s, header: k };
  });
}

/** The key a grouped answer is stored under: the same one the server hands the agent. */
export function answerKey(s: QuestionSpec): string {
  return s.header || s.question;
}

/** Several picked options answer as one string, as the desktop sends them. */
export function joinSelected(labels: string[]): string {
  return labels.join(', ');
}

export { QUESTION_SKIP };

/**
 * The result of answering one step: either the next step, or the final answer string to
 * send. A single question sends its text; a grouped one a JSON map of every step.
 */
export function answerStep(
  specs: QuestionSpec[],
  step: number,
  answers: Record<string, string>,
  answer: string,
): { done: false; step: number; answers: Record<string, string> } | { done: true; value: string } {
  const grouped = specs.length > 1;
  if (!grouped) return { done: true, value: answer };
  const all = { ...answers, [answerKey(specs[step])]: answer };
  if (step + 1 < specs.length) return { done: false, step: step + 1, answers: all };
  return { done: true, value: JSON.stringify(all) };
}

/** "Skip all": keeps the answers given so far and skips every step not reached. */
export function skipAll(
  specs: QuestionSpec[],
  step: number,
  answers: Record<string, string>,
): string {
  if (specs.length <= 1) return QUESTION_SKIP;
  // No prototype, so a key such as "__proto__" is stored like any other.
  const all = Object.create(null) as Record<string, string>;
  specs.forEach((s, i) => {
    const k = answerKey(s);
    // Every answer already given is kept, even after stepping back (as on the desktop).
    const given = Object.prototype.hasOwnProperty.call(answers, k);
    all[k] = given ? answers[k] : QUESTION_SKIP;
  });
  return JSON.stringify(all);
}

/** How a resolved answer reads in the transcript: never the raw sentinel or JSON. */
export function describeAnswer(resolved: string): string {
  if (resolved === QUESTION_SKIP) return 'Skipped';
  if (resolved.startsWith('{')) {
    try {
      const map = JSON.parse(resolved) as Record<string, unknown>;
      return Object.entries(map)
        .map(([k, v]) => `${k}: ${v === QUESTION_SKIP ? 'skipped' : String(v)}`)
        .join(' · ');
    } catch {
      return resolved;
    }
  }
  return resolved;
}
