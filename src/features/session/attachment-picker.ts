import type { Attachment } from '@openworker-mobile/protocol';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { attachmentKind, downscaledSize, MAX_ATTACHMENTS } from './attachments';

/** A picked file, or why it could not be added. */
export type Picked = { attachment: Attachment } | { error: string };

/**
 * Photos go to the server as JPEG data URLs, downscaled so the long side is at most 2048
 * pixels, like the desktop's paste and drop.
 */
async function imageAttachment(
  uri: string,
  fileName: string | null | undefined,
  width?: number,
  height?: number,
): Promise<Picked> {
  try {
    // Without known dimensions (a file from the Files app), read them first.
    let w = width ?? 0;
    let h = height ?? 0;
    if (!w || !h) {
      const probe = await manipulateAsync(uri, []);
      w = probe.width;
      h = probe.height;
    }
    const size = downscaledSize(w, h);
    const result = await manipulateAsync(uri, size ? [{ resize: size }] : [], {
      compress: 0.8,
      format: SaveFormat.JPEG,
      base64: true,
    });
    if (!result.base64) return { error: 'Could not read that photo.' };
    const base = (fileName ?? 'photo').replace(/\.[^.]+$/, '');
    return {
      attachment: {
        kind: 'image',
        name: `${base}.jpg`,
        mime: 'image/jpeg',
        data_url: `data:image/jpeg;base64,${result.base64}`,
      },
    };
  } catch {
    return { error: 'Could not read that photo.' };
  }
}

function photoAttachment(asset: ImagePicker.ImagePickerAsset): Promise<Picked> {
  return imageAttachment(asset.uri, asset.fileName, asset.width, asset.height);
}

export async function pickPhotos(room: number): Promise<Picked[]> {
  // The system photo picker returns only what the person picks and needs no library
  // permission, so none is asked for.
  const r = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: Math.max(1, Math.min(room, MAX_ATTACHMENTS)),
    quality: 1,
  });
  if (r.canceled) return [];
  return Promise.all(r.assets.map(photoAttachment));
}

export async function takePhoto(): Promise<Picked[]> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) return [{ error: 'Allow camera access in Settings to take a photo.' }];
  const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
  if (r.canceled) return [];
  return Promise.all(r.assets.map(photoAttachment));
}

/** Text is inlined; PDFs and images travel as data URLs. Other files are refused. */
async function fileAttachment(asset: DocumentPicker.DocumentPickerAsset): Promise<Picked> {
  const kind = attachmentKind(asset.name, asset.mimeType);
  if (!kind)
    return { error: `${asset.name} can't be attached. Try a PDF, an image or a text file.` };
  // Images become JPEG and are downscaled, whatever format they came in (HEIC included).
  if (kind === 'image') return imageAttachment(asset.uri, asset.name);
  try {
    const file = new File(asset.uri);
    if (kind === 'text') return { attachment: { kind, name: asset.name, text: await file.text() } };
    const mime = 'application/pdf';
    return {
      attachment: {
        kind,
        name: asset.name,
        mime,
        data_url: `data:${mime};base64,${await file.base64()}`,
      },
    };
  } catch {
    return { error: `Could not read ${asset.name}.` };
  }
}

export async function pickFiles(): Promise<Picked[]> {
  const r = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
  if (r.canceled) return [];
  return Promise.all(r.assets.map(fileAttachment));
}
