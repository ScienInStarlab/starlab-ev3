import { describe, expect, it } from 'vitest';
import { makeRMaze, rmazeWalls, RMazeMatch, RT, RCOLS, RROWS, wallAt, type RMaze } from './rmaze';

const L = (ko: string) => ko;
/** 빈 미로(벽 없음) — 출발은 왼쪽 아래 */
function open(): RMaze {
  const m = makeRMaze();
  m.e = m.e.map((r) => r.map(() => false));
  m.s = m.s.map((r) => r.map(() => false));
  m.tiles = m.tiles.map((r) => r.map(() => '' as const));
  m.tiles[m.start.r][m.start.c] = 'start';
  m.bumps = [];
  m.victims = [];
  return m;
}
const mid = (c: number, r: number) => [c * RT + RT / 2, r * RT + RT / 2];
/** dt 16 ms 로 ms 동안 한자리에 */
function stay(g: RMazeMatch, x: number, z: number, ms: number, led = '', h = 0) {
  for (let t = 0; t < ms; t += 16) g.update(16, x, z, h, 8, led, L);
}
function go(g: RMazeMatch, a: number[], b: number[], ms = 1000) {
  for (let t = 0; t <= ms; t += 16) {
    const k = t / ms;
    g.update(16, a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, 0, 8, '', L);
  }
}

describe('레스큐 메이즈 경기장', () => {
  it('미로는 모든 타일이 이어지고(검정 빼고) 피해자 · 색 타일이 있음', () => {
    for (let n = 0; n < 30; n++) {
      const m = makeRMaze();
      const seen = new Set<string>();
      const st = [[m.start.c, m.start.r]];
      while (st.length) {
        const [c, r] = st.pop()!;
        const k = c + ',' + r;
        if (seen.has(k)) continue;
        seen.add(k);
        if (m.tiles[r][c] === 'black') continue;
        for (const [d, dc, dr] of [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]] as const) if (!wallAt(m, c, r, d)) st.push([c + dc, r + dr]);
      }
      expect(seen.size).toBe(RCOLS * RROWS);
      expect(m.victims.length).toBeGreaterThanOrEqual(5);
      expect(m.tiles.flat().filter((t) => t === 'blue').length).toBe(1);
      expect(rmazeWalls(m).length).toBeGreaterThan(RCOLS + RROWS);
    }
  });

  it('파랑 타일 — 5초 멈추면 30점, 안 멈추고 나가면 진행 실패', () => {
    const m = open();
    m.tiles[4][1] = 'blue';
    let g = new RMazeMatch(m);
    go(g, mid(0, 4), mid(1, 4));
    stay(g, ...(mid(1, 4) as [number, number]), 5200);
    go(g, mid(1, 4), mid(2, 4));
    expect(g.fail).toBe('');
    expect(g.blueScore).toBe(30);
    g = new RMazeMatch(m);
    go(g, mid(0, 4), mid(1, 4));
    go(g, mid(1, 4), mid(2, 4));
    expect(g.fail).toBe('blue');
  });

  it('피해자 앞에서 0.5초씩 5초 깜빡이면 찾음, 키트 2개면 다친 피해자 30점', () => {
    const m = open();
    m.victims = [{ c: 1, r: 4, side: 'N', x: 45, z: 120.5, nx: 0, nz: 1, kind: 'smiley', state: 2, rings: [], floating: false, rot: 0 }];
    const g = new RMazeMatch(m);
    go(g, mid(0, 4), mid(1, 4));
    const [x, z] = mid(1, 4);
    stay(g, x, z, 300);
    for (let i = 0; i < 5; i++) {
      stay(g, x, z, 500, 'red');
      stay(g, x, z, 500, '');
    }
    stay(g, x, z, 1000);
    expect(g.found.size).toBe(1);
    expect(g.misids).toBe(0);
    g.dropKit({ x: 45, z: 128 });
    g.dropKit({ x: 46, z: 128 });
    go(g, mid(1, 4), mid(2, 4));
    expect(g.kitScore).toBe(30);
    expect(g.victimScore).toBe(5);
  });

  it('깜빡임이 끝나자마자 떠나도 찾음(끝난 뒤 움직임은 세지 않음)', () => {
    const m = open();
    m.victims = [{ c: 1, r: 4, side: 'N', x: 45, z: 120.5, nx: 0, nz: 1, kind: 'cog', state: 0, rings: [0, 0, 0, 0, 0], floating: true, rot: 0 }];
    const g = new RMazeMatch(m);
    go(g, mid(0, 4), mid(1, 4));
    const [x, z] = mid(1, 4);
    stay(g, x, z, 300);
    for (let i = 0; i < 5; i++) {
      stay(g, x, z, 500, 'red');
      stay(g, x, z, 500, '');
    }
    go(g, mid(1, 4), mid(2, 4), 800);
    expect(g.misids).toBe(0);
    expect(g.found.size).toBe(1);
    expect(g.victimScore).toBe(30);
  });

  it('피해자가 없는 곳에서 깜빡이면 −5', () => {
    const g = new RMazeMatch(open());
    const [x, z] = mid(0, 4);
    for (let i = 0; i < 5; i++) {
      stay(g, x, z, 500, 'red');
      stay(g, x, z, 500, '');
    }
    stay(g, x, z, 1000);
    expect(g.misids).toBe(1);
  });

  it('한 바퀴 돌고 출발 타일에서 불을 켠 채 5초 — 탈출 보너스, 검정 타일은 진행 실패', () => {
    const m = open();
    m.tiles[3][0] = 'black';
    let g = new RMazeMatch(m);
    go(g, mid(0, 4), mid(1, 4));
    go(g, mid(1, 4), mid(0, 4));
    stay(g, ...(mid(0, 4) as [number, number]), 5200, 'red');
    expect(g.exited).toBe(true);
    expect(g.over).toBe(true);
    g = new RMazeMatch(m);
    go(g, mid(0, 4), mid(0, 3));
    expect(g.fail).toBe('black');
    expect(g.restart()).toEqual({ x: mid(0, 4)[0], z: mid(0, 4)[1] });
  });
});
