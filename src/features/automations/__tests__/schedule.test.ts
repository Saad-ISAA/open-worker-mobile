import { fromCron, toCron } from '../schedule';

describe('schedule', () => {
  it('builds the desktop cron shapes', () => {
    expect(toCron('08:05', 'daily')).toBe('5 8 * * *');
    expect(toCron('7:30', 'weekdays')).toBe('30 7 * * 1-5');
    expect(toCron('23:59', 'weekends')).toBe('59 23 * * 0,6');
    expect(toCron('24:00', 'daily')).toBeNull();
    expect(toCron('8am', 'daily')).toBeNull();
  });
  it('round-trips and falls back for other crons', () => {
    expect(fromCron('30 7 * * 1-5')).toEqual({ time: '07:30', repeat: 'weekdays', custom: false });
    expect(fromCron('0 9 1 * *')).toEqual({ time: '09:00', repeat: 'daily', custom: true });
    expect(fromCron(undefined)).toEqual({ time: '09:00', repeat: 'daily', custom: false });
  });
});
