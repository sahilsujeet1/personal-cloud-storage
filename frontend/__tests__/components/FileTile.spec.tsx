/**
 * Thumbnails step aside while a file is open in the viewer: unfinished ones stop
 * loading (and load later), finished ones stay.
 */

import { fireEvent, render, screen } from '@testing-library/react-native';
import { FileTile } from '../../src/components/FileTile';

const entry = { name: 'beach.jpg', type: 'file' as const, size: 10, modifiedAt: '2026-01-01T00:00:00Z' };
const tile = (paused: boolean) => (
  <FileTile entry={entry} variant="thumbnails" width={160} thumbnailUrl="http://pc/t/beach.jpg?preview=320" paused={paused} onPress={() => {}} />
);

it("doesn't start a thumbnail while paused, and loads it afterwards", () => {
  const view = render(tile(true));
  expect(screen.queryByTestId('thumbnail-beach.jpg')).toBeNull();
  view.rerender(tile(false));
  expect(screen.getByTestId('thumbnail-beach.jpg')).toBeTruthy();
});

it('drops an unfinished thumbnail when paused, but keeps a loaded one', () => {
  const view = render(tile(false));
  view.rerender(tile(true));
  expect(screen.queryByTestId('thumbnail-beach.jpg')).toBeNull();

  view.rerender(tile(false));
  fireEvent(screen.getByTestId('thumbnail-beach.jpg'), 'load');
  view.rerender(tile(true));
  expect(screen.getByTestId('thumbnail-beach.jpg')).toBeTruthy();
});
