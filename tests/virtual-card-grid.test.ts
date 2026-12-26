import { describe, expect, it } from 'vitest';
import { gridFlow } from '../client/components/VirtualCardGrid.tsx';

const range = (start: number, end: number) => Array.from({ length: end - start }, (_, offset) => start + offset);

// The browser wraps the cells one after another from the first row the window draws, so a cell's place in the flow is
// the place it lands in: a missing or an extra cell moves every card behind it.
describe('cells of a windowed grid', () => {
  it.each([
    { name: 'a window of whole rows', window: { start: 8, end: 24, columns: 8 }, kept: [], apart: [], gaps: [] },
    { name: 'a kept card right after a window that ends inside its row', window: { start: 0, end: 36, columns: 8 }, kept: [36], apart: [], gaps: [] },
    { name: 'a kept card further along that row', window: { start: 0, end: 36, columns: 8 }, kept: [39], apart: [], gaps: [36, 37, 38] },
    { name: 'a kept card in the row the window starts inside', window: { start: 34, end: 48, columns: 8 }, kept: [32], apart: [], gaps: [33] },
    { name: 'kept cards in rows the window does not draw', window: { start: 33, end: 60, columns: 8 }, kept: [3, 32, 61, 100], apart: [3, 100], gaps: [60] },
    { name: 'a single column', window: { start: 2, end: 5, columns: 1 }, kept: [0, 9], apart: [0, 9], gaps: [] },
  ])('lands every card in its own place with $name', ({ window, kept, apart, gaps }) => {
    const drawn = [...new Set([...range(window.start, window.end), ...kept])].sort((a, b) => a - b);
    const cells = gridFlow(drawn, window);
    const first = Math.floor(window.start / window.columns) * window.columns;
    const flowing = cells.filter(cell => cell.place !== 'apart').map((cell, position) => ({ ...cell, lands: first + position }));
    expect(flowing.filter(cell => cell.lands !== cell.index)).toEqual([]);
    expect(cells.filter(cell => cell.place === 'apart').map(cell => cell.index)).toEqual(apart);
    expect(cells.filter(cell => cell.place === 'gap').map(cell => cell.index)).toEqual(gaps);
    expect(cells.filter(cell => cell.place !== 'gap').map(cell => cell.index)).toEqual(drawn);
  });
});
