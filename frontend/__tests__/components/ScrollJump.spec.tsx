/**
 * Scroll buttons on long lists (phones): "to the top" in the top corner once
 * scrolled down, "to the bottom" in the bottom corner until the end (hidden while
 * the upload panel shows); the position survives opening another screen on top.
 * Jest runs as iOS.
 */

import * as ReactNative from 'react-native';
import { FlatList, View } from 'react-native';
import { act, render, screen, fireEvent } from '@testing-library/react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useScrollJump } from '../../src/components/ScrollJump';
import { useBottomOverlay } from '../../src/state/overlays';

const List = ({ panel = false }: { panel?: boolean }) => {
  const jump = useScrollJump();
  useBottomOverlay(panel);
  return (
    <View>
      <FlatList {...jump.listProps} data={[1, 2, 3]} renderItem={() => null} testID="list" />
      {jump.buttons}
    </View>
  );
};

const scroll = (offset: number, content = 3000, viewport = 600) =>
  fireEvent.scroll(screen.getByTestId('list'), {
    nativeEvent: { contentOffset: { y: offset, x: 0 }, contentSize: { height: content, width: 400 }, layoutMeasurement: { height: viewport, width: 400 } },
  });

const shown = () => ({ top: !!screen.queryByTestId('scroll-to-top'), bottom: !!screen.queryByTestId('scroll-to-bottom') });

afterEach(() => {
  jest.restoreAllMocks();
  (useFocusEffect as jest.Mock).mockReset();
});

it('shows nothing when the list fits on the screen', () => {
  render(<List />);
  scroll(0, 600, 600);
  expect(shown()).toEqual({ top: false, bottom: false });
});

it('offers the bottom at the top, both in between, and the top at the end', () => {
  const toEnd = jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => {});
  const toOffset = jest.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  render(<List />);

  scroll(0);
  expect(shown()).toEqual({ top: false, bottom: true });
  fireEvent.press(screen.getByTestId('scroll-to-bottom'));
  expect(toEnd).toHaveBeenCalledWith({ animated: true });

  scroll(1200);
  expect(shown()).toEqual({ top: true, bottom: true });

  scroll(2400);
  expect(shown()).toEqual({ top: true, bottom: false });
  fireEvent.press(screen.getByTestId('scroll-to-top'));
  expect(toOffset).toHaveBeenCalledWith({ offset: 0, animated: true });
});

it('hides "to the bottom" while the upload panel shows, and brings it back after', () => {
  const view = render(<List panel />);
  scroll(1200);
  expect(shown()).toEqual({ top: true, bottom: false });
  view.rerender(<List panel={false} />);
  expect(shown()).toEqual({ top: true, bottom: true });
});

it('stays out of the way on wide web pages', () => {
  const os = ReactNative.Platform.OS;
  Object.defineProperty(ReactNative.Platform, 'OS', { get: () => 'web', configurable: true });
  const window = ReactNative.Dimensions.get('window');
  const wide = { width: 1280, height: 800, scale: 1, fontScale: 1 };
  act(() => ReactNative.Dimensions.set({ window: wide, screen: wide }));
  try {
    render(<List />);
    scroll(1200);
    expect(shown()).toEqual({ top: false, bottom: false });
  } finally {
    Object.defineProperty(ReactNative.Platform, 'OS', { get: () => os, configurable: true });
    act(() => ReactNative.Dimensions.set({ window, screen: window }));
  }
});

it('returns to the same place after another screen was opened on top', () => {
  jest.useFakeTimers();
  try {
    let focus: () => (() => void) | void = () => {};
    (useFocusEffect as jest.Mock).mockImplementation((callback) => (focus = callback));
    const toOffset = jest.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
    render(<List />);

    let blur = focus() as () => void;
    scroll(1500);
    blur(); // the viewer opens on top
    scroll(0); // the list lost its position meanwhile
    act(() => {
      blur = focus() as () => void; // back from the viewer
      jest.runOnlyPendingTimers();
    });
    expect(toOffset).toHaveBeenCalledWith({ offset: 1500, animated: false });
  } finally {
    jest.useRealTimers();
  }
});
