import { parseServerTime } from '../time';

describe('parseServerTime', () => {
  it('reads zone-less SQLite timestamps as UTC', () => {
    expect(parseServerTime('2026-12-08 17:54:33')).toBe(Date.UTC(2026, 11, 8, 17, 54, 33));
    expect(parseServerTime('2026-12-08T17:54')).toBe(Date.UTC(2026, 11, 8, 17, 54));
  });
  it('keeps explicit zones', () => {
    expect(parseServerTime('2026-12-08T17:54:33Z')).toBe(Date.UTC(2026, 11, 8, 17, 54, 33));
    expect(parseServerTime('2026-12-08T20:54:33+03:00')).toBe(Date.UTC(2026, 11, 8, 17, 54, 33));
  });
  it('returns NaN for nothing or junk', () => {
    expect(parseServerTime(null)).toBeNaN();
    expect(parseServerTime('soon')).toBeNaN();
  });
});
