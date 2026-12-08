import {
  humanizeAsk,
  humanizeStep,
  humanizeTool,
  lineText,
  shortArgs,
  visibleText,
} from '../humanize';

describe('humanizeTool', () => {
  it('words a shell command, preferring the model’s description', () => {
    expect(humanizeTool('run_shell', { command: 'date' })).toEqual({ pre: 'Ran ', obj: 'date' });
    expect(
      lineText(humanizeTool('run_shell', { command: 'ls -la', description: 'List the folder' })),
    ).toBe('Ran ls -la — list the folder');
    expect(humanizeTool('run_shell', { command: 'npm test', run_in_background: true }).pre).toBe(
      'Started in the background: ',
    );
  });

  it('shortens long commands', () => {
    const line = humanizeTool('run_shell', { command: 'x'.repeat(100) });
    expect(line.obj).toHaveLength(60);
    expect(line.obj?.endsWith('…')).toBe(true);
  });

  it('names files by their base name', () => {
    expect(lineText(humanizeTool('read_file', { path: '/root/w/report.md' }))).toBe(
      'Read report.md',
    );
    expect(lineText(humanizeTool('write_file', { path: 'out/data.csv' }))).toBe('Wrote data.csv');
    expect(lineText(humanizeTool('apply_patch', {}))).toBe('Edited files');
  });

  it('quotes searches and names web hosts', () => {
    expect(lineText(humanizeTool('grep', { pattern: 'TODO' }))).toBe(
      'Searched the code for “TODO”',
    );
    expect(lineText(humanizeTool('web_fetch', { url: 'https://example.com/a/b' }))).toBe(
      'Read a web page — example.com',
    );
  });

  it('words plan updates', () => {
    expect(
      lineText(
        humanizeTool('todo_write', { todos: [{ content: 'Write it', status: 'in_progress' }] }),
      ),
    ).toBe('Updated the plan — “Write it” → in progress');
    expect(lineText(humanizeTool('todo_write', { todos: [{}, {}] }))).toBe(
      'Updated the plan — 2 items',
    );
  });

  it('names the platform of a sent message', () => {
    expect(lineText(humanizeTool('send_message', { target: 'slack:C123' }))).toBe(
      'Sent a Slack message to C123',
    );
  });

  it('falls back to the tool name and its arguments', () => {
    expect(lineText(humanizeTool('start_worktree', { task: 'add report' }))).toBe(
      'Used start_worktree — task=add report',
    );
    expect(lineText(humanizeTool('mystery', null))).toBe('Used mystery');
  });

  it('never throws on odd arguments', () => {
    expect(() => humanizeTool('read_file', 'not an object')).not.toThrow();
    expect(lineText(humanizeTool('read_file', undefined))).toBe('Read a file');
  });
});

describe('humanizeStep', () => {
  it('says a refused skill load was only tried', () => {
    expect(lineText(humanizeStep('load_skill', { name: 'pdf' }, '{"error": "nope"}'))).toBe(
      'Tried skill: pdf — not available',
    );
    expect(lineText(humanizeStep('load_skill', { name: 'pdf' }, 'ok'))).toBe('Used skill: pdf');
  });
});

describe('shortArgs', () => {
  it('joins key=value pairs on one line', () => {
    expect(shortArgs({ a: 'x\ny', b: 2 })).toBe('a=x y  b=2');
    expect(shortArgs(null)).toBe('');
  });
});

describe('humanizeAsk', () => {
  it('phrases a declined ask as intent', () => {
    expect(lineText(humanizeAsk('run_shell', { command: 'rm -rf build' }))).toBe(
      'Wanted to run rm -rf build',
    );
    expect(lineText(humanizeAsk('send_message', { target: 'telegram:42' }))).toBe(
      'Wanted to message 42 on Telegram',
    );
    expect(lineText(humanizeAsk('mystery', {}))).toBe('Wanted to use mystery');
  });
});

describe('visibleText', () => {
  it('shows bidi overrides and control characters instead of hiding them', () => {
    expect(visibleText('rm \u202Efdp.exe')).toBe('rm \\u202efdp.exe');
    expect(visibleText('a\u0000b\u200bc')).toBe('a\\u0000b\\u200bc');
  });

  it('also shows the Arabic letter mark, word joiners and Hangul fillers', () => {
    expect(visibleText('a\u061cb\u2060c\u3164d')).toBe('a\\u061cb\\u2060c\\u3164d');
  });

  it('shows tag characters that could smuggle hidden text', () => {
    expect(visibleText('ok\u{E0041}\u{E0042}')).toBe('ok\\u{e0041}\\u{e0042}');
  });

  it('leaves emoji intact', () => {
    expect(visibleText('done ✔️ 👍🏽')).toBe('done ✔️ 👍🏽');
  });

  it('keeps newlines, tabs and ordinary text', () => {
    expect(visibleText('line 1\n\tline 2 — ok')).toBe('line 1\n\tline 2 — ok');
  });
});
