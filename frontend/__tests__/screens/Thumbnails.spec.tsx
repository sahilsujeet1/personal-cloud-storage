/**
 * Thumbnails layout: the folder is listed first, then small previews (320 px) are
 * loaded for its photos; a computer with thumbnails turned off shows icons only.
 */

import { screen, fireEvent, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fileService } from '../../src/services/file.service';
import { resetPreferencesForTests } from '../../src/state/preferences';
import { renderBrowser } from '../../test-utils/browserStack';

const drive = { id: 'r1', name: 'Data', totalBytes: 1, freeBytes: 1 };
const params = { deviceId: 'd1', deviceName: 'PC', isPasswordProtected: false, initialDrive: drive, initialPath: [] };

beforeEach(() => {
  jest.restoreAllMocks();
  resetPreferencesForTests();
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
  jest.spyOn(fileService, 'list').mockResolvedValue({
    path: '',
    truncated: false,
    entries: [{ name: 'beach.jpg', type: 'file', size: 10, modifiedAt: '2026-01-01T00:00:00Z' }],
  });
  jest.spyOn(fileService, 'getStreamUrls').mockResolvedValue({ 'beach.jpg': 'http://pc/api/v1/files/stream/t/beach.jpg' });
});

async function openThumbnails() {
  renderBrowser(params);
  fireEvent.press(await screen.findByTestId('layout-thumbnails'));
  await waitFor(() => expect(fileService.getStreamUrls).toHaveBeenCalled());
}

it('lists first, then loads a small preview for each photo', async () => {
  await openThumbnails();
  const image = await screen.findByTestId('thumbnail-beach.jpg');
  expect(image.props.source.uri).toContain('preview=320');
});

it('shows icons when the computer makes no thumbnails', async () => {
  jest.spyOn(fileService, 'thumbnailsEnabled').mockReturnValue(false);
  await openThumbnails();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.queryByTestId('thumbnail-beach.jpg')).toBeNull();
  expect(screen.getByTestId('file-tile-beach.jpg')).toBeTruthy();
});
