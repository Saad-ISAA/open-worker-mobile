import {
  answerStep,
  describeAnswer,
  joinSelected,
  QUESTION_SKIP,
  questionSpecs,
  skipAll,
} from '../question-flow';

const grouped = questionSpecs({
  question: 'Pick a chart',
  questions: [
    { question: 'Which chart style?', header: 'Chart style', options: ['Bar', 'Line'] },
    { question: 'Show the distribution?', options: [{ label: 'Yes', recommended: true }] },
  ],
});

describe('questionSpecs', () => {
  it('uses the single question when there are no grouped ones', () => {
    const [s] = questionSpecs({ question: 'Go?', options: ['Yes', 'No'], allow_text: false });
    expect(s.options.map((o) => o.label)).toEqual(['Yes', 'No']);
    expect(s.allowText).toBe(false);
  });

  it('normalizes rich options and drops empty ones', () => {
    const [s] = questionSpecs({
      question: 'q',
      options: [
        { label: 'A', description: 'first', recommended: true, preview: 'x' },
        { label: '' },
      ],
    });
    expect(s.options).toEqual([
      { label: 'A', description: 'first', recommended: true, preview: 'x' },
    ]);
  });

  it('makes one step per grouped question', () => {
    expect(grouped).toHaveLength(2);
    expect(grouped[1].options[0].recommended).toBe(true);
  });
});

describe('repeated headers', () => {
  it('numbers them so answers cannot overwrite each other', () => {
    const specs = questionSpecs({
      question: 'q',
      questions: [
        { question: 'First?', header: 'Pick' },
        { question: 'Second?', header: 'Pick' },
      ],
    });
    const a = answerStep(specs, 0, {}, 'one');
    if (a.done) throw new Error('unexpected');
    const b = answerStep(specs, 1, a.answers, 'two');
    expect(b.done && JSON.parse(b.value)).toEqual({ Pick: 'one', 'Pick (2)': 'two' });
  });
});

describe('crafted headers', () => {
  it('never collides with a header that already looks numbered', () => {
    const specs = questionSpecs({
      question: 'q',
      questions: [
        { question: 'a', header: 'Pick' },
        { question: 'b', header: 'Pick (2)' },
        { question: 'c', header: 'Pick' },
      ],
    });
    expect(new Set(specs.map((s) => s.header)).size).toBe(3);
  });
});

describe('answerStep', () => {
  it('answers a single question with its text', () => {
    const one = questionSpecs({ question: 'q' });
    expect(answerStep(one, 0, {}, 'yes')).toEqual({ done: true, value: 'yes' });
  });

  it('walks a grouped question and sends a map keyed by header, else question', () => {
    const first = answerStep(grouped, 0, {}, 'Bar');
    expect(first).toEqual({ done: false, step: 1, answers: { 'Chart style': 'Bar' } });
    if (first.done) throw new Error('unexpected');
    const last = answerStep(grouped, 1, first.answers, 'Yes');
    expect(last.done && JSON.parse(last.value)).toEqual({
      'Chart style': 'Bar',
      'Show the distribution?': 'Yes',
    });
  });
});

describe('skipping', () => {
  it('skips a single question with the sentinel', () => {
    expect(skipAll(questionSpecs({ question: 'q' }), 0, {})).toBe(QUESTION_SKIP);
  });

  it('keeps a step whose header is __proto__ as an ordinary key', () => {
    const specs = questionSpecs({
      question: 'q',
      questions: [
        { question: 'a', header: '__proto__' },
        { question: 'b', header: 'B' },
      ],
    });
    expect(skipAll(specs, 0, {})).toBe(
      JSON.stringify({ ['__proto__']: QUESTION_SKIP, B: QUESTION_SKIP }),
    );
  });

  it('keeps given answers and skips the rest', () => {
    expect(JSON.parse(skipAll(grouped, 1, { 'Chart style': 'Bar' }))).toEqual({
      'Chart style': 'Bar',
      'Show the distribution?': QUESTION_SKIP,
    });
  });
});

describe('joinSelected and describeAnswer', () => {
  it('joins picks like the desktop', () => {
    expect(joinSelected(['A', 'B'])).toBe('A, B');
  });

  it('reads answers without sentinels or raw JSON', () => {
    expect(describeAnswer(QUESTION_SKIP)).toBe('Skipped');
    expect(describeAnswer(JSON.stringify({ Style: 'Bar', Size: QUESTION_SKIP }))).toBe(
      'Style: Bar · Size: skipped',
    );
    expect(describeAnswer('plain')).toBe('plain');
  });
});
