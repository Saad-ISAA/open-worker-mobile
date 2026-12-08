import { canonicalMode, isCautionMode, modeLabel, modeOptions } from '../modes';

describe('modes', () => {
  it('reads the legacy "auto" as bypass-approvals', () => {
    expect(canonicalMode('auto')).toBe('bypass-approvals');
    expect(modeLabel('auto')).toBe('Bypass approvals');
  });

  it('uses the desktop wording', () => {
    expect(modeLabel('interactive')).toBe('Ask for approval');
    expect(modeLabel('discuss')).toBe('Discuss');
    expect(modeLabel('plan')).toBe('Plan');
    expect(modeLabel(undefined)).toBe('');
  });

  it('offers auto-approve only when the server has it on', () => {
    expect(modeOptions(false).map((o) => o.value)).toEqual([
      'discuss',
      'interactive',
      'bypass-approvals',
    ]);
    expect(modeOptions(true).map((o) => o.value)).toContain('auto-approve');
  });

  it('never offers the server-flag-only bypass mode', () => {
    expect(modeOptions(true).map((o) => o.value)).not.toContain(
      'dangerously-bypass-approvals' as never,
    );
  });
});

describe('isCautionMode', () => {
  it('flags both bypass modes, including the server-only one', () => {
    expect(isCautionMode('auto')).toBe(true);
    expect(isCautionMode('bypass-approvals')).toBe(true);
    expect(isCautionMode('dangerously-bypass-approvals')).toBe(true);
    expect(modeLabel('dangerously-bypass-approvals')).toBe('Dangerous bypass (set on the server)');
    expect(isCautionMode('interactive')).toBe(false);
  });
});
