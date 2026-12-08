import type { Artifact } from './api';

/** Office files the server can list but not send to the app (docs/map/LATER.md L6). */
export function isOffice(a: Artifact): boolean {
  return a.kind === 'office';
}

/**
 * The request the Files screen puts in the composer for Office files: PDF copies open in
 * the app. Names are the server's own file names, shown to the person before sending.
 */
export function pdfCopyRequest(files: Artifact[]): string {
  const names = files.map((f) => f.name).join(', ');
  const which = files.length === 1 ? 'this file' : 'these files';
  return `Please save a PDF copy of ${which} next to the original so I can open it on my phone: ${names}`;
}
