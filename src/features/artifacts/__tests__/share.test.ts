import { safeName } from '../share';

jest.mock('expo-file-system', () => ({
  File: class {},
  Paths: { cache: { uri: 'file:///cache/' } },
}));
jest.mock('expo-sharing', () => ({}));

describe('safeName', () => {
  it('keeps plain names and neutralises paths and dot segments', () => {
    expect(safeName('report.md')).toBe('report.md');
    expect(safeName('../../etc/passwd')).toBe('_.._etc_passwd');
    expect(safeName('..')).toBe('file');
    expect(safeName('.hidden')).toBe('hidden');
    expect(safeName('a/b\\c:d')).toBe('a_b_c_d');
    expect(safeName('')).toBe('file');
  });
});
