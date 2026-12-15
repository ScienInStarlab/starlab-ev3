// 다이어그램 분석 — 와이어 → 값 자리(slot), 시퀀스 와이어 → 실행 순서.
// 와이어 Id 와 블록 Id 는 다이어그램마다 따로라(루프 몸통 · 스위치 칸) 다이어그램 객체별로 본다.
import type { BlockNode, Diagram, LoopNode, Node, SwitchNode, Term, TunnelNode } from '../model/types';
import { L } from '../i18n';

/** 값 꼴(EV3 Lab) — F 숫자 · B 논리 · S 글 · AF 숫자 배열 · AB 논리 배열 */
export type VT = 'F' | 'B' | 'S' | 'AF' | 'AB';

export function vtOf(dataType: string | undefined): VT {
  const t = (dataType || '').toLowerCase();
  if (t.includes('[]')) return t.startsWith('boolean') ? 'AB' : 'AF';
  if (t === 'boolean') return 'B';
  if (t === 'string') return 'S';
  return 'F';
}

export interface Slot {
  id: number;
  vt: VT;
  /** 값을 쓰는 끝점이 있는지 */
  fed: boolean;
}

/** 시퀀스 흐름의 한 칸 */
export type Step =
  | { k: 'block'; node: BlockNode }
  | { k: 'loop'; node: LoopNode }
  | { k: 'switch'; node: SwitchNode; selector: BlockNode }
  /** 시퀀스가 갈라짐 — 다른 줄은 따로 스레드 */
  | { k: 'fork'; chains: Step[][] };

interface End {
  node: string;
  term: string;
}

/** 다이어그램 안에서 Id → 노드(루프 몸통이면 반복 횟수 · 끝 조건 블록 포함) */
function nodeMap(d: Diagram, extra: BlockNode[] = []): Map<string, Node | TunnelNode> {
  const m = new Map<string, Node | TunnelNode>();
  for (const n of d.nodes) if ('id' in n && n.id) m.set(n.id, n);
  for (const b of extra) m.set(b.id, b);
  return m;
}

export class Graph {
  private parent = new Map<string, string>();
  private slotOf = new Map<string, Slot>();
  private nextSlot = 1;
  /** 다이어그램 → 와이어 Id → 끝점 */
  private wires = new Map<Diagram, Map<string, End[]>>();
  /** 다이어그램 → 노드 표 */
  private nodes = new Map<Diagram, Map<string, Node | TunnelNode>>();
  /** 다이어그램 Id → 다이어그램 */
  private diagById = new Map<string, Diagram>();
  /** 블록 · 구조 → 그것이 들어 있는 다이어그램 */
  readonly home = new Map<object, Diagram>();
  readonly warnings: { node?: string; text: string }[] = [];
  /** 루프 끝 조건 블록 — 몸통 시퀀스의 끝(실행 순서에 넣지 않음) */
  private stops = new Set<object>();

  constructor(readonly root: Diagram) {
    this.scan(root, []);
    // 터널 = 안팎 와이어를 한 자리로
    this.joinTunnels(root);
    this.typeSlots(root);
  }

  /** 다이어그램마다 고유 번호 — 파일 안에 같은 Id 의 칸이 둘 있을 수 있음(EV3 Lab 복사 붙여넣기) */
  private dno = new Map<Diagram, number>();
  private key(d: Diagram, w: string): string {
    let k = this.dno.get(d);
    if (k === undefined) this.dno.set(d, (k = this.dno.size));
    return k + '\u0001' + w;
  }
  private find(k: string): string {
    let p = this.parent.get(k) ?? k;
    if (p !== k) {
      p = this.find(p);
      this.parent.set(k, p);
    }
    return p;
  }
  private union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }

  private scan(d: Diagram, extra: BlockNode[]): void {
    this.diagById.set(d.id, d);
    this.nodes.set(d, nodeMap(d, extra));
    const wm = new Map<string, End[]>();
    for (const w of d.wires) {
      const ends: End[] = [];
      for (const j of w.joints) if (j.t === 'N') ends.push({ node: j.node, term: j.term });
      wm.set(w.id, ends);
    }
    this.wires.set(d, wm);
    for (const b of extra) this.home.set(b, d);
    for (const n of d.nodes) {
      this.home.set(n, d);
      if (n.kind === 'loop') {
        const ex: BlockNode[] = [];
        if (n.index) ex.push(n.index);
        if (n.stop) {
          ex.push(n.stop);
          this.stops.add(n.stop);
        }
        this.scan(n.body, ex);
      } else if (n.kind === 'switch') for (const c of n.cases) this.scan(c, []);
    }
  }

  private joinTunnels(d: Diagram): void {
    for (const n of d.nodes) {
      if (n.kind !== 'loop' && n.kind !== 'switch') continue;
      for (const t of n.tunnels) {
        const keys: string[] = [];
        for (const l of t.links) {
          // side = 구조 Id(바깥 다이어그램) 또는 안쪽 다이어그램 Id
          const dd = l.side === n.id ? d : n.kind === 'loop' ? (n.body.id === l.side ? n.body : this.diagById.get(l.side)) : n.cases.find((c) => c.id === l.side);
          if (dd && l.wire) keys.push(this.key(dd, l.wire));
        }
        for (let i = 1; i < keys.length; i++) this.union(keys[0], keys[i]);
      }
      if (n.kind === 'loop') this.joinTunnels(n.body);
      else for (const c of n.cases) this.joinTunnels(c);
    }
  }

  /** 끝점의 터미널 */
  termOf(d: Diagram, e: End): Term | undefined {
    const n = this.nodes.get(d)?.get(e.node);
    if (!n || n.kind === 'tunnel' || n.kind === 'comment') return undefined;
    return n.terms.find((t) => t.id === e.term);
  }

  private typeSlots(d: Diagram): void {
    // 값을 내는 끝점(출력 터미널)의 DataType 으로 자리 꼴을 정함
    for (const [dd, wm] of this.wires) {
      for (const [wid, ends] of wm) {
        const k = this.find(this.key(dd, wid));
        for (const e of ends) {
          const t = this.termOf(dd, e);
          if (!t || t.type === 'seq') continue;
          let s = this.slotOf.get(k);
          if (!s) {
            s = { id: this.nextSlot++, vt: vtOf(t.type), fed: false };
            this.slotOf.set(k, s);
          }
          if (t.dir === 'out') {
            s.vt = vtOf(t.type);
            s.fed = true;
          }
        }
      }
    }
    void d;
  }

  /** 블록 터미널에 이어진 값 자리(데이터 와이어가 없으면 undefined) */
  slot(node: BlockNode | LoopNode | SwitchNode, t: Term): Slot | undefined {
    if (!t.wire || t.type === 'seq') return undefined;
    const d = this.home.get(node);
    if (!d) return undefined;
    return this.slotOf.get(this.find(this.key(d, t.wire)));
  }

  /** 시퀀스 출력에 이어진 다음 노드들 */
  private nextOf(d: Diagram, nodeId: string, termId: string): (Node | TunnelNode)[] {
    const n = this.nodes.get(d)?.get(nodeId);
    if (!n || n.kind === 'tunnel' || n.kind === 'comment') return [];
    const t = n.terms.find((x) => x.id === termId);
    if (!t?.wire) return [];
    const ends = this.wires.get(d)?.get(t.wire) ?? [];
    const out: (Node | TunnelNode)[] = [];
    for (const e of ends) {
      if (e.node === nodeId && e.term === termId) continue;
      const m = this.nodes.get(d)?.get(e.node);
      if (m) out.push(m);
    }
    return out;
  }

  /**
   * 다이어그램의 실행 순서. 시작점(노드 Id + 시퀀스 출력 터미널)부터 시퀀스 와이어를 따라감.
   * 루프 몸통은 반복 횟수 블록의 SequenceOut, 스위치 칸은 SequenceNode 'Output' 이 시작점.
   */
  chain(d: Diagram, fromNode: string, fromTerm: string): Step[] {
    const steps: Step[] = [];
    const seen = new Set<string>();
    let cur = this.nextOf(d, fromNode, fromTerm);
    for (;;) {
      if (cur.length === 0) break;
      if (cur.length > 1) {
        const chains = cur.filter((n) => this.isRunnable(n)).map((n) => this.chainFrom(d, n as Node, seen));
        if (chains.length > 1) steps.push({ k: 'fork', chains });
        else if (chains.length === 1) steps.push(...chains[0]);
        break;
      }
      const n = cur[0];
      if (!this.isRunnable(n) || seen.has((n as Node).id)) break;
      const [st, next] = this.stepOf(d, n as Node, seen);
      if (!st) break;
      steps.push(st);
      cur = next;
    }
    return steps;
  }

  private chainFrom(d: Diagram, n: Node, seen: Set<string>): Step[] {
    const steps: Step[] = [];
    let cur: (Node | TunnelNode)[] = [n];
    for (;;) {
      if (cur.length !== 1 || !this.isRunnable(cur[0]) || seen.has((cur[0] as Node).id)) {
        if (cur.length > 1) {
          const chains = cur.filter((x) => this.isRunnable(x)).map((x) => this.chainFrom(d, x as Node, seen));
          if (chains.length) steps.push({ k: 'fork', chains });
        }
        break;
      }
      const [st, next] = this.stepOf(d, cur[0] as Node, seen);
      if (!st) break;
      steps.push(st);
      cur = next;
    }
    return steps;
  }

  private isRunnable(n: Node | TunnelNode): boolean {
    if (this.stops.has(n)) return false;
    return n.kind === 'block' || n.kind === 'loop' || n.kind === 'switch';
  }

  private stepOf(d: Diagram, n: Node, seen: Set<string>): [Step | null, (Node | TunnelNode)[]] {
    seen.add(n.id);
    if (n.kind === 'loop') return [{ k: 'loop', node: n }, this.nextOf(d, n.id, 'SequenceOut')];
    if (n.kind === 'block') {
      if (n.paired) {
        // 스위치 조건 블록 → 짝 스위치가 바로 뒤
        const sw = this.nodes.get(d)?.get(n.paired);
        if (sw && sw.kind === 'switch') {
          seen.add(sw.id);
          return [{ k: 'switch', node: sw, selector: n }, this.nextOf(d, sw.id, 'SequenceOut')];
        }
        this.warnings.push({ node: n.id, text: L('짝 스위치를 찾지 못했어요', "Couldn't find the matching switch") });
        return [null, []];
      }
      return [{ k: 'block', node: n }, this.nextOf(d, n.id, 'SequenceOut')];
    }
    return [null, []];
  }

  /** 시퀀스 터미널이 없는 블록(내 블록 출력 등) — 다이어그램 끝에서 실행 */
  dataOnly(d: Diagram): BlockNode[] {
    return d.nodes.filter(
      (n): n is BlockNode => n.kind === 'block' && !n.terms.some((t) => t.type === 'seq') && !n.paired,
    );
  }
}
