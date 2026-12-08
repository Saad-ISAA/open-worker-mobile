import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import type { ArtifactContent } from './api';

/** A plain file name for the phone's cache: no separators, no leading dots, no dot segments. */
export function safeName(name: string): string {
  const n = name
    .replace(/[^A-Za-z0-9._ -]/g, '_')
    .replace(/^[.\s]+/, '')
    .slice(0, 120);
  return n && n !== '.' && n !== '..' ? n : 'file';
}

/**
 * Writes the file into the app's cache (or a folder inside it) and returns it. The server
 * only sends whole files (text, or a data URL up to 25 MiB), so the file is already in memory.
 */
export function writeToCache(name: string, content: ArtifactContent, folder?: string): File {
  if (!content.ok) throw new Error('This file has no content');
  const dir = folder ? new Directory(Paths.cache, safeName(folder)) : Paths.cache;
  if (folder && !dir.exists) dir.create();
  const file = new File(dir, safeName(name));
  // Belt and braces: the file must sit directly in that folder of the app's cache.
  if (!file.uri.startsWith(dir.uri) || !dir.uri.startsWith(Paths.cache.uri))
    throw new Error('Invalid file name');
  if (file.exists) file.delete();
  file.create();
  if ('data_url' in content) {
    const comma = content.data_url.indexOf(',');
    file.write(content.data_url.slice(comma + 1), { encoding: 'base64' });
  } else if ('content' in content) {
    file.write(content.content);
  } else {
    throw new Error('This file has no content to save');
  }
  return file;
}

/** Writes the file to the app's cache and opens the share sheet (Save to Files, Mail, …). */
export async function shareArtifact(name: string, content: ArtifactContent): Promise<void> {
  if (!content.ok || !(await Sharing.isAvailableAsync()))
    throw new Error('Sharing is not available');
  const file = writeToCache(name, content);
  await Sharing.shareAsync(file.uri);
}
