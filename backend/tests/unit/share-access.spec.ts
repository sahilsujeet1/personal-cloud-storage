/**
 * cleanSubPath — keeps share viewers inside the shared folder.
 */

import { cleanSubPath } from '../../src/modules/sharing/share-access';

describe('cleanSubPath', () => {
  it.each([
    [undefined, ''],
    ['', ''],
    ['Photos', 'Photos'],
    ['/Photos//2026/', 'Photos/2026'],
    ['Photos\\2026\\a.jpg', 'Photos/2026/a.jpg'],
    ['./Photos/./a.jpg', 'Photos/a.jpg'],
  ])('%j → %j', (input, expected) => {
    expect(cleanSubPath(input)).toBe(expected);
  });

  it.each(['..', '../secret', 'Photos/../../x', 'C:\\Windows', 'a\0b', 42, 'x'.repeat(5000)])('rejects %j', (input) => {
    expect(cleanSubPath(input)).toBeNull();
  });
});
