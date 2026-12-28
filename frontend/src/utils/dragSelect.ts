/**
 * Drag to select (like Google Photos / Apple Photos): press and hold an item, then
 * drag over others. Everything between the first item and the one under the finger
 * (in the order shown) is selected; dragging back gives items up again. Starting on
 * an item that was already selected removes the range instead.
 */

/** One rendered row of a list: a single item (list) or a row of tiles (grid). */
export interface DragCell {
  top: number; // in the list's content (scrolling) coordinates
  height: number;
  names: string[];
}

export interface GridGeometry {
  columns: number;
  columnWidth: number;
  left: number; // where the first column starts
}

/** The item at a point in content coordinates, if any. */
export function itemAt(cells: Iterable<DragCell>, x: number, y: number, grid?: GridGeometry): string | null {
  for (const cell of cells) {
    if (y < cell.top || y >= cell.top + cell.height || cell.names.length === 0) continue;
    if (!grid || cell.names.length === 1 && grid.columns <= 1) return cell.names[0];
    const column = Math.floor((x - grid.left) / grid.columnWidth);
    return cell.names[Math.max(0, Math.min(column, cell.names.length - 1))];
  }
  return null;
}

/**
 * The selection while dragging from `anchor` to `current`.
 * @param order every item in the order shown
 * @param base the selection when the drag started
 * @param adding true: select the range; false (started on a selected item): deselect it
 */
export function dragSelection(order: string[], base: ReadonlySet<string>, anchor: string, current: string, adding: boolean): Set<string> {
  const a = order.indexOf(anchor);
  const b = order.indexOf(current);
  const next = new Set(base);
  if (a < 0 || b < 0) return next;
  for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
    if (adding) next.add(order[i]);
    else next.delete(order[i]);
  }
  return next;
}

/** How fast to scroll (px per tick) when the finger is near the top or bottom edge; 0 elsewhere. */
export function edgeScrollSpeed(y: number, viewport: number, edge = 48, maxSpeed = 24): number {
  if (viewport <= 0) return 0;
  if (y < edge) return -Math.ceil(maxSpeed * Math.min(1, (edge - y) / edge));
  if (y > viewport - edge) return Math.ceil(maxSpeed * Math.min(1, (y - (viewport - edge)) / edge));
  return 0;
}
