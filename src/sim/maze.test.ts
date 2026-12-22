import { describe, it, expect } from 'vitest';
import { makeMaze, mazeWalls, mazeStart, mazeRough, timeBonus, MazeMatch, COLS, ROWS, CELL, EXIT_X, EXIT_W, MAZE_MS, type Maze } from './maze';
import { ray, type Arena } from './drive';

/** 칸 (c, r) 에서 갈 수 있는 이웃 */
const next = (m: Maze, c: number, r: number): [number, number][] => {
  const out: [number, number][] = [];
  if (c < COLS - 1 && !m.e[r][c]) out.push([c + 1, r]);
  if (c > 0 && !m.e[r][c - 1]) out.push([c - 1, r]);
  if (r < ROWS - 1 && !m.s[r][c]) out.push([c, r + 1]);
  if (r > 0 && !m.s[r - 1][c]) out.push([c, r - 1]);
  return out;
};

describe('메이즈 경기장', () => {
  it('미로마다 모든 칸이 이어지고 길은 하나뿐 · 출구는 오른쪽 바깥 벽', () => {
    for (let k = 0; k < 50; k++) {
      const m = makeMaze();
      const seen = new Set(['0,' + (ROWS - 1)]);
      const q: [number, number][] = [[0, ROWS - 1]];
      let edges = 0;
      while (q.length) {
        const [c, r] = q.pop()!;
        for (const [x, y] of next(m, c, r)) {
          edges++;
          if (!seen.has(x + ',' + y)) {
            seen.add(x + ',' + y);
            q.push([x, y]);
          }
        }
      }
      expect(seen.size).toBe(COLS * ROWS);
      expect(edges / 2).toBe(COLS * ROWS - 1);
      expect(m.e[m.exitRow][COLS - 1]).toBe(false);
      expect(m.e.filter((row) => !row[COLS - 1]).length).toBe(1);
      expect(m.black).not.toEqual(m.red);
    }
  });
  it('길 폭 24 cm — 칸 가운데에서 양옆 벽까지 12 cm', () => {
    const m = makeMaze();
    const a: Arena = { w: 175, d: 100, walls: false, boxes: mazeWalls(m), color: () => null };
    const s = mazeStart(m);
    // 출발 칸 왼쪽 · 아래는 바깥 벽
    expect(ray(a, s.x, s.z, Math.PI)).toBeCloseTo(CELL / 2 - 0.5, 5);
    expect(ray(a, s.x, s.z, Math.PI / 2)).toBeCloseTo(CELL / 2 - 0.5, 5);
  });
  it('요철은 미션 · 출발 칸 밖', () => {
    const m = makeMaze();
    for (const r of mazeRough(m, 6, true)) {
      const c = Math.floor((r.x0 + r.x1) / 2 / CELL), w = Math.floor((r.z0 + r.z1) / 2 / CELL);
      expect([c, w]).not.toEqual(m.black);
      expect([c, w]).not.toEqual(m.red);
    }
  });
  it('점수 — 미션은 그 칸에서 화면 글(빨강은 빨간 불도), 탈출은 선을 다 넘고 멈춤', () => {
    const m = makeMaze();
    const g = new MazeMatch(m);
    const at = (c: number, r: number) => [c * CELL + 12.5, r * CELL + 12.5] as const;
    const [bx, bz] = at(...m.black);
    g.update(100, bx, bz, 8, 'X', 'green');
    expect(g.black).toBe(false);
    g.update(100, bx, bz, 8, 'D', 'green');
    expect(g.black).toBe(true);
    const [rx, rz] = at(...m.red);
    g.update(100, rx, rz, 8, 'F', 'green');
    expect(g.red).toBe(false);
    g.update(100, rx, rz, 8, 'F', 'red');
    expect(g.red).toBe(true);
    const ez = m.exitRow * CELL + 12.5;
    g.update(100, EXIT_X + EXIT_W + 5, ez, 8, '', 'green');
    for (let i = 0; i < 10; i++) g.update(100, EXIT_X + EXIT_W + 10, ez, 8, '', 'green');
    expect(g.escaped).toBe(true);
    expect(g.total).toBe(70 + 10 + 10 + 50 + 30);
    expect(timeBonus(150_000)).toBe(6);
    expect(timeBonus(151_000)).toBe(0);
    const late = new MazeMatch(m);
    late.update(MAZE_MS, 10, 10, 8, '', 'green');
    expect(late.over).toBe(true);
  });
});
