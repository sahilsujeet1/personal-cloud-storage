/**
 * Choosing files to upload on Android/iOS: any files (document picker) or
 * photos and videos from the gallery (image picker). Folders can't be picked
 * on phones. Photos and videos are uploaded as stored (HEIC/HEVC originals),
 * Live Photos with their motion video.
 */

import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { PickedFile } from '../state/uploads';
import { isTV } from '../tv';

export type PickKind = 'files' | 'folder' | 'media';

export const canPickFolders = false;
export const isIOSBrowser = false;

async function sizeOf(uri: string, known?: number | null): Promise<number> {
  if (typeof known === 'number' && known >= 0) return known;
  try {
    const info = await FileSystem.getInfoAsync(uri, { size: true } as any);
    if (info.exists && typeof (info as any).size === 'number') return (info as any).size;
  } catch {
    // content:// addresses: the picker reports the size (asked above)
  }
  return 0;
}

const extensionOf = (name: string) => (/\.[^./]+$/.exec(name)?.[0] ?? '');
const baseOf = (name: string) => name.slice(0, name.length - extensionOf(name).length);

/**
 * The files for one picked photo or video: the original file and, for an iPhone
 * Live Photo, its motion video named like the photo (IMG_1234.HEIC + IMG_1234.MOV,
 * as the iPhone stores them, so the two can be paired again).
 */
async function mediaFiles(asset: ImagePicker.ImagePickerAsset, index: number): Promise<PickedFile[]> {
  const isVideo = asset.type === 'video';
  const fromUri = extensionOf(asset.uri.split('/').pop() || '');
  const fallback = `${isVideo ? 'video' : 'photo'}-${Date.now()}-${index}${fromUri || (isVideo ? '.mov' : '.heic')}`;
  // The library's name, with the extension of the file actually handed over (a converted copy is named for what it is)
  const stored = asset.fileName;
  const name = !stored
    ? fallback
    : fromUri && fromUri.toLowerCase() !== extensionOf(stored).toLowerCase()
      ? `${baseOf(stored)}${fromUri}`
      : stored;
  const files: PickedFile[] = [{ name, size: await sizeOf(asset.uri, asset.fileSize), source: { kind: 'uri', uri: asset.uri } }];

  const video = asset.pairedVideoAsset;
  if (video?.uri) {
    const videoExt = extensionOf(video.fileName || video.uri.split('/').pop() || '') || '.mov';
    files.push({
      name: `${baseOf(name)}${videoExt}`,
      size: await sizeOf(video.uri, video.fileSize),
      source: { kind: 'uri', uri: video.uri },
    });
  }
  return files;
}

/** Resolves with nothing if the user cancels or denies access. */
export async function pickUploads(kind: PickKind, _onPreparing?: () => void): Promise<PickedFile[]> {
  if (kind === 'media') {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) throw new Error('Allow access to your photos to upload them');
    const result = await ImagePicker.launchImageLibraryAsync({
      // Live Photos come back as the unaltered photo plus its motion video (iOS)
      mediaTypes: ['images', 'videos', 'livePhotos'],
      allowsMultipleSelection: true,
      quality: 1, // the original, not a recompressed copy
      exif: false,
      // iOS: the file as stored (HEIC/HEVC), not a JPEG/H.264 copy made for compatibility
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
      // iOS: fetch originals kept in iCloud ("Optimise iPhone Storage") instead of failing
      shouldDownloadFromNetwork: true,
    });
    if (result.canceled) return [];
    return (await Promise.all(result.assets.map(mediaFiles))).flat();
  }

  let result: DocumentPicker.DocumentPickerResult;
  try {
    result = await DocumentPicker.getDocumentAsync({
      multiple: true,
      // Android: read the chosen file where it is (a content:// address). Copying it into the
      // app's cache first took ~40 s for a 1 GB file (black screen) and needed the space twice.
      // iOS keeps the copy: it is an instant clone there and the original needs special access.
      copyToCacheDirectory: Platform.OS !== 'android',
    });
  } catch (error) {
    // Many TVs have no app for choosing files
    if (isTV) throw new Error('This TV has no app for choosing files. Upload from the PCS app on your phone or computer instead.');
    throw error;
  }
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
