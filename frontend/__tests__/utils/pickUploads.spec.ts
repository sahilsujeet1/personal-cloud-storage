/**
 * Phone gallery uploads send the stored originals; a Live Photo also sends its
 * motion video, named like the photo. Jest runs as iOS.
 */

import * as ImagePicker from 'expo-image-picker';
import { pickUploads } from '../../src/utils/pickUploads';

const launch = ImagePicker.launchImageLibraryAsync as jest.Mock;

beforeEach(() => {
  (ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock).mockResolvedValue({ granted: true });
});

it('asks the picker for stored originals, Live Photos included', async () => {
  launch.mockResolvedValue({ canceled: true, assets: null });
  await pickUploads('media');
  expect(launch).toHaveBeenCalledWith(
    expect.objectContaining({
      mediaTypes: ['images', 'videos', 'livePhotos'],
      preferredAssetRepresentationMode: 'current',
      shouldDownloadFromNetwork: true,
      allowsMultipleSelection: true,
    })
  );
});

it('uploads a Live Photo as the photo plus its motion video with the same name', async () => {
  launch.mockResolvedValue({
    canceled: false,
    assets: [
      {
        uri: 'file:///tmp/ImagePicker/A1.heic',
        type: 'livePhoto',
        fileName: 'IMG_1234.HEIC',
        fileSize: 3_000_000,
        pairedVideoAsset: { uri: 'file:///tmp/ImagePicker/A1.mov', type: 'pairedVideo', fileName: null, fileSize: 2_000_000 },
      },
      { uri: 'file:///tmp/ImagePicker/B2.mov', type: 'video', fileName: 'IMG_1300.MOV', fileSize: 50_000_000 },
    ],
  });

  const files = await pickUploads('media');
  expect(files.map((f) => [f.name, f.size, (f.source as any).uri])).toEqual([
    ['IMG_1234.HEIC', 3_000_000, 'file:///tmp/ImagePicker/A1.heic'],
    ['IMG_1234.mov', 2_000_000, 'file:///tmp/ImagePicker/A1.mov'],
    ['IMG_1300.MOV', 50_000_000, 'file:///tmp/ImagePicker/B2.mov'],
  ]);
});

it('names a converted copy for what it is', async () => {
  launch.mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///tmp/ImagePicker/C3.jpg', type: 'image', fileName: 'IMG_2000.HEIC', fileSize: 10 }],
  });
  const [file] = await pickUploads('media');
  expect(file.name).toBe('IMG_2000.jpg');
});

it('keeps the file type when the library gives no name', async () => {
  launch.mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///tmp/ImagePicker/D4.heic', type: 'image', fileName: null, fileSize: 10 }],
  });
  const [file] = await pickUploads('media');
  expect(file.name).toMatch(/^photo-\d+-0\.heic$/);
});

it('explains when photo access is refused', async () => {
  (ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock).mockResolvedValue({ granted: false });
  await expect(pickUploads('media')).rejects.toThrow('Allow access to your photos');
});
