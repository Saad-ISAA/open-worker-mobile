import type { Item } from '@openworker-mobile/protocol';

import { groupTranscript, stepCount, stepRows, type TurnItem } from '../turns';

const user = (text: string): Item => ({ kind: 'user', text }) as Item;
const say = (text: string, reasoning?: string): Item =>
  ({ kind: 'assistant', text, ...(reasoning ? { reasoning } : {}) }) as Item;
const tool = (name: string, status = 'ok'): Item =>
  ({ kind: 'tool', id: name, name, args: {}, status }) as Item;
const approval = (name: string, resolved?: string): Item =>
  ({ kind: 'approval', name, args: {}, reason: '', ...(resolved ? { resolved } : {}) }) as Item;

const shape = (items: Item[], running = false) =>
  groupTranscript(items, running).map((b) =>
    b.type === 'turn'
      ? `turn(${b.entries.map((e) => e.index).join(',')})`
      : `item(${b.entry.index})`,
  );

describe('groupTranscript', () => {
  it('leaves plain chat as messages', () => {
    expect(shape([user('hi'), say('hello')])).toEqual(['item(0)', 'item(1)']);
  });

  it('folds activity into one turn and keeps the answer outside it', () => {
    const items = [
      user('do it'),
      say('Checking first.'),
      tool('run_shell'),
      tool('read_file'),
      say('Done.'),
    ];
    expect(shape(items)).toEqual(['item(0)', 'turn(1,2,3)', 'item(4)']);
  });

  it('keeps every trailing answer message outside the turn', () => {
    expect(shape([user('q'), tool('grep'), say('a'), say('b')])).toEqual([
      'item(0)',
      'turn(1)',
      'item(2)',
      'item(3)',
    ]);
  });

  it('keeps trailing narration inside a live turn', () => {
    expect(shape([user('q'), tool('grep'), say('still going')], true)).toEqual([
      'item(0)',
      'turn(1,2)',
    ]);
  });

  it('streams a reply with no activity as a message', () => {
    expect(shape([user('q'), say('partial')], true)).toEqual(['item(0)', 'item(1)']);
  });

  it('breaks turns at pending cards and notices', () => {
    const items = [user('q'), tool('run_shell'), approval('write_file'), tool('grep')];
    expect(shape(items, true)).toEqual(['item(0)', 'turn(1)', 'item(2)', 'turn(3)']);
  });

  it('folds resolved approvals into the turn', () => {
    expect(
      shape([user('q'), approval('write_file', 'once'), tool('write_file'), say('ok')]),
    ).toEqual(['item(0)', 'turn(1,2)', 'item(3)']);
  });

  it('keys turns stably by their first item', () => {
    const [, turn] = groupTranscript([user('q'), tool('a'), say('x')], false);
    expect(turn.key).toBe('t1');
  });
});

describe('stepRows', () => {
  const rowsOf = (items: Item[]) => stepRows(items as TurnItem[]);

  it('interleaves narration and steps, skipping thinking-only messages', () => {
    const rows = rowsOf([say('Let me look.'), tool('grep'), say('', 'hmm'), tool('read_file')]);
    expect(rows.map((r) => r.type)).toEqual(['narration', 'step', 'step']);
    expect(stepCount(rows)).toBe(2);
  });

  it('pairs an approved approval with its tool call', () => {
    const rows = rowsOf([approval('write_file', 'once'), tool('write_file')]);
    expect(rows).toHaveLength(1);
    expect(rows[0].type === 'step' && rows[0].approval?.resolved).toBe('once');
  });

  it('pairs by call id when the server gives one, not by nearness', () => {
    const first = { ...(tool('write_file') as object), callId: 'c1' } as Item;
    const second = { ...(tool('write_file') as object), callId: 'c2' } as Item;
    const ap = { ...(approval('write_file', 'once') as object), toolCallId: 'c2' } as Item;
    const rows = rowsOf([first, ap, second]);
    expect(
      rows.map((r) =>
        r.type === 'step' ? `${r.tool.callId}:${r.approval?.resolved ?? '-'}` : r.type,
      ),
    ).toEqual(['c1:-', 'c2:once']);
  });

  it('does not pair a call id that points at a different tool', () => {
    const call = { ...(tool('read_file') as object), callId: 'c1' } as Item;
    const ap = { ...(approval('write_file', 'once') as object), toolCallId: 'c1' } as Item;
    expect(rowsOf([call, ap]).map((r) => r.type)).toEqual(['step', 'ask']);
  });

  it('keeps an approval whose call id matches nothing on its own row', () => {
    const ap = { ...(approval('write_file', 'once') as object), toolCallId: 'gone' } as Item;
    const rows = rowsOf([tool('write_file'), ap]);
    expect(rows.map((r) => r.type)).toEqual(['step', 'ask']);
  });

  it('gives a declined approval its own row where it happened', () => {
    const rows = rowsOf([tool('grep'), approval('write_file', 'deny'), tool('read_file')]);
    expect(rows.map((r) => r.type)).toEqual(['step', 'ask', 'step']);
    expect(stepCount(rows)).toBe(3);
  });
});
