import { attendanceBanner, parseAttendance } from '../attendance';

describe('parseAttendance', () => {
  it('trusts the attendance value', () => {
    expect(parseAttendance({ attendance: 'auto', unattended: true })).toBe('auto');
    expect(parseAttendance({ attendance: 'attended' })).toBe('attended');
  });

  it('falls back to the boolean on older servers', () => {
    expect(parseAttendance({ unattended: true })).toBe('inbox');
    expect(parseAttendance({})).toBe('attended');
    expect(parseAttendance({ attendance: 'weird' })).toBe('attended');
  });
});

describe('attendanceBanner', () => {
  it('shows a banner only while unattended', () => {
    expect(attendanceBanner('attended')).toBeNull();
    expect(attendanceBanner('inbox')?.title).toMatch(/Inbox/);
    expect(attendanceBanner('auto')?.title).toMatch(/away/);
  });
});
