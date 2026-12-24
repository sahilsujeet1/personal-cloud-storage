/**
 * Choosing files to upload on Android/iOS: any files (document picker) or
 * photos and videos from the gallery (image picker). Folders can't be picked
 * on phones.
 */

import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { PickedFile } from '../state/uploads';

export type PickKind = 'files' | 'folder' | 'media';

export const canPickFolders = false;
export const isIOSBrowser = false;

async function sizeOf(uri: string, known?: number | null): Promise<number> {
  if (typeof known === 'number' && known >= 0) return known;
  const info = await FileSystem.getInfoAsync(uri, { size: true } as any);
  return info.exists && typeof (info as any).size === 'number' ? (info as any).size : 0;
}

/** Resolves with nothing if the user cancels or denies access. */
export async function pickUploads(kind: PickKind, _onPreparing?: () => void): Promise<PickedFile[]> {
  if (kind === 'media') {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) throw new Error('Allow access to your photos to upload them');
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      allowsMultipleSelection: true,
      quality: 1, // the original, not a recompressed copy
      exif: false,
    });
    if (result.canceled) return [];
    return Promise.all(
      result.assets.map(async (asset, i) => {
        const fallback = `${asset.type === 'video' ? 'video' : 'photo'}-${Date.now()}-${i}.${asset.type === 'video' ? 'mp4' : 'jpg'}`;
        return {
          name: asset.fileName || asset.uri.split('/').pop() || fallback,
          size: await sizeOf(asset.uri, asset.fileSize),
          source: { kind: 'uri' as const, uri: asset.uri },
        };
      })
    );
  }

  const result = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
  if (result.canceled) return [];
  return Promise.all(
    result.assets.map(async (asset) => ({
      name: asset.name,
      size: await sizeOf(asset.uri, asset.size),
      source: { kind: 'uri' as const, uri: asset.uri },
    }))
  );
}

/** Drag & drop exists on web only. */
export async function filesFromDrop(_dataTransfer?: unknown): Promise<PickedFile[]> {
  return [];
}
