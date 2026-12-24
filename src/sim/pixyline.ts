// Pixy2 선 추적 모드(line_tracking) 흉내 — 레고판 펌웨어의 I2C 명령 0x5a 가 돌려주는 4 바이트를 매트에서 만듦.
// 진짜 Pixy 의 알고리즘이 아니라, 같은 꼴의 답을 내는 단순한 계산(아래를 내려다보는 카메라 그림에서 검은 선을 따라감).
// 펌웨어(공개 소스 charmedlabs/pixy2 · serial.cpp lego_getData, line.cpp line_legoLineData)의 답:
//   [0] 주 벡터 머리(goal point)의 x — 0 ~ 128(가운데 64), 선이 없으면 255
//   [1] 바코드 값 — 없으면 255(여기는 늘 255)
//   [2] 교차로 갈래 수 — 없으면 255
//   [3] 벡터 머리가 꼬리보다 아래(로봇 쪽)면 1
// 갈림길에서는 보낸 turn(도, 0 곧장 · + 왼쪽 · − 오른쪽)에 가장 가까운 갈래를 주 벡터로 고름.
import { type Arena, type Pose } from './drive';

/** 선 추적 그림 크기(펌웨어 79 × 52) */
export const PW = 79;
export const PH = 52;
/** 카메라가 보는 바닥 — 로봇 가운데(바퀴 축)에서 앞으로 NEAR ~ FAR cm, 반폭 HN(가까운 쪽) ~ HF(먼 쪽) */
export const VIEW = { near: 3, far: 11, hn: 5, hf: 8 };

const lum = (c: [number, number, number]) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
const DARK = 0.3;

/** 그림 칸 (x 0 ~ PW−1, y 0 ~ PH−1, y 0 이 먼 쪽) → 매트 자리 */
export function viewPoint(p: Pose, x: number, y: number): { x: number; z: number } {
  const t = 1 - y / (PH - 1);
  const f = VIEW.near + (VIEW.far - VIEW.near) * t;
  const half = VIEW.hn + (VIEW.hf - VIEW.hn) * t;
  const s = ((x - (PW - 1) / 2) / ((PW - 1) / 2)) * half;
  const c = Math.cos(p.h), sn = Math.sin(p.h);
  return { x: p.x + c * f - sn * s, z: p.z + sn * f + c * s };
}

/** 그 줄에서 선 하나의 폭(칸) — 1.9 cm 선 */
const lineW = (y: number) => {
  const t = 1 - y / (PH - 1);
  const half = VIEW.hn + (VIEW.hf - VIEW.hn) * t;
  return (1.9 / half) * ((PW - 1) / 2);
};

type Run = [number, number];
/** 검은 칸 그림 → 줄마다 검은 구간 */
function runsOf(dark: Uint8Array): Run[][] {
  const out: Run[][] = [];
  for (let y = 0; y < PH; y++) {
    const rs: Run[] = [];
    let a = -1;
    for (let x = 0; x <= PW; x++) {
      const d = x < PW && dark[y * PW + x];
      if (d && a < 0) a = x;
      if (!d && a >= 0) {
        rs.push([a, x - 1]);
        a = -1;
      }
    }
    out.push(rs);
  }
  return out;
}

export function darkView(a: Arena, p: Pose): Uint8Array {
  const g = new Uint8Array(PW * PH);
  for (let y = 0; y < PH; y++)
    for (let x = 0; x < PW; x++) {
      const q = viewPoint(p, x, y);
      const c = a.color(q.x, q.z);
      g[y * PW + x] = c && lum(c) < DARK ? 1 : 0;
    }
  return g;
}

export interface LineSeen {
  /** 주 벡터 꼬리 · 머리(그림 칸) */
  tail: { x: number; y: number } | null;
  head: { x: number; y: number } | null;
  /** 교차로 갈래 수(없으면 0) */
  n: number;
}

const mid = (r: Run) => (r[0] + r[1]) / 2;
const over = (r: Run, a: number, b: number) => r[1] >= a && r[0] <= b;

/** 검은 칸 그림에서 주 벡터 · 교차로 — prevX 는 지난번 꼬리 x(같은 선을 이어 잡게) */
export function traceLine(dark: Uint8Array, turn: number, prevX = (PW - 1) / 2): LineSeen {
  const R = runsOf(dark);
  // 꼬리 — 가장 가까운(아래) 줄 중 선이 있는 줄, 그 줄에서 지난번과 가까운 구간
  let y0 = -1;
  for (let y = PH - 1; y >= 8; y--) if (R[y].length) { y0 = y; break; }
  if (y0 < 0) return { tail: null, head: null, n: 0 };
  let cur = R[y0].reduce((b, r) => (Math.abs(mid(r) - prevX) < Math.abs(mid(b) - prevX) ? r : b));
  // 꼬리에서 이미 가로선 위에 있으면(로봇이 교차로 위) 선 폭만큼만
  const tail = { x: mid(cur), y: y0 };
  let y = y0;
  while (y > 0) {
    const w = lineW(y - 1);
    const next = R[y - 1].filter((r) => over(r, cur[0] - 1, cur[1] + 1));
    if (!next.length) break;
    const r = next.length === 1 ? next[0] : next.reduce((b, q) => (Math.abs(mid(q) - mid(cur)) < Math.abs(mid(b) - mid(cur)) ? q : b));
    const wide = r[1] - r[0] + 1 > Math.max(2.2 * w, (cur[1] - cur[0] + 1) + 1.6 * w);
    if (wide || next.length > 1) return branch(R, y - 1, cur, turn, tail);
    cur = r;
    y--;
  }
  return { tail, head: { x: mid(cur), y }, n: 0 };
}

/** 교차로(가로선 띠) — 갈래를 세고 turn 에 맞는 갈래 머리를 고름 */
function branch(R: Run[][], yb: number, cur: Run, turn: number, tail: { x: number; y: number }): LineSeen {
  const w = lineW(yb);
  const cx = mid(cur);
  // 띠 — 넓은 구간이 이어지는 줄들
  let top = yb, lo = Infinity, hi = -Infinity;
  for (let y = yb; y >= 0; y--) {
    const r = R[y].find((q) => over(q, cx - w, cx + w));
    if (!r || r[1] - r[0] + 1 < 1.8 * w) break;
    lo = Math.min(lo, r[0]);
    hi = Math.max(hi, r[1]);
    top = y;
  }
  if (lo === Infinity) {
    // 갈라짐(Y) — 위의 두 구간을 왼쪽 · 오른쪽 갈래로
    const rs = R[yb].filter((q) => over(q, cur[0] - 1, cur[1] + 1));
    lo = rs[0][0];
    hi = rs[rs.length - 1][1];
  }
  const midY = (top + yb) / 2;
  const left = cx - lo > 2.2 * w;
  const right = hi - cx > 2.2 * w;
  // 띠 위로 이어지는 선(곧장 갈래) — 띠 위 몇 줄 안에 가운데 가까이 검정
  let upHead: { x: number; y: number } | null = null;
  for (let y = top - 1; y >= Math.max(0, top - 4); y--) {
    // 가운데에 가장 가까운 구간(비스듬히 들어오면 띠의 짧은 가지도 같은 줄에 걸림)
    const r = R[y]
      .filter((q) => over(q, cx - 1.5 * w, cx + 1.5 * w) && q[1] - q[0] + 1 < 2.2 * lineW(y))
      .sort((p1, p2) => Math.abs(mid(p1) - cx) - Math.abs(mid(p2) - cx))[0];
    if (r) {
      // 위로 끝까지 따라감
      let c = r, yy = y;
      while (yy > 0) {
        const nx = R[yy - 1].find((q) => over(q, c[0] - 1, c[1] + 1));
        if (!nx) break;
        c = nx;
        yy--;
      }
      // 곧장 갈래는 위로 뻗어야 함 — 옆으로 많이 휘면(기울어 들어와 띠의 짧은 가지를 탄 것) 곧장 갈래가 아님
      // 짧은 조각(비스듬히 본 ㄱ자 모서리가 띠 위로 조금 튀어나온 것)은 곧장 갈래가 아님 — 1 cm(6 줄) 넘게 뻗거나 그림 맨 위까지
      const long = y - yy + 1 >= 6 || yy === 0;
      if (long && Math.abs(mid(c) - mid(r)) <= 0.8 * (y - yy) + w) upHead = { x: mid(c), y: yy };
      break;
    }
  }
  // 띠가 그림 맨 위에 붙어 그 너머가 아직 안 보이면 — 갈래를 모르니 곧장(가까이 오면 다시 봄)
  if (!upHead && top <= 3) return { tail, head: { x: cx, y: top }, n: 0 };
  const arms: { a: number; head: { x: number; y: number } }[] = [];
  if (upHead) arms.push({ a: 0, head: upHead });
  if (left) arms.push({ a: 90, head: { x: lo, y: midY } });
  if (right) arms.push({ a: -90, head: { x: hi, y: midY } });
  const n = 1 + arms.length;
  if (!arms.length) return { tail, head: { x: cx, y: top }, n: 0 };
  const pick = arms.reduce((b, q) => (Math.abs(q.a - turn) < Math.abs(b.a - turn) ? q : b));
  // 갈래 둘(들어온 선 + 하나)은 교차로가 아니라 꺾인 선
  return { tail, head: pick.head, n: n >= 3 ? n : 0 };
}

/** 0x5a 의 답 4 바이트 */
export function legoLine(s: LineSeen): number[] {
  if (!s.head || !s.tail) return [255, 255, s.n || 255, 0];
  const x = Math.round((s.head.x * 128) / (PW - 1));
  return [Math.max(0, Math.min(128, x)), 255, s.n || 255, s.head.y > s.tail.y ? 1 : 0];
}

/** 0x5e — 그림의 (x, y)(0 ~ 255) 자리 색 r · g · b */
export function legoRGB(a: Arena, p: Pose, x: number, y: number): number[] {
  const q = viewPoint(p, (x / 255) * (PW - 1), (y / 255) * (PH - 1));
  const c = a.color(q.x, q.z);
  return c ? [c[0], c[1], c[2]] : [0, 0, 0];
}
