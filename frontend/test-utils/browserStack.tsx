/**
 * Renders FileBrowserScreen inside a minimal stand-in for the stack navigator:
 * `push('FileBrowser', params)` shows a new browser screen (a fresh mount, like
 * a real stack), `pop(n)` / `goBack()` return to an earlier one. Other screens
 * only record the call (`navigate`).
 */

import React from 'react';
import { render } from '@testing-library/react-native';
import FileBrowserScreen from '../src/screens/FileBrowserScreen';

type Params = Record<string, any>;

// A stable root: the test renderer keeps a handle on the top component, so the
// keyed screen that changes on push/pop must sit below it
const StackHost = ({ children }: { children: React.ReactNode }) => <>{children}</>;

export function renderBrowser(params: Params, navigationOverrides: Record<string, any> = {}) {
  const stack: { key: string; params: Params }[] = [];
  let next = 0;
  let result: ReturnType<typeof render>;

  const element = () => {
    const top = stack[stack.length - 1];
    return (
      <StackHost>
        <FileBrowserScreen key={top.key} navigation={navigation} route={{ key: top.key, name: 'FileBrowser', params: top.params }} />
      </StackHost>
    );
  };
  // Like a navigator, show the new screen after the event that caused it
  const show = () => setTimeout(() => result.rerender(element()), 0);

  const navigation: Record<string, any> = {
    setOptions: jest.fn(),
    navigate: jest.fn(),
    addListener: jest.fn(() => () => {}),
    push: jest.fn((name: string, pushed: Params) => {
      if (name !== 'FileBrowser') return navigation.navigate(name, pushed);
      stack.push({ key: `browser-${next++}`, params: pushed });
      show();
    }),
    pop: jest.fn((count = 1) => {
      stack.splice(stack.length - count, count);
      show();
    }),
    goBack: jest.fn(() => navigation.pop(1)),
    getState: () => ({
      index: stack.length - 1,
      routes: stack.map((entry) => ({ key: entry.key, name: 'FileBrowser', params: entry.params })),
    }),
    ...navigationOverrides,
  };

  stack.push({ key: `browser-${next++}`, params });
  result = render(element());
  return {
    ...result,
    navigation,
    /** Params of the screen on top of the stack. */
    top: () => stack[stack.length - 1].params,
    depth: () => stack.length,
  };
}
