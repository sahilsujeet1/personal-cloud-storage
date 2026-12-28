/**
 * Windows-style selection with the keyboard (web): Shift+click selects from the last
 * clicked item, Ctrl+Shift adds that range, Ctrl/Cmd+click toggles one item.
 */

import { screen, fireEvent } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fileService } from '../../src/services/file.service';
import { resetPreferencesForTests } from '../../src/state/preferences';
import { setModifierKeysForTests } from '../../src/utils/modifierKeys';
import { renderBrowser } from '../../test-utils/browserStack';

const names = ['a.txt', 'b.txt', 'c.txt', 'd.txt', 'e.txt', 'f.txt'];
const drive = { id: 'r1', name: 'Data', totalBytes: 1, freeBytes: 1 };

beforeEach(() => {
  jest.restoreAllMocks();
  resetPreferencesForTests();
  setModifierKeysForTests({});
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
  jest.spyOn(fileService, 'list').mockResolvedValue({
    path: '',
    truncated: false,
    entries: names.map((name) => ({ name, type: 'file' as const, size: 1, modifiedAt: '2026-01-01T00:00:00Z' })),
  });
});
afterAll(() => setModifierKeysForTests({}));

const press = (name: string, keys: { shift?: boolean; ctrl?: boolean } = {}) => {
  setModifierKeysForTests(keys);
  fireEvent.press(screen.getByTestId(`file-button-${name}`));
  setModifierKeysForTests({});
};
const count = () => screen.getByTestId('selection-count').props.children;

it('selects from the last clicked file to the Shift+clicked one', async () => {
  const view = renderBrowser({ deviceId: 'd1', deviceName: 'PC', isPasswordProtected: false, initialDrive: drive, initialPath: [] });
  await screen.findByTestId('file-button-a.txt');
  press('b.txt'); // opens it (and remembers it)
  expect(view.navigation.navigate).toHaveBeenCalledWith('FileViewer', expect.anything());
  press('e.txt', { shift: true });
  expect(String(count())).toMatch(/^4/);
  press('c.txt', { ctrl: true }); // toggles one off
  expect(String(count())).toMatch(/^3/);
  press('f.txt', { shift: true, ctrl: true }); // adds c..f to what is selected
  expect(String(count())).toMatch(/^5/);
});
