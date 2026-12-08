import { filterSkills, slashQuery } from '../skills';

describe('skills', () => {
  const skills = [
    { name: 'docx', description: 'Write Word documents', enabled: true },
    { name: 'pdf', description: 'Make PDFs', enabled: true },
    { name: 'old', description: 'Retired', enabled: false },
  ];
  it('filters enabled skills by name and description', () => {
    expect(filterSkills(skills, '').map((s) => s.name)).toEqual(['docx', 'pdf']);
    expect(filterSkills(skills, 'word').map((s) => s.name)).toEqual(['docx']);
    expect(filterSkills(skills, 'retired')).toEqual([]);
  });
  it('detects the "/" shortcut only at the start and before a space', () => {
    expect(slashQuery('/')).toBe('');
    expect(slashQuery('/do')).toBe('do');
    expect(slashQuery('/docx now')).toBeNull();
    expect(slashQuery('hi /do')).toBeNull();
  });
});
