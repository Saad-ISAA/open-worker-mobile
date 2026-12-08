import { MESSAGE_LIMITS, type Attachment } from '@openworker-mobile/protocol';

/** The server's per-message caps (coworker/attachments.py). */
export const MAX_ATTACHMENTS = 8;
/** Photos are downscaled to this many pixels on the long side before sending. */
export const IMAGE_MAX_SIDE = 2048;

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'yaml',
  'yml',
  'toml',
  'xml',
  'html',
  'htm',
  'css',
  'js',
  'jsx',
  'ts',
  'tsx',
  'py',
  'rb',
  'go',
  'rs',
  'java',
  'kt',
  'swift',
  'c',
  'h',
  'cpp',
  'hpp',
  'cs',
  'php',
  'sh',
  'sql',
  'log',
  'ini',
  'cfg',
  'env.example',
]);

export type AttachmentKind = Attachment['kind'];

/** What kind of attachment a picked file is, or null when the server can't take it. */
export function attachmentKind(name: string, mime?: string | null): AttachmentKind | null {
  const m = (mime ?? '').toLowerCase();
  if (m.startsWith('image/')) return 'image';
  if (m === 'application/pdf') return 'pdf';
  if (m.startsWith('text/') || m === 'application/json') return 'text';
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'heic'].includes(ext)) return 'image';
  if (ext === 'pdf') return 'pdf';
  if (TEXT_EXTENSIONS.has(ext)) return 'text';
  return null;
}

/** The size an attachment adds to the message, as the server counts it. */
export function attachmentSize(a: Attachment): number {
  return (a.data_url ?? a.text ?? '').length;
}

/**
 * Why an attachment can't be added, or null when it can. Mirrors the server's limits so a
 * message is never silently trimmed.
 */
export function rejectReason(current: Attachment[], next: Attachment): string | null {
  if (current.length >= MAX_ATTACHMENTS) return `You can attach up to ${MAX_ATTACHMENTS} files.`;
  const size = attachmentSize(next);
  if (next.kind === 'image' && size > MESSAGE_LIMITS.imageDataUrlChars)
    return `${next.name} is too large to send as an image.`;
  if (next.kind === 'pdf' && size > MESSAGE_LIMITS.pdfDataUrlChars)
    return `${next.name} is larger than 10 MB.`;
  if (next.kind === 'text' && size > MESSAGE_LIMITS.textAttachmentChars)
    return `${next.name} is longer than 200,000 characters.`;
  const total = current.reduce((n, a) => n + attachmentSize(a), 0) + size;
  if (total > MESSAGE_LIMITS.attachmentsBytes)
    return 'These attachments are too large to send together.';
  return null;
}

/** Fits a width and height inside IMAGE_MAX_SIDE, keeping the aspect ratio. */
export function downscaledSize(
  width: number,
  height: number,
): { width: number; height: number } | null {
  const long = Math.max(width, height);
  if (!long || long <= IMAGE_MAX_SIDE) return null;
  const k = IMAGE_MAX_SIDE / long;
  return { width: Math.round(width * k), height: Math.round(height * k) };
}
