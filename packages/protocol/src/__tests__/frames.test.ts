import {
  allowAnywayMessage,
  approvalMessage,
  directoryResponseMessage,
  planResponseMessage,
  questionResponseMessage,
  setModeMessage,
  teamResponseMessage,
  userMessage,
  type PlanApprovalMode,
  type SelectableMode,
} from '../frames';

describe('client frames', () => {
  it('builds the frames the server handler reads', () => {
    expect(userMessage('hi')).toEqual({ type: 'user_message', text: 'hi' });
    expect(userMessage('go', { skill: 'docx', model: 'qwen:qwen3.8-flash' })).toEqual({
      type: 'user_message',
      text: 'go',
      skill: 'docx',
      model: 'qwen:qwen3.8-flash',
    });
    expect(approvalMessage('once')).toEqual({ type: 'approval', decision: 'once' });
    expect(questionResponseMessage('Yes')).toEqual({ type: 'question_response', answer: 'Yes' });
    expect(directoryResponseMessage(true, '/srv/data')).toEqual({
      type: 'directory_response',
      granted: true,
      path: '/srv/data',
      writable: false,
    });
    expect(allowAnywayMessage('shell', { command: 'ls' })).toEqual({
      type: 'allow_anyway',
      name: 'shell',
      arguments: { command: 'ls' },
    });
  });

  it('omits optional fields that are not set', () => {
    expect(planResponseMessage(false)).toEqual({ type: 'plan_response', approved: false });
    expect(teamResponseMessage(true)).toEqual({ type: 'team_response', approved: true });
    expect(teamResponseMessage(true, undefined, false)).toEqual({
      type: 'team_response',
      approved: true,
      enable_chat: false,
    });
  });

  it('only sends whitelisted plan approval modes', () => {
    expect(planResponseMessage(true, 'interactive')).toEqual({
      type: 'plan_response',
      approved: true,
      mode: 'interactive',
    });
    expect(planResponseMessage(true, 'auto').mode).toBe('auto');
    for (const bad of ['dangerously-bypass-approvals', 'bypass-approvals', 'auto-approve', '']) {
      expect(() => planResponseMessage(true, bad as PlanApprovalMode)).toThrow();
    }
  });

  it('never switches a session to dangerously-bypass-approvals', () => {
    expect(setModeMessage('auto-approve')).toEqual({ type: 'set_mode', mode: 'auto-approve' });
    expect(() => setModeMessage('dangerously-bypass-approvals' as SelectableMode)).toThrow();
    expect(() => setModeMessage('auto' as SelectableMode)).toThrow();
  });
});
