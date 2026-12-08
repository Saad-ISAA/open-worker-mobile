import {
  initialTranscript,
  transcriptReducer,
  type TranscriptAction,
  type TranscriptState,
} from '../transcript';
import type { EventType } from '../types';

const f = (type: EventType, data: object = {}): TranscriptAction => ({
  type: 'frame',
  frame: { type, data },
});
const run = (actions: TranscriptAction[], from: TranscriptState = initialTranscript) =>
  actions.reduce(transcriptReducer, from);

describe('transcriptReducer', () => {
  it('streams an answer and finalizes it', () => {
    const s = run([
      f('ready', { running: false, model: 'm1', mode: 'interactive', agent: 'cowork' }),
      { type: 'local_user', text: 'hi', now: 0 },
      f('turn_start', { input: 'hi' }),
      f('reasoning_delta', { text: 'think' }),
      f('assistant_delta', { text: 'Hel' }),
      f('assistant_delta', { text: 'lo' }),
    ]);
    expect(s.running).toBe(true);
    expect(s.streaming).toBe('Hello');
    expect(s.items.filter((i) => i.kind === 'user')).toHaveLength(1); // the echo is not duplicated
    const done = run([f('assistant_message', { text: 'Hello' }), f('turn_done')], s);
    expect(done.running).toBe(false);
    expect(done.streaming).toBe('');
    expect(done.items[done.items.length - 1]).toMatchObject({
      kind: 'assistant',
      text: 'Hello',
      reasoning: 'think',
    });
    expect(done.facts).toMatchObject({ model: 'm1', mode: 'interactive', agent: 'cowork' });
  });

  it('shows a turn started elsewhere', () => {
    const s = run([f('turn_start', { input: 'from slack' })]);
    expect(s.items).toEqual([expect.objectContaining({ kind: 'user', text: 'from slack' })]);
  });

  it('tracks tool calls by id', () => {
    const s = run([
      f('tool_proposed', { name: 'shell', arguments: { command: 'ls' }, tool_call_id: 'c1' }),
      f('tool_proposed', { name: 'shell', arguments: { command: 'pwd' }, tool_call_id: 'c2' }),
      f('tool_finished', {
        name: 'shell',
        tool_call_id: 'c1',
        status: 'ok',
        result_preview: 'a b',
        exit_code: 0,
      }),
    ]);
    expect(s.items[0]).toMatchObject({ status: 'ok', preview: 'a b', exitCode: 0 });
    expect(s.items[1]).toMatchObject({ status: '…' });
  });

  it('adds an approval card and retires it when its tool finishes', () => {
    let s = run([
      f('permission_required', {
        name: 'shell',
        arguments: { command: 'rm x' },
        reason: 'r',
        tool_call_id: 'c9',
      }),
    ]);
    expect(s.items[0]).toMatchObject({ kind: 'approval', toolCallId: 'c9' });
    s = run([f('tool_finished', { name: 'shell', tool_call_id: 'c9', status: 'ok' })], s);
    expect(s.items.some((i) => i.kind === 'approval')).toBe(false);
    // A late proposal for a finished call is not shown again.
    s = run([f('permission_required', { name: 'shell', tool_call_id: 'c9' })], s);
    expect(s.items.some((i) => i.kind === 'approval')).toBe(false);
  });

  it('leaves approvals to the Inbox when unattended, but still asks questions inline', () => {
    const s = run([
      { type: 'set_unattended', unattended: true },
      f('permission_required', { name: 'shell', tool_call_id: 'c1' }),
      f('question_requested', { question: 'Which?' }),
    ]);
    expect(s.items.map((i) => i.kind)).toEqual(['question']);
  });

  it('keeps a partial answer on error and on interrupt', () => {
    const s = run([
      f('turn_start'),
      f('assistant_delta', { text: 'part' }),
      f('error', { error: 'boom' }),
      f('turn_done'),
    ]);
    expect(s.items.map((i) => i.kind)).toEqual(['assistant', 'notice']);
    expect(s.items[1]).toMatchObject({ text: 'Error: boom', retriable: true });
    const i = run([f('turn_start'), f('assistant_delta', { text: 'x' }), f('interrupted')]);
    expect(i.items.map((x) => x.kind)).toEqual(['assistant', 'notice']);
  });

  it('rebuilds from a resync and restores pending prompts without duplicates', () => {
    const s = run([
      f('assistant_delta', { text: 'stale' }),
      {
        type: 'resynced',
        running: true,
        messages: [
          { role: 'user', content: 'do it' },
          {
            role: 'assistant',
            content: '',
            tool_calls: [{ id: 'c1', function: { name: 'shell', arguments: '{}' } }],
          },
        ],
        inbox: [
          {
            id: 'i1',
            tool_call_id: 'c1',
            session_id: 's',
            kind: 'approval',
            title: 'Run shell',
            body: 'why',
            state: 'pending',
            resolution: null,
            inbox: 'default',
            created_at: '',
            resolved_at: null,
            data: { tool: 'shell', arguments: {} },
          },
          {
            id: 'i2',
            session_id: 's',
            kind: 'question',
            title: 'Old',
            body: '',
            state: 'resolved',
            resolution: 'x',
            inbox: 'default',
            created_at: '',
            resolved_at: null,
          },
        ],
      },
    ]);
    expect(s.streaming).toBe('');
    expect(s.running).toBe(true);
    expect(s.items.map((i) => i.kind)).toEqual(['user', 'tool', 'approval']);
  });

  it('marks a card answered here as resolved', () => {
    const s = run([
      f('question_requested', { question: 'Q?' }),
      { type: 'card_resolved', index: 0, resolved: 'Yes' },
    ]);
    expect(s.items[0]).toMatchObject({ kind: 'question', resolved: 'Yes' });
  });

  it('records notices, mode and model changes', () => {
    const s = run([
      f('mode_notice', { mode: 'auto-approve', title: 'Auto-approve is on.', text: 'x' }),
      f('model_changed', { model: 'm2', text: 'Switched to m2' }),
      f('compacting'),
    ]);
    expect(s.facts).toMatchObject({ mode: 'auto-approve', model: 'm2' });
    expect(s.compacting).toBe(true);
    expect(run([f('compacted')], s).compacting).toBe(false);
  });

  it('drops open inline approvals when the session turns out to be unattended', () => {
    const s = run([
      f('permission_required', { name: 'shell', tool_call_id: 'c1' }),
      f('question_requested', { question: 'Q?' }),
      { type: 'set_unattended', unattended: true },
    ]);
    expect(s.items.map((i) => i.kind)).toEqual(['question']);
  });
});
