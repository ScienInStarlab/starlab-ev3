// 컴파일러 — 프로젝트의 프로그램 하나 → .rbf.
// 뼈대: 메인 프로그램 = VMTHREAD 1, 내 블록 = SUBCALL, 병렬 시퀀스 = VMTHREAD 더.
// 데이터 와이어 · 변수 · 임시값은 모두 전역 메모리에 둔다(스레드가 나눠 쓰는 값도 그대로 되도록).
// 내 블록 파라미터만 SUBCALL 지역(펌웨어가 호출 때 복사).
import { lookupBlock } from '../blocks/registry';
import type { Ev3Project, ProgramEntry } from '../ev3file/project';
import { walkBlocks } from '../ev3file/program';
import type { BlockNode, Diagram, LoopNode, SwitchNode, Term } from '../model/types';
import { type Arg, Code, type Const, Frame, type Label, type ObjDef, type Ty, type Var, buildImage } from './asm';
import { BLOCKS } from './blocks';
import { Graph, type Slot, type Step, type VT, vtOf } from './graph';
import { L } from '../i18n';

/** 글 변수 길이(끝 0 포함) */
export const STR = 64;
/** 숫자 → 글 소수 자리(뒤 0 은 펌웨어가 지움) */
export const NUM_DECIMALS = 2;

const VT_KO: Record<VT, string> = {
  F: L('숫자', 'number'),
  B: L('참/거짓', 'logic'),
  S: L('글자', 'text'),
  AF: L('숫자 배열', 'numeric array'),
  AB: L('참/거짓 배열', 'logic array'),
};

export interface Problem {
  program: string;
  /** 블록 Id(그 프로그램 · 다이어그램 안) */
  node?: string;
  /** 문제 블록(화면에서 표시할 때) */
  ref?: BlockNode;
  text: string;
}

export interface CompileResult {
  rbf?: Uint8Array;
  errors: Problem[];
  warnings: Problem[];
  /** 함께 브릭에 보낼 파일(소리 .rsf · 그림 .rgf) — 프로젝트 안 이름 */
  files: string[];
  /** 쓰인 내 블록 */
  myBlocks: string[];
  /** EV3 Lab 변수 → 전역 자리(시험 · 문제 찾기용) */
  vars?: { name: string; vt: VT; off: number }[];
}

class Stop extends Error {}

/** 루프 정보 — 인터럽트 · 끝내기 */
interface LoopCtx {
  name?: string;
  exit: Label;
  flag?: Var;
}

export class Unit {
  c: Code;
  loops: LoopCtx[] = [];
  /** 터미널 → 값을 받은 변수(스위치 조건 블록의 결과 읽기용) */
  outs = new Map<string, Var>();
  /** 내 블록 입력 · 출력 파라미터: 터미널 이름 → 지역 변수 */
  params = new Map<string, Var>();
  /** 내 블록(SUBCALL) 몸통 */
  isSub = false;
  /** 블록이 끝난 뒤 할 꼴 바꾸기 */
  pending: (() => void)[] = [];
  /** 내 블록 입력 자리 → 파라미터 */
  private slotParam = new Map<number, Var>();

  constructor(
    readonly cp: Compiler,
    readonly entry: ProgramEntry,
    readonly g: Graph,
    code: Code,
  ) {
    this.c = code;
  }

  get name(): string {
    return this.entry.name;
  }

  err(n: BlockNode | undefined, text: string): never {
    this.cp.errors.push({ program: this.entry.file, node: n?.id, ref: n, text });
    throw new Stop(text);
  }
  warn(n: BlockNode | undefined, text: string): void {
    this.cp.warnings.push({ program: this.entry.file, node: n?.id, ref: n, text });
  }

  // ── 터미널 · 값 ─────────────────────────────

  term(n: BlockNode, name: string): Term | undefined {
    return n.terms.find((t) => t.canon === name) ?? n.terms.find((t) => t.id === name);
  }

  /** 연결이 없을 때 쓸 값 — 파일 값, 없으면 레지스트리 기본값 */
  raw(n: BlockNode, name: string): string | undefined {
    const t = this.term(n, name);
    if (t?.value !== undefined) return t.value;
    const def = lookupBlock(n.target).def;
    return def?.params.find((p) => p.name === name)?.default;
  }

  wired(n: BlockNode, name: string): boolean {
    const t = this.term(n, name);
    return !!t && !!this.slotOf(n, t);
  }

  private slotOf(n: BlockNode, t: Term): Slot | undefined {
    const s = this.g.slot(n, t);
    return s && s.fed ? s : undefined;
  }

  /** 와이어 자리 변수 */
  slotVar(s: Slot): Var {
    const p = this.slotParam.get(s.id);
    if (p) return p;
    return this.cp.slotVar(this.g, s);
  }

  /** 들어오는 값(와이어 또는 상수) — 꼴 맞춤 */
  in(n: BlockNode, name: string, want: VT): Arg {
    const t = this.term(n, name);
    const s = t && this.slotOf(n, t);
    if (s) return this.conv(this.slotVar(s), s.vt, want, n);
    return this.constOf(n, this.raw(n, name), want, name);
  }
  inF(n: BlockNode, name: string): Arg {
    return this.in(n, name, 'F');
  }
  inB(n: BlockNode, name: string): Arg {
    return this.in(n, name, 'B');
  }
  inS(n: BlockNode, name: string): Arg {
    return this.in(n, name, 'S');
  }

  /** 상수로 꼭 알아야 하는 값(포트 · 비교 방식 등) */
  constNum(n: BlockNode, name: string): number {
    if (this.wired(n, name)) this.err(n, L(`'${name}' 에 와이어를 이은 것은 아직 지원하지 않아요`, `A wire into '${name}' is not supported yet`));
    const v = Number(this.raw(n, name));
    return Number.isFinite(v) ? v : 0;
  }
  constStr(n: BlockNode, name: string): string {
    if (this.wired(n, name)) this.err(n, L(`'${name}' 에 와이어를 이은 것은 아직 지원하지 않아요`, `A wire into '${name}' is not supported yet`));
    return this.raw(n, name) ?? '';
  }

  constOf(n: BlockNode, raw: string | undefined, want: VT, name: string): Arg {
    const v = raw ?? '';
    switch (want) {
      case 'F': {
        if (/^(true|false)$/i.test(v)) return /^true$/i.test(v) ? 1 : 0;
        const x = Number(v);
        return Number.isFinite(x) ? x : 0;
      }
      case 'B':
        return /^true$/i.test(v) || v === '1' ? 1 : 0;
      case 'S':
        return { str: v };
      default: {
        // 배열 상수 '[1,2,3]' → 초기값을 넣은 전역 배열
        const items = v.replace(/^\[|\]$/g, '').split(/[,;]/).map((x) => x.trim()).filter((x) => x !== '');
        const nums = items.map((x) => (/^true$/i.test(x) ? 1 : /^false$/i.test(x) ? 0 : Number(x) || 0));
        void n;
        void name;
        return this.cp.constArray(want, nums);
      }
    }
  }

  /** 값 꼴 바꾸기 */
  conv(v: Var, from: VT, to: VT, n: BlockNode): Arg {
    if (from === to) return v;
    const c = this.c;
    if (to === 'F') {
      if (from === 'B') {
        const t = this.tmp('F');
        c.op('MOVE8_F', v, t);
        return t;
      }
      if (from === 'S') {
        const t = this.tmp('F');
        c.op('STRINGS.STRING_TO_VALUE', v, t);
        return t;
      }
    }
    if (to === 'B') {
      if (from === 'F') {
        const t = this.tmp('B');
        c.op('CP_NEQF', v, 0, t);
        return t;
      }
      if (from === 'S') {
        const t = this.tmp('B');
        c.op('STRINGS.COMPARE', v, { str: 'True' }, t);
        return t;
      }
    }
    if (to === 'S') {
      const t = this.tmp('S');
      if (from === 'F') {
        c.op('STRINGS.VALUE_TO_STRING', v, -(STR - 2), NUM_DECIMALS, t);
        return t;
      }
      if (from === 'B') {
        const no = c.label();
        const end = c.label();
        c.op('JR_FALSE', v, { lab: no });
        c.op('STRINGS.DUPLICATE', { str: 'True' }, t);
        c.op('JR', { lab: end });
        c.mark(no);
        c.op('STRINGS.DUPLICATE', { str: 'False' }, t);
        c.mark(end);
        return t;
      }
    }
    return this.err(n, L(`${VT_KO[from]} 값을 ${VT_KO[to]} 칸에 이을 수 없어요 — 같은 꼴끼리 이어 주세요`, `Can't wire a ${VT_KO[from]} value into a ${VT_KO[to]} input — connect matching types`));
  }

  /** 나가는 값 자리 — 와이어가 없으면 임시(스위치 조건 · 대기에서 읽을 수 있게) */
  out(n: BlockNode, name: string, vt: VT): Var {
    const t = this.term(n, name);
    const s = t && this.g.slot(n, t);
    let v: Var;
    if (s) {
      if (s.vt !== vt) {
        // 꼴이 다른 자리(스위치 칸마다 다른 꼴을 내보내는 터널 등) — 임시에 받고, 블록이 끝나면 바꿔 넣음
        const slot = this.slotVar(s);
        const tmp = this.tmp(vt);
        const to = s.vt;
        this.pending.push(() => this.move(this.conv(tmp, vt, to, n), slot, to));
        v = tmp;
      } else v = this.slotVar(s);
    } else v = this.tmp(vt);
    this.outs.set(n.id + '\u0001' + name, v);
    return v;
  }

  flushOuts(): void {
    const p = this.pending;
    this.pending = [];
    for (const f of p) f();
  }

  /** 출력이 이어져 있을 때만 */
  outIf(n: BlockNode, name: string, vt: VT): Var | null {
    const t = this.term(n, name);
    return t && this.g.slot(n, t) ? this.out(n, name, vt) : null;
  }

  tmp(vt: VT | 'W' | 'H'): Var {
    return this.cp.tmp(vt);
  }

  /**
   * 포트 '1.B+C' · '1.3' · 'A'.
   * 와이어로 받은 포트(값 '1.Wired_…')는 번호(센서 1~4, 모터 1~4 = A~D) — 실행 중에 펌웨어 번호로 바꿈.
   */
  port(n: BlockNode, name: string): { layer: number; nos: Arg; no: Arg; list: number[] } {
    const t = this.term(n, name);
    const raw = (t?.value ?? this.raw(n, name) ?? '').trim();
    if (this.wired(n, name)) {
      if (name === 'Ports') this.err(n, L('두 모터 포트에 와이어를 이은 것은 아직 지원하지 않아요', 'A wire into a two-motor port is not supported yet'));
      const layer = Math.max(0, (Number(raw.split('.')[0]) || 1) - 1);
      const v = this.inF(n, name);
      const f = this.tmp('F');
      const no = this.tmp('B');
      const nos = this.tmp('B');
      this.c.op('SUBF', v, 1, f);
      this.c.op('MOVEF_8', f, no);
      this.c.op('MATH.POW', 2, f, f);
      this.c.op('MOVEF_8', f, nos);
      return { layer, nos, no, list: [] };
    }
    const m = /^(?:(\d+)\.)?([A-D1-4+]+)$/i.exec(raw);
    if (!m) return this.err(n, L(`포트 값 '${raw}' 를 읽지 못했어요`, `Couldn't read port value '${raw}'`));
    const layer = Math.max(0, (Number(m[1] ?? '1') || 1) - 1);
    const list: number[] = [];
    for (const p of m[2].split('+')) {
      const c = p.toUpperCase();
      if (/^[A-D]$/.test(c)) list.push(c.charCodeAt(0) - 65);
      else if (/^[1-4]$/.test(c)) list.push(Number(c) - 1);
    }
    if (!list.length) this.err(n, L(`포트 값 '${raw}' 를 읽지 못했어요`, `Couldn't read port value '${raw}'`));
    const nos = list.reduce((s, x) => s | (1 << x), 0);
    return { layer, nos, no: list[0], list };
  }

  // ── 흐름 ─────────────────────────────

  /** 인터럽트 확인 — 둘러싼 루프의 깃발이 서 있으면 그 루프 끝으로 */
  interruptCheck(): void {
    for (let i = this.loops.length - 1; i >= 0; i--) {
      const lp = this.loops[i];
      if (lp.flag) this.c.op('JR_TRUE', lp.flag, { lab: lp.exit });
    }
  }

  steps(steps: Step[], d: Diagram): void {
    for (const st of steps) {
      try {
        if (st.k === 'block') this.block(st.node, false);
        else if (st.k === 'loop') this.loop(st.node);
        else if (st.k === 'switch') this.sw(st.node, st.selector);
        else this.fork(st.chains, d);
      } catch (e) {
        if (!(e instanceof Stop)) throw e;
        // 오류는 모아 두고 다음 블록을 계속 봄(오류를 한 번에 많이 보이게)
      }
    }
    // 시퀀스 없는 블록(내 블록 출력 등)
    for (const b of this.g.dataOnly(d)) {
      try {
        this.block(b, false);
      } catch (e) {
        if (!(e instanceof Stop)) throw e;
      }
    }
  }

  private fork(chains: Step[][], d: Diagram): void {
    // 첫 줄은 지금 스레드, 나머지는 새 스레드
    const ids = chains.slice(1).map((ch) => this.cp.thread(this, ch, d));
    for (const id of ids) this.c.op('OBJECT_START', id);
    this.steps(chains[0], d);
    // 루프 · 스위치 · 내 블록 안이면 모든 줄이 끝나야 다음으로(EV3 Lab 의 다이어그램 규칙)
    if (d !== this.g.root || this.isSub) for (const id of ids) this.c.op('OBJECT_WAIT', id);
  }

  block(n: BlockNode, wait: boolean): void {
    if (n.tag === 'ConfigurableWaitFor') wait = true;
    const info = lookupBlock(n.target);
    if (info.myBlock) {
      this.cp.callMyBlock(this, n, info.myBlock);
      return;
    }
    if (n.accessor) {
      this.accessor(n);
      return;
    }
    const key = n.target.replace(/\.vix$/, '').replace(/^X3\.Lib:/, '');
    const em = BLOCKS[key] ?? (key.endsWith('_MathEquation') ? BLOCKS.MathEquation : undefined);
    if (!em) {
      if (key === 'CommentBlock') return;
      this.err(n, info.supported
          ? L(`'${info.name}' 블록은 아직 실행 파일로 바꾸지 못해요`, `The '${info.name}' block can't be compiled yet`)
          : L(`미지원 블록 — ${info.why ?? info.name}`, `Unsupported block — ${info.why ?? info.name}`));
    }
    if (wait) {
      if (!em.wait) this.err(n, L(`'${info.name}' 블록으로 기다리기는 아직 지원하지 않아요`, `Waiting with the '${info.name}' block is not supported yet`));
      em.wait(this, n);
    } else em.emit(this, n);
    this.flushOuts();
  }

  /** 내 블록 입력(파라미터 → 와이어) · 출력(와이어 → 파라미터) */
  private accessor(n: BlockNode): void {
    if (n.accessor === 'Input') return; // 입력은 파라미터 지역 변수를 그대로 씀(bindInputs)
    for (const t of n.terms) {
      if (t.dir !== 'in' || t.type === 'seq') continue;
      const p = this.params.get(t.canon);
      if (!p) continue;
      const vt = vtOf(t.type);
      const v = this.in(n, t.canon, vt);
      this.move(v, p, vt);
    }
  }

  /** 내 블록 입력 accessor 의 출력 와이어 자리 → 파라미터 지역 변수 */
  bindInputs(): void {
    for (const b of walkBlocks(this.g.root)) {
      if (b.accessor !== 'Input') continue;
      for (const t of b.terms) {
        if (t.dir !== 'out' || t.type === 'seq') continue;
        const p = this.params.get(t.canon);
        const s = this.g.slot(b, t);
        if (p && s) this.slotParam.set(s.id, p);
      }
    }
  }

  /** 값 옮기기 — 배열은 복사 */
  move(src: Arg, dst: Var, vt: VT): void {
    const c = this.c;
    if (vt === 'F') c.op('MOVEF_F', src, dst);
    else if (vt === 'B') c.op('MOVE8_8', src, dst);
    else if (vt === 'S') c.op('STRINGS.DUPLICATE', src, dst);
    else c.op('ARRAY.COPY', src, dst);
  }

  private loop(lp: LoopNode): void {
    const c = this.c;
    const top = c.label();
    const next = c.label();
    const exit = c.label();
    const ctx: LoopCtx = { exit };
    ctx.name = lp.interrupt;
    // 깃발은 이 이름으로 루프를 끊는 블록이 프로젝트에 있을 때만(없으면 대기가 그냥 잠들 수 있게)
    if (lp.interrupt && this.cp.toggled.has(lp.interrupt)) {
      ctx.flag = this.cp.interruptFlag(lp.interrupt);
      c.op('MOVE8_8', 0, ctx.flag);
    }
    const count = this.tmp('F');
    c.op('MOVEF_F', 0, count);
    const t0 = this.tmp('W');
    c.op('TIMER_READ', t0);
    c.mark(top);
    // 반복 횟수 출력
    if (lp.index) {
      const o = this.outIf(lp.index, 'Loop Index', 'F');
      if (o) c.op('MOVEF_F', count, o);
    }
    this.loops.push(ctx);
    try {
      const steps = lp.index ? this.g.chain(lp.body, lp.index.id, 'SequenceOut') : [];
      this.steps(steps, lp.body);
      c.mark(next);
      this.interruptCheck();
      // 끝 조건 — 몸통을 한 번 돈 뒤 확인(EV3 Lab 루프는 do-while)
      c.op('ADDF', count, 1, count);
      const stop = lp.stop;
      const key = stop ? stop.target.replace(/\.vix$/, '') : 'StopNever';
      if (key === 'StopNever') c.op('JR', { lab: top });
      else if (key === 'StopAfterNumberIterations') {
        const n = this.inF(stop!, 'Iterations To Run');
        c.op('JR_LTF', count, n, { lab: top });
      } else if (key === 'StopIfTrue') {
        const b = this.inB(stop!, 'Do Stop');
        c.op('JR_FALSE', b, { lab: top });
      } else if (key === 'TimeCompareLoop' || key === 'TimeCompare') {
        const s = this.inF(stop!, 'How Long');
        const now = this.tmp('W');
        const d = this.tmp('F');
        c.op('TIMER_READ', now);
        c.op('SUB32', now, t0, now);
        c.op('MOVE32_F', now, d);
        c.op('DIVF', d, 1000, d);
        c.op('JR_LTF', d, s, { lab: top });
      } else if (stop) {
        // 센서 비교 블록 — 결과가 참이면 끝
        const em = BLOCKS[key];
        if (!em?.cond) this.err(stop, L(`루프 끝 조건 '${lookupBlock(stop.target).name}' 은 아직 지원하지 않아요`, `Loop exit condition '${lookupBlock(stop.target).name}' is not supported yet`));
        const r = em.cond(this, stop);
        this.flushOuts();
        c.op('JR_FALSE', r, { lab: top });
      } else c.op('JR', { lab: top });
    } finally {
      this.loops.pop();
    }
    c.mark(exit);
    if (ctx.flag) c.op('MOVE8_8', 0, ctx.flag);
  }

  private sw(S: SwitchNode, sel: BlockNode): void {
    const c = this.c;
    const key = sel.target.replace(/\.vix$/, '');
    // 조건 값 구하기
    let kind: 'B' | 'F' | 'S';
    let v: Arg;
    if (key === 'CaseSelector_Boolean') {
      kind = 'B';
      v = this.inB(sel, 'Boolean');
    } else if (key === 'CaseSelector_Numeric') {
      kind = 'F';
      // 숫자 스위치는 정수로 반올림한 값으로 칸을 고름
      v = this.inF(sel, 'Number');
      if (typeof v === 'number') v = Math.round(v);
      else {
        const r = this.tmp('F');
        c.op('MATH.ROUND', v, r);
        v = r;
      }
    } else if (key === 'CaseSelector_String') {
      kind = 'S';
      v = this.inS(sel, 'String');
    } else {
      const em = BLOCKS[key];
      if (em?.cond) {
        kind = 'B';
        v = em.cond(this, sel);
        this.flushOuts();
      } else if (em?.value) {
        kind = 'F';
        v = em.value(this, sel);
        this.flushOuts();
      } else return this.err(sel, L(`스위치 조건 '${lookupBlock(sel.target).name}' 은 아직 지원하지 않아요`, `Switch condition '${lookupBlock(sel.target).name}' is not supported yet`));
    }
    const end = c.label();
    const labels = S.cases.map(() => c.label());
    let defIdx = S.cases.findIndex((k) => k.id === S.defaultCase);
    // 칸 고르기
    S.cases.forEach((k, i) => {
      const p = k.pattern.trim();
      if (kind === 'B') {
        const want = /^true$/i.test(p);
        c.op(want ? 'JR_TRUE' : 'JR_FALSE', v, { lab: labels[i] });
      } else if (kind === 'F') {
        if (p === '') return;
        const x = Number(p);
        if (!Number.isFinite(x)) this.err(sel, L(`스위치 칸 '${p}' 를 숫자로 읽지 못했어요`, `Couldn't read switch case '${p}' as a number`));
        // EV3 Lab 숫자 스위치는 반올림한 값과 비교
        c.op('JR_EQF', v, x, { lab: labels[i] });
      } else {
        const str = p.replace(/^"|"$/g, '');
        const r = this.tmp('B');
        c.op('STRINGS.COMPARE', v, { str }, r);
        c.op('JR_TRUE', r, { lab: labels[i] });
      }
    });
    if (defIdx < 0 && kind !== 'B') defIdx = -1;
    if (defIdx >= 0) c.op('JR', { lab: labels[defIdx] });
    else c.op('JR', { lab: end });
    S.cases.forEach((k, i) => {
      c.mark(labels[i]);
      const steps = this.g.chain(k, 'Output', 'SequenceTerminal');
      this.steps(steps, k);
      c.op('JR', { lab: end });
    });
    c.mark(end);
  }
}

function tyOf(vt: VT | 'W' | 'H'): Ty {
  return vt === 'F' ? 'f' : vt === 'B' ? 'b' : vt === 'S' ? 's' : vt === 'W' ? 'w' : vt === 'H' ? 'h' : 'a';
}

interface MyBlockDef {
  id: number;
  inputs: { name: string; vt: VT }[];
  outputs: { name: string; vt: VT }[];
}

export class Compiler {
  G = new Frame(true);
  objs: ObjDef[] = [];
  init = new Code();
  errors: Problem[] = [];
  warnings: Problem[] = [];
  files = new Set<string>();
  private slots = new Map<Graph, Map<number, Var>>();
  private vars = new Map<string, Var>();
  private flags = new Map<string, Var>();
  private timers: Var[] = [];
  private my = new Map<string, MyBlockDef>();
  private compiling = new Set<string>();
  private threads: number[] = [];
  /** 블루투스 메시지 상자(제목 → 번호 · 꼴) — 프로그램 시작 때 엶 */
  private boxes = new Map<string, { no: number; vt: VT }>();
  private boxBuf: Var | null = null;
  /** 파일(이름 → 핸들 · 지금 연 방식 0 닫힘 · 1 읽기 · 2 쓰기) */
  private fileH = new Map<string, { h: Var; mode: Var }>();

  /** 루프 인터럽트 블록이 끊는 루프 이름들 */
  readonly toggled = new Set<string>();

  constructor(readonly proj: Ev3Project) {
    for (const e of proj.programs) {
      if (!e.program) continue;
      for (const b of walkBlocks(e.program.root)) {
        if (!/ToggleInterrupt\.vix$/.test(b.target)) continue;
        const t = b.terms.find((x) => x.canon === 'InterruptName');
        // 와이어로 받은 이름이면 어느 루프인지 모름 — 모두 깃발
        if (t?.wire) for (const x of ['*']) this.toggled.add(x);
        if (t?.value) this.toggled.add(t.value);
      }
    }
    if (this.toggled.has('*')) {
      for (const e of proj.programs) if (e.program) for (const n of walkAll(e.program.root)) if (n.kind === 'loop' && n.interrupt) this.toggled.add(n.interrupt);
    }
  }

  tmp(vt: VT | 'W' | 'H'): Var {
    const ty = tyOf(vt);
    const v = this.G.alloc(ty, ty === 's' ? STR : undefined);
    if (ty === 'a') this.createArray(v, vt === 'AB');
    return v;
  }

  private createArray(v: Var, bool: boolean): void {
    this.init.op(bool ? 'ARRAY.CREATE8' : 'ARRAY.CREATEF', 0, v);
  }

  slotVar(g: Graph, s: Slot): Var {
    let m = this.slots.get(g);
    if (!m) this.slots.set(g, (m = new Map()));
    let v = m.get(s.id);
    if (!v) {
      v = this.tmp(s.vt);
      m.set(s.id, v);
    }
    return v;
  }

  /** 메시지 상자 번호 — 제목마다 하나, 처음 쓸 때 프로그램 시작 코드에 닫고 · 엶(이미 열려 있으면 열기가 실패해서) */
  mailbox(u: Unit, n: BlockNode, title: string, vt: VT): number {
    const b = this.boxes.get(title);
    if (b) {
      if (b.vt !== vt) u.err(n, L(`메시지 제목 '${title}' 을 다른 꼴(숫자 · 글자 · 참/거짓)로도 받고 있어요 — 제목을 나눠 주세요`, `Message title '${title}' is received with different types (number, text, logic) — use separate titles`));
      return b.no;
    }
    if (this.boxes.size >= 30) u.err(n, L('메시지 제목은 30 개까지예요', 'Up to 30 message titles are allowed'));
    const no = this.boxes.size;
    this.boxes.set(title, { no, vt });
    this.init.op('MAILBOX_CLOSE', no);
    this.init.op('MAILBOX_OPEN', no, { str: title }, vt === 'F' ? 3 : vt === 'B' ? 0 : 4, 0, 0);
    return no;
  }

  /** 받은 글을 담는 자리(펌웨어가 250 바이트까지 씀) */
  mailBuf(): Var {
    if (!this.boxBuf) this.boxBuf = this.G.alloc('s', 252);
    return this.boxBuf;
  }

  /** 파일 핸들 자리 — 이름(상수)마다 */
  file(name: string): { h: Var; mode: Var } {
    let f = this.fileH.get(name);
    if (!f) {
      f = { h: this.G.alloc('h'), mode: this.G.alloc('b') };
      this.init.op('MOVE8_8', 0, f.mode);
      this.fileH.set(name, f);
    }
    return f;
  }

  private fileCur: Var | null = null;
  /** 와이어로 받은 이름의 파일 — 지금 연 이름 */
  fileName(): Var {
    if (!this.fileCur) this.fileCur = this.G.alloc('s', STR);
    return this.fileCur;
  }

  private iicArrs = new Map<string, { w: Var; r: Var }>();
  /** I2C(Pixy2) 쓰기 · 읽기 배열 — 포트마다 */
  iic(key: string): { w: Var; r: Var } {
    let a = this.iicArrs.get(key);
    if (!a) {
      a = { w: this.G.alloc('a'), r: this.G.alloc('a') };
      this.init.op('ARRAY.CREATE8', 4, a.w);
      this.init.op('ARRAY.CREATE8', 6, a.r);
      this.iicArrs.set(key, a);
    }
    return a;
  }

  /** 배열 상수 — 프로그램 시작 때 값을 넣은 배열 */
  constArray(vt: VT, nums: number[]): Var {
    const v = this.G.alloc('a');
    const bool = vt === 'AB';
    this.init.op(bool ? 'ARRAY.CREATE8' : 'ARRAY.CREATEF', nums.length, v);
    if (nums.length) {
      const vals: Const[] = nums.map((x) => ({ c: x, k: bool ? 'b' : 'f' }));
      this.init.op(bool ? 'ARRAY.INIT8' : 'ARRAY.INITF', v, 0, nums.length, ...vals);
    }
    return v;
  }

  /** EV3 Lab 변수(이름 + 꼴) */
  variable(name: string, vt: VT): Var {
    const k = vt + '\u0001' + name;
    let v = this.vars.get(k);
    if (!v) {
      v = this.tmp(vt);
      v.name = name;
      this.vars.set(k, v);
    }
    return v;
  }

  interruptFlag(name: string): Var {
    let v = this.flags.get(name);
    if (!v) {
      v = this.G.alloc('b', 1, 'int:' + name);
      this.flags.set(name, v);
    }
    return v;
  }

  /** 타이머 1~8 시작 시각(ms) */
  timer(n: number): Var {
    if (!this.timers.length) for (let i = 0; i < 8; i++) this.timers.push(this.G.alloc('w', 4, 'timer' + (i + 1)));
    return this.timers[Math.min(7, Math.max(0, Math.round(n) - 1))];
  }

  /** 병렬 시퀀스 → 새 VMTHREAD */
  thread(u: Unit, steps: Step[], d: Diagram): number {
    const code = new Code();
    const obj: ObjDef = { kind: 'thread', code, locals: 0 };
    this.objs.push(obj);
    const id = this.objs.length;
    this.threads.push(id);
    const saved = u.c;
    const loops = u.loops;
    u.c = code;
    // 다른 스레드 코드라 바깥 루프의 라벨로는 못 뜀(인터럽트 깃발은 그 루프가 확인)
    u.loops = [];
    try {
      u.steps(steps, d);
    } finally {
      u.c = saved;
      u.loops = loops;
    }
    code.op('OBJECT_END');
    return id;
  }

  private program(name: string): ProgramEntry | undefined {
    const low = name.toLowerCase();
    return this.proj.programs.find((p) => p.name.toLowerCase() === low || p.file.toLowerCase() === low);
  }

  /** 내 블록 → SUBCALL (처음 부를 때 만듦) */
  myBlockDef(u: Unit, n: BlockNode, name: string): MyBlockDef {
    const had = this.my.get(name);
    if (had) return had;
    const e = this.program(name);
    if (!e?.program) u.err(n, L(`내 블록 '${name}' 을 프로젝트에서 찾지 못했어요`, `My Block '${name}' was not found in the project`));
    if (this.compiling.has(name)) u.err(n, L(`내 블록 '${name}' 이 자기 자신을 불러요 (되풀이 호출은 안 돼요)`, `My Block '${name}' calls itself (recursion is not allowed)`));
    const g = new Graph(e.program.root);
    // 파라미터 = 입력 · 출력 accessor 의 터미널
    const inputs: { name: string; vt: VT }[] = [];
    const outputs: { name: string; vt: VT }[] = [];
    for (const b of walkBlocks(e.program.root)) {
      if (!b.accessor) continue;
      for (const t of b.terms) {
        if (t.type === 'seq' || !t.param) continue;
        const vt = vtOf(t.type);
        if (b.accessor === 'Input' && t.dir === 'out' && !inputs.some((x) => x.name === t.canon)) inputs.push({ name: t.canon, vt });
        if (b.accessor === 'Output' && t.dir === 'in' && !outputs.some((x) => x.name === t.canon)) outputs.push({ name: t.canon, vt });
      }
    }
    const code = new Code();
    const params: ObjDef['params'] = [
      ...inputs.map((p) => ({ dir: 'in' as const, ty: tyOf(p.vt), size: p.vt === 'S' ? STR : undefined })),
      ...outputs.map((p) => ({ dir: 'out' as const, ty: tyOf(p.vt), size: p.vt === 'S' ? STR : undefined })),
    ];
    const fr = new Frame(false);
    const sub = new Unit(this, e, g, code);
    sub.isSub = true;
    // 파라미터 = SUBCALL 지역 변수. 몸통은 전역 사본을 씀(병렬 시퀀스 스레드도 읽을 수 있게)
    const loc = (p: { name: string; vt: VT }) => fr.alloc(tyOf(p.vt), p.vt === 'S' ? STR : undefined, p.name);
    const inLoc = inputs.map(loc);
    const outLoc = outputs.map(loc);
    inputs.forEach((p, i) => {
      const gv = this.tmp(p.vt);
      sub.params.set(p.name, gv);
      if (p.vt === 'AF' || p.vt === 'AB') code.op('ARRAY.COPY', inLoc[i], gv);
      else sub.move(inLoc[i], gv, p.vt);
    });
    const outG = outputs.map((p) => {
      const gv = this.tmp(p.vt);
      sub.params.set(p.name, gv);
      return gv;
    });
    const obj: ObjDef = { kind: 'sub', code, locals: 0, params };
    this.objs.push(obj);
    const def: MyBlockDef = { id: this.objs.length, inputs, outputs };
    this.my.set(name, def);
    this.compiling.add(name);
    try {
      sub.bindInputs();
      const start = e.program.root.nodes.find((x) => x.kind === 'block' && /StartBlockTest$/.test(x.target));
      if (!start) sub.err(undefined, L(`내 블록 '${name}' 에 시작 블록이 없어요`, `My Block '${name}' has no start block`));
      sub.steps(g.chain(e.program.root, start!.id, 'SequenceOut'), e.program.root);
    } catch (err) {
      if (!(err instanceof Stop)) throw err;
    } finally {
      this.compiling.delete(name);
    }
    // 출력 돌려주기(배열은 핸들을 넘김)
    outputs.forEach((p, i) => {
      if (p.vt === 'AF' || p.vt === 'AB') code.op('MOVE16_16', outG[i], outLoc[i]);
      else sub.move(outG[i], outLoc[i], p.vt);
    });
    code.op('RETURN');
    code.op('OBJECT_END');
    obj.locals = fr.size;
    return def;
  }

  callMyBlock(u: Unit, n: BlockNode, name: string): void {
    const def = this.myBlockDef(u, n, name);
    const args: Arg[] = [];
    for (const p of def.inputs) {
      let a = u.in(n, p.name, p.vt);
      // CALL 뒤 값은 꼴을 표에서 모름 → 숫자 상수는 꼴을 붙임
      if (typeof a === 'number') a = { c: a, k: p.vt === 'F' ? 'f' : 'b' };
      args.push(a);
    }
    for (const p of def.outputs) args.push(u.out(n, p.name, p.vt));
    u.c.op('CALL', def.id, ...args);
  }

  /** 프로그램 하나 컴파일 */
  compile(entry: ProgramEntry, onlyStart?: string): CompileResult {
    const res: CompileResult = { errors: this.errors, warnings: this.warnings, files: [], myBlocks: [] };
    if (!entry.program) {
      this.errors.push({ program: entry.file, text: entry.error ?? L('프로그램을 읽지 못했어요', "Couldn't read the program") });
      return res;
    }
    const g = new Graph(entry.program.root);
    for (const w of g.warnings) this.warnings.push({ program: entry.file, node: w.node, text: w.text });
    const body = new Code();
    const main: ObjDef = { kind: 'thread', code: body, locals: 0 };
    this.objs.push(main);
    const u = new Unit(this, entry, g, body);
    let starts = entry.program.root.nodes.filter((x): x is BlockNode => x.kind === 'block' && /StartBlockTest$/.test(x.target));
    if (onlyStart) {
      starts = starts.filter((x) => x.id === onlyStart);
      if (!starts.length) this.errors.push({ program: entry.file, text: L('누른 시작 블록을 찾지 못했어요', "Couldn't find the start block you clicked") });
    } else if (!starts.length) this.errors.push({ program: entry.file, text: L('시작 블록이 없어요', 'No start block') });
    // 타이머는 프로그램 시작 때 모두 0
    this.timer(1);
    try {
      // 시작 블록이 여럿이면 둘째부터 새 스레드
      const extra: number[] = [];
      for (const s of starts.slice(1)) extra.push(this.thread(u, g.chain(entry.program.root, s.id, 'SequenceOut'), entry.program.root));
      for (const id of extra) body.op('OBJECT_START', id);
      if (starts[0]) u.steps(g.chain(entry.program.root, starts[0].id, 'SequenceOut'), entry.program.root);
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
    }
    // 다른 스레드가 끝날 때까지 기다림(EV3 Lab 은 모든 시퀀스가 끝나야 프로그램이 끝남)
    for (const id of this.threads) body.op('OBJECT_WAIT', id);
    // 열어 둔 파일 닫기(쓴 내용이 남게)
    for (const [, f] of this.fileH) {
      const skip = body.label();
      body.op('JR_EQ8', f.mode, 0, { lab: skip });
      body.op('FILE.CLOSE', f.h);
      body.mark(skip);
    }
    body.op('OBJECT_END');

    // 시작 코드(타이머 · 배열 만들기)를 메인 앞에 붙임
    for (const t of this.timers) this.init.op('TIMER_READ', t);
    const initBytes = this.init.finish();
    const bodyBytes = body.finish();
    const merged = new Code();
    merged.raw(...initBytes, ...bodyBytes);
    main.code = merged;

    res.files = [...this.files];
    res.myBlocks = [...this.my.keys()];
    res.vars = [...this.vars].map(([k, v]) => ({ name: v.name ?? '', vt: k.split('\u0001')[0] as VT, off: v.off }));
    if (this.errors.length) return res;
    res.rbf = buildImage(this.objs, Math.ceil(this.G.size / 4) * 4);
    return res;
  }
}

function* walkAll(d: Diagram): Generator<LoopNode | SwitchNode | BlockNode> {
  for (const n of d.nodes) {
    if (n.kind === 'loop') {
      yield n;
      yield* walkAll(n.body);
    } else if (n.kind === 'switch') {
      yield n;
      for (const c of n.cases) yield* walkAll(c);
    } else if (n.kind === 'block') yield n;
  }
}

/** 프로젝트의 프로그램 하나 → .rbf */
/** onlyStart: 그 시작 블록(id)의 줄만 — 시작 블록을 눌러 실행할 때(EV3 Lab 처럼) */
export function compileProgram(proj: Ev3Project, file: string, onlyStart?: string): CompileResult {
  const e = proj.programs.find((p) => p.file === file || p.name === file);
  if (!e) return { errors: [{ program: file, text: L('프로그램을 찾지 못했어요', 'Program not found') }], warnings: [], files: [], myBlocks: [] };
  return new Compiler(proj).compile(e, onlyStart);
}

export type { Step };
