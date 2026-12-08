import { isOffice, pdfCopyRequest } from '../office';

describe('office files', () => {
  const deck = { path: 'deck.pptx', name: 'deck.pptx', kind: 'office' };
  const doc = { path: 'c.docx', name: 'c.docx', kind: 'office' };

  it('spots office kinds only', () => {
    expect(isOffice(deck)).toBe(true);
    expect(isOffice({ path: 'a.pdf', name: 'a.pdf', kind: 'pdf' })).toBe(false);
  });

  it('asks for one or several PDF copies by name', () => {
    expect(pdfCopyRequest([deck])).toContain('this file');
    expect(pdfCopyRequest([deck, doc])).toMatch(/these files.*deck\.pptx, c\.docx$/);
  });
});
