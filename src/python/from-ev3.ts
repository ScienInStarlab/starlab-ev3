// .ev3 블록 프로그램 → 파이썬 글(이 앱의 파이썬 = Pybricks 이름).
// 블록 컴파일러와 같은 그래프 분석(와이어 → 값 자리, 시퀀스 → 순서)을 쓰고, 바이트코드 대신 파이썬 줄을 만든다.
// 바꾸지 못하는 블록은 '# TODO' 주석으로 남기고, 그 블록이 내보내는 값은 기본값으로 채워 컴파일은 되게 한다.
import { L } from '../i18n';
import { lookupBlock } from '../blocks/registry';
import { Graph, vtOf, type Slot, type Step, type VT } from '../compiler/graph';
import { parseExpr, type Expr as MathExpr } from '../compiler/expr';
import { noteFreq } from '../compiler/blocks';
import { walkBlocks } from '../ev3file/program';
import type { Ev3Project, ProgramEntry } from '../ev3file/project';
import type { BlockNode, Diagram, LoopNode, SwitchNode } from '../model/types';

export interface ToPyResult {
  src: string;
  /** 바꾸지 못했거나 뜻이 조금 달라지는 곳 */
  notes: string[];
  /** 블록 수 · 바꾸지 못한 블록 수 */
  blocks: number;
  todo: number;
}

// ── 식 ─────────────────────────────
/** 파이썬 식 — p 는 우선순위(클수록 단단함), n 은 알고 있는 숫자 */
interface E {
  s: string;
  p: number;
  n?: number;
  b?: boolean;
}
const P = { or: 4, and: 5, not: 6, cmp: 7, add: 10, mul: 11, un: 12, pow: 13, atom: 20, cond: 2 };
const num = (n: number): E => ({ s: fmt(n), p: n < 0 ? P.un : P.atom, n });
const atom = (s: string): E => ({ s, p: P.atom });
const bool = (b: boolean): E => ({ s: b ? 'True' : 'False', p: P.atom, b });
const str = (s: string): E => atom(JSON.stringify(s));
function fmt(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const r = Math.round(n * 1e6) / 1e6;
  return Number.isInteger(r) ? String(r) : String(r);
}
const wrap = (e: E, min: number): string => (e.p < min ? `(${e.s})` : e.s);
function bin(op: string, a: E, b: E): E {
  if (a.n !== undefined && b.n !== undefined) {
    const x = a.n, y = b.n;
    const v = op === '+' ? x + y : op === '-' ? x - y : op === '*' ? x * y : op === '/' ? (y ? x / y : NaN) : op === '**' ? Math.pow(x, y) : NaN;
    if (Number.isFinite(v)) return num(v);
  }
  if (op === '*' && (a.n === 1 || b.n === 1)) return a.n === 1 ? b : a;
  if (op === '/' && b.n === 1) return a;
  if ((op === '+' || op === '-') && b.n === 0) return a;
  if (op === '+' && a.n === 0) return b;
  const p = op === '+' || op === '-' ? P.add : op === '**' ? P.pow : P.mul;
  // 왼쪽은 같은 우선순위면 괄호 없이, 오른쪽은 괄호(a - (b - c))
  const ls = op === '**' ? wrap(a, P.pow + 1) : wrap(a, p);
  const rs = op === '**' ? wrap(b, P.un) : wrap(b, p + 1);
  return { s: `${ls} ${op} ${rs}`, p };
}
const call = (f: string, ...a: E[]): E => atom(`${f}(${a.map((x) => x.s).join(', ')})`);
function cmpE(op: string, a: E, b: E): E {
  return { s: `${wrap(a, P.add)} ${op} ${wrap(b, P.add)}`, p: P.cmp };
}
function notE(a: E): E {
  if (a.b !== undefined) return bool(!a.b);
  return { s: `not ${wrap(a, P.not)}`, p: P.not };
}
function andOr(op: 'and' | 'or', a: E, b: E): E {
  const p = op === 'and' ? P.and : P.or;
  return { s: `${wrap(a, p)} ${op} ${wrap(b, p + 1)}`, p };
}
const neg = (a: E): E => (a.n !== undefined ? num(-a.n) : { s: `-${wrap(a, P.un)}`, p: P.un });
const absE = (a: E): E => (a.n !== undefined ? num(Math.abs(a.n)) : call('abs', a));

// ── 이름 ─────────────────────────────
const KEYWORDS = new Set(
  'type input id dict set tuple sorted self time sys object format next iter map filter zip open any all False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield print len abs min max round int float str bool list range sum wait math random ev3 Motor Port Stop Color Button StopWatch Thread'.split(' '),
);
function ident(raw: string, fallback: string): string {
  let s = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');
  if (!s) s = fallback;
  if (/^[0-9]/.test(s)) s = fallback + '_' + s;
  return s;
}

/** 이름 고르기 — 겹치면 뒤에 번호 */
class Names {
  private used = new Set<string>(KEYWORDS);
  take(want: string): string {
    let s = want;
    let i = 2;
    while (this.used.has(s)) s = `${want}${i++}`;
    this.used.add(s);
    return s;
  }
}

// ── 줄 ─────────────────────────────
class Lines {
  out: string[] = [];
  depth = 0;
  add(s: string): void {
    this.out.push('    '.repeat(this.depth) + s);
  }
  block(head: string, body: () => void): void {
    this.add(head);
    this.depth++;
    const at = this.out.length;
    body();
    if (this.out.slice(at).every((l) => /^\s*#/.test(l))) this.add('pass');
    this.depth--;
  }
}

/** 함수 하나(메인 · 스레드 · 내 블록)의 쓰기 상태 */
interface Ctx {
  lines: Lines;
  g: Graph;
  /** 내 블록 입력 자리 → 파라미터 이름 */
  params: Map<number, string>;
  /** 모듈 이름 가운데 이 함수에서 값을 넣는 것(global 선언) */
  globals: Set<string>;
  /** 모듈 차원(메인)인가 */
  top: boolean;
  /** 둘러싼 루프(인터럽트 이름 · 깃발) */
  loops: { name?: string; flag?: string }[];
  /** 내 블록 출력 이름 */
  outs?: Map<string, string>;
  /** 이 함수 자리(내 블록 지역 값의 이름) */
  local?: Map<number, string>;
  /** 이 함수에서만 쓰는 임시 이름 */
  temps?: Set<string>;
}

const DPS_LARGE = 10.5; // EV3 Lab 속도 1% = 큰 모터 10.5 도/초 (파이썬 쪽 컴파일러가 거꾸로 바꿈)
const CMP_OPS = ['==', '!=', '>', '>=', '<', '<='];
const LAB_COLORS = ['None', 'Color.BLACK', 'Color.BLUE', 'Color.GREEN', 'Color.YELLOW', 'Color.RED', 'Color.WHITE', 'Color.BROWN'];
const LAB_BUTTONS: Record<number, string> = { 1: 'Button.LEFT', 2: 'Button.CENTER', 3: 'Button.RIGHT', 4: 'Button.UP', 5: 'Button.DOWN' };
const LED_COLORS = ['Color.GREEN', 'Color.ORANGE', 'Color.RED'];

type Dev = { cls: string; port: string; layer: number; name: string };

class ToPy {
  names = new Names();
  notes: string[] = [];
  blocks = 0;
  todo = 0;
  private devices = new Map<string, Dev>();
  private imports = new Map<string, Set<string>>();
  private mods = new Set<string>();
  private timers = new Map<number, string>();
  private helpers = new Map<string, string[]>();
  private inits: string[] = [];
  private evVars = new Map<string, string>();
  private slotNames = new Map<Graph, Map<number, string>>();
  private written = new Map<Graph, Set<number>>();
  private slotInit = new Set<string>();
  private funcs: string[][] = [];
  private my = new Map<string, { fn: string; inputs: { name: string; vt: VT }[]; outputs: { name: string; vt: VT }[] }>();
  private building = new Set<string>();
  private flags = new Map<string, string>();
  private toggled = new Set<string>();
  private volume = 50;
  private tasks = 0;
  private taskArgs = new Map<string, string[]>();
  /** 포트마다 가장 많이 쓴 센서 종류(같은 포트를 두 종류로 쓴 블록은 TODO) */
  private portCls = new Map<string, string>();

  constructor(readonly proj: Ev3Project) {
    this.need('pybricks.hubs', 'EV3Brick');
    this.need('pybricks.tools', 'wait');
    for (const e of proj.programs) {
      if (!e.program) continue;
      for (const b of walkBlocks(e.program.root)) {
        if (!/ToggleInterrupt\.vix$/.test(b.target)) continue;
        const t = b.terms.find((x) => x.canon === 'InterruptName');
        if (t?.value) this.toggled.add(t.value);
      }
    }
  }

  need(mod: string, name: string): void {
    let s = this.imports.get(mod);
    if (!s) this.imports.set(mod, (s = new Set()));
    s.add(name);
  }
  note(n: BlockNode | undefined, text: string): void {
    const where = n ? `'${lookupBlock(n.target).name}${lookupBlock(n.target).mode ? ' · ' + lookupBlock(n.target).mode : ''}' — ` : '';
    const line = where + text;
    if (!this.notes.includes(line)) this.notes.push(line);
  }

  // ── 값 자리 ─────────────────────────────
  term(n: BlockNode, name: string) {
    return n.terms.find((t) => t.canon === name) ?? n.terms.find((t) => t.id === name);
  }
  raw(n: BlockNode, name: string): string | undefined {
    const t = this.term(n, name);
    if (t?.value !== undefined) return t.value;
    return lookupBlock(n.target).def?.params.find((p) => p.name === name)?.default;
  }
  private fedSlot(c: Ctx, n: BlockNode, name: string): Slot | undefined {
    const t = this.term(n, name);
    const s = t && c.g.slot(n, t);
    return s && s.fed ? s : undefined;
  }
  /** 임시 이름 — 내 블록(Thread 없음) 안이면 그 함수 안 이름 */
  tmp(c: Ctx, want: string): string {
    const v = this.names.take(want);
    if (c.local) (c.temps ??= new Set()).add(v);
    return v;
  }
  wired(c: Ctx, n: BlockNode, name: string): boolean {
    return !!this.fedSlot(c, n, name);
  }
  slotName(c: Ctx, s: Slot, hint: string): string {
    const p = c.params.get(s.id);
    if (p) return p;
    if (c.local) {
      let v = c.local.get(s.id);
      if (!v) c.local.set(s.id, (v = this.names.take(ident(hint, 'value'))));
      return v;
    }
    let m = this.slotNames.get(c.g);
    if (!m) this.slotNames.set(c.g, (m = new Map()));
    let v = m.get(s.id);
    if (!v) m.set(s.id, (v = this.names.take(ident(hint, 'value'))));
    return v;
  }
  private wrote(c: Ctx, _s?: Slot): Set<number> {
    let w = this.written.get(c.g);
    if (!w) this.written.set(c.g, (w = new Set()));
    return w;
  }
  /** 들어오는 값 */
  in(c: Ctx, n: BlockNode, name: string, want: VT): E {
    const s = this.fedSlot(c, n, name);
    if (s) {
      const v = this.slotName(c, s, name);
      // 아직 값을 넣기 전에 읽음(되풀이 앞쪽 · 갈래) — 처음 값을 둠
      if (!this.wrote(c, s).has(s.id) && !c.params.has(s.id)) this.initSlot(c, v, s.vt);
      return this.conv(atom(v), s.vt, want);
    }
    return this.constOf(this.raw(n, name), want);
  }
  inF = (c: Ctx, n: BlockNode, name: string) => this.in(c, n, name, 'F');
  inB = (c: Ctx, n: BlockNode, name: string) => this.in(c, n, name, 'B');
  inS = (c: Ctx, n: BlockNode, name: string) => this.in(c, n, name, 'S');
  constNum(c: Ctx, n: BlockNode, name: string): number | null {
    if (this.wired(c, n, name)) return null;
    const v = Number(this.raw(n, name));
    return Number.isFinite(v) ? v : 0;
  }
  private initSlot(c: Ctx, v: string, vt: VT): void {
    const line = `${v} = ${this.zero(vt)}`;
    if (c.local) {
      if (!this.slotInit.has(line)) {
        this.slotInit.add(line);
        c.lines.out.splice(0, 0, '    ' + line);
      }
      return;
    }
    if (!this.slotInit.has(line)) {
      this.slotInit.add(line);
      this.inits.push(line);
    }
  }
  zero(vt: VT): string {
    // 빈 목록도 무엇을 담는지 알게(파이썬 쪽 컴파일러는 한 목록에 한 종류)
    return vt === 'B' ? 'False' : vt === 'S' ? '""' : vt === 'AF' ? '[0.0] * 0' : vt === 'AB' ? '[False] * 0' : '0';
  }
  constOf(raw: string | undefined, want: VT): E {
    const v = (raw ?? '').trim();
    switch (want) {
      case 'F': {
        if (/^(true|false)$/i.test(v)) return num(/^true$/i.test(v) ? 1 : 0);
        const x = Number(v);
        return num(Number.isFinite(x) ? x : 0);
      }
      case 'B':
        return bool(/^true$/i.test(v) || v === '1');
      case 'S':
        return str(raw ?? '');
      default: {
        const items = v.replace(/^\[|\]$/g, '').split(/[,;]/).map((x) => x.trim()).filter((x) => x !== '');
        if (!items.length) return { s: want === 'AB' ? '[False] * 0' : '[0.0] * 0', p: P.mul };
        if (want === 'AB') return atom(`[${items.map((x) => (/^true$/i.test(x) ? 'True' : 'False')).join(', ')}]`);
        // 숫자 목록은 소수로 — 나중에 소수를 넣어도 같은 종류
        return atom(`[${items.map((x) => { const t = fmt(Number(x) || 0); return /[.e]/.test(t) ? t : t + '.0'; }).join(', ')}]`);
      }
    }
  }
  conv(e: E, from: VT, to: VT): E {
    if (from === to) return e;
    if (to === 'F') {
      if (from === 'B') return e.b !== undefined ? num(e.b ? 1 : 0) : { s: `1 if ${wrap(e, P.or)} else 0`, p: P.cond };
      if (from === 'S') return call('float', e);
    }
    if (to === 'B') {
      if (from === 'F') return e.n !== undefined ? bool(e.n !== 0) : cmpE('!=', e, num(0));
      if (from === 'S') return cmpE('==', e, str('True'));
    }
    if (to === 'S') {
      if (from === 'F') return e.n !== undefined ? str(fmt(e.n)) : call(this.numText(), e);
      if (from === 'B') return e.b !== undefined ? str(e.b ? 'True' : 'False') : call('str', e);
    }
    return e;
  }
  /** 나가는 값을 자리에 넣음 — 이어진 와이어가 없으면 아무것도 안 함 */
  out(c: Ctx, n: BlockNode, name: string, vt: VT, e: E): string | null {
    const t = this.term(n, name);
    const s = t && c.g.slot(n, t);
    if (!s) return null;
    const v = this.slotName(c, s, name);
    this.wrote(c, s).add(s.id);
    this.assign(c, v, this.conv(e, vt, s.vt));
    return v;
  }
  outWired(c: Ctx, n: BlockNode, name: string): boolean {
    const t = this.term(n, name);
    return !!(t && c.g.slot(n, t));
  }
  assign(c: Ctx, v: string, e: E): void {
    if (!c.top && this.isModuleName(c, v)) c.globals.add(v);
    c.lines.add(`${v} = ${e.s}`);
  }
  private isModuleName(c: Ctx, v: string): boolean {
    if (c.local && [...c.local.values()].includes(v)) return false;
    if (c.temps?.has(v)) return false;
    if ([...c.params.values()].includes(v)) return false;
    if (c.local && c.outs && [...c.outs.values()].includes(v)) return false;
    return true;
  }

  // ── 장치 ─────────────────────────────
  /** '1.B+C' → 층 · 포트 글자들 */
  ports(c: Ctx, n: BlockNode, name: string, motor: boolean): { layer: number; list: string[] } | null {
    if (this.wired(c, n, name)) return null;
    const raw = (this.raw(n, name) ?? '').trim();
    const m = /^(?:(\d+)\.)?([A-D1-4+]+)$/i.exec(raw);
    if (!m) return null;
    const layer = Math.max(0, (Number(m[1] ?? '1') || 1) - 1);
    const list = m[2]
      .split('+')
      .map((p) => p.toUpperCase())
      .map((p) => (motor ? (/^[1-4]$/.test(p) ? 'ABCD'[Number(p) - 1] : p) : /^[A-D]$/.test(p) ? String(p.charCodeAt(0) - 64) : p));
    return { layer, list };
  }
  device(cls: string, port: string, layer: number): string | null {
    const key = `${layer}:${port}`;
    const best = cls === 'Motor' ? cls : this.portCls.get(key);
    if (best && best !== cls) {
      this.note(undefined, L(`포트 ${port}${layer ? ` (브릭 ${layer + 1})` : ''} 를 ${best} 와 ${cls} 로 함께 써요 — 파이썬에서는 한 가지만 쓸 수 있어 ${best} 로 두고 ${cls} 블록은 TODO 로 남겼어요`, `Port ${port} is used as both ${best} and ${cls} — Python allows one, so it stays ${best} and the ${cls} blocks are left as TODO`));
      return null;
    }
    const had = this.devices.get(key);
    if (had) {
      if (had.cls !== cls) this.note(undefined, L(`포트 ${port}${layer ? ` (브릭 ${layer + 1})` : ''} 를 ${had.cls} 와 ${cls} 로 함께 써요 — 파이썬에서는 한 가지만 쓸 수 있어 ${had.cls} 로 두었어요`, `Port ${port} is used as both ${had.cls} and ${cls} — Python allows one, so it stays ${had.cls}`));
      return had.name;
    }
    const base = cls === 'Motor' ? `motor_${port.toLowerCase()}` : `${{ TouchSensor: 'touch', ColorSensor: 'color', UltrasonicSensor: 'ultrasonic', GyroSensor: 'gyro', InfraredSensor: 'infrared', Pixy2: 'pixy', OpenMV: 'openmv' }[cls] ?? 'sensor'}_${port}`;
    const name = this.names.take(layer ? `${base}_brick${layer + 1}` : base);
    this.need(cls === 'Pixy2' || cls === 'OpenMV' ? 'pybricks.iodevices' : 'pybricks.ev3devices', cls);
    this.need('pybricks.parameters', 'Port');
    this.devices.set(key, { cls, port, layer, name });
    return name;
  }
  /** 이 프로그램(과 부르는 내 블록)에서 포트마다 센서 종류를 셈 */
  countPorts(e: ProgramEntry, seen = new Set<string>()): Map<string, Map<string, number>> {
    const m = new Map<string, Map<string, number>>();
    const walk = (pe: ProgramEntry) => {
      if (seen.has(pe.file) || !pe.program) return;
      seen.add(pe.file);
      for (const b of walkBlocks(pe.program.root)) {
        const info = lookupBlock(b.target);
        if (info.myBlock) {
          const sub = this.program(info.myBlock);
          if (sub) walk(sub);
          continue;
        }
        const k = b.target.replace(/\.vix$/, '');
        const cls = /^Pixy2/.test(k) ? 'Pixy2' : /^OpenMV/.test(k) ? 'OpenMV' : /^(Color)/.test(k) ? 'ColorSensor' : /Gyro/.test(k) ? 'GyroSensor' : /^(Distance|DeltaWaitDistance|AdvDistance)/.test(k) ? 'UltrasonicSensor' : /^IR/.test(k) ? 'InfraredSensor' : /^Touch/.test(k) ? 'TouchSensor' : null;
        const raw = b.terms.find((t) => t.canon === 'Port')?.value;
        const pm = raw && /^(?:(\d+)\.)?([1-4])$/.exec(raw.trim());
        if (!cls || !pm) continue;
        const key = `${Math.max(0, (Number(pm[1] ?? '1') || 1) - 1)}:${pm[2]}`;
        let c = m.get(key);
        if (!c) m.set(key, (c = new Map()));
        c.set(cls, (c.get(cls) ?? 0) + 1);
      }
    };
    walk(e);
    for (const [k, c] of m) this.portCls.set(k, [...c].sort((a, b) => b[1] - a[1])[0][0]);
    return m;
  }
  motorOf(c: Ctx, n: BlockNode, name = 'MotorPort'): string | null {
    const p = this.ports(c, n, name, true);
    if (!p || p.list.length !== 1) return null;
    return this.device('Motor', p.list[0], p.layer);
  }
  sensorOf(c: Ctx, n: BlockNode, cls: string, name = 'Port'): string | null {
    const p = this.ports(c, n, name, false);
    if (!p || p.list.length !== 1) return null;
    return this.device(cls, p.list[0], p.layer);
  }
  timer(no: number): string {
    let t = this.timers.get(no);
    if (!t) {
      this.need('pybricks.tools', 'StopWatch');
      this.timers.set(no, (t = this.names.take(`timer${no}`)));
    }
    return t;
  }
  helper(name: string, lines: string[]): string {
    if (!this.helpers.has(name)) this.helpers.set(name, lines);
    return name;
  }
  /** 숫자 → 글자 — EV3 Lab 처럼 30.0 이 아니라 30 */
  numText(): string {
    return this.helper('num_text', ['def num_text(x):', L('    # EV3 Lab 처럼 소수 둘째 자리까지, 끝의 0 은 빼고 (30.0 → 30)', '    # Like EV3 Lab: up to 2 decimals, no trailing zeros (30.0 → 30)'), '    x = round(x * 100) / 100', '    if x == int(x):', '        return str(int(x))', '    return str(x)']);
  }
  colorNumber(): string {
    this.need('pybricks.parameters', 'Color');
    return this.helper('color_number', [
      'def color_number(c):',
      L('    # EV3 Lab 의 색 번호 (0 없음 · 1 검정 · 2 파랑 · 3 초록 · 4 노랑 · 5 빨강 · 6 흰색 · 7 갈색)', '    # EV3 Lab color numbers (0 none · 1 black · 2 blue · 3 green · 4 yellow · 5 red · 6 white · 7 brown)'),
      ...LAB_COLORS.slice(1).map((col, i) => `    if c == ${col}:\n        return ${i + 1}`),
      '    return 0',
    ]);
  }
  buttonNumber(): string {
    this.need('pybricks.parameters', 'Button');
    return this.helper('button_number', [
      'def button_number():',
      L('    # EV3 Lab 의 버튼 번호 (0 없음 · 1 왼쪽 · 2 가운데 · 3 오른쪽 · 4 위 · 5 아래)', '    # EV3 Lab button numbers (0 none · 1 left · 2 center · 3 right · 4 up · 5 down)'),
      '    pressed = ev3.buttons.pressed()',
      ...Object.entries(LAB_BUTTONS).map(([id, b]) => `    if ${b} in pressed:\n        return ${id}`),
      '    return 0',
    ]);
  }
  /** EV3 Lab 의 % → 파이썬 도/초 (이 앱의 파이썬은 미디엄 · 라지 모두 10.5 로 거꾸로 바꿈) */
  speed(e: E, _medium: boolean): E {
    return bin('*', e, num(DPS_LARGE));
  }
  then(c: Ctx, n: BlockNode): string {
    const b = this.inB(c, n, 'Brake At End');
    if (b.b === true) return '';
    this.need('pybricks.parameters', 'Stop');
    if (b.b === false) return ', then=Stop.COAST';
    return `, then=Stop.HOLD if ${wrap(b, P.or)} else Stop.COAST`;
  }
  stopCall(c: Ctx, n: BlockNode, m: string): void {
    const b = this.inB(c, n, 'Brake At End');
    if (b.b !== undefined) c.lines.add(`${m}.${b.b ? 'brake' : 'stop'}()`);
    else c.lines.block(`if ${b.s}:`, () => c.lines.add(`${m}.brake()`)) , c.lines.block('else:', () => c.lines.add(`${m}.stop()`));
  }

  // ── 흐름 ─────────────────────────────
  steps(c: Ctx, steps: Step[], d: Diagram): void {
    for (const st of steps) {
      if (st.k === 'block') this.block(c, st.node, false);
      else if (st.k === 'loop') this.loop(c, st.node);
      else if (st.k === 'switch') this.sw(c, st.node, st.selector);
      else this.fork(c, st.chains, d);
    }
    for (const b of c.g.dataOnly(d)) this.block(c, b, false);
  }

  private fork(c: Ctx, chains: Step[][], d: Diagram): void {
    this.need('threading', 'Thread');
    const fns = chains.slice(1).map((ch) => this.task(c, ch, d));
    const ths = fns.map((f) => {
      const t = this.tmp(c, f + '_thread');
      const ps = this.taskArgs.get(f) ?? [];
      c.lines.add(`${t} = Thread(target=${f}${ps.length ? `, args=(${ps.join(', ')}${ps.length === 1 ? ',' : ''})` : ''})`);
      c.lines.add(`${t}.start()`);
      if (!c.top) c.globals.add(t);
      return t;
    });
    this.steps(c, chains[0], d);
    // 루프 · 스위치 · 내 블록 안이면 모든 줄이 끝나야 다음으로(EV3 Lab 규칙)
    if (d !== c.g.root || !c.top) for (const t of ths) c.lines.add(`${t}.join()`);
  }

  /** 다른 줄(병렬 시퀀스) → 함수 */
  private task(c: Ctx, steps: Step[], d: Diagram): string {
    const fn = this.names.take(`task${++this.tasks}`);
    const sub: Ctx = { lines: new Lines(), g: c.g, params: c.params, globals: new Set(), top: false, loops: [], outs: c.outs };
    sub.lines.depth = 1;
    this.steps(sub, steps, d);
    // 내 블록 안의 줄이면 그 블록의 입력 값을 넘겨받음
    const ps = [...new Set(c.params.values())];
    this.taskArgs.set(fn, ps);
    this.finishFn(`def ${fn}(${ps.join(', ')}):`, sub);
    return fn;
  }
  private finishFn(head: string, c: Ctx, tail: string[] = []): void {
    const body = [...c.lines.out];
    if (body.every((l) => /^\s*#/.test(l)) && !tail.length) body.push('    pass');
    const glob = [...c.globals].filter((v) => this.isModuleName(c, v));
    this.funcs.push([head, ...(glob.length ? [`    global ${glob.join(', ')}`] : []), ...body, ...tail, '']);
  }

  block(c: Ctx, n: BlockNode, wait: boolean): void {
    if (n.tag === 'ConfigurableWaitFor') wait = true;
    const info = lookupBlock(n.target);
    this.blocks++;
    if (info.myBlock) return this.callMy(c, n, info.myBlock);
    if (n.accessor) return this.accessor(c, n);
    const key = n.target.replace(/\.vix$/, '').replace(/^X3\.Lib:/, '');
    if (key === 'CommentBlock') return;
    const r = (key.endsWith('_MathEquation') ? this.mathEq(c, n) : wait ? this.waitBlock(c, n, key) : this.emit(c, n, key)) !== false;
    if (!r) this.todoBlock(c, n);
  }

  /** 바꾸지 못한 블록 — 주석을 남기고 나가는 값은 기본값 */
  todoBlock(c: Ctx, n: BlockNode): void {
    const info = lookupBlock(n.target);
    this.todo++;
    const bn = `${info.name}${info.mode ? ' · ' + info.mode : ''}`;
    c.lines.add(L(`# TODO: '${bn}' 블록은 파이썬으로 바꾸지 못했어요`, `# TODO: the '${bn}' block could not be converted to Python`));
    this.note(n, L('파이썬으로 바꾸지 못했어요 — 코드에 TODO 로 남겼어요', "Couldn't convert — left as a TODO in the code"));
    for (const t of n.terms) {
      if (t.dir !== 'out' || t.type === 'seq') continue;
      const s = c.g.slot(n, t);
      if (s) this.out(c, n, t.canon, s.vt, atom(this.zero(s.vt)));
    }
  }

  // ── 루프 ─────────────────────────────
  private loop(c: Ctx, lp: LoopNode): void {
    const flag = lp.interrupt && this.toggled.has(lp.interrupt) ? this.flag(lp.interrupt) : undefined;
    if (flag) this.assign(c, flag, bool(false));
    const stop = lp.stop;
    const key = stop ? stop.target.replace(/\.vix$/, '') : 'StopNever';
    const idx = lp.index && this.outWired(c, lp.index, 'Loop Index') ? lp.index : undefined;
    const idxName = idx ? this.slotName(c, c.g.slot(idx, this.term(idx, 'Loop Index')!)!, 'i') : undefined;
    if (idx) this.wrote(c, c.g.slot(idx, this.term(idx, 'Loop Index')!)!).add(c.g.slot(idx, this.term(idx, 'Loop Index')!)!.id);
    const body = () => {
      c.loops.push({ name: lp.interrupt, flag });
      const steps = lp.index ? c.g.chain(lp.body, lp.index.id, 'SequenceOut') : [];
      this.steps(c, steps, lp.body);
      c.loops.pop();
    };
    const count = key === 'StopAfterNumberIterations' && stop ? this.inF(c, stop, 'Iterations To Run') : undefined;
    if (count && count.n !== undefined && !flag) {
      // 횟수 루프 — EV3 Lab 루프는 한 번은 돎(횟수가 0 이어도)
      const n = num(Math.max(1, Math.round(count.n)));
      if (idxName && !c.top && this.isModuleName(c, idxName)) c.globals.add(idxName);
      c.lines.block(`for ${idxName ?? '_'} in range(${n.s}):`, body);
      this.afterNested(c);
      return;
    }
    const counter = count && !idxName ? this.tmp(c, 'count') : idxName;
    // 횟수를 와이어로 받으면 돌 때마다 다시 읽음(EV3 Lab 은 한 번 돈 뒤에 비교)
    let sw: string | undefined;
    if (key === 'TimeCompareLoop' || key === 'TimeCompare') {
      sw = this.tmp(c, 'loop_timer');
      this.need('pybricks.tools', 'StopWatch');
      this.assign(c, sw, atom('StopWatch()'));
    }
    if (counter) this.assign(c, counter, num(0));
    c.lines.block('while True:', () => {
      body();
      if (counter) this.assign(c, counter, bin('+', atom(counter), num(1)));
      if (flag) c.lines.block(`if ${flag}:`, () => c.lines.add('break'));
      if (key === 'StopNever') return;
      let cond: E | null = null;
      if (key === 'StopAfterNumberIterations') cond = cmpE('>=', atom(counter!), count!);
      else if (key === 'StopIfTrue') cond = this.inB(c, stop!, 'Do Stop');
      else if (sw) cond = cmpE('>=', atom(`${sw}.time()`), bin('*', this.inF(c, stop!, 'How Long'), num(1000)));
      else if (stop) cond = this.cond(c, stop, stop.target.replace(/\.vix$/, ''));
      if (cond === null) {
        this.todoBlock(c, stop!);
        return;
      }
      c.lines.block(`if ${cond.s}:`, () => c.lines.add('break'));
    });
    this.afterNested(c);
  }
  /** 안쪽 루프가 끝난 뒤 — 둘러싼 루프가 끊겼으면 같이 빠져나감 */
  private afterNested(c: Ctx): void {
    const lp = c.loops[c.loops.length - 1];
    if (lp?.flag) c.lines.block(`if ${lp.flag}:`, () => c.lines.add('break'));
  }
  flag(name: string): string {
    let f = this.flags.get(name);
    if (!f) {
      f = this.names.take(`stop_${ident(name, 'loop')}`);
      this.flags.set(name, f);
      this.inits.push(`${f} = False`);
    }
    return f;
  }

  // ── 스위치 ─────────────────────────────
  private sw(c: Ctx, S: SwitchNode, sel: BlockNode): void {
    const key = sel.target.replace(/\.vix$/, '');
    let kind: 'B' | 'F' | 'S';
    let v: E | null;
    this.blocks++;
    if (key === 'CaseSelector_Boolean') (kind = 'B'), (v = this.inB(c, sel, 'Boolean'));
    else if (key === 'CaseSelector_Numeric') (kind = 'F'), (v = this.inF(c, sel, 'Number'));
    else if (key === 'CaseSelector_String') (kind = 'S'), (v = this.inS(c, sel, 'String'));
    else {
      v = this.cond(c, sel, key);
      kind = 'B';
      if (!v) {
        v = this.value(c, sel, key);
        kind = 'F';
      }
      if (!v) {
        // 바꾸지 못한 조건 — 이름만 두고 갈래는 그대로 옮김
        this.todoBlock(c, sel);
        const bools = S.cases.every((k) => /^(true|false)$/i.test(k.pattern.trim()));
        kind = bools ? 'B' : S.cases.some((k) => k.pattern.trim() !== '' && !Number.isFinite(Number(k.pattern.trim()))) ? 'S' : 'F';
        const t = this.tmp(c, 'case_value');
        this.assign(c, t, atom(this.zero(kind)));
        v = atom(t);
      }
    }
    // 여러 번 쓰는 값은 한 번만 읽음
    if (kind !== 'B' && v.p !== P.atom) {
      const t = this.tmp(c, kind === 'F' ? 'case_value' : 'case_text');
      this.assign(c, t, kind === 'F' ? call('round', v) : v);
      v = atom(t);
    } else if (kind === 'F' && v.n === undefined) {
      const t = this.tmp(c, 'case_value');
      this.assign(c, t, call('round', v));
      v = atom(t);
    }
    const run = (k: (typeof S.cases)[number]) => () => this.steps(c, c.g.chain(k, 'Output', 'SequenceTerminal'), k);
    if (kind === 'B') {
      const yes = S.cases.find((k) => /^true$/i.test(k.pattern.trim()));
      const no = S.cases.find((k) => !/^true$/i.test(k.pattern.trim()));
      if (v.b !== undefined) {
        const k = v.b ? yes : no;
        if (k) run(k)();
        return;
      }
      if (yes) c.lines.block(`if ${v.s}:`, run(yes));
      if (no) c.lines.block(yes ? 'else:' : `if not ${wrap(v, P.not)}:`, run(no));
      return;
    }
    const def = S.cases.find((k) => k.id === S.defaultCase);
    let first = true;
    for (const k of S.cases) {
      if (k === def) continue;
      const p = k.pattern.trim();
      const test = kind === 'F' ? (p === '' ? null : cmpE('==', v, num(Number(p) || 0))) : cmpE('==', v, str(p.replace(/^"|"$/g, '')));
      if (!test) continue;
      c.lines.block(`${first ? 'if' : 'elif'} ${test.s}:`, run(k));
      first = false;
    }
    if (def) {
      if (first) run(def)();
      else c.lines.block('else:', run(def));
    }
  }

  // ── 대기 ─────────────────────────────
  private waitBlock(c: Ctx, n: BlockNode, key: string): boolean {
    if (key === 'TimeCompare') {
      const s = this.inF(c, n, 'How Long');
      c.lines.add(`wait(${bin('*', s, num(1000)).s})`);
      return true;
    }
    const ch = this.change(c, n, key);
    if (ch !== null) return ch;
    if (/^MessageUpdate/.test(key)) {
      const box = this.mailbox(c, n, key);
      if (!box) return false;
      const v = this.tmp(c, 'message');
      this.assign(c, v, atom(`${box}.wait_new()`));
      this.out(c, n, 'ReceivedMessage', vtFromKey(key), atom(v));
      this.out(c, n, 'Result', 'B', bool(true));
      return true;
    }
    if (key === 'TouchCompare' && this.constNum(c, n, 'Pressed, Released or Bumped') === 2) {
      const t = this.sensorOf(c, n, 'TouchSensor');
      if (!t) return false;
      this.poll(c, atom(`${t}.pressed()`));
      this.poll(c, notE(atom(`${t}.pressed()`)));
      this.out(c, n, 'Result', 'B', bool(true));
      return true;
    }
    if (key === 'ButtonCompare' && this.constNum(c, n, 'Action') === 2) {
      const pressed = this.buttonsIn(c, n);
      if (!pressed) return false;
      this.poll(c, pressed);
      this.poll(c, notE(pressed));
      this.out(c, n, 'Result', 'B', bool(true));
      return true;
    }
    // 조건을 만들며 줄(값 내보내기)이 생기면 그 줄도 루프 안에서 되풀이
    const mark = c.lines.out.length;
    const cond = this.cond(c, n, key);
    if (!cond) return false;
    if (c.lines.out.length === mark) {
      this.poll(c, cond);
      return true;
    }
    const made = c.lines.out.splice(mark).map((l) => '    ' + l);
    c.lines.block('while True:', () => {
      c.lines.out.push(...made);
      c.lines.block(`if ${cond.s}:`, () => c.lines.add('break'));
      c.lines.add('wait(10)');
      this.flagCheck(c);
    });
    this.afterNested(c);
    return true;
  }
  private flagCheck(c: Ctx): void {
    const lp = c.loops[c.loops.length - 1];
    if (lp?.flag) c.lines.block(`if ${lp.flag}:`, () => c.lines.add('break'));
  }
  /** 조건이 참이 될 때까지 */
  private poll(c: Ctx, cond: E): void {
    c.lines.block(`while not ${wrap(cond, P.not)}:`, () => {
      c.lines.add('wait(10)');
      this.flagCheck(c);
    });
    this.afterNested(c);
  }

  /** 바뀜 대기(Change) */
  private change(c: Ctx, n: BlockNode, key: string): boolean | null {
    const reads: Record<string, [(c: Ctx, n: BlockNode) => E | null, string | null, string]> = {
      RotationDegreesChange: [(c, n) => this.rot(c, n, 'deg'), 'Amount', 'Degrees'],
      RotationRotationsChange: [(c, n) => this.rot(c, n, 'rot'), 'AmountRotations', 'Rotations'],
      MotorSpeedChange: [(c, n) => this.rot(c, n, 'speed'), 'Amount', 'Speed'],
      ColorReflectedIntensityChange: [(c, n) => this.sense(c, n, 'ColorSensor', 'reflection()'), 'Amount', 'Value'],
      ColorAmbientIntensityChange: [(c, n) => this.sense(c, n, 'ColorSensor', 'ambient()'), 'Amount', 'Value'],
      ColorChange: [(c, n) => this.colorNo(c, n), null, 'Color'],
      DeltaWaitGyroAngle: [(c, n) => this.sense(c, n, 'GyroSensor', 'angle()'), 'Change', 'Angle'],
      DeltaWaitGyroRate: [(c, n) => this.sense(c, n, 'GyroSensor', 'speed()'), 'Change', 'Rate'],
      IRProximityChange: [(c, n) => this.sense(c, n, 'InfraredSensor', 'distance()'), 'Amount', 'Proximity'],
      DeltaWaitDistanceCM: [(c, n) => this.dist(c, n, 10), 'Change', 'Distance'],
      DeltaWaitDistanceInches: [(c, n) => this.dist(c, n, 25.4), 'Change', 'DistanceInches'],
      TimerChange: [(c, n) => this.timerValue(c, n), 'Amount', 'Timer Value'],
      ButtonChange: [() => atom(`${this.buttonNumber()}()`), null, 'Value'],
      IRRemoteChange: [(c, n) => this.remote(c, n), null, 'Button'],
      TouchChange: [(c, n) => this.touchNo(c, n), null, 'State'],
      MessageChangeValueNumeric: [(c, n) => this.boxRead(c, n, 'MessageChangeValueNumeric'), 'Change', 'ReceivedMessage'],
    };
    const r = reads[key];
    if (!r) return null;
    const [read, amtName, outName] = r;
    const first = read(c, n);
    if (!first) return false;
    const start = this.tmp(c, 'start');
    this.assign(c, start, first);
    const now = this.tmp(c, ident(outName, 'value'));
    let cond: E;
    if (!amtName) cond = cmpE('!=', atom(now), atom(start));
    else {
      const amt = this.inF(c, n, amtName);
      const dir = this.constNum(c, n, 'Direction') ?? 2;
      const d = bin('-', atom(now), atom(start));
      cond = dir === 0 ? cmpE('>=', d, amt) : dir === 1 ? cmpE('>=', neg(d), amt) : cmpE('>=', absE(d), amt);
    }
    this.assign(c, now, first);
    c.lines.block(`while not ${wrap(cond, P.not)}:`, () => {
      c.lines.add('wait(10)');
      this.assign(c, now, read(c, n)!);
    });
    const o = outName === 'State' ? this.conv(atom(now), 'F', 'B') : atom(now);
    this.out(c, n, outName, outName === 'State' ? 'B' : 'F', o);
    this.out(c, n, 'Result', 'B', bool(true));
    return true;
  }

  // ── 측정 · 조건 ─────────────────────────────
  sense(c: Ctx, n: BlockNode, cls: string, what: string): E | null {
    const s = this.sensorOf(c, n, cls);
    return s ? atom(`${s}.${what}`) : null;
  }
  dist(c: Ctx, n: BlockNode, div: number): E | null {
    const s = this.sense(c, n, 'UltrasonicSensor', 'distance()');
    return s && bin('/', s, num(div));
  }
  rot(c: Ctx, n: BlockNode, what: 'deg' | 'rot' | 'speed'): E | null {
    const m = this.motorOf(c, n);
    if (!m) return null;
    if (what === 'deg') return atom(`${m}.angle()`);
    if (what === 'rot') return bin('/', atom(`${m}.angle()`), num(360));
    return bin('/', atom(`${m}.speed()`), num(DPS_LARGE));
  }
  colorNo(c: Ctx, n: BlockNode): E | null {
    const s = this.sense(c, n, 'ColorSensor', 'color()');
    return s && call(this.colorNumber(), s);
  }
  touchNo(c: Ctx, n: BlockNode): E | null {
    const s = this.sense(c, n, 'TouchSensor', 'pressed()');
    return s && this.conv(s, 'B', 'F');
  }
  timerValue(c: Ctx, n: BlockNode): E | null {
    const no = this.constNum(c, n, 'Timer');
    if (no === null) return null;
    return bin('/', atom(`${this.timer(Math.max(1, Math.min(8, Math.round(no))))}.time()`), num(1000));
  }
  /** 비교 블록 — 값 읽기 · 기준값 · 비교 방식 */
  compare(c: Ctx, n: BlockNode, x: E, thr: string, cmpName = 'Comparison'): E {
    const t = this.inF(c, n, thr);
    const how = this.constNum(c, n, cmpName);
    if (how !== null) return cmpE(CMP_OPS[how] ?? '==', x, t);
    const h = this.inF(c, n, cmpName);
    // 와이어로 받은 비교 방식 — 차례로 고름
    let e: E = bool(false);
    for (let i = CMP_OPS.length - 1; i >= 0; i--) e = { s: `${cmpE(CMP_OPS[i], x, t).s} if ${cmpE('==', h, num(i)).s} else ${wrap(e, P.cond)}`, p: P.cond };
    return e;
  }
  /** 목록에 든 값인지 */
  inSet(c: Ctx, n: BlockNode, x: E, name: string, map?: (v: number) => string): E | null {
    if (this.wired(c, n, name)) return null;
    const items = (this.raw(n, name) ?? '').replace(/^\[|\]$/g, '').split(/[,;]/).map((s) => Number(s.trim())).filter((v) => Number.isFinite(v));
    if (!items.length) return bool(false);
    const vals = items.map((v) => (map ? map(v) : fmt(v)));
    if (vals.length === 1) return cmpE('==', x, atom(vals[0]));
    return { s: `${wrap(x, P.add)} in (${vals.join(', ')})`, p: P.cmp };
  }
  buttonsIn(c: Ctx, n: BlockNode): E | null {
    if (this.wired(c, n, 'Buttons')) return null;
    this.need('pybricks.parameters', 'Button');
    const ids = (this.raw(n, 'Buttons') ?? '').replace(/^\[|\]$/g, '').split(/[,;]/).map((s) => Number(s.trim())).filter((x) => LAB_BUTTONS[x]);
    if (!ids.length) return bool(false);
    return ids.map((id) => ({ s: `${LAB_BUTTONS[id]} in ev3.buttons.pressed()`, p: P.cmp }) as E).reduce((a, b) => andOr('or', a, b));
  }

  /** 측정 값(숫자) — 숫자 스위치 조건 · 측정 블록 */
  value(c: Ctx, n: BlockNode, key: string): E | null {
    switch (key) {
      case 'ColorReflectedIntensity':
        return this.sense(c, n, 'ColorSensor', 'reflection()');
      case 'ColorAmbientIntensity':
        return this.sense(c, n, 'ColorSensor', 'ambient()');
      case 'ColorValue':
        return this.colorNo(c, n);
      case 'GyroDegrees':
        return this.sense(c, n, 'GyroSensor', 'angle()');
      case 'GyroRate':
        return this.sense(c, n, 'GyroSensor', 'speed()');
      case 'DistanceCM':
        return this.dist(c, n, 10);
      case 'DistanceInches':
        return this.dist(c, n, 25.4);
      case 'IRProximity':
        return this.sense(c, n, 'InfraredSensor', 'distance()');
      case 'RotationValue':
        return this.rot(c, n, 'deg');
      case 'RotationValueRotations':
        return this.rot(c, n, 'rot');
      case 'MotorSpeedSensor':
        return this.rot(c, n, 'speed');
      case 'TimerValue':
        return this.timerValue(c, n);
      case 'ButtonValue':
        return atom(`${this.buttonNumber()}()`);
      case 'ReceiveMessageNumeric':
        return this.boxRead(c, n, key);
      case 'IRRemote':
        return this.remote(c, n);
    }
    return null;
  }
  /** 리모컨 버튼 번호(EV3 Lab 과 같은 0 ~ 11) */
  remote(c: Ctx, n: BlockNode): E | null {
    const s = this.sensorOf(c, n, 'InfraredSensor');
    if (!s) return null;
    const ch = this.term(n, 'Channel') ? this.constNum(c, n, 'Channel') : 1;
    if (ch === null) return null;
    this.need('pybricks.parameters', 'Button');
    const f = this.helper('remote_number', [
      'def remote_number(pressed):',
      L('    # EV3 Lab 의 리모컨 버튼 번호 (0 없음 · 1 왼쪽 위 · 2 왼쪽 아래 · 3 오른쪽 위 · 4 오른쪽 아래', '    # EV3 Lab remote button numbers (0 none · 1 left up · 2 left down · 3 right up · 4 right down'),
      L('    #  5 왼쪽 위 + 오른쪽 위 · 6 왼쪽 위 + 오른쪽 아래 · 7 왼쪽 아래 + 오른쪽 위 · 8 왼쪽 아래 + 오른쪽 아래', '    #  5 left up + right up · 6 left up + right down · 7 left down + right up · 8 left down + right down'),
      L('    #  9 비컨 · 10 왼쪽 위 + 왼쪽 아래 · 11 오른쪽 위 + 오른쪽 아래)', '    #  9 beacon · 10 left up + left down · 11 right up + right down)'),
      '    lu = Button.LEFT_UP in pressed',
      '    ld = Button.LEFT_DOWN in pressed',
      '    ru = Button.RIGHT_UP in pressed',
      '    rd = Button.RIGHT_DOWN in pressed',
      '    if Button.BEACON in pressed:\n        return 9',
      '    if lu and ld:\n        return 10',
      '    if ru and rd:\n        return 11',
      '    if lu and ru:\n        return 5',
      '    if lu and rd:\n        return 6',
      '    if ld and ru:\n        return 7',
      '    if ld and rd:\n        return 8',
      '    if lu:\n        return 1',
      '    if ld:\n        return 2',
      '    if ru:\n        return 3',
      '    if rd:\n        return 4',
      '    return 0',
    ]);
    return call(f, atom(`${s}.buttons(${Math.max(1, Math.min(4, Math.round(ch)))})`));
  }
  /** 조건(참/거짓) — 비교 블록. again 이면 대기 루프 안에서 다시 읽는 중(값 내보내기 생략) */
  cond(c: Ctx, n: BlockNode, key: string): E | null {
    const cmpRead = (read: E | null, thr: string, outName: string, cmpName?: string): E | null => {
      if (!read) return null;
      if (this.outWired(c, n, outName)) {
        const v = this.out(c, n, outName, 'F', read)!;
        read = atom(v);
      }
      const r = this.compare(c, n, read, thr, cmpName);
      return r;
    };
    switch (key) {
      case 'RotationDegreesCompare':
        return cmpRead(this.rot(c, n, 'deg'), 'ThresholdDegrees', 'Degrees');
      case 'RotationRotationsCompare':
        return cmpRead(this.rot(c, n, 'rot'), 'ThresholdRotations', 'Rotations');
      case 'MotorSpeedCompare':
        return cmpRead(this.rot(c, n, 'speed'), 'ThresholdSpeed', 'Speed');
      case 'ColorReflectedIntensityCompare':
        return cmpRead(this.sense(c, n, 'ColorSensor', 'reflection()'), 'Threshold', 'Value');
      case 'ColorAmbientIntensityCompare':
        return cmpRead(this.sense(c, n, 'ColorSensor', 'ambient()'), 'Threshold', 'Value');
      case 'GyroAngleCompare':
        return cmpRead(this.sense(c, n, 'GyroSensor', 'angle()'), 'Threshold', 'Angle');
      case 'GyroRateCompare':
        return cmpRead(this.sense(c, n, 'GyroSensor', 'speed()'), 'Threshold', 'Rate');
      case 'DistanceCMCompare':
        return cmpRead(this.dist(c, n, 10), 'Threshold', 'Distance');
      case 'DistanceInchesCompare':
        return cmpRead(this.dist(c, n, 25.4), 'Threshold', 'DistanceInches');
      case 'IRProximityCompare':
        return cmpRead(this.sense(c, n, 'InfraredSensor', 'distance()'), 'Threshold', 'Proximity');
      case 'TimerCompare':
        return cmpRead(this.timerValue(c, n), 'Threshold', 'Timer Value');
      case 'MessageCompareNumeric':
        return cmpRead(this.boxRead(c, n, key), 'Threshold', 'ReceivedMessage');
      case 'ColorCompare': {
        const s = this.sense(c, n, 'ColorSensor', 'color()');
        if (!s) return null;
        this.need('pybricks.parameters', 'Color');
        if (this.outWired(c, n, 'Color')) this.out(c, n, 'Color', 'F', call(this.colorNumber(), s));
        return this.inSet(c, n, s, 'Set of colors', (v) => LAB_COLORS[v] ?? 'None');
      }
      case 'Pixy2SignatureCompare':
      case 'OpenMVBlobCompare':
      case 'OpenMVLineCompare':
      case 'OpenMVTagCompare': {
        const pixy = key.startsWith('Pixy2');
        const d = this.sensorOf(c, n, pixy ? 'Pixy2' : 'OpenMV');
        if (!d) return null;
        const read = pixy ? `signature(${this.inF(c, n, 'Signature').s})` : key === 'OpenMVBlobCompare' ? 'blob()' : key === 'OpenMVLineCompare' ? 'line()' : 'tag()';
        const v = this.tmp(c, pixy ? 'pixy_data' : 'camera_data');
        this.assign(c, v, atom(`${d}.${read}`));
        const names = key === 'OpenMVLineCompare' ? ['', 'Angle', 'Offset'] : ['Count', 'X'];
        names.forEach((nm, i) => nm && this.outWired(c, n, nm) && this.out(c, n, nm, 'F', atom(`${v}[${i}]`)));
        if (key === 'OpenMVTagCompare') {
          if (this.outWired(c, n, 'X')) this.out(c, n, 'X', 'F', atom(`${v}[1]`));
          return cmpE('==', atom(`${v}[0]`), this.inF(c, n, 'Number'));
        }
        return cmpE('>', atom(`${v}[0]`), num(0));
      }
      case 'TouchCompare': {
        const s = this.sense(c, n, 'TouchSensor', 'pressed()');
        if (!s) return null;
        const how = this.constNum(c, n, 'Pressed, Released or Bumped');
        if (how === null) return null;
        if (this.outWired(c, n, 'Value')) this.out(c, n, 'Value', 'F', this.conv(s, 'B', 'F'));
        if (how === 2) this.note(n, L("'눌렀다 뗌' 조건은 파이썬에서 '눌림' 으로 바꿨어요(기다리기는 그대로)", "'Bumped' became 'pressed' in Python (waiting still works the same)"));
        return how === 0 ? notE(s) : s;
      }
      case 'ButtonCompare': {
        const p = this.buttonsIn(c, n);
        if (!p) return null;
        const how = this.constNum(c, n, 'Action');
        if (this.outWired(c, n, 'Value')) this.out(c, n, 'Value', 'F', atom(`${this.buttonNumber()}()`));
        if (how === 2) this.note(n, L("'눌렀다 뗌' 조건은 파이썬에서 '눌림' 으로 바꿨어요(기다리기는 그대로)", "'Bumped' became 'pressed' in Python (waiting still works the same)"));
        return how === 0 ? notE(p) : p;
      }
      case 'MessageCompareBoolean':
        return this.boxRead(c, n, key);
      case 'IRRemoteCompare': {
        let v = this.remote(c, n);
        if (!v) return null;
        if (this.outWired(c, n, 'Button')) v = atom(this.out(c, n, 'Button', 'F', v)!);
        return this.inSet(c, n, v, 'Set of remote button IDs');
      }
      case 'MessageCompareText': {
        const v = this.boxRead(c, n, key);
        if (!v) return null;
        const t = this.inS(c, n, 'ComparisonText');
        return cmpE(this.constNum(c, n, 'Comparison2') === 1 ? '!=' : '==', v, t);
      }
      case 'DistanceListenCompare':
      case 'DistanceListen':
        return this.sense(c, n, 'UltrasonicSensor', 'presence()');
    }
    return null;
  }

  // ── 블루투스 메시지 ─────────────────────────────
  private boxes = new Map<string, string>();
  mailbox(c: Ctx, n: BlockNode, key: string): string | null {
    const title = this.wired(c, n, 'Message Title') ? null : this.raw(n, 'Message Title') ?? '';
    if (title === null) return null;
    const vt = vtFromKey(key);
    const cls = vt === 'F' ? 'NumericMailbox' : vt === 'B' ? 'LogicMailbox' : 'TextMailbox';
    const k = vt + title;
    let b = this.boxes.get(k);
    if (!b) {
      this.need('pybricks.messaging', cls);
      b = this.names.take(ident(`${title}_box`, 'box'));
      this.boxes.set(k, b);
      this.note(undefined, L('블루투스 메시지는 파이썬에서 연결 방식이 달라요 — 맨 위 connection 줄을 서버 · 클라이언트에 맞게 고쳐 주세요', 'Bluetooth messages connect differently in Python — adjust the connection line at the top for server or client'));
    }
    return b;
  }
  boxRead(c: Ctx, n: BlockNode, key: string): E | null {
    const b = this.mailbox(c, n, key);
    return b ? atom(`${b}.read()`) : null;
  }

  // ── 블록 하나 ─────────────────────────────
  emit(c: Ctx, n: BlockNode, key: string): boolean {
    const L_ = c.lines;
    const F = (name: string) => this.inF(c, n, name);
    const B = (name: string) => this.inB(c, n, name);
    const S = (name: string) => this.inS(c, n, name);
    const outF = (name: string, e: E) => this.out(c, n, name, 'F', e);
    const outB = (name: string, e: E) => this.out(c, n, name, 'B', e);
    const outS = (name: string, e: E) => this.out(c, n, name, 'S', e);

    // 추가 블록: RGB 컬러 센서 — 파이썬 rgb() 는 0 ~ 100 이라 센서 값(4.4 배)으로 되돌림
    if (key === 'ColorSensorRGBValue' || key === 'ColorSensorRGBDect') {
      const d = this.sensorOf(c, n, 'ColorSensor');
      if (!d) return false;
      const names = ['Red', 'Green', 'Blue'];
      const dect = key === 'ColorSensorRGBDect';
      if (!dect && !names.some((nm) => this.outWired(c, n, nm))) return true;
      const v = this.tmp(c, 'rgb_data');
      this.assign(c, v, atom(`${d}.rgb()`));
      const val = (i: number): E => ({ s: `${v}[${i}] * 4.4`, p: P.mul });
      names.forEach((nm, i) => this.outWired(c, n, nm) && outF(nm, val(i)));
      if (dect && this.outWired(c, n, 'Result')) {
        const err = this.inF(c, n, 'Error_Amount');
        outB('Result', names.map((nm, i) => cmpE('<=', call('abs', atom(`${v}[${i}] * 4.4 - (${this.inF(c, n, nm + '_Range').s})`)), err)).reduce((a, b) => andOr('and', a, b)));
      }
      this.note(n, L('RGB 값은 파이썬에서 0 ~ 100 으로 읽어 4.4 를 곱했어요 — EV3 블록 값과 조금 다를 수 있어요', 'Python reads RGB as 0 to 100, so it is multiplied by 4.4; values may differ slightly from the EV3 block'));
      return true;
    }

    // 카메라(이 웹앱의 블록)
    const CAM: Record<string, [string, string[]]> = {
      Pixy2Signature: ['signature', ['Count', 'X', 'Y', 'Width', 'Height']],
      Pixy2Largest: ['largest', ['Signature', 'X', 'Y', 'Width', 'Height']],
      Pixy2ColorCode: ['color_code', ['Count', 'X', 'Y', 'Width', 'Height', 'Angle']],
      OpenMVBlob: ['blob', ['Count', 'X', 'Y', 'Width', 'Height']],
      OpenMVLine: ['line', ['Found', 'Angle', 'Offset']],
      OpenMVTag: ['tag', ['Number', 'X', 'Y', 'Angle']],
      OpenMVRead: ['read', [1, 2, 3, 4, 5, 6, 7, 8].map((i) => 'Value ' + i)],
    };
    if (CAM[key] || key === 'Pixy2Lamp') {
      const pixy = key.startsWith('Pixy2');
      const d = this.sensorOf(c, n, pixy ? 'Pixy2' : 'OpenMV');
      if (!d) return false;
      if (key === 'Pixy2Lamp') {
        L_.add(`${d}.lamp(${B('Lamp').s})`);
        return true;
      }
      const [fn, names] = CAM[key];
      const arg = key === 'Pixy2Signature' ? F('Signature').s : key === 'Pixy2ColorCode' ? String(this.constNum(c, n, 'Code') ?? 12) : '';
      const used = names.filter((nm) => this.outWired(c, n, nm));
      if (!used.length) return true;
      const v = this.tmp(c, pixy ? 'pixy_data' : 'camera_data');
      this.assign(c, v, atom(`${d}.${fn}(${arg})`));
      names.forEach((nm, i) => {
        if (nm === 'Found') outB(nm, cmpE('>', atom(`${v}[0]`), num(0)));
        else outF(nm, atom(`${v}[${i}]`));
      });
      return true;
    }

    // 한 모터
    const mm = /^(Medium)?Motor(Unlimited|Distance|DistanceRotations|Time|Stop)$/.exec(key);
    if (mm) {
      const m = this.motorOf(c, n);
      if (!m) return false;
      const medium = !!mm[1];
      if (mm[2] === 'Stop') {
        this.stopCall(c, n, m);
        return true;
      }
      const sp = this.speed(F('Speed'), medium);
      if (mm[2] === 'Unlimited') L_.add(`${m}.run(${sp.s})`);
      else if (mm[2] === 'Time') L_.add(`${m}.run_time(${sp.s}, ${bin('*', F('Seconds'), num(1000)).s}${this.then(c, n)})`);
      else {
        const deg = mm[2] === 'Distance' ? F('Degrees') : bin('*', F('Rotations'), num(360));
        L_.add(`${m}.run_angle(${sp.s}, ${deg.s}${this.then(c, n)})`);
      }
      return true;
    }
    // 두 모터(조향 · 탱크)
    const mv = /^Move(Tank)?(Unlimited|Mode|Distance|DistanceRotations|Time|Stop)$/.exec(key);
    if (mv) return this.move(c, n, !!mv[1], mv[2]);

    switch (key) {
      case 'StartBlockTest':
        return true;
      case 'RawMotorOn': {
        const m = this.motorOf(c, n);
        if (!m) return false;
        L_.add(`${m}.dc(${F('Power').s})`);
        return true;
      }
      case 'RotationReset': {
        const m = this.motorOf(c, n);
        if (!m) return false;
        L_.add(`${m}.reset_angle(0)`);
        return true;
      }
      case 'GyroReset': {
        const g = this.sensorOf(c, n, 'GyroSensor');
        if (!g) return false;
        L_.add(`${g}.reset_angle(0)`);
        return true;
      }
      case 'GyroAngleAndRate': {
        const g = this.sensorOf(c, n, 'GyroSensor');
        if (!g) return false;
        outF('Angle', atom(`${g}.angle()`));
        outF('Rate', atom(`${g}.speed()`));
        return true;
      }
      case 'TouchValue': {
        const t = this.sense(c, n, 'TouchSensor', 'pressed()');
        if (!t) return false;
        outB('State', t);
        return true;
      }
      case 'TimerReset': {
        const no = this.constNum(c, n, 'Timer');
        if (no === null) return false;
        L_.add(`${this.timer(Math.max(1, Math.min(8, Math.round(no))))}.reset()`);
        return true;
      }
      case 'IRRemote': {
        const v = this.remote(c, n);
        if (!v) return false;
        outF('Button', v);
        return true;
      }
      case 'IRRemoteCompare': {
        const v = this.cond(c, n, key);
        if (!v) return false;
        outB('Result', v);
        return true;
      }
      // 화면
      case 'DisplayString':
      case 'DisplayStringGrid': {
        this.clearScreen(c, n);
        const grid = key === 'DisplayStringGrid';
        const x = grid ? bin('*', F('Column'), num(8)) : F('X');
        const y = grid ? bin('*', F('Row'), num(10)) : F('Y');
        // EV3 Lab 글자 크기 0 보통 · 1 굵게 · 2 크게 — 파이썬은 보통 · 크게 두 가지
        const size = this.constNum(c, n, 'Size');
        const big = size === 2;
        if (size === null) this.note(n, L('글자 크기를 와이어로 받으면 파이썬에서는 보통 크기로 써요', 'A wired text size becomes the normal size in Python'));
        if (size === 1) this.note(n, L('굵은 글자는 파이썬에 없어 보통 글자로 써요', 'Bold text is not in Python, so it uses normal text'));
        if (big) {
          this.need('pybricks.media.ev3dev', 'Font');
          L_.add('ev3.screen.set_font(Font(size=16))');
        }
        const inv = B('Invert Color');
        if (inv.b !== false) this.need('pybricks.parameters', 'Color');
        L_.add(`ev3.screen.draw_text(${x.s}, ${y.s}, ${S('Text').s}${inv.b === false ? '' : inv.b ? ', text_color=Color.WHITE' : `, text_color=Color.WHITE if ${wrap(inv, P.or)} else Color.BLACK`})`);
        if (big) L_.add('ev3.screen.set_font(Font(size=10))');
        return true;
      }
      case 'DisplayClear':
        L_.add('ev3.screen.clear()');
        return true;
      case 'DisplayLine':
        this.clearScreen(c, n);
        L_.add(`ev3.screen.draw_line(${F('X1').s}, ${F('Y1').s}, ${F('X2').s}, ${F('Y2').s}${this.inkArg(c, n)})`);
        return true;
      case 'DisplayCircle':
        this.clearScreen(c, n);
        L_.add(`ev3.screen.draw_circle(${F('X').s}, ${F('Y').s}, ${F('Radius').s}${this.fillArg(c, n)}${this.inkArg(c, n)})`);
        return true;
      case 'DisplayRect':
        this.clearScreen(c, n);
        L_.add(`ev3.screen.draw_box(${F('X').s}, ${F('Y').s}, ${bin('+', F('X'), F('Width')).s}, ${bin('+', F('Y'), F('Height')).s}${this.fillArg(c, n)}${this.inkArg(c, n)})`);
        return true;
      case 'DisplayPoint':
        this.clearScreen(c, n);
        L_.add(`ev3.screen.draw_pixel(${F('X').s}, ${F('Y').s}${this.inkArg(c, n)})`);
        return true;
      case 'DisplayFile': {
        if (this.wired(c, n, 'Filename')) return false;
        this.clearScreen(c, n);
        L_.add(`ev3.screen.draw_image(${F('X').s}, ${F('Y').s}, ${str(this.raw(n, 'Filename') ?? '').s})`);
        return true;
      }
      // 소리 · 빛
      case 'PlayTone':
      case 'PlayNote': {
        this.setVolume(c, n);
        let f: E;
        if (key === 'PlayNote') {
          if (this.wired(c, n, 'Note')) return false;
          f = num(noteFreq(this.raw(n, 'Note') ?? 'A4') || 440);
        } else f = F('Frequency');
        this.playType(c, n);
        L_.add(`ev3.speaker.beep(${f.s}, ${bin('*', F('Duration'), num(1000)).s})`);
        return true;
      }
      case 'PlaySoundFile': {
        if (this.wired(c, n, 'Name')) return false;
        this.setVolume(c, n);
        this.playType(c, n);
        L_.add(`ev3.speaker.play_file(${str(this.raw(n, 'Name') ?? '').s})`);
        return true;
      }
      case 'PlaySoundStop':
        this.note(n, L('소리 멈추기는 파이썬에 없어요 — 지웠어요', 'Python has no stop-sound command — removed'));
        L_.add(L('# (소리 멈추기 — 파이썬에는 없어요)', '# (stop sound — not in Python)'));
        return true;
      case 'LedOn': {
        const col = this.constNum(c, n, 'Color');
        if (col === null) return false;
        this.need('pybricks.parameters', 'Color');
        const pulse = B('Pulse');
        if (pulse.b !== false) this.note(n, L('깜빡임은 파이썬에 없어 그냥 켜기로 바꿨어요', 'Pulsing is not in Python, so the light just turns on'));
        L_.add(`ev3.light.on(${LED_COLORS[col] ?? LED_COLORS[0]})`);
        return true;
      }
      case 'LedOff':
        L_.add('ev3.light.off()');
        return true;
      case 'LedReset':
        this.need('pybricks.parameters', 'Color');
        L_.add('ev3.light.on(Color.GREEN)');
        return true;
      // 계산
      case 'Arithmetic_Add':
        outF('Result', bin('+', F('X'), F('Y')));
        return true;
      case 'Arithmetic_Subtract':
        outF('Result', bin('-', F('X'), F('Y')));
        return true;
      case 'Arithmetic_Multiply':
        outF('Result', bin('*', F('X'), F('Y')));
        return true;
      case 'Arithmetic_Divide':
        outF('Result', bin('/', F('X'), F('Y')));
        return true;
      case 'Arithmetic_AbsoluteValue':
        outF('Result', absE(F('X')));
        return true;
      case 'Arithmetic_SquareRoot':
        this.mods.add('math');
        outF('Result', call('math.sqrt', F('X')));
        return true;
      case 'Arithmetic_Power':
        outF('Result', bin('**', F('Base'), F('Exponent')));
        return true;
      case 'Round_Nearest':
        outF('Output Result', call('round', F('Input')));
        return true;
      case 'Round_Up':
        this.mods.add('math');
        outF('Output Result', call('math.ceil', F('Input')));
        return true;
      case 'Round_Down':
        this.mods.add('math');
        outF('Output Result', call('math.floor', F('Input')));
        return true;
      case 'Round_Truncate': {
        const d = F('Number of Decimals');
        const k = d.n !== undefined ? num(Math.pow(10, Math.round(d.n))) : bin('**', num(10), call('int', d));
        outF('Output Result', bin('/', call('int', bin('*', F('Input'), k)), k));
        return true;
      }
      case 'Comparison_Equal':
      case 'Comparison_NotEqual':
      case 'Comparison_Greater':
      case 'Comparison_GreaterEqual':
      case 'Comparison_Less':
      case 'Comparison_LessEqual': {
        const op = { Equal: '==', NotEqual: '!=', Greater: '>', GreaterEqual: '>=', Less: '<', LessEqual: '<=' }[key.slice(11)]!;
        outB('Result', cmpE(op, F('x'), F('y')));
        return true;
      }
      case 'Boolean_And':
        outB('Result', andOr('and', B('A'), B('B')));
        return true;
      case 'Boolean_Or':
        outB('Result', andOr('or', B('A'), B('B')));
        return true;
      case 'Boolean_XOr':
        outB('Result', cmpE('!=', B('A'), B('B')));
        return true;
      case 'Boolean_Not':
        outB('Result', notE(B('A')));
        return true;
      case 'InsideRange':
      case 'OutsideRange': {
        const x = F('Test Value');
        const r = { s: `${wrap(F('Lower Bound'), P.add)} <= ${wrap(x, P.add)} <= ${wrap(F('Upper Bound'), P.add)}`, p: P.cmp };
        outB('Result', key === 'InsideRange' ? r : notE(r));
        return true;
      }
      case 'RandomSingle':
        this.mods.add('random');
        outF('Number', call('random.randint', this.intE(F('Lower')), this.intE(F('Upper'))));
        return true;
      case 'RandomBoolean':
        this.mods.add('random');
        outB('Result', cmpE('<', call('random.randint', num(0), num(99)), F('Percent True')));
        return true;
      case 'ConcatenateStrings':
      {
        const parts = [S('A'), S('B'), S('C')].filter((x) => x.s !== '""');
        outS('Result', parts.length ? parts.reduce((a, b) => bin('+', a, b)) : str(''));
      }
        return true;
      // 배열(값처럼 — 와이어마다 따로)
      case 'ArrayBuild':
      case 'ArrayBuildBoolean': {
        const bl = key.endsWith('Boolean');
        const a = this.in(c, n, bl ? 'arrayInBoolean' : 'arrayInNumeric', bl ? 'AB' : 'AF');
        const v = bl ? B('valueIn') : F('valueIn');
        this.out(c, n, bl ? 'arrayOutBoolean' : 'arrayOutNumeric', bl ? 'AB' : 'AF', bin('+', a, atom(`[${v.s}]`)));
        return true;
      }
      case 'ArrayReadAtIndex':
      case 'ArrayReadAtIndexBoolean': {
        const bl = key.endsWith('Boolean');
        const a = this.in(c, n, bl ? 'arrayInBoolean' : 'arrayInNumeric', bl ? 'AB' : 'AF');
        this.out(c, n, 'valueOut', bl ? 'B' : 'F', atom(`${wrap(a, P.atom)}[${this.intE(F('Index')).s}]`));
        return true;
      }
      case 'ArrayWriteAtIndex':
      case 'ArrayWriteAtIndexBoolean': {
        const bl = key.endsWith('Boolean');
        const a = this.in(c, n, bl ? 'arrayInBoolean' : 'arrayInNumeric', bl ? 'AB' : 'AF');
        const outName = bl ? 'arrayOutBoolean' : 'arrayOutNumeric';
        const v = bl ? B('valueIn') : F('valueIn');
        const name = this.out(c, n, outName, bl ? 'AB' : 'AF', atom(`${wrap(a, P.atom)}.copy()`));
        if (name) L_.add(`${name}[${this.intE(F('Index')).s}] = ${v.s}`);
        return true;
      }
      case 'ArrayGetSize':
      case 'ArrayGetSizeBoolean': {
        const bl = key.endsWith('Boolean');
        outF('Size', call('len', this.in(c, n, bl ? 'arrayInBoolean' : 'arrayInNumeric', bl ? 'AB' : 'AF')));
        return true;
      }
      // 변수 · 상수
      case 'ToggleInterrupt': {
        const name = this.wired(c, n, 'InterruptName') ? null : this.raw(n, 'InterruptName') ?? '';
        if (name === null) return false;
        const lp = c.loops[c.loops.length - 1];
        if (lp && lp.name === name) {
          if (lp.flag) this.assign(c, lp.flag, bool(true));
          L_.add('break');
        } else this.assign(c, this.flag(name), bool(true));
        return true;
      }
      case 'StopBlock':
        this.mods.add('sys');
        L_.add('sys.exit()');
        return true;
      case 'KeepAlive':
        outF('Time until sleep (ms)', num(0));
        return true;
      case 'InvertMotor':
        this.note(n, L("모터 방향 뒤집기는 파이썬에서 Motor(…, positive_direction=Direction.COUNTERCLOCKWISE) 로 정해요 — 지웠어요", 'In Python, motor direction is set with Motor(…, positive_direction=Direction.COUNTERCLOCKWISE) — removed'));
        L_.add(L('# (모터 방향 뒤집기 — 파이썬은 Motor(…, positive_direction=…) 로)', '# (invert motor — in Python use Motor(…, positive_direction=…))'));
        return true;
      // 블루투스 메시지
      case 'SendMessage':
      case 'SendMessageNumeric':
      case 'SendMessageBoolean': {
        const box = this.mailbox(c, n, key);
        if (!box) return false;
        const vt = vtFromKey(key);
        L_.add(`${box}.send(${this.in(c, n, 'SentMessage', vt).s})`);
        return true;
      }
      case 'ReceiveMessage':
      case 'ReceiveMessageNumeric':
      case 'ReceiveMessageBoolean': {
        const r = this.boxRead(c, n, key);
        if (!r) return false;
        this.out(c, n, 'ReceivedMessage', vtFromKey(key), r);
        return true;
      }
      case 'BluetoothMessagingOn':
      case 'BluetoothMessagingOff':
        L_.add(L('# (블루투스 켜기 · 끄기 — 파이썬은 연결할 때 저절로)', '# (Bluetooth on/off — Python does this when it connects)'));
        return true;
      case 'BluetoothMessagingInitiate': {
        if (this.wired(c, n, 'Connect To')) return false;
        this.need('pybricks.messaging', 'BluetoothMailboxClient');
        this.connection = 'client';
        L_.add(`connection.connect(${str(this.raw(n, 'Connect To') ?? '').s})`);
        return true;
      }
    }
    if (/^Global(Get|Set|Const)/.test(key)) return this.variable(c, n, key);
    // 측정 · 비교 블록을 그냥 쓴 것 — 값만 내보냄
    const v = this.value(c, n, key);
    if (v) {
      for (const t of n.terms) if (t.dir === 'out' && t.type !== 'seq' && vtOf(t.type) === 'F') this.out(c, n, t.canon, 'F', v);
      return true;
    }
    if (this.isCompare(key)) {
      const r = this.cond(c, n, key);
      if (!r) return false;
      this.out(c, n, 'Result', 'B', r);
      return true;
    }
    return false;
  }
  connection: 'client' | 'server' | null = null;
  private isCompare(key: string): boolean {
    return /Compare/.test(key) || key === 'DistanceListen';
  }
  intE(e: E): E {
    return e.n !== undefined ? num(Math.trunc(e.n)) : call('int', e);
  }
  private clearScreen(c: Ctx, n: BlockNode): void {
    const cl = this.inB(c, n, 'Clear Screen');
    if (cl.b === false) return;
    if (cl.b === true) c.lines.add('ev3.screen.clear()');
    else c.lines.block(`if ${cl.s}:`, () => c.lines.add('ev3.screen.clear()'));
  }
  private inkArg(c: Ctx, n: BlockNode): string {
    const inv = this.inB(c, n, 'Invert Color');
    if (inv.b === false) return '';
    this.need('pybricks.parameters', 'Color');
    return inv.b ? ', color=Color.WHITE' : `, color=Color.WHITE if ${wrap(inv, P.or)} else Color.BLACK`;
  }
  private fillArg(c: Ctx, n: BlockNode): string {
    const f = this.inB(c, n, 'Fill');
    return f.b === false ? '' : `, fill=${f.s}`;
  }
  private setVolume(c: Ctx, n: BlockNode): void {
    const v = this.inF(c, n, 'Volume');
    if (v.n !== undefined && v.n === this.volume) return;
    c.lines.add(`ev3.speaker.set_volume(${v.s})`);
    this.volume = v.n ?? -1;
  }
  private playType(c: Ctx, n: BlockNode): void {
    const t = this.constNum(c, n, 'Play Type');
    if (t === 1) this.note(n, L("'한 번 재생(안 기다림)' 은 파이썬에서 끝날 때까지 기다려요", "'Play once' waits until the sound ends in Python"));
    if (t === 2) this.note(n, L("'되풀이 재생' 은 파이썬에서 한 번만 재생해요", "'Repeat' plays only once in Python"));
  }

  /** 조향 · 탱크 주행 → 두 모터 */
  private move(c: Ctx, n: BlockNode, tank: boolean, how: string): boolean {
    const p = this.ports(c, n, 'Ports', true);
    if (!p || p.list.length !== 2) return false;
    const [a, b] = p.list.map((x) => this.device('Motor', x, p.layer)!);
    const L_ = c.lines;
    if (how === 'Stop') {
      this.stopCall(c, n, a);
      this.stopCall(c, n, b);
      return true;
    }
    // 두 모터의 빠르기(%) 와 거리 비율(빠른 쪽 = 1)
    let sa: E, sb: E, ka: E, kb: E;
    if (tank) {
      const l = this.inF(c, n, 'Speed Left');
      const r = this.inF(c, n, 'Speed Right');
      [sa, sb] = [l, r];
      const most = l.n !== undefined && r.n !== undefined ? num(Math.max(Math.abs(l.n), Math.abs(r.n))) : call('max', absE(l), absE(r));
      ka = bin('/', absE(l), most);
      kb = bin('/', absE(r), most);
    } else {
      const s = this.inF(c, n, 'Steering');
      const sp = this.inF(c, n, 'Speed');
      // 조향 s > 0 이면 둘째 모터가 느려짐 — 느린 쪽 = 빠르기 × (1 − |s| / 50)
      const slow = bin('-', num(1), bin('/', absE(s), num(50)));
      const fa = s.n !== undefined ? (s.n < 0 ? slow : num(1)) : { s: `${wrap(slow, P.or)} if ${wrap(s, P.add)} < 0 else 1`, p: P.cond };
      const fb = s.n !== undefined ? (s.n > 0 ? slow : num(1)) : { s: `${wrap(slow, P.or)} if ${wrap(s, P.add)} > 0 else 1`, p: P.cond };
      sa = bin('*', sp, fa);
      sb = bin('*', sp, fb);
      ka = absE(fa);
      kb = absE(fb);
    }
    const da = this.speed(sa, false);
    const db = this.speed(sb, false);
    if (how === 'Unlimited' || how === 'Mode') {
      L_.add(`${a}.run(${da.s})`);
      L_.add(`${b}.run(${db.s})`);
      return true;
    }
    const then = this.then(c, n);
    const both = (fa: (m: string, sp: E, k: E, w: boolean) => string) => {
      // 둘 다 알면 빠른 쪽을 나중에(그 모터가 끝날 때까지 기다림)
      const known = ka.n !== undefined && kb.n !== undefined;
      if (known) {
        const order: [string, E, E][] = ka.n! <= kb.n! ? [[a, da, ka], [b, db, kb]] : [[b, db, kb], [a, da, ka]];
        if (order[0][2].n === 0) L_.add(`${order[0][0]}.${then.includes('COAST') ? 'stop' : 'hold'}()`);
        else L_.add(fa(order[0][0], order[0][1], order[0][2], false));
        L_.add(fa(order[1][0], order[1][1], order[1][2], true));
        return;
      }
      L_.add(fa(a, da, ka, false));
      L_.add(fa(b, db, kb, false));
      L_.block(`while not (${a}.done() and ${b}.done()):`, () => L_.add('wait(10)'));
    };
    if (how === 'Time') {
      const ms = bin('*', this.inF(c, n, 'Seconds'), num(1000));
      both((m, sp, _k, w) => `${m}.run_time(${sp.s}, ${ms.s}${then}${w ? '' : ', wait=False'})`);
      return true;
    }
    const deg = how === 'Distance' ? this.inF(c, n, 'Degrees') : bin('*', this.inF(c, n, 'Rotations'), num(360));
    both((m, sp, k, w) => `${m}.run_angle(${sp.s}, ${bin('*', deg, k).s}${then}${w ? '' : ', wait=False'})`);
    return true;
  }

  // ── 변수 ─────────────────────────────
  private variable(c: Ctx, n: BlockNode, key: string): boolean {
    if (this.wired(c, n, 'name')) return false;
    const raw = this.raw(n, 'name') ?? '';
    const vt: VT = /Boolean(Array)?$/.test(key) ? (key.endsWith('Array') ? 'AB' : 'B') : /String$/.test(key) ? 'S' : /NumericArray$/.test(key) ? 'AF' : 'F';
    if (key.startsWith('GlobalConst')) {
      this.out(c, n, 'valueOut', vt, this.in(c, n, 'valueIn', vt));
      return true;
    }
    const v = this.evVar(raw, vt);
    if (key.startsWith('GlobalGet')) {
      // 배열은 값처럼 — 이어 쓰면 원본이 바뀌지 않게 사본
      this.out(c, n, 'valueOut', vt, vt === 'AF' || vt === 'AB' ? atom(`${v}.copy()`) : atom(v));
      return true;
    }
    const val = this.in(c, n, 'valueIn', vt);
    if (!c.top) c.globals.add(v);
    c.lines.add(`${v} = ${val.s}`);
    return true;
  }
  evVar(raw: string, vt: VT): string {
    const k = vt + '\u0001' + raw;
    let v = this.evVars.get(k);
    if (!v) {
      v = this.names.take(ident(raw, 'variable'));
      this.evVars.set(k, v);
      this.inits.push(`${v} = ${this.zero(vt)}${ident(raw, '') !== raw ? `  # '${raw.replace(/\n/g, ' ')}'` : ''}`);
    }
    return v;
  }

  // ── 고급 수식 ─────────────────────────────
  private mathEq(c: Ctx, n: BlockNode): boolean {
    let e: MathExpr;
    try {
      e = parseExpr(this.raw(n, 'Equation') ?? '');
    } catch {
      return false;
    }
    const go = (x: MathExpr): E => {
      switch (x.t) {
        case 'num':
          return num(x.v);
        case 'var':
          return this.inF(c, n, { a: 'X', b: 'Y', c: 'C', d: 'D' }[x.v]);
        case 'neg':
          return neg(go(x.e));
        case 'bin':
          if (x.op === '%') return { s: `${wrap(go(x.l), P.mul)} % ${wrap(go(x.r), P.mul + 1)}`, p: P.mul };
          return bin(x.op === '^' ? '**' : x.op, go(x.l), go(x.r));
        case 'fn': {
          const a = go(x.e);
          this.mods.add('math');
          switch (x.f) {
            case 'abs':
              return absE(a);
            case 'round':
              return call('round', a);
            case 'sqrt':
            case 'floor':
            case 'ceil':
              return call('math.' + x.f, a);
            case 'log':
              return call('math.log10', a);
            case 'ln':
              return call('math.log', a);
            case 'sin':
            case 'cos':
            case 'tan':
              // EV3 는 각도(도)로 셈
              return call('math.' + x.f, call('math.radians', a));
            default:
              return call('math.degrees', call('math.' + x.f, a));
          }
        }
      }
    };
    this.out(c, n, 'Result', 'F', go(e));
    return true;
  }

  // ── 내 블록 ─────────────────────────────
  program(name: string): ProgramEntry | undefined {
    const low = name.toLowerCase();
    return this.proj.programs.find((p) => p.name.toLowerCase() === low || p.file.toLowerCase() === low);
  }
  private myDef(name: string) {
    const had = this.my.get(name);
    if (had) return had;
    const e = this.program(name);
    if (!e?.program || this.building.has(name)) return null;
    const g = new Graph(e.program.root);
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
    const fn = this.names.take(ident(name, 'my_block'));
    const def = { fn, inputs, outputs };
    this.my.set(name, def);
    this.building.add(name);
    const pnames = new Map<string, string>();
    for (const p of inputs) pnames.set(p.name, this.names.take(ident(p.name, 'value')));
    const outs = new Map<string, string>();
    for (const p of outputs) outs.set(p.name, this.names.take(ident(p.name, 'result')));
    const params = new Map<number, string>();
    for (const b of walkBlocks(e.program.root)) {
      if (b.accessor !== 'Input') continue;
      for (const t of b.terms) {
        if (t.dir !== 'out' || t.type === 'seq') continue;
        const s = g.slot(b, t);
        const p = pnames.get(t.canon);
        if (s && p) params.set(s.id, p);
      }
    }
    // 다른 줄(Thread)이 없으면 블록 안의 값은 함수 안 이름으로
    const start0 = e.program.root.nodes.find((x): x is BlockNode => x.kind === 'block' && /StartBlockTest$/.test(x.target));
    const local = start0 && !this.hasFork(g, g.chain(e.program.root, start0.id, 'SequenceOut')) ? new Map<number, string>() : undefined;
    const c: Ctx = { lines: new Lines(), g, params, globals: new Set(), top: false, loops: [], outs, local };
    c.lines.depth = 1;
    for (const p of outputs) this.assign(c, outs.get(p.name)!, atom(this.zero(p.vt)));
    const start = e.program.root.nodes.find((x): x is BlockNode => x.kind === 'block' && /StartBlockTest$/.test(x.target));
    if (start) this.steps(c, g.chain(e.program.root, start.id, 'SequenceOut'), e.program.root);
    const ret = outputs.length ? [`    return ${outputs.map((p) => outs.get(p.name)).join(', ')}`] : [];
    this.finishFn(`def ${fn}(${inputs.map((p) => pnames.get(p.name)).join(', ')}):`, c, ret);
    this.building.delete(name);
    return def;
  }
  private hasFork(g: Graph, steps: Step[]): boolean {
    for (const st of steps) {
      if (st.k === 'fork') return true;
      if (st.k === 'loop' && st.node.index && this.hasFork(g, g.chain(st.node.body, st.node.index.id, 'SequenceOut'))) return true;
      if (st.k === 'switch' && st.node.cases.some((k) => this.hasFork(g, g.chain(k, 'Output', 'SequenceTerminal')))) return true;
    }
    return false;
  }
  private callMy(c: Ctx, n: BlockNode, name: string): void {
    const def = this.myDef(name);
    if (!def) {
      this.todoBlock(c, n);
      return;
    }
    const args = def.inputs.map((p) => this.in(c, n, p.name, p.vt).s).join(', ');
    const outs = def.outputs.map((p) => {
      const t = this.term(n, p.name);
      const s = t && c.g.slot(n, t);
      if (!s) return '';
      this.wrote(c, s).add(s.id);
      const v = this.slotName(c, s, p.name);
      if (!c.top && this.isModuleName(c, v)) c.globals.add(v);
      return v;
    });
    if (outs.every((x) => !x)) c.lines.add(`${def.fn}(${args})`);
    else {
      // 쓰지 않는 출력도 받을 자리가 있어야 함(종류가 달라 '_' 하나로 받을 수 없음)
      const names = outs.map((x) => x || this.tmp(c, 'unused'));
      if (!c.top) names.forEach((x) => this.isModuleName(c, x) && c.globals.add(x));
      c.lines.add(`${names.join(', ')} = ${def.fn}(${args})`);
    }
  }
  private accessor(c: Ctx, n: BlockNode): void {
    this.blocks--;
    if (n.accessor !== 'Output' || !c.outs) return;
    for (const t of n.terms) {
      if (t.dir !== 'in' || t.type === 'seq') continue;
      const o = c.outs.get(t.canon);
      if (!o) continue;
      this.assign(c, o, this.in(c, n, t.canon, vtOf(t.type)));
    }
  }

  // ── 묶기 ─────────────────────────────
  program1(e: ProgramEntry): string {
    this.countPorts(e);
    const g = new Graph(e.program!.root);
    const main: Ctx = { lines: new Lines(), g, params: new Map(), globals: new Set(), top: true, loops: [] };
    const starts = e.program!.root.nodes.filter((x): x is BlockNode => x.kind === 'block' && /StartBlockTest$/.test(x.target));
    if (!starts.length) this.note(undefined, L('시작 블록이 없어요', 'No start block'));
    const extra = starts.slice(1).map((s) => this.task(main, g.chain(e.program!.root, s.id, 'SequenceOut'), e.program!.root));
    if (extra.length) {
      this.need('threading', 'Thread');
      for (const f of extra) main.lines.add(`Thread(target=${f}).start()`);
    }
    if (starts[0]) this.steps(main, g.chain(e.program!.root, starts[0].id, 'SequenceOut'), e.program!.root);

    const out: string[] = ['#!/usr/bin/env pybricks-micropython', `# ${L(`EV3 Lab 프로그램 '${e.name}' 을(를) 파이썬으로 바꾼 것`, `EV3 Lab program '${e.name}' converted to Python`)}`];
    if (this.notes.length || this.todo) out.push(`# ${L('확인할 곳은 맨 아래 주석을 보세요', 'See the notes at the bottom for things to check')}`);
    out.push('');
    const order = ['pybricks.hubs', 'pybricks.ev3devices', 'pybricks.iodevices', 'pybricks.parameters', 'pybricks.tools', 'pybricks.media.ev3dev', 'pybricks.messaging', 'threading'];
    for (const m of order) {
      const s = this.imports.get(m);
      if (s?.size) out.push(`from ${m} import ${[...s].sort().join(', ')}`);
    }
    for (const m of [...this.mods].sort()) out.push(`import ${m}`);
    out.push('', 'ev3 = EV3Brick()');
    const devs = [...this.devices.values()].sort((x, y) => x.layer - y.layer || (x.cls === 'Motor' ? 0 : 1) - (y.cls === 'Motor' ? 0 : 1) || x.port.localeCompare(y.port));
    for (const d of devs) out.push(`${d.name} = ${d.cls}(Port.${d.cls === 'Motor' ? d.port : 'S' + d.port}${d.layer ? `, brick=${d.layer + 1}` : ''})`);
    for (const [, t] of [...this.timers].sort((x, y) => x[0] - y[0])) out.push(`${t} = StopWatch()`);
    if (this.boxes.size) {
      const cls = this.connection === 'client' ? 'BluetoothMailboxClient' : 'BluetoothMailboxServer';
      this.need('pybricks.messaging', cls);
      out.push(`connection = ${cls}()${this.connection === 'client' ? '' : '  # ' + L('다른 브릭이 연결해 오기를 기다림 — 맨 아래 wait_for_connection( ) 을 쓰세요', 'waits for another brick — use wait_for_connection( )')}`);
      for (const [k, b] of this.boxes) {
        const vt = k[0];
        const cls2 = vt === 'F' ? 'NumericMailbox' : vt === 'B' ? 'LogicMailbox' : 'TextMailbox';
        out.push(`${b} = ${cls2}(${JSON.stringify(k.slice(1))}, connection)`);
      }
    }
    if (this.inits.length) out.push('', ...this.inits);
    for (const [, h] of this.helpers) out.push('', ...h.flatMap((l) => l.split('\n')));
    if (this.funcs.length) out.push('');
    for (const f of this.funcs) out.push(...f);
    out.push('', ...(main.lines.out.length ? main.lines.out : ['pass']));
    if (this.notes.length) {
      out.push('', `# ${L('── 확인할 곳 ──', '── Things to check ──')}`);
      for (const n of this.notes) out.push(`# - ${n}`);
    }
    return out.join('\n') + '\n';
  }
}

function vtFromKey(key: string): 'F' | 'B' | 'S' {
  if (/Numeric/.test(key)) return 'F';
  if (/Boolean/.test(key)) return 'B';
  return 'S';
}

/** 프로젝트의 프로그램 하나 → 파이썬 글 */
export function ev3ToPython(proj: Ev3Project, file: string): ToPyResult {
  const e = proj.programs.find((p) => p.file === file);
  if (!e?.program) return { src: '', notes: [e?.error ?? L('프로그램을 읽지 못했어요', "Couldn't read the program")], blocks: 0, todo: 0 };
  const t = new ToPy(proj);
  const src = t.program1(e);
  return { src: fixMessagingImports(src), notes: t.notes, blocks: t.blocks, todo: t.todo };
}

/** 메시지 연결 클래스는 끝에 정해져 import 줄을 다시 맞춤 */
function fixMessagingImports(src: string): string {
  const uses = ['BluetoothMailboxClient', 'BluetoothMailboxServer', 'NumericMailbox', 'LogicMailbox', 'TextMailbox'].filter((x) => new RegExp(`\\b${x}\\(`).test(src));
  if (!uses.length) return src;
  const line = `from pybricks.messaging import ${uses.sort().join(', ')}`;
  return /^from pybricks\.messaging import .*$/m.test(src) ? src.replace(/^from pybricks\.messaging import .*$/m, line) : src;
}
