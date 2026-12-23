import { describe, it, expect } from 'vitest';
import { makeLineCourse, LineMatch, poseAt, nb, sideTo, cellAt, LT, LCOLS, LMATCH_MS, STILL_MS, type LCourse } from './rline';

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
    const wrong = c.tiles.findIndex((_, i) => !c.seq.includes(i));
    const w = wrong >= 0 ? center(wrong) : { x: -5, z: 10 };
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
