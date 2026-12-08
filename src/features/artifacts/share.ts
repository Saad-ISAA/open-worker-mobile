import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import type { ArtifactContent } from './api';

/** A file name that is safe on the phone's file system. */
function safeName(name: string): string {
  return name.replace(/[/\\?%*:|"<>]/g, '_').slice(0, 120) || 'file';
}

/**
 * Writes the file to the app's cache and opens the share sheet (Save to Files, Mail, …).
 * The server only sends whole files (text, or a data URL up to 25 MiB), so the file is
 * already in memory.
 */
export async function shareArtifact(name: string, content: ArtifactContent): Promise<void> {
  if (!content.ok || !(await Sharing.isAvailableAsync()))
    throw new Error('Sharing is not available');
  const file = new File(Paths.cache, safeName(name));
  if (file.exists) file.delete();
  file.create();
  if ('data_url' in content) {
    const comma = content.data_url.indexOf(',');
    file.write(content.data_url.slice(comma + 1), { encoding: 'base64' });
  } else if ('content' in content) {
    file.write(content.content);
  } else {
    throw new Error('This file has no content to share');
  }
  await Sharing.shareAsync(file.uri);
}
