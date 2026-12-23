import { describe, it, expect } from 'vitest';
import { makeLineCourse, LineMatch, poseAt, nb, sideTo, cellAt, LT, LCOLS, LROWS, LMATCH_MS, STILL_MS, heightAt, RISE, setGrid, inZone, zoneRect, type LCourse } from './rline';

const center = (p: number) => ({ x: (p % LCOLS) * LT + 15, z: Math.floor(p / LCOLS) * LT + 15 });
/** 차례대로 타일 가운데를 밟아 감 */
const go = (m: LineMatch, from: number, to: number) => {
  for (let k = from; k <= to; k++) {
    const q = center(m.c.seq[k]);
    m.update(100, q.x, q.z);
  }
};

describe('레스큐 라인 코스', () => {
  it('코스마다 출발 → 도착이 이웃 타일로 이어지고 규정 수(8장 넘게)를 지킴', () => {
    for (let n = 0; n < 200; n++) {
      const c = makeLineCourse();
      const tiles = new Set(c.seq);
      expect(tiles.size - 2).toBeGreaterThanOrEqual(8);
      expect(c.tiles[c.seq[0]]!.k).toBe('start');
      expect(c.tiles[c.seq[c.seq.length - 1]]!.k).toBe('goal');
      for (let k = 1; k < c.seq.length; k++) {
        const s = sideTo(c.seq[k - 1], c.seq[k]);
        expect(nb(c.seq[k - 1], s)).toBe(c.seq[k]);
        // 이어지는 두 타일 모두 그 쪽으로 선이 감
        expect(c.tiles[c.seq[k - 1]]!.ends).toContain(s);
        expect(c.tiles[c.seq[k]]!.ends).toContain(sideTo(c.seq[k], c.seq[k - 1]));
      }
      expect(c.tiles.some((t) => t?.k === 'gap')).toBe(true);
      expect(c.tiles.filter((t) => t?.k === 'cross').length).toBeGreaterThanOrEqual(2);
      expect(c.cps[0]).toBe(0);
    }
  });
  it('막다른 길은 초록 둘, 그 앞 교차로는 차례에 두 번', () => {
    let seen = 0;
    for (let n = 0; n < 100; n++) {
      const c = makeLineCourse();
      const d = c.tiles.findIndex((t) => t?.k === 'dead');
      if (d < 0) continue;
      seen++;
      expect(c.tiles[d]!.greens!.length).toBe(2);
      const k = c.seq.indexOf(d);
      expect(c.seq[k - 1]).toBe(c.seq[k + 1]);
      expect(c.tiles[c.seq[k - 1]]!.k).toBe('cross');
    }
    expect(seen).toBeGreaterThan(50);
  });
  it('체크포인트에는 방해 요소가 없음', () => {
    for (let n = 0; n < 100; n++) {
      const c = makeLineCourse();
      for (const k of c.cps.slice(1)) {
        expect(c.pts[k]).toBe(0);
        expect(['straight', 'curve', 'corner']).toContain(c.tiles[c.seq[k]]!.k);
      }
    }
  });
  it('다시 놓는 자리는 그 타일 안, 길 쪽을 봄', () => {
    const c = makeLineCourse();
    for (const k of c.cps) {
      const p = poseAt(c, k);
      expect(cellAt(p.x, p.z)).toBe(c.seq[k]);
    }
  });
});

describe('레스큐 라인 점수', () => {
  const perfect = (c: LCourse) => {
    const m = new LineMatch(c);
    go(m, 1, c.seq.length - 1);
    const g = center(c.seq[c.seq.length - 1]);
    m.update(STILL_MS + 1, g.x, g.z);
    m.update(1, g.x, g.z);
    return m;
  };
  it('한 번에 끝까지 — 방해 요소 모두 + 타일마다 5점 + 도착 보너스 60점', () => {
    const c = makeLineCourse();
    const m = perfect(c);
    expect(m.finished).toBe(true);
    expect(m.hazardPts).toBe(m.hazardMax);
    expect(m.tilePts).toBe((c.seq.length - 1) * 5);
    expect(m.exitBonus).toBe(60);
    expect(m.total).toBe(m.hazardMax + (c.seq.length - 1) * 5 + 60);
  });
  it('차례에 없는 타일에 0.4초 넘게 있으면 진행 실패, 체크포인트부터 다시 — 타일 점수가 줄고 보너스도 줄어듦', () => {
    const c = makeLineCourse();
    const m = new LineMatch(c);
    // 차례가 먼 타일(지금 · 다음 차례가 아님)
    const wrong = c.seq.slice(3).find((p) => p !== c.seq[0] && p !== c.seq[1]);
    const w = wrong !== undefined ? center(wrong) : { x: -5, z: 10 };
    m.update(300, w.x, w.z);
    expect(m.fail).toBe(null);
    m.update(300, w.x, w.z);
    expect(m.fail).not.toBe(null);
    expect(m.lackOfProgress()).toBe(0);
    expect(m.attempt).toBe(2);
    go(m, 1, c.seq.length - 1);
    const g = center(c.seq[c.seq.length - 1]);
    m.update(STILL_MS + 1, g.x, g.z);
    m.update(1, g.x, g.z);
    // 첫 구간은 두 번째 시도라 3점, 나머지는 5점
    const first = c.cps[1] ?? c.seq.length - 1;
    expect(m.tilePts).toBe(first * 3 + (c.seq.length - 1 - first) * 5);
    expect(m.exitBonus).toBe(55);
  });
  it('세 번 실패하면 다음 체크포인트로 — 건너뛴 구간은 타일 점수 없음', () => {
    let c = makeLineCourse();
    while (c.cps.length < 2) c = makeLineCourse();
    const m = new LineMatch(c);
    m.lackOfProgress();
    m.lackOfProgress();
    expect(m.lackOfProgress()).toBe(c.cps[1]);
    expect(m.skipped).toBe(1);
    expect(m.attempt).toBe(1);
  });
  it('도착 보너스는 적어도 10점', () => {
    const c = makeLineCourse();
    const m = new LineMatch(c);
    for (let i = 0; i < 20; i++) {
      m.lackOfProgress();
      m.cur = m.lastCp;
    }
    m.cur = m.goal - 1;
    go(m, m.goal, m.goal);
    const g = center(c.seq[m.goal]);
    m.update(STILL_MS + 1, g.x, g.z);
    m.update(1, g.x, g.z);
    expect(m.finished).toBe(true);
    expect(m.exitBonus).toBe(10);
  });
  it('8분이 지나면 더 세지 않음', () => {
    const c = makeLineCourse();
    const m = new LineMatch(c);
    const q = center(c.seq[0]);
    m.update(LMATCH_MS, q.x, q.z);
    expect(m.over).toBe(true);
    const n = center(c.seq[1]);
    m.update(100, n.x, n.z);
    expect(m.cur).toBe(0);
  });
});

describe('레스큐 라인 2단계', () => {
  const many = Array.from({ length: 150 }, () => makeLineCourse(2));
  const mid = (i: number): [number, number] => [(i % LCOLS) * LT + LT / 2, Math.floor(i / LCOLS) * LT + LT / 2];
  it('요소가 고루 나옴 — 경사로 · 장애물 · 시소 · 과속방지턱', () => {
    const has = (k: string) => many.filter((c) => c.tiles.some((t) => t?.k === k)).length;
    for (const k of ['ramp', 'block', 'seesaw', 'bump']) expect(has(k)).toBeGreaterThan(25);
    expect(many.every((c) => c.debris.length >= 1)).toBe(true);
  });
  it('길을 따라 높이가 끊기지 않음(타일 경계 양쪽 높이가 같음) · 오르막 바로 뒤 내리막 없음', () => {
    for (const c of many) {
      for (let k = 0; k + 1 < c.seq.length; k++) {
        const a = c.seq[k], b = c.seq[k + 1];
        const [ax, az] = mid(a), [bx, bz] = mid(b);
        const ex = (ax + bx) / 2, ez = (az + bz) / 2;
        const ha = heightAt(c, ex + (ax - ex) * 0.02, ez + (az - ez) * 0.02);
        const hb = heightAt(c, ex + (bx - ex) * 0.02, ez + (bz - ez) * 0.02);
        if (c.tiles[a]!.k === 'seesaw' || c.tiles[b]!.k === 'seesaw') continue;
        expect(Math.abs(ha - hb)).toBeLessThan(0.5);
      }
      const ramps = c.seq.map((p, k) => (c.tiles[p]!.k === 'ramp' ? k : -1)).filter((k) => k >= 0);
      if (ramps.length) {
        expect(ramps.length).toBe(2);
        expect(ramps[1] - ramps[0]).toBeGreaterThanOrEqual(2);
        expect(heightAt(c, ...mid(c.seq[ramps[0] + 1]))).toBe(RISE);
      }
    }
  });
  it('장애물은 안쪽 칸, 둘레 8칸이 모두 바닥 · 선 위 가운데', () => {
    for (const c of many) {
      c.tiles.forEach((t, i) => {
        if (t?.k !== 'block') return;
        const col = i % LCOLS, row = Math.floor(i / LCOLS);
        expect(col >= 1 && col <= LCOLS - 2 && row >= 1 && row <= LROWS - 2).toBe(true);
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          const u = c.tiles[(row + dr) * LCOLS + col + dc];
          expect(!u?.el && u?.k !== 'ramp').toBe(true);
        }
      });
      expect(c.blocks.length).toBe(c.tiles.filter((t) => t?.k === 'block').length);
    }
  });
  it('점수 — 장애물 · 시소 20, 경사로 · 과속방지턱 10, 체크포인트는 방해 요소 타일이 아님', () => {
    for (const c of many) {
      c.seq.forEach((p, k) => {
        const t = c.tiles[p]!;
        if (k === c.seq.length - 1) return;
        if (t.k === 'block' || t.k === 'seesaw') expect(c.pts[k]).toBe(20);
        if (t.k === 'ramp' || t.k === 'bump') expect(c.pts[k]).toBe(10);
      });
      for (const k of c.cps.slice(1)) expect(c.pts[k]).toBe(0);
    }
  });
  it('1단계 코스에는 2단계 요소가 없음', () => {
    const c = makeLineCourse(1);
    expect(c.tiles.some((t) => t && ['ramp', 'block', 'seesaw', 'bump'].includes(t.k))).toBe(false);
    expect(c.debris.length + c.bars.length + c.blocks.length).toBe(0);
  });
  it('심판 — 선 없는 칸은 8초까지 봐주고, 차례 아닌 타일은 선에 닿아야 실패', () => {
    const c = makeLineCourse(1);
    const empty = c.tiles.findIndex((t) => !t);
    const m = new LineMatch(c);
    const [ex, ez] = mid(empty);
    for (let t = 0; t < 7000; t += 100) expect(m.update(100, ex, ez)).toBe(null);
    for (let t = 0; t < 1200; t += 100) m.update(100, ex, ez);
    expect(m.fail).toBe('lost');
    const other = c.seq.find((p, k) => k > 2 && !c.seq.slice(0, 2).includes(p))!;
    const m2 = new LineMatch(c);
    const [ox, oz] = mid(other);
    for (let t = 0; t < 2000; t += 100) expect(m2.update(100, ox, oz, true, false)).toBe(null);
    for (let t = 0; t < 600; t += 100) m2.update(100, ox, oz, true, true);
    expect(m2.fail).toBe('wrong');
  });
});

describe('레스큐 라인 2단계 — 장애물 돌기', () => {
  it('장애물 타일을 건너뛰고 다음 타일에 닿아도 진행 실패가 아니고 장애물 점수를 받음', () => {
    let c = makeLineCourse(2);
    for (let i = 0; i < 200 && !c.seq.some((p, k) => k > 1 && c.tiles[p]!.k === 'block'); i++) c = makeLineCourse(2);
    const kb = c.seq.findIndex((p) => c.tiles[p]!.k === 'block');
    const m = new LineMatch(c);
    go(m, 1, kb - 1);
    expect(m.cur).toBe(kb - 1);
    const q = center(c.seq[kb + 1]);
    for (let t = 0; t < 1000; t += 100) m.update(100, q.x, q.z, true, true);
    expect(m.fail).toBe(null);
    expect(m.cur).toBe(kb + 1);
    expect(m.hz.has(kb)).toBe(true);
  });
});

describe('레스큐 라인 3단계 — 구조 구역', () => {
  const many = Array.from({ length: 60 }, () => makeLineCourse(3));
  const cen = (c: LCourse, p: number) => ({ x: (p % c.cols!) * LT + 15, z: Math.floor(p / c.cols!) * LT + 15 });
  it('8 × 5 경기장, 구역 4 × 3, 입구 앞 → 출구 뒤가 차례로 이어짐 · 문 쪽이 구역을 봄', () => {
    for (const c of many) {
      setGrid(c);
      const z = c.zone!;
      expect(c.cols).toBe(8);
      expect(z).toBeTruthy();
      expect(c.seq[z.kz]).toBe(z.ent.cell);
      expect(c.seq[z.kz + 1]).toBe(z.ext.cell);
      for (const d of [z.ent, z.ext]) {
        expect(c.tiles[nb(d.cell, d.side)]!.k).toBe('zone');
        expect(c.tiles[d.cell]!.ends).toContain(d.side);
      }
      expect(c.cps).toContain(z.kz + 1);
      // 나머지 차례는 이웃 타일
      for (let k = 1; k < c.seq.length; k++) if (k !== z.kz + 1) expect(nb(c.seq[k - 1], sideTo(c.seq[k - 1], c.seq[k]))).toBe(c.seq[k]);
      expect(z.victims.filter((v) => !v.dead).length).toBe(2);
      for (const v of z.victims) expect(inZone(z, v.x, v.z)).toBe(true);
      expect(z.green.x !== z.red.x || z.green.z !== z.red.z).toBe(true);
    }
  });
  it('구역 안은 자유롭고, 출구 뒤 타일에 닿으면 30점, 구하면 배율', () => {
    const c = many[0];
    setGrid(c);
    const z = c.zone!;
    const m = new LineMatch(c);
    for (let k = 1; k <= z.kz; k++) {
      const q = cen(c, c.seq[k]);
      m.update(100, q.x, q.z);
    }
    expect(m.cur).toBe(z.kz);
    const r = zoneRect(z);
    for (let t = 0; t < 20000; t += 100) m.update(100, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, true, true);
    expect(m.fail).toBe(null);
    expect(m.evacuate(true, true)).toBe('early');
    expect(m.evacuate(false, true)).toBe('wrong');
    expect(m.evacuate(false, false)).toBe('ok');
    expect(m.evacuate(false, false)).toBe('ok');
    expect(m.evacuate(true, true)).toBe('ok');
    // 다시 넣어도(진행 실패 뒤 등) 두 번 세지 않음
    expect(m.evacuate(false, false)).toBe('wrong');
    expect(m.evacuate(true, true)).toBe('wrong');
    expect(m.live).toBe(2);
    expect(m.multiplier).toBeCloseTo(1.4 ** 3);
    const q = cen(c, c.seq[z.kz + 1]);
    m.update(100, q.x, q.z);
    expect(m.cur).toBe(z.kz + 1);
    expect(m.zonePts).toBe(30);
  });
  it('구역 구간의 진행 실패는 배율을 0.05씩 줄이되 1.25 아래로는 안 감', () => {
    const c = many[1];
    setGrid(c);
    const m = new LineMatch(c);
    m.evacuate(false, false);
    m.lackOfProgress();
    expect(m.zoneLop).toBe(1);
    expect(m.multiplier).toBeCloseTo(1.35);
    for (let i = 0; i < 5; i++) m.lackOfProgress();
    expect(m.multiplier).toBeCloseTo(1.25);
  });
  it('1 · 2단계는 6 × 4 그대로', () => {
    const c = makeLineCourse(2);
    expect([c.cols, c.rows, c.zone]).toEqual([6, 4, undefined]);
  });
});
