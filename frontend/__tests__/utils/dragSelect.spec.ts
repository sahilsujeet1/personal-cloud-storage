import { dragSelection, edgeScrollSpeed, itemAt } from '../../src/utils/dragSelect';

const order = ['a', 'b', 'c', 'd', 'e', 'f'];

describe('dragSelection', () => {
  it('selects everything between the first item and the one under the finger', () => {
    expect([...dragSelection(order, new Set(), 'b', 'e', true)]).toEqual(['b', 'c', 'd', 'e']);
    expect([...dragSelection(order, new Set(), 'e', 'b', true)].sort()).toEqual(['b', 'c', 'd', 'e']); // upwards too
  });

  it('gives items back when dragging back, keeping what was selected before', () => {
    const before = new Set(['f']);
    dragSelection(order, before, 'a', 'd', true);
    expect([...dragSelection(order, before, 'a', 'b', true)].sort()).toEqual(['a', 'b', 'f']);
  });

  it('removes the range when the drag starts on a selected item', () => {
    expect([...dragSelection(order, new Set(order), 'b', 'd', false)]).toEqual(['a', 'e', 'f']);
  });
});

describe('itemAt', () => {
  const list = [
    { top: 0, height: 60, names: ['a'] },
    { top: 61, height: 60, names: ['b'] },
  ];
  it('finds the row under the finger in a list', () => {
    expect(itemAt(list, 100, 30)).toBe('a');
    expect(itemAt(list, 100, 90)).toBe('b');
    expect(itemAt(list, 100, 500)).toBeNull();
  });

  it('finds the tile under the finger in a grid row', () => {
    const grid = [{ top: 10, height: 150, names: ['a', 'b', 'c'] }];
    const geometry = { columns: 3, columnWidth: 120, left: 16 };
    expect(itemAt(grid, 20, 50, geometry)).toBe('a');
    expect(itemAt(grid, 16 + 120 * 2 + 5, 50, geometry)).toBe('c');
    expect(itemAt(grid, 999, 50, geometry)).toBe('c'); // past the last tile of a short row
  });
});

describe('edgeScrollSpeed', () => {
  it('scrolls near the edges only, faster closer to them', () => {
    expect(edgeScrollSpeed(300, 600)).toBe(0);
    expect(edgeScrollSpeed(0, 600)).toBe(-24);
    expect(edgeScrollSpeed(590, 600)).toBeGreaterThan(0);
    expect(edgeScrollSpeed(560, 600)).toBeLessThan(edgeScrollSpeed(595, 600));
  });
});
