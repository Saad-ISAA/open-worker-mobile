import { defaultPersona, folderName, newSessionId, pickablePersonas } from '../new-session';

describe('pickablePersonas', () => {
  it('keeps enabled, shown coworkers and puts the default first', () => {
    const list = pickablePersonas([
      { id: 'code', name: 'Code' },
      { id: 'cowork', name: 'OpenWorker', default: true },
      { id: 'off', name: 'Off', enabled: false },
      { id: 'hidden', name: 'Hidden', surfaced: false },
    ]);
    expect(list.map((p) => p.id)).toEqual(['cowork', 'code']);
  });
});

describe('defaultPersona', () => {
  it('prefers the server default, then the first', () => {
    expect(
      defaultPersona([
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B', default: true },
      ]),
    ).toBe('b');
    expect(defaultPersona([{ id: 'a', name: 'A' }])).toBe('a');
    expect(defaultPersona([])).toBeUndefined();
  });
});

describe('folderName', () => {
  it('names a folder by its last part', () => {
    expect(folderName('/root/projects/site/')).toBe('site');
    expect(folderName('/')).toBe('/');
  });
});

describe('newSessionId', () => {
  it('matches the server’s id pattern', () => {
    expect(newSessionId()).toMatch(/^[A-Za-z0-9_.-]{1,64}$/);
  });
});
