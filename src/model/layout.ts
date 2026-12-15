// 화면 배치 — 파일의 부모 기준 좌표(Bounds)를 화면 절대 좌표로 바꾸고, 와이어(Joints)를 선으로 푼다.
// 그리기(SVG)와 따로 두어 테스트할 수 있게 함.
import type { BlockNode, CaseDiagram, CommentNode, Diagram, LoopNode, Node, Program, Rect, SwitchNode, Term, TunnelNode } from './types';

export type Pt = [number, number];

export interface PlacedBlock {
  node: BlockNode;
  abs: Rect;
  /** 반복 · 스위치 몇 겹 안인가 */
  depth: number;
  /** 루프의 반복 횟수 · 끝 조건 블록이면 그 역할 */
  role?: 'index' | 'stop';
}
export interface PlacedLoop {
  node: LoopNode;
  abs: Rect;
  depth: number;
}
export interface PlacedSwitch {
  node: SwitchNode;
  abs: Rect;
  depth: number;
  /** 보이는 칸(탭형은 하나, 펼친형은 모두) */
  cases: { c: CaseDiagram; abs: Rect }[];
  /** 탭형에서 지금 보이는 칸 Id */
  shown?: string;
}
export interface PlacedComment {
  node: CommentNode;
  abs: Rect;
}
export interface PlacedWire {
  id: string;
  /** 시퀀스(실행 순서) 와이어인가 */
  seq: boolean;
  /** 데이터 타입(시작 터미널) */
  type: string;
  lines: Pt[][];
  /** 찾지 못한 끝점 수 */
  unresolved: number;
}

/** 루프 · 스위치 테두리 아래 터널(안팎 데이터 와이어가 지나는 곳) */
export interface PlacedTunnel {
  node: TunnelNode;
  owner: LoopNode | SwitchNode;
  abs: Rect;
  /** 지나는 값의 꼴(와이어에서) */
  type: string;
}

export interface Layout {
  blocks: PlacedBlock[];
  tunnels: PlacedTunnel[];
  loops: PlacedLoop[];
  switches: PlacedSwitch[];
  comments: PlacedComment[];
  others: { node: Node; abs: Rect }[];
  wires: PlacedWire[];
  bbox: Rect;
}

export interface LayoutOptions {
  /** 탭형 스위치마다 보여 줄 칸 Id(없으면 파일의 Selected) */
  shownCase?: Map<SwitchNode | string, string>;
}

interface Anchor {
  abs: Rect;
  terms?: Term[];
  /** 터널: 어느 쪽이든 상자 가운데 */
  tunnel?: true;
  /** 터널이 달린 루프 · 스위치 */
  owner?: Node;
}
type Scope = Map<string, Anchor>;

/** 반복 안쪽 줄을 얼마나 내릴지 — 횟수 블록의 실행 순서 자리를 반복의 들어오는 자리에 맞춤, 반복 밖으로는 안 넘침 */
function rowShift(n: LoopNode, h: number): number {
  const tin = n.terms.find((t) => t.id === 'SequenceIn');
  const io = n.index?.terms.find((t) => t.id === 'SequenceOut');
  if (!tin || !io || !n.index) return 0;
  let dy = Math.round(tin.rect.y + tin.rect.h / 2 - (n.index.rect.y + io.rect.y + io.rect.h / 2));
  if (!dy) return 0;
  const parts = [n.index, n.stop, ...n.body.nodes].filter((x): x is NonNullable<typeof x> => !!x && 'rect' in x && x.kind !== 'seq');
  const top = Math.min(...parts.map((x) => x.rect.y)), bot = Math.max(...parts.map((x) => x.rect.y + x.rect.h));
  if (dy > 0) dy = Math.min(dy, Math.max(0, h - 4 - bot));
  else dy = Math.max(dy, -Math.max(0, top - 4));
  return dy;
}

function off(r: Rect, ox: number, oy: number): Rect {
  return { x: r.x + ox, y: r.y + oy, w: r.w, h: r.h };
}

export function termPoint(a: Anchor, term: string): Pt | undefined {
  if (a.tunnel) return [a.abs.x + a.abs.w / 2, a.abs.y + a.abs.h / 2];
  const t = a.terms?.find((x) => x.id === term);
  if (!t) return undefined;
  return [a.abs.x + t.rect.x + t.rect.w * t.hot[0], a.abs.y + t.rect.y + t.rect.h * t.hot[1]];
}

export function layoutProgram(p: Program, opt: LayoutOptions = {}): Layout {
  const L: Layout = { blocks: [], tunnels: [], loops: [], switches: [], comments: [], others: [], wires: [], bbox: { x: 0, y: 0, w: 0, h: 0 } };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (r: Rect) => {
    if (r.w <= 0 && r.h <= 0) return;
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.w);
    maxY = Math.max(maxY, r.y + r.h);
  };

  function tunnelsInto(scope: Scope, ts: TunnelNode[], sx: number, sy: number, owner: Node) {
    for (const t of ts) scope.set(t.id, { abs: off(t.rect, sx, sy), tunnel: true, owner });
  }

  function diagram(d: Diagram, ox: number, oy: number, depth: number, inherited: Scope, owner?: Node) {
    const scope: Scope = new Map(inherited);
    for (const n of d.nodes) place(n, ox, oy, depth, scope);
    wires(d, scope, owner);
  }

  function place(n: Node, ox: number, oy: number, depth: number, scope: Scope) {
    const abs = off(n.rect, ox, oy);
    if (n.kind === 'comment') {
      L.comments.push({ node: n, abs });
      grow(abs);
      return;
    }
    scope.set(n.id, { abs, terms: n.terms });
    if (n.kind === 'block') {
      L.blocks.push({ node: n, abs, depth });
      grow(abs);
    } else if (n.kind === 'loop') {
      L.loops.push({ node: n, abs, depth });
      grow(abs);
      tunnelsInto(scope, n.tunnels, abs.x, abs.y, n);
      for (const t of n.tunnels) L.tunnels.push({ node: t, owner: n, abs: off(t.rect, abs.x, abs.y), type: '' });
      const inner: Scope = new Map();
      tunnelsInto(inner, n.tunnels, abs.x, abs.y, n);
      // 안쪽 줄(횟수 블록 · 몸통 · 끝 조건)을 반복의 들어오는 자리 높이에 맞춰 그림 — 파일 위치는 그대로
      const dy = rowShift(n, abs.h);
      for (const [b, role] of [[n.index, 'index'], [n.stop, 'stop']] as const) {
        if (!b) continue;
        const babs = off(b.rect, abs.x, abs.y + dy);
        // 끝 조건 블록은 오른쪽 괄호에 붙여 그림(EV3 Lab 처럼 — 파일 위치는 그대로)
        if (role === 'stop') babs.x = abs.x + abs.w - babs.w - 9;
        L.blocks.push({ node: b, abs: babs, depth: depth + 1, role });
        // 횟수 블록의 출력(반복 횟수)은 블록 가운데에 — 와이어도 그 자리에서 나감
        inner.set(b.id, { abs: babs, terms: role === 'index' ? b.terms.map((t) => (t.param && t.dir === 'out' && t.rect.w > 0 ? { ...t, rect: { ...t.rect, x: indexSlotX(babs.w, t.rect.w) } } : t)) : b.terms });
      }
      diagram(n.body, abs.x, abs.y + dy, depth + 1, inner, n);
    } else if (n.kind === 'switch') {
      tunnelsInto(scope, n.tunnels, abs.x, abs.y, n);
      for (const t of n.tunnels) L.tunnels.push({ node: t, owner: n, abs: off(t.rect, abs.x, abs.y), type: '' });
      // 고른 칸(구조 객체 또는 Id — 고친 뒤 다시 읽어도 같은 칸이 보이게)
      const want = opt.shownCase?.get(n) ?? opt.shownCase?.get(n.id);
      const shown = n.flat ? undefined : want && n.cases.some((c) => c.id === want) ? want : n.selected ?? n.cases[0]?.id;
      const ps: PlacedSwitch = { node: n, abs, depth, cases: [], shown };
      L.switches.push(ps);
      grow(abs);
      for (const c of n.cases) {
        if (!n.flat && c.id !== shown) continue;
        const cabs = off(c.rect, abs.x, abs.y);
        ps.cases.push({ c, abs: cabs });
        const inner: Scope = new Map();
        tunnelsInto(inner, n.tunnels, abs.x, abs.y, n);
        diagram(c, cabs.x, cabs.y, depth + 1, inner, n);
      }
    } else if (n.kind === 'seq') {
      // 스위치 칸 안 실행 순서 들어옴 · 나감 점 — 선만 이어 줌
    } else {
      L.others.push({ node: n, abs });
      grow(abs);
    }
  }

  function wires(d: Diagram, scope: Scope, owner?: Node) {
    // 이 칸의 블록 · 틀 자리 — 새 데이터 와이어는 그 아래 테두리 바로 밑을 지나감
    const bodies: Rect[] = [];
    for (const n of d.nodes) {
      if (n.kind === 'comment') continue;
      const a = scope.get(n.id);
      if (a && !a.tunnel) bodies.push(a.abs);
    }
    // 이미 쓴 가로 줄(겹치면 한 줄 아래로)
    const lanes: { x0: number; x1: number; y: number }[] = [];
    const laneY = (xa: number, xb: number, ya: number, yb: number): number => {
      const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb);
      let y = Math.max(ya, yb) + 8;
      for (const r of bodies) if (r.x < x1 + 2 && r.x + r.w > x0 - 2 && r.y < Math.max(ya, yb) + 2) y = Math.max(y, r.y + r.h + 7);
      for (let tries = 0; tries < 30; tries++) {
        const hit = lanes.some((l) => l.x0 < x1 + 3 && l.x1 > x0 - 3 && Math.abs(l.y - y) < 6);
        if (!hit) break;
        y += 7;
      }
      lanes.push({ x0, x1, y });
      return y;
    };
    for (const w of d.wires) {
      const pw: PlacedWire = { id: w.id, seq: false, type: '', lines: [], unresolved: 0 };
      const all: Pt[] = [];
      let line: Pt[] | null = null;
      let cur: Pt | null = null;
      let first = true;
      let prevN = false;
      // 방금 B(i)로 가지를 냄(갈라진 실행 순서 — 사이 블록 아래로 돌아감)
      let afterB = false;
      // 앞 점 · 이번 점이 이 칸을 감싼 구조의 터널인가(안쪽 와이어는 테두리 안으로만 다님)
      let prevTun = false;
      let thisTun = false;
      const tunAt = new Set<number>();
      for (const j of w.joints) {
        let p: Pt | null = null;
        if (j.t === 'N') {
          const a = scope.get(j.node);
          const q = a && termPoint(a, j.term);
          if (!q) {
            pw.unresolved++;
            all.push(cur ?? [0, 0]);
            line = null;
            continue;
          }
          if (first) {
            const t = a?.terms?.find((x) => x.id === j.term);
            pw.type = t?.type ?? '';
            pw.seq = t?.type === 'seq' || /^Sequence/.test(j.term);
            first = false;
          } else if (!pw.type && !pw.seq) {
            // 터널에서 시작한 와이어(루프 · 스위치 안팎) — 받는 쪽 꼴로 색을 정함
            const t = a?.terms?.find((x) => x.id === j.term);
            if (t && t.type !== 'seq') pw.type = t.type;
          }
          p = q;
          thisTun = !!(owner && a?.tunnel && a.owner === owner);
        } else if (j.t === 'v' || j.t === 'h') {
          thisTun = false;
          if (!cur) continue;
          p = j.t === 'v' ? [cur[0], cur[1] + j.d] : [cur[0] + j.d, cur[1]];
        } else {
          // B(i): i 번째 점에서 가지를 새로 냄
          const s = all[j.i];
          cur = s ?? null;
          prevN = true;
          prevTun = tunAt.has(j.i);
          line = s ? [s] : null;
          if (line) pw.lines.push(line);
          afterB = true;
          continue;
        }
        if (thisTun) tunAt.add(all.length);
        all.push(p);
        if (!line) {
          line = [p];
          pw.lines.push(line);
        } else {
          // 꺾임 점 없이 바로 이어진 두 끝(새로 이은 와이어) — 데이터 와이어는 칸 아래로 내려가 옆으로 간 뒤 올라옴(블록에 가려지지 않게)
          if (j.t === 'N' && cur && prevN && !pw.seq && (prevTun || thisTun) && (cur[0] !== p[0] || cur[1] !== p[1])) {
            // 터널 ↔ 안쪽 블록 — 테두리 아래로 나가지 않고 칸 안에서 꺾음
            const ty = prevTun ? cur[1] : p[1];
            const by = prevTun ? p[1] : cur[1];
            const mid = Math.min(ty - 9, Math.max(by + 8, laneY(cur[0], p[0], by, by)));
            line.push([cur[0], mid], [p[0], mid]);
          } else if (j.t === 'N' && cur && prevN && !pw.seq && (cur[0] !== p[0] || cur[1] !== p[1])) {
            const low = laneY(cur[0], p[0], cur[1], p[1]);
            line.push([cur[0], low], [p[0], low]);
          } else if (j.t === 'N' && cur && prevN && pw.seq && afterB && cur[0] < p[0] - 16 && bodies.some((r) => r.x > cur![0] - 2 && r.x + r.w < p[0] + 2 && r.y < Math.max(cur![1], p[1]) && r.y + r.h > Math.min(cur![1], p[1]))) {
            // 갈라진 실행 순서 — 곧바로 가면 사이 블록에 가려지니 아래로 돌아 들어감(EV3 Lab 처럼)
            const low = laneY(cur[0], p[0], cur[1], p[1]);
            line.push([cur[0] + 8, cur[1]], [cur[0] + 8, low], [p[0] - 8, low], [p[0] - 8, p[1]]);
          } else if (j.t === 'N' && cur && cur[0] !== p[0] && cur[1] !== p[1] && prevN) {
            const mx = cur[0] < p[0] ? (cur[0] + p[0]) / 2 : cur[0] + 12;
            if (cur[0] < p[0]) line.push([mx, cur[1]], [mx, p[1]]);
            else line.push([mx, cur[1]], [mx, (cur[1] + p[1]) / 2], [p[0] - 12, (cur[1] + p[1]) / 2], [p[0] - 12, p[1]]);
          }
          line.push(p);
        }
        prevN = j.t === 'N';
        if (j.t === 'N') afterB = false;
        prevTun = thisTun;
        cur = p;
      }
      pw.lines = pw.lines.filter((l) => l.length > 1);
      // 파일에 꺾임 점이 있는 와이어의 가로 토막도 쓴 줄로
      if (!pw.seq)
        for (const l of pw.lines)
          for (let i = 1; i < l.length; i++)
            if (l[i][1] === l[i - 1][1] && l[i][0] !== l[i - 1][0] && !lanes.some((x) => x.y === l[i][1] && x.x0 === Math.min(l[i][0], l[i - 1][0])))
              lanes.push({ x0: Math.min(l[i][0], l[i - 1][0]), x1: Math.max(l[i][0], l[i - 1][0]), y: l[i][1] });
      L.wires.push(pw);
    }
  }

  diagram(p.root, 0, 0, 0, new Map());
  // 터널 꼴 = 지나는 와이어의 꼴
  const wt = new Map<string, string>();
  for (const w of L.wires) if (w.type && !w.seq) wt.set(w.id, w.type);
  for (const t of L.tunnels) for (const l of t.node.links) if (!t.type && l.wire && wt.has(l.wire)) t.type = wt.get(l.wire)!;
  if (minX === Infinity) L.bbox = { x: 0, y: 0, w: 400, h: 200 };
  else L.bbox = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  return L;
}

/** 반복 횟수 블록의 출력 칸 x — 블록 가운데 */
export function indexSlotX(blockW: number, slotW: number): number {
  return Math.round((blockW - slotW) / 2);
}
