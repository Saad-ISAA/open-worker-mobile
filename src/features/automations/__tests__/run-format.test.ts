import type { AutomationRun } from '../api';
import { runDetails, runHeadline, runStatusTone } from '../run-format';

const base: AutomationRun = {
  run_id: 'r1',
  task_id: 't1',
  session_id: 's1',
  started_at: 1_700_000_000,
  status: 'ok',
};

describe('runHeadline', () => {
  it('names how the run started', () => {
    expect(runHeadline({ ...base, trigger: 'manual' })).toBe('Run now');
    expect(runHeadline({ ...base, trigger: 'catchup' })).toBe('Catch-up');
    expect(runHeadline({ ...base, trigger: 'schedule' })).toBe('Scheduled');
    expect(runHeadline(base)).toBe('Scheduled');
  });
});

describe('runDetails', () => {
  it('lists files and duration', () => {
    expect(runDetails({ ...base, artifacts: ['a.md'], duration_ms: 41_400 })).toBe('1 file · 41 s');
    expect(runDetails({ ...base, artifacts: ['a', 'b'] })).toBe('2 files');
  });

  it('shows minutes for long runs', () => {
    expect(runDetails({ ...base, duration_ms: 185_000 })).toBe('3 min 5 s');
  });

  it('flags a run that said ok but failed its checks', () => {
    expect(runDetails({ ...base, health: 'failed' })).toBe('Said ok, but checks failed');
  });

  it('flags a run whose turn ended while it still says running', () => {
    expect(runDetails({ ...base, status: 'running', health: 'did_not_finish' })).toBe(
      'Did not finish',
    );
  });

  it('is empty when there is nothing to add', () => {
    expect(runDetails(base)).toBe('');
  });
});

describe('runStatusTone', () => {
  it('maps statuses to badge tones', () => {
    expect(runStatusTone('ok')).toBe('ok');
    expect(runStatusTone('error')).toBe('danger');
    expect(runStatusTone('running')).toBe('accent');
    expect(runStatusTone('whatever')).toBe('neutral');
  });
});
