import type { Attachment } from '@openworker-mobile/protocol';

import { attachmentKind, downscaledSize, MAX_ATTACHMENTS, rejectReason } from '../attachments';

describe('attachmentKind', () => {
  it('reads the mime type first, then the extension', () => {
    expect(attachmentKind('a', 'image/jpeg')).toBe('image');
    expect(attachmentKind('a', 'application/pdf')).toBe('pdf');
    expect(attachmentKind('notes.md', null)).toBe('text');
    expect(attachmentKind('photo.HEIC')).toBe('image');
    expect(attachmentKind('data.csv', 'text/csv')).toBe('text');
  });

  it('refuses what the server cannot take', () => {
    expect(attachmentKind('deck.pptx', 'application/vnd.ms-powerpoint')).toBeNull();
    expect(attachmentKind('archive.zip')).toBeNull();
  });
});

describe('rejectReason', () => {
  const text = (name: string, chars: number): Attachment => ({
    kind: 'text',
    name,
    text: 'x'.repeat(chars),
  });

  it('allows a normal file', () => {
    expect(rejectReason([], text('a.txt', 10))).toBeNull();
  });

  it('caps the number of attachments', () => {
    const many = Array.from({ length: MAX_ATTACHMENTS }, (_, i) => text(`${i}.txt`, 1));
    expect(rejectReason(many, text('one-more.txt', 1))).toMatch(/up to 8/);
  });

  it('caps a text file at 200,000 characters', () => {
    expect(rejectReason([], text('big.txt', 200_001))).toMatch(/200,000/);
  });

  it('caps a PDF', () => {
    const pdf: Attachment = { kind: 'pdf', name: 'x.pdf', data_url: 'd'.repeat(15_000_001) };
    expect(rejectReason([], pdf)).toMatch(/10 MB/);
  });
});

describe('downscaledSize', () => {
  it('fits the long side into 2048 pixels', () => {
    expect(downscaledSize(4032, 3024)).toEqual({ width: 2048, height: 1536 });
    expect(downscaledSize(1000, 3000)).toEqual({ width: 683, height: 2048 });
  });

  it('leaves small images alone', () => {
    expect(downscaledSize(1200, 800)).toBeNull();
  });
});
