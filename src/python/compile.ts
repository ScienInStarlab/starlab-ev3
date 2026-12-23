// 파이썬 → .rbf — EV3 기본 펌웨어가 그대로 실행하는 바이트코드. 펌웨어 · SD 카드를 바꾸지 않는다.
// 펌웨어 변수는 꼴이 정해져 있어서, 먼저 글 전체를 되풀이해 훑어 변수 · 함수의 꼴을 정하고(infer) 그다음 코드를 만든다.
// 파이썬과 다르게 정한 점은 docs/python.md 에 적는다.
import { type Arg, buildImage, Code, Frame, isVar, type Label, type ObjDef, type Ty, type Var } from '../compiler/asm';
import { noteFreq } from '../compiler/blocks';
import { L } from '../i18n';
import type { SensorKind } from '../sim/virtual-brick';
import { API, BRICK_PARTS, BUILTINS, ENUMS, MEDIA, moduleOf, MODULES } from './api';
import { type ClassDef, cloneDef, type CompFor, type Expr, type ExprOf, type FnDef, parsePython, plainName, type Pos, PyError, type Stmt } from './parse';

/** 글 변수 길이(끝 0 포함) */
const STR = 128;
const MAX_STR = STR - 1;
/** 큰 · 중간 모터가 속도 100 일 때 1초에 도는 각도 */
const DPS_LARGE = 1050;
const DPS_MEDIUM = 1560;
const ROWS = 12;
const ROW_H = 10;

export interface PyProblem {
  line: number;
  col: number;
  end: number;
  text: string;
}
export interface PyResult {
  rbf?: Uint8Array;
  errors: PyProblem[];
  warnings: PyProblem[];
  /** 가상 브릭에 꽂아 둘 센서(포트 1 ~ 4) */
  sensors: SensorKind[];
  /** 함께 보낼 소리 · 그림 */
  media: PyMedia[];
}
export interface PyMedia {
  kind: 'rsf' | 'rgf';
  /** 글에 적힌 이름(SoundFile.HELLO 면 HELLO) = 브릭에 둘 파일 이름 */
  name: string;
  line: number;
  /** 변수로 넘겨서, 쓰일 수도 있는 글자 */
  maybe?: boolean;
}
export interface PyOptions {
  /** 보관함에서 그림 · 소리 찾기 — 그림을 화면 가운데에 놓을 때 크기를 봄 */
  media?: (kind: 'rsf' | 'rgf', name: string) => Uint8Array | undefined;
}

interface ObjInfo {
  c: string;
  /** 같은 자리 = 같은 물건 */
  id: string;
  port?: number;
  /** 데이지체인 — 0 = 이 브릭, 1 ~ 3 = 이어 붙인 둘째 ~ 넷째 브릭 */
  layer?: number;
  dir?: number;
  /** 톱니 — 모터가 이만큼 돌면 끝 톱니가 1 */
  gear?: number;
  /** 기록 · 메시지 상자 이름 */
  name?: string;
  left?: ObjInfo;
  right?: ObjInfo;
  /** Thread — 맡길 함수 */
  fn?: Fn;
  /** 만드는 자리가 든 함수 */
  home?: Fn | null;
  /** 내가 만든 class 의 객체 */
  inst?: Inst;
}
/** 내가 만든 class */
interface Cls {
  def: ClassDef;
  base?: Cls;
  methods: Map<string, FnDef>;
  /** class 바로 안의 변수를 담는 자리(이름 찾기용 가짜 함수) */
  scope: Fn;
  made: boolean;
}
/**
 * 객체 — 펌웨어에는 메모리를 나눠 주는 기능이 없어서, 만드는 자리마다 하나씩 정해 두고
 * 메서드도 객체마다 따로 한 벌 만든다(모터 · 포트 · 다른 객체를 칸으로 가질 수 있음).
 */
interface Inst {
  cls: Cls;
  fields: Map<string, Info>;
  methods: Map<FnDef, Fn>;
  depth: number;
}
type T =
  | { k: 'int' | 'float' | 'bool' | 'str' | 'none' | 'color' | 'buttons' }
  | { k: 'list'; e: T | null }
  | { k: 'set'; e: T | null }
  /** (1, 'a') — 칸마다 꼴이 다를 수 있는 묶음. 담는 법은 목록과 같음 */
  | { k: 'tup'; ts: (T | null)[] }
  | { k: 'dict'; key: T | null; val: T | null }
  | { k: 'class'; n: string; c: Cls }
  | { k: 'super'; n: string; i: Inst; c: Cls | undefined }
  | { k: 'obj'; o: ObjInfo }
  | { k: 'enum'; c: string; v: number }
  | { k: 'enumcls' | 'cls' | 'mod' | 'api' | 'media'; n: string }
  | { k: 'fn'; f: Fn };
interface Val {
  a: Arg;
  t: T;
}
/** 되풀이에서 나오는 것의 꼴 · 값 — enumerate · zip · items 는 묶음 */
type Sh = T | null | Sh[];
type Item = Val | Item[];
interface Iter {
  test: (end: Label) => void;
  get: () => Item;
  step: () => void;
}
interface Info {
  n: string;
  t?: T;
  v?: Var;
  bad?: boolean;
  /** 목록 파라미터 — 부른 쪽 목록을 그대로 씀 */
  alias?: boolean;
}
interface Fn {
  def: FnDef;
  ps: Info[];
  vars: Map<string, Info>;
  globals: Set<string>;
  ret?: T;
  retBad?: boolean;
  retV?: Var;
  called: boolean;
  id?: number;
  busy?: boolean;
  /** 이 함수(lambda)를 만든 바깥 함수 — 그 변수도 보임 */
  outer?: Fn | null;
  /** nonlocal 로 적은 이름 — 바깥 함수의 변수를 씀 */
  up?: Set<string>;
  /** 안에서 만든 함수를 돌려줌 — 변수 자리가 겹치지 않게 부르는 자리마다 한 벌씩 만듦 */
  maker?: boolean;
  /** maker 를 부르는 자리마다 만든 것이 겹친 깊이 */
  depth?: number;
  /** 만들 때(def 를 지날 때) 셈해 둔 기본값 */
  dv?: (Info | undefined)[];
  own?: Own;
  /** 자기 자신을 다시 부름(재귀) */
  rec?: boolean;
  deep?: Deep;
  /** 메서드 — 이 객체의, 이 class 에 적힌 */
  inst?: Inst;
  cls?: Cls;
}
/**
 * 재귀 — 펌웨어는 함수마다 변수 자리가 하나뿐이라, 다시 부르기 전에 살아 있는 값을 쌓아 두고
 * 함수 처음으로 뛰었다가 끝나면 되돌린다. 목록은 손잡이만 쌓고 깊이마다 새 배열을 씀.
 */
interface Deep {
  top: Label;
  exit: Label;
  /** 어느 자리에서 다시 불렀나(0 = 밖에서) */
  cur: Var;
  /** 이 함수가 쓰는 자리 */
  mine: Set<Var>;
  /** 다시 부를 때 넘길 값 */
  next: (Var | undefined)[];
  calls: { go: Label; back: Label; live: Var[] }[];
}
/** 메서드를 객체마다 만들 때 붙는 것 */
interface Own {
  inst: Inst;
  cls: Cls;
  vars: Map<string, Info>;
}
interface ThreadInfo {
  id: number;
  on: Var;
  /** 맡긴 값 → 함수 칸(시작할 때 옮김) */
  args: { from: Var; to: Var }[];
  daemon: boolean;
}

const INT: T = { k: 'int' };
const FLOAT: T = { k: 'float' };
const BOOL: T = { k: 'bool' };
const STRT: T = { k: 'str' };
const NONE: T = { k: 'none' };
const COLOR: T = { k: 'color' };
const BUTTONS: T = { k: 'buttons' };
const BASIC: Record<string, T> = { int: INT, float: FLOAT, bool: BOOL, str: STRT, none: NONE, color: COLOR, buttons: BUTTONS };

function tname(t: T | undefined): string {
  if (!t) return L('모르는 값', 'unknown value');
  switch (t.k) {
    case 'int':
    case 'float':
      return L('숫자', 'number');
    case 'bool':
      return L('참/거짓', 'True/False');
    case 'str':
      return L('글자', 'text');
    case 'none':
      return L('없음(None)', 'None');
    case 'color':
      return L('색', 'color');
    case 'buttons':
      return L('눌린 버튼들', 'pressed buttons');
    case 'list':
      return L('목록', 'list');
    case 'tup':
      return L('묶음(튜플)', 'tuple');
    case 'set':
      return L('집합', 'set');
    case 'dict':
      return L('사전', 'dictionary');
    case 'obj':
      return t.o.c + (t.o.port !== undefined ? ` (Port.${portName(t.o.port)})` : '');
    case 'enum':
      return `${t.c}.${Object.keys(ENUMS[t.c]).find((k) => ENUMS[t.c][k] === t.v)}`;
    case 'fn':
      return L('함수', 'function');
    default:
      return t.n.replace(/^(builtin|tools)\./, '');
  }
}
function portName(p: number): string {
  return Object.keys(ENUMS.Port).find((k) => ENUMS.Port[k] === p) ?? '?';
}
/** 목록 · 집합 · 사전 — 펌웨어 배열 하나(사전은 키, 값, 키, 값 …) */
const isArr = (t: T | undefined): t is Extract<T, { k: 'list' | 'set' | 'dict' | 'tup' }> => t?.k === 'list' || t?.k === 'set' || t?.k === 'dict' || t?.k === 'tup';
/** 튜플의 칸을 모두 담을 꼴 — 섞여 있으면 null */
const oneOf = (ts: (T | null)[]): T | null | undefined => ts.reduce<T | null | undefined>((a, b) => (a === null ? null : joinE(a, b ?? undefined)), undefined);
/** 사전은 키의 목록처럼, 집합은 목록처럼 씀 */
const asList = (t: T | undefined): T | undefined => (t?.k === 'set' ? { k: 'list', e: t.e } : t?.k === 'dict' ? { k: 'list', e: t.key } : t?.k === 'tup' ? { k: 'list', e: oneOf(t.ts) ?? null } : t);
/** 튜플이 할 수 있는 것 */
const TUP = ['index', 'count'];
const isNum = (t: T | undefined): boolean => !!t && (t.k === 'int' || t.k === 'float' || t.k === 'bool');

/** 두 꼴을 함께 담을 꼴 — 안 되면 null */
function join(a: T | undefined, b: T | undefined): T | null | undefined {
  if (!a) return b;
  if (!b) return a;
  if (isNum(a) && isNum(b)) return a.k === 'float' || b.k === 'float' ? FLOAT : a.k === 'int' || b.k === 'int' ? INT : BOOL;
  if (a.k === 'none' && b.k === 'color') return b;
  if (b.k === 'none' && a.k === 'color') return a;
  if (a.k === 'tup' && b.k === 'tup' && a.ts.length === b.ts.length) {
    const ts = a.ts.map((x, i) => joinE(x ?? undefined, b.ts[i] ?? undefined));
    return ts.includes(null) ? null : { k: 'tup', ts: ts.map((x) => x ?? null) };
  }
  if ((a.k === 'tup' && (b.k === 'tup' || b.k === 'list')) || (a.k === 'list' && b.k === 'tup')) {
    if ([a, b].some((x) => x.k === 'tup' && oneOf(x.ts) === null)) return null;
    return join(asList(a), asList(b));
  }
  if (a.k !== b.k) return null;
  if ((a.k === 'list' && b.k === 'list') || (a.k === 'set' && b.k === 'set')) {
    const e = joinE(a.e ?? undefined, b.e ?? undefined);
    return e === null ? null : { k: a.k, e: e ?? null };
  }
  if (a.k === 'dict' && b.k === 'dict') {
    const key = joinE(a.key ?? undefined, b.key ?? undefined);
    const val = joinE(a.val ?? undefined, b.val ?? undefined);
    return key === null || val === null ? null : { k: 'dict', key: key ?? null, val: val ?? null };
  }
  if (a.k === 'obj' && b.k === 'obj') return a.o.id === b.o.id ? a : null;
  if (a.k === 'enum' && b.k === 'enum') return a.c === b.c && a.v === b.v ? a : null;
  if (a.k === 'fn' && b.k === 'fn') return a.f === b.f ? a : null;
  if ('n' in a && 'n' in b) return a.n === b.n ? a : null;
  return a;
}
/** 목록 · 사전 안에 담는 것끼리 — 튜플은 칸 수까지 같아야 하고 튜플과 목록은 섞지 못함(담는 법이 달라서) */
function joinE(a: T | undefined, b: T | undefined): T | null | undefined {
  if (a && b && (a.k === 'tup' || b.k === 'tup') && (a.k !== b.k || (a.k === 'tup' && b.k === 'tup' && a.ts.length !== b.ts.length))) return null;
  return join(a, b);
}
/** 바꿀 수 있는 목록 · 사전 · 집합이 들어 있나 */
const deep = (t: T | null | undefined): boolean => (t?.k === 'list' || t?.k === 'set' ? box(t.e) : t?.k === 'dict' ? box(t.key) || box(t.val) : t?.k === 'tup' ? t.ts.some(box) : false);
const box = (t: T | null | undefined): boolean => t?.k === 'list' || t?.k === 'set' || t?.k === 'dict' || deep(t);
/** 목록 · 사전 · 집합을 바꾸는 명령 */
const CHANGES = new Set(['append', 'extend', 'insert', 'remove', 'reverse', 'sort', 'pop', 'clear', 'add', 'discard', 'update', 'shuffle']);
function same(a: T | undefined, b: T | undefined): boolean {
  if (a === b) return true;
  if (!a || !b || a.k !== b.k) return false;
  if ((a.k === 'list' && b.k === 'list') || (a.k === 'set' && b.k === 'set')) return same(a.e ?? undefined, b.e ?? undefined);
  if (a.k === 'tup' && b.k === 'tup') return a.ts.length === b.ts.length && a.ts.every((x, i) => same(x ?? undefined, b.ts[i] ?? undefined));
  if (a.k === 'dict' && b.k === 'dict') return same(a.key ?? undefined, b.key ?? undefined) && same(a.val ?? undefined, b.val ?? undefined);
  return join(a, b) !== null;
}

/** 식 · 문장 안의 식을 모두 */
function eachExpr(e: Expr | undefined, f: (e: Expr) => void): void {
  if (!e) return;
  f(e);
  const go = (x: Expr) => eachExpr(x, f);
  switch (e.t) {
    case 'fstr':
      for (const p of e.parts) if (typeof p !== 'string') go(p.e);
      return;
    case 'list':
    case 'set':
      return e.items.forEach(go);
    case 'dict':
      for (const x of e.items) {
        go(x.k);
        go(x.v);
      }
      return;
    case 'neg':
    case 'not':
    case 'walrus':
      return go(e.e);
    case 'bin':
    case 'logic':
      go(e.l);
      return go(e.r);
    case 'cmp':
      go(e.l);
      return e.rest.forEach((r) => go(r.e));
    case 'call':
      go(e.f);
      e.args.forEach(go);
      return e.kw.forEach((k) => go(k.e));
    case 'attr':
      return go(e.o);
    case 'idx':
      go(e.o);
      return go(e.i);
    case 'slice':
      for (const x of [e.o, e.a, e.b, e.c]) if (x) go(x);
      return;
    case 'comp':
      for (const x of e.fors) {
        go(x.it);
        x.ifs.forEach(go);
      }
      if (e.k) go(e.k);
      return go(e.e);
    case 'cond':
      go(e.c);
      go(e.a);
      return go(e.b);
  }
}
/** 안에서 만든 함수나 lambda 를 돌려주는 함수인가 */
function givesFn(d: FnDef): boolean {
  const ns = new Set<string>();
  const isFn = (e: Expr): boolean => e.t === 'name' && (!!e.lam || ns.has(e.n));
  for (const s of eachStmt(d.body)) {
    if (s.t === 'def') ns.add(s.n);
    else if (s.t === 'assign' && isFn(s.e)) s.to.flatMap(targets).forEach((n) => ns.add(n));
    else if (s.t === 'return' && s.e && isFn(s.e)) return true;
  }
  return false;
}
/** 언제 셈해도 같은 값 */
const fixed = (e: Expr): boolean => ['num', 'str', 'bool', 'none'].includes(e.t) || (e.t === 'neg' && fixed(e.e));
/** 한 문장 + 그 안의 문장들(함수 안은 빼고) */
function* eachStmt(ss: Stmt[]): Generator<Stmt> {
  for (const s of ss) {
    yield s;
    if (s.t === 'if') {
      yield* eachStmt(s.a);
      yield* eachStmt(s.b);
    } else if (s.t === 'while' || s.t === 'for') yield* eachStmt(s.body);
  }
}
function stmtExprs(s: Stmt): Expr[] {
  switch (s.t) {
    case 'expr':
      return [s.e];
    case 'assign':
      return [...s.to, s.e];
    case 'aug':
      return [s.to, s.e];
    case 'if':
    case 'while':
      return [s.c];
    case 'for':
      return [s.it];
    case 'return':
      return s.e ? [s.e] : [];
    case 'del':
      return s.to;
    default:
      return [];
  }
}
function targets(to: Expr): string[] {
  return to.t === 'name' ? [to.n] : to.t === 'list' ? to.items.flatMap(targets) : [];
}
function near(n: string, names: Iterable<string>): string | undefined {
  let best: string | undefined;
  let bd = 3;
  const a = n.toLowerCase();
  for (const x of names) {
    const b = x.toLowerCase();
    if (Math.abs(a.length - b.length) >= bd) continue;
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const nx = [i];
      for (let j = 1; j <= b.length; j++) nx[j] = Math.min(row[j] + 1, nx[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = nx;
    }
    if (row[b.length] < bd && row[b.length] < Math.max(2, a.length / 2 + 0.5)) {
      bd = row[b.length];
      best = x;
    }
  }
  return best;
}
const bytes = (s: string): number => new TextEncoder().encode(s).length;

class PyCompiler {
  constructor(private opt: PyOptions = {}) {}
  errors: PyProblem[] = [];
  warnings: PyProblem[] = [];
  sensors: SensorKind[] = ['none', 'none', 'none', 'none'];
  /** 이어 붙인 브릭의 센서 — 층 × 10 + 칸 */
  private chained = new Map<number, SensorKind>();
  private G = new Frame(true);
  private c = new Code();
  private init = new Code();
  private objs: ObjDef[] = [];
  private globals = new Map<string, Info>();
  private fns: Fn[] = [];
  private fn: Fn | null = null;
  private loops: { brk: Label; cont: Label }[] = [];
  private changed = false;
  private usesMotor = false;
  /** 모터를 쓴 브릭 층 — 끝날 때 모두 멈춤 */
  private motorLayers = new Set<number>([0]);

  // ── 알림 ─────────────────────────────
  private fail(p: Pos, text: string): never {
    throw new PyError(p.line, p.col, text, p.end);
  }
  private report(e: unknown): void {
    if (!(e instanceof PyError)) throw e;
    if (!this.errors.some((x) => x.line === e.line && x.col === e.col)) this.errors.push({ line: e.line, col: e.col, end: e.end, text: plainName(e.message) });
  }
  private warn(p: Pos, text: string): void {
    if (!this.warnings.some((x) => x.line === p.line && x.text === text)) this.warnings.push({ line: p.line, col: p.col, end: p.end, text });
  }

  // ── 이름 ─────────────────────────────
  private look(n: string): Info | undefined {
    for (let f = this.fn; f && !f.globals.has(n); f = f.outer ?? null) {
      const v = f.vars.get(n);
      if (v) return v;
    }
    const g = this.globals.get(n);
    if (g) return g;
    if (BUILTINS.includes(n)) return { n, t: { k: 'api', n: 'builtin.' + n } };
    return undefined;
  }
  /** 바깥 변수를 바꾸려던 것 같으면 global · nonlocal 을 알려 줌 */
  private outside(n: string): string {
    if (!this.fn?.vars.has(n)) return '';
    const k = this.around(this.fn.outer).some((f) => f.vars.get(n)?.t) ? 'nonlocal' : this.globals.get(n)?.t ? 'global' : '';
    return k && L(` — 바깥 변수를 바꾸려면 함수 첫 줄에  ${k} ${n}  을 적어 주세요`, ` — to change the outside variable, add  ${k} ${n}  as the first line of the function`);
  }
  /** 이 함수와 그 바깥 함수들 */
  private around(f: Fn | null | undefined): Fn[] {
    const out: Fn[] = [];
    for (; f; f = f.outer) out.push(f);
    return out;
  }
  private noName(e: ExprOf<'name'>): never {
    const m = moduleOf(e.n);
    if (m) this.fail(e, L(`'${e.n}' 을(를) 쓰려면 맨 위에  from ${m} import ${e.n}  을 적어 주세요`, `To use '${e.n}', add  from ${m} import ${e.n}  at the top`));
    if (MODULES[e.n]) this.fail(e, L(`'${e.n}' 을(를) 쓰려면 맨 위에  import ${e.n}  을 적어 주세요`, `To use '${e.n}', add  import ${e.n}  at the top`));
    const hint = near(e.n, [...this.around(this.fn).flatMap((f) => [...f.vars.keys()]), ...this.globals.keys(), ...BUILTINS, 'True', 'False', 'None']);
    this.fail(e, L(`'${e.n}' 이(가) 무엇인지 몰라요`, `'${e.n}' is not defined`) + (hint ? L(` — 혹시 '${hint}' 인가요?`, ` — did you mean '${hint}'?`) : ''));
  }

  private collect(ss: Stmt[]): void {
    const put = (n: string, t?: T) => {
      const i = this.globals.get(n);
      if (i) {
        if (t) i.t = t;
      } else this.globals.set(n, { n, t });
    };
    const name = (key: string): T => (MEDIA[key] ? { k: 'media', n: key } : ENUMS[key] && !API[key] ? { k: 'enumcls', n: key } : /^math\.(pi|e)$/.test(key) ? FLOAT : key.includes('.') ? { k: 'api', n: key } : { k: 'cls', n: key });
    // 식 안의 lambda · 한 줄 목록 변수
    const inside = (es: Expr[], f: Fn | null) => {
      for (const e of es)
        eachExpr(e, (x) => {
          if (x.t === 'name' && x.lam) addFn(x.lam, f);
          if (x.t === 'walrus' && !f?.globals.has(x.to.n) && !f?.up!.has(x.to.n) && !f?.vars.has(x.to.n)) f ? f.vars.set(x.to.n, { n: x.to.n }) : put(x.to.n);
          if (x.t === 'comp') for (const c of x.fors) for (const n of targets(c.to)) f ? f.vars.set(n, { n }) : put(n);
        });
    };
    const later: (() => void)[] = [];
    const addFn: typeof this.addFn = (this.addFn = (s, outer, own, hide) => {
      const fn: Fn = { def: s, ps: s.ps.map((p) => ({ n: p.n })), globals: new Set(), called: false, outer, own, up: new Set(), maker: givesFn(s), inst: own?.inst, cls: own?.cls, vars: new Map() };
      for (const p of fn.ps) fn.vars.set(p.n, p);
      if (own?.vars) for (const [n, i] of own.vars) fn.vars.set(n, i);
      inside(s.ps.flatMap((p) => p.def ?? []), outer);
      for (const b of eachStmt(s.body)) if (b.t === 'global') b.ns.forEach((n) => (fn.globals.add(n), put(n)));
      for (const b of eachStmt(s.body))
        if (b.t === 'nonlocal')
          this.safely(() => {
            for (const n of b.ns) {
              if (fn.globals.has(n) || fn.vars.has(n)) this.fail(b, L(`'${n}' 은(는) 이 함수의 칸이거나 global 이라 nonlocal 로 쓸 수 없어요`, `'${n}' is a parameter or global here, so it cannot be nonlocal`));
              fn.up!.add(n);
              // 바깥 함수를 다 읽은 뒤에 봄
              later.push(() => {
                if (!this.around(outer).some((f) => f.vars.has(n) && !f.up!.has(n))) this.fail(b, L(`바깥 함수에 '${n}' 이(가) 없어요${this.globals.has(n) ? ` — 맨 바깥 변수는 global ${n} 로 적어요` : ''}`, `The outer function has no '${n}'${this.globals.has(n) ? ` — use global ${n} for a variable outside all functions` : ''}`));
              });
            }
          });
      for (const b of eachStmt(s.body)) {
        const ns = b.t === 'assign' ? b.to.flatMap(targets) : b.t === 'aug' || b.t === 'for' ? targets(b.to) : [];
        for (const n of ns) if (!fn.globals.has(n) && !fn.up!.has(n) && !fn.vars.has(n)) fn.vars.set(n, { n });
        if (b.t === 'def' || b.t === 'class' || b.t === 'import' || b.t === 'from') this.safely(() => visit(b, fn));
        inside(stmtExprs(b), fn);
      }
      this.fns.push(fn);
      if (hide || own) return fn;
      const t: T = { k: 'fn', f: fn };
      if (!outer || /^lambda#/.test(s.n) || outer.globals.has(s.n)) put(s.n, t);
      else {
        const i = outer.vars.get(s.n);
        if (i) i.t = t;
        else outer.vars.set(s.n, { n: s.n, t });
      }
      return fn;
    });
    const visit = (s: Stmt, f: Fn | null) => {
      if (s.t === 'import') {
        if (!MODULES[s.mod]) this.fail(s, this.noModule(s.mod));
        if (s.mod.includes('.')) this.fail(s, L(`from ${s.mod} import …  꼴로 적어 주세요`, `Write it as  from ${s.mod} import …`));
        put(s.as ?? s.mod, { k: 'mod', n: s.mod });
      } else if (s.t === 'from') {
        const m = MODULES[s.mod];
        if (!m) this.fail(s, this.noModule(s.mod));
        for (const x of s.names) {
          if (x.n === '*') {
            for (const k of Object.keys(m)) put(k, name(m[k]));
            continue;
          }
          if (!m[x.n]) {
            const h = near(x.n, Object.keys(m));
            this.fail(s, L(`${s.mod} 에는 '${x.n}' 이(가) 없거나 아직 지원하지 않아요`, `'${x.n}' is not in ${s.mod}, or is not supported yet`) + (h ? L(` — 혹시 '${h}' 인가요?`, ` — did you mean '${h}'?`) : ''));
          }
          put(x.as ?? x.n, name(m[x.n]));
          if (/^math\.(pi|e)$/.test(m[x.n])) this.globals.get(x.as ?? x.n)!.v = undefined;
          if (/^math\.(pi|e)$/.test(m[x.n])) this.consts.set(x.as ?? x.n, m[x.n] === 'math.pi' ? Math.PI : Math.E);
        }
      } else if (s.t === 'def') {
        if (f?.ps.some((p) => p.n === s.n) || f?.up!.has(s.n)) this.fail(s, L(`'${s.n}' 이름은 이미 쓰고 있어요`, `The name '${s.n}' is already used`));
        if ((f && !f.globals.has(s.n) ? f.vars : this.globals).get(s.n)?.t?.k === 'fn') this.fail(s, L(`함수 '${s.n}' 을(를) 두 번 만들었어요`, `Function '${s.n}' is defined twice`));
        addFn(s, f);
      } else if (s.t === 'class') {
        if (f) this.fail(s, L('함수 안에 class 를 만드는 것은 지원하지 않아요 — 밖에 적어 주세요', 'A class inside a function is not supported — put it outside'));
        if (this.globals.get(s.n)?.t) this.fail(s, L(`'${s.n}' 이름은 이미 쓰고 있어요`, `The name '${s.n}' is already used`));
        let base: Cls | undefined;
        if (s.base && !(s.base.t === 'name' && s.base.n === 'object')) {
          const b = s.base.t === 'name' ? this.globals.get(s.base.n)?.t : undefined;
          if (b?.k !== 'class') this.fail(s.base, L('위에서 만든 내 class 만 물려받을 수 있어요 — Motor 같은 것은 self.motor = Motor(…) 로 담아 쓰세요', 'You can only inherit from your own class defined above — keep things like Motor inside with self.motor = Motor(…)'));
          base = b.c;
        }
        const methods = new Map<string, FnDef>();
        const vars = new Map<string, Info>();
        for (const b of s.body) {
          if (b.t === 'def') methods.set(b.n, b);
          if (b.t === 'assign') for (const n of b.to.flatMap(targets)) vars.set(n, { n });
        }
        const scope: Fn = { def: { t: 'def', n: s.n, ps: [], body: s.body.filter((b) => b.t === 'assign'), line: s.line, col: s.col, end: s.end }, ps: [], vars, globals: new Set(), called: true };
        inside(scope.def.body.flatMap(stmtExprs), scope);
        const c: Cls = { def: s, base, methods, scope, made: false };
        this.classes.push(c);
        put(s.n, { k: 'class', n: s.n, c });
      } else {
        const ns = s.t === 'assign' ? s.to.flatMap(targets) : s.t === 'aug' || s.t === 'for' ? targets(s.to) : [];
        for (const n of ns) put(n);
        inside(stmtExprs(s), null);
      }
    };
    for (const s of eachStmt(ss)) this.safely(() => visit(s, null));
    for (const f of later) this.safely(f);
  }
  private classes: Cls[] = [];
  /** hide — 이름을 붙이지 않음(한 벌 더 만든 것) */
  private addFn!: (s: FnDef, outer: Fn | null, own?: Own, hide?: boolean) => Fn;
  /** 함수를 돌려주는 함수(maker)는 부르는 자리마다 따로 — make(1) 과 make(10) 의 변수가 섞이지 않게 */
  private makers = new Map<object, Fn>();
  private at(f: Fn, e: ExprOf<'call'>): Fn {
    if (!f.maker) return f;
    const had = this.makers.get(e);
    if (had) return had;
    const depth = Math.max(0, ...this.around(this.fn).map((x) => x.depth ?? 0)) + 1;
    if (depth > 8) {
      f.maker = false;
      this.report(new PyError(e.line, e.col, L(`함수 '${f.def.n}' 이(가) 자기 자신을 다시 불러요 — EV3 에서는 안 돼요`, `Function '${f.def.n}' calls itself — this does not work on the EV3`), e.end));
      return f;
    }
    const m = this.addFn(cloneDef(f.def), f.outer ?? null, f.own, true);
    m.depth = depth;
    this.makers.set(e, m);
    this.changed = true;
    return m;
  }

  // ── class ─────────────────────────────
  /** 물려받은 것까지 차례로 */
  private *line(c: Cls | undefined): Generator<Cls> {
    for (; c; c = c.base) yield c;
  }
  private classVar(c: Cls | undefined, n: string): Info | undefined {
    for (const x of this.line(c)) if (x.scope.vars.has(n)) return x.scope.vars.get(n);
    return undefined;
  }
  private method(i: Inst, c: Cls | undefined, n: string): Fn | undefined {
    for (const x of this.line(c)) if (x.methods.has(n)) return i.methods.get(x.methods.get(n)!);
    return undefined;
  }
  private insts = new Map<object, ObjInfo>();
  /** 이 자리에서 만드는 객체 */
  private instance(c: Cls, e: ExprOf<'call'>): ObjInfo | undefined {
    const had = this.insts.get(e);
    if (had) return had;
    const depth = Math.max(0, ...this.around(this.fn).map((f) => f.inst?.depth ?? 0)) + 1;
    if (depth > 8) {
      this.report(new PyError(e.line, e.col, L(`'${c.def.n}' 이(가) 만들어지면서 자기 자신을 또 만들어요`, `Creating '${c.def.n}' creates itself again`), e.end));
      return undefined;
    }
    c.made = true;
    const inst: Inst = { cls: c, fields: new Map(), methods: new Map(), depth };
    const o: ObjInfo = { c: c.def.n, id: 'my' + this.nid(e), home: this.fn, inst };
    this.insts.set(e, o);
    for (const x of this.line(c))
      for (const m of x.methods.values()) {
        const d = cloneDef(m);
        const self = d.ps.shift()!.n;
        inst.methods.set(m, this.addFn(d, null, { inst, cls: x, vars: new Map([[self, { n: self, t: { k: 'obj', o } }]]) }));
      }
    // 글자로 바꿀 때 불릴 수 있음
    const str = this.method(inst, c, '__str__') ?? this.method(inst, c, '__repr__');
    if (str) str.called = true;
    this.changed = true;
    return o;
  }
  /** 값을 담는 자리 — 변수 · 객체의 칸 · class 변수. make 면 객체의 칸을 새로 만듦 */
  private infoOf(e: Expr, make = false): Info | undefined {
    if (e.t === 'name') return this.look(e.n);
    if (e.t !== 'attr') return undefined;
    const t = this.infer(e.o);
    if (t?.k === 'class') return this.classVar(t.c, e.n);
    if (t?.k !== 'obj' || !t.o.inst) return undefined;
    const { fields, cls } = t.o.inst;
    const f = fields.get(e.n);
    if (f) return f;
    const cv = this.classVar(cls, e.n);
    if (!make) return cv;
    const i: Info = { n: e.n, t: cv?.t };
    fields.set(e.n, i);
    this.changed = true;
    return i;
  }

  private consts = new Map<string, number>();
  private noModule(m: string): string {
    const h = near(m, Object.keys(MODULES));
    return L(`'${m}' 모듈은 쓸 수 없어요`, `Module '${m}' is not available`) + (h ? L(` — 혹시 '${h}' 인가요?`, ` — did you mean '${h}'?`) : L(` — 쓸 수 있는 것: ${Object.keys(MODULES).join(', ')}`, ` — available: ${Object.keys(MODULES).join(', ')}`));
  }
  private safely(f: () => void): void {
    try {
      f();
    } catch (e) {
      this.report(e);
    }
  }

  // ── 꼴 정하기 ─────────────────────────────
  private grow(i: Info, t: T | undefined, p: Pos): void {
    if (!t || i.bad) return;
    const j = join(i.t, t);
    if (j === null) {
      i.bad = true;
      const a = tname(i.t);
      const b = tname(t);
      if (i.t?.k === 'obj' && t.k === 'obj' && (i.t.o.inst || t.o.inst)) {
        this.report(new PyError(p.line, p.col, L(`'${i.n}' 에 객체 두 개(${a} · ${b})를 번갈아 담을 수 없어요 — 객체마다 다른 변수를 쓰고, 함께 하는 일은 메서드로 만들어 주세요`, `'${i.n}' cannot hold two different objects (${a}, ${b}) — use one variable per object and put shared work in a method`), p.end));
        return;
      }
      if (i.t?.k === 'fn' && t.k === 'fn') {
        this.report(new PyError(p.line, p.col, L(`'${i.n}' 에 서로 다른 함수 두 개를 담을 수 없어요 — 함수마다 다른 이름을 쓰세요`, `'${i.n}' cannot hold two different functions — use a different name for each`), p.end));
        return;
      }
      this.report(new PyError(p.line, p.col, L(`변수 '${i.n}' 에 ${a} 을(를) 담다가 ${b} 을(를) 넣었어요 — 다른 이름의 변수를 쓰세요`, `Variable '${i.n}' held ${a} but is now given ${b} — use a different variable`), p.end));
      return;
    }
    if (!same(i.t, j)) {
      i.t = j;
      this.changed = true;
    }
  }

  private inferAll(main: Stmt[]): void {
    for (let n = 0; n < 60; n++) {
      this.changed = false;
      this.fn = null;
      this.inferBody(main);
      for (const c of this.classes) {
        this.fn = c.scope;
        this.inferBody(c.scope.def.body);
      }
      for (const f of this.fns) {
        if (!f.called) continue;
        this.fn = f.inst ? f : (f.outer ?? null);
        f.def.ps.forEach((p, i) => p.def && this.grow(f.ps[i], this.infer(p.def), p.def));
        this.fn = f;
        this.inferBody(f.def.body);
      }
      this.fn = null;
      if (!this.changed) return;
    }
  }
  private inferBody(ss: Stmt[]): void {
    for (const s of eachStmt(ss)) {
      for (const e of stmtExprs(s)) eachExpr(e, (x) => (x.t === 'call' ? this.inferCall(x) : x.t === 'walrus' ? this.inferTo(x.to, x.e) : x.t === 'comp' && x.fors.forEach((c) => this.inferFor(c.to, c.it))));
      if (s.t === 'assign') for (const to of s.to) this.inferTo(to, s.e);
      else if (s.t === 'aug') this.give(s.to, this.binType(s.op, this.infer(s.to), this.infer(s.e), s.e), s);
      else if (s.t === 'for') {
        this.inferFor(s.to, s.it);
      } else if (s.t === 'return' && this.fn) {
        const t = s.e ? this.infer(s.e) : undefined;
        const j = join(this.fn.ret, t);
        if (j === null) {
          if (!this.fn.retBad) this.report(new PyError(s.line, s.col, L(`함수 '${this.fn.def.n}' 이(가) ${tname(this.fn.ret)} 도, ${tname(t)} 도 돌려줘요 — 한 가지로 맞춰 주세요`, `Function '${this.fn.def.n}' returns both ${tname(this.fn.ret)} and ${tname(t)} — return one kind`), s.end));
          this.fn.retBad = true;
        } else if (!same(this.fn.ret, j)) {
          this.fn.ret = j;
          this.changed = true;
        }
      }
    }
  }
  private inferFor(to: Expr, it: Expr): void {
    if (it.t === 'list') for (const x of it.items) this.inferTo(to, x);
    else this.giveShape(to, this.shapeOf(it), to);
  }
  /** 부르는 식이면 그 명령 이름 */
  private apiOf(e: Expr): string | undefined {
    if (e.t !== 'call') return undefined;
    const t = this.infer(e.f);
    return t?.k === 'api' ? t.n : undefined;
  }
  /** 하나씩 꺼내면 나오는 것의 꼴 */
  private shapeOf(e: Expr): Sh | undefined {
    const a = e.t === 'call' ? e.args : [];
    switch (this.apiOf(e)) {
      case 'builtin.range':
        return INT;
      case 'builtin.enumerate':
        return [INT, (a[0] && this.shapeOf(a[0])) ?? null];
      case 'builtin.zip':
        return a.map((x) => this.shapeOf(x) ?? null);
      case 'builtin.reversed':
        return a[0] && this.shapeOf(a[0]);
      case 'dict.items': {
        const d = this.infer(((e as ExprOf<'call'>).f as ExprOf<'attr'>).o);
        return d?.k === 'dict' ? [d.key, d.val] : undefined;
      }
    }
    const t = this.infer(e);
    if (t?.k === 'str') return STRT;
    const l = asList(t);
    return l?.k === 'list' ? l.e : undefined;
  }
  /** 묶음이면 튜플로 */
  private flat(s: Sh | undefined): T | null {
    return Array.isArray(s) ? { k: 'tup', ts: s.map((x) => this.flat(x)) } : (s ?? null);
  }
  private giveShape(to: Expr, s: Sh | undefined, p: Pos): void {
    if (!s) return;
    if (to.t !== 'list') return this.give(to, this.flat(s) ?? undefined, p);
    if (!Array.isArray(s) && s.k === 'tup') s = s.ts;
    const part = Array.isArray(s) ? s : undefined;
    const t = part ? undefined : (s as T).k === 'str' ? STRT : asList(s as T);
    to.items.forEach((x, i) => this.giveShape(x, part ? part[i] : t?.k === 'list' ? t.e : t?.k === 'str' ? t : undefined, p));
  }
  private use(f: Fn): void {
    if (f.called) return;
    f.called = this.changed = true;
  }
  private inferTo(to: Expr, e: Expr): void {
    if (to.t === 'list') {
      if (e.t === 'list') to.items.forEach((x, i) => e.items[i] && this.inferTo(x, e.items[i]));
      else this.giveShape(to, this.infer(e), to);
      return;
    }
    this.give(to, this.infer(e), to);
  }
  private give(to: Expr, t: T | undefined, p: Pos): void {
    if (!t) return;
    if (to.t === 'name' || to.t === 'attr') {
      const i = this.infoOf(to, true);
      if (i) this.grow(i, t, p);
    } else if (to.t === 'idx') {
      const l = this.infer(to.o);
      if (l?.k === 'list') this.feed(to.o, { k: 'list', e: t }, p);
      if (l?.k === 'dict') this.feed(to.o, { k: 'dict', key: this.infer(to.i) ?? null, val: t }, p);
    }
  }
  /** e 에 담긴 목록 · 사전의 꼴을 넓힘 — 목록 안의 목록이면 바깥까지 */
  private feed(e: Expr, t: T, p: Pos): void {
    if (e.t === 'idx') return this.give(e, t, p);
    const i = this.infoOf(e);
    if (i) this.grow(i, t, p);
  }
  /** 함수 인자 · append 로 꼴이 정해지는 것 */
  private inferCall(e: ExprOf<'call'>): void {
    if (e.f.t === 'attr' && e.args[0] && (e.f.n === 'append' || e.f.n === 'add' || e.f.n === 'update')) {
      const on = e.f.o;
      const l = this.infer(on);
      const t = this.infer(e.args[0]);
      if (isArr(l)) {
        if (t && l.k === 'list' && e.f.n === 'append') this.feed(on, { k: 'list', e: t }, e);
        if (t?.k === 'dict' && l.k === 'dict') this.feed(on, t, e);
        if (t && l.k === 'set') {
          if (e.f.n === 'add') this.feed(on, { k: 'set', e: t }, e);
          else this.feed(on, { k: 'set', e: this.flat(this.shapeOf(e.args[0])) }, e);
        }
        return;
      }
    }
    if (e.f.t === 'attr' && (e.f.n === 'insert' || e.f.n === 'extend')) {
      const x = e.args[e.f.n === 'insert' ? 1 : 0];
      if (this.infer(e.f.o)?.k === 'list' && x) {
        const t = e.f.n === 'insert' ? this.infer(x) : this.flat(this.shapeOf(x));
        if (t) this.feed(e.f.o, { k: 'list', e: t }, e);
        return;
      }
    }
    const t = this.infer(e.f);
    if (t?.k === 'cls' && t.n === 'Thread') {
      const b = this.bind('Thread', e, false);
      const f = b?.target && this.infer(b.target);
      if (f?.k !== 'fn') return;
      this.use(f.f);
      if (b!.args?.t === 'list') b!.args.items.forEach((a, k) => f.f.ps[k] && this.grow(f.f.ps[k], this.infer(a), a));
      return;
    }
    if (t?.k === 'api' && (t.n === 'builtin.sorted' || t.n === 'list.sort')) {
      const b = this.bind(t.n, e, false);
      const f = b?.key && this.infer(b.key);
      const on = t.n === 'list.sort' ? (e.f as ExprOf<'attr'>).o : b?.iterable;
      const x = on && this.flat(this.shapeOf(on));
      if (f?.k !== 'fn') return;
      this.use(f.f);
      if (x && f.f.ps[0]) this.grow(f.f.ps[0], x, e);
      return;
    }
    if (t?.k === 'fn' && this.at(t.f, e) === this.fn) this.fn.rec = true;
    const f = t?.k === 'fn' ? this.at(t.f, e) : t?.k === 'class' ? this.initOf(this.instance(t.c, e)) : undefined;
    if (!f) return;
    this.use(f);
    const give = (i: Info | undefined, a: Expr) => {
      if (!i) return;
      this.grow(i, this.infer(a), a);
      // 목록 · 사전은 부른 쪽과 같은 것을 쓰므로 꼴도 함께
      if (isArr(i.t)) {
        if (a.t === 'idx') this.give(a, i.t, a);
        const o = this.infoOf(a);
        if (o) this.grow(o, i.t, a);
      }
    };
    e.args.forEach((a, k) => give(f.ps[k], a));
    e.kw.forEach((k) => give(f.ps.find((p) => p.n === k.n), k.e));
  }
  private initOf(o: ObjInfo | undefined): Fn | undefined {
    return o?.inst && this.method(o.inst, o.inst.cls, '__init__');
  }

  private infer(e: Expr): T | undefined {
    switch (e.t) {
      case 'num':
        return e.int ? INT : FLOAT;
      case 'str':
      case 'fstr':
        return STRT;
      case 'bool':
      case 'not':
      case 'cmp':
        return BOOL;
      case 'none':
        return NONE;
      case 'name':
        return this.look(e.n)?.t;
      case 'neg': {
        const t = this.infer(e.e);
        return t?.k === 'bool' ? INT : t;
      }
      case 'set':
      case 'list': {
        if (e.t === 'list' && e.tuple) return { k: 'tup', ts: e.items.map((x) => this.infer(x) ?? null) };
        let t: T | undefined;
        for (const x of e.items) t = joinE(t, this.infer(x)) ?? t;
        return { k: e.t, e: t ?? null };
      }
      case 'dict': {
        let key: T | undefined;
        let val: T | undefined;
        for (const x of e.items) {
          key = joinE(key, this.infer(x.k)) ?? key;
          val = joinE(val, this.infer(x.v)) ?? val;
        }
        return { k: 'dict', key: key ?? null, val: val ?? null };
      }
      case 'bin':
        return this.binType(e.op, this.infer(e.l), this.infer(e.r), e.r, e.l);
      case 'logic':
        return join(this.infer(e.l), this.infer(e.r)) ?? undefined;
      case 'cond':
        return join(this.infer(e.a), this.infer(e.b)) ?? undefined;
      case 'walrus':
        return this.infer(e.e);
      case 'idx': {
        const t = this.infer(e.o);
        if (t?.k === 'tup') return (e.i.t === 'num' ? t.ts[e.i.v < 0 ? e.i.v + t.ts.length : e.i.v] : oneOf(t.ts)) ?? undefined;
        return t?.k === 'list' ? (t.e ?? undefined) : t?.k === 'dict' ? (t.val ?? undefined) : t?.k === 'str' ? STRT : undefined;
      }
      case 'slice': {
        const t = this.infer(e.o);
        return t?.k === 'list' || t?.k === 'str' ? t : t?.k === 'tup' ? this.sliced(e, t) : undefined;
      }
      case 'comp':
        if (e.k) return { k: 'dict', key: this.infer(e.k) ?? null, val: this.infer(e.e) ?? null };
        return { k: e.set ? 'set' : 'list', e: this.infer(e.e) ?? null };
      case 'attr':
        return this.attrType(e);
      case 'call':
        return this.callType(e);
    }
  }
  private sliced(e: ExprOf<'slice'>, t: Extract<T, { k: 'tup' }>): T | undefined {
    const ids = this.cutTuple(e, t.ts.length);
    return ids ? { k: 'tup', ts: ids.map((i) => t.ts[i]) } : asList(t);
  }
  /** 바로 적은 순번으로 자른 튜플의 칸 번호들(순번을 셈해야 하면 undefined) */
  private cutTuple(e: ExprOf<'slice'>, n: number): number[] | undefined {
    const at = (x: Expr | undefined): number | undefined | null => (!x || x.t === 'none' ? undefined : x.t === 'num' && x.int ? x.v : null);
    const [a, b, c] = [at(e.a), at(e.b), at(e.c)];
    if (a === null || b === null || c === null || c === 0) return undefined;
    const ids = Array.from({ length: n }, (_, i) => i);
    const step = c ?? 1;
    if (step > 0) return ids.slice(a, b).filter((_, i) => i % step === 0);
    const on = (x: number) => Math.max(-1, Math.min(n - 1, x < 0 ? x + n : x));
    const out: number[] = [];
    for (let i = a === undefined ? n - 1 : on(a); i > (b === undefined ? -1 : on(b)); i += step) out.push(i);
    return out;
  }
  /** 튜플 × 바로 적은 수 → 튜플 */
  private times(t: Extract<T, { k: 'tup' }>, n: Expr): T | undefined {
    return n.t === 'num' && n.int && n.v * t.ts.length <= 100 ? { k: 'tup', ts: Array.from({ length: Math.max(0, n.v) }, () => t.ts).flat() } : asList(t);
  }
  private binType(op: string, a: T | undefined, b: T | undefined, r: Expr, l?: Expr): T | undefined {
    if (!a || !b) return undefined;
    if (a.k === 'set' && b.k === 'set') return op === '-' || op === '&' ? a : '|^'.includes(op) ? (join(a, b) ?? undefined) : undefined;
    if (op === '*' && (a.k === 'list' || a.k === 'tup' || a.k === 'str')) return a.k === 'tup' ? this.times(a, r) : a;
    if (op === '*' && b.k === 'tup' && l) return this.times(b, l);
    if (op === '*' && (b.k === 'list' || b.k === 'tup' || b.k === 'str')) return b.k === 'tup' ? asList(b) : b;
    if (op === '+' && a.k === 'tup' && b.k === 'tup') return { k: 'tup', ts: [...a.ts, ...b.ts] };
    if (op === '+' && a.k === 'list' && b.k === 'list') return join(a, b) ?? undefined;
    if (op === '+' && a.k === 'str' && b.k === 'str') return STRT;
    if (!isNum(a) || !isNum(b)) return undefined;
    if (op === '/') return FLOAT;
    if (op === '**' && r.t === 'num' && r.v < 0) return FLOAT;
    return a.k === 'float' || b.k === 'float' ? FLOAT : INT;
  }
  private attrType(e: ExprOf<'attr'>): T | undefined {
    const t = this.infer(e.o);
    if (!t) return undefined;
    if (t.k === 'media') return STRT;
    if (t.k === 'enumcls') {
      const v = ENUMS[t.n][e.n];
      if (v === undefined) return undefined;
      return t.n === 'Color' ? COLOR : { k: 'enum', c: t.n, v };
    }
    if (t.k === 'mod') {
      const k = MODULES[t.n][e.n];
      return !k ? undefined : /^math\.(pi|e)$/.test(k) ? FLOAT : { k: 'api', n: k };
    }
    if (t.k === 'super') {
      const f = this.method(t.i, t.c, e.n);
      return f && { k: 'fn', f };
    }
    if (t.k === 'class') return this.classVar(t.c, e.n)?.t;
    if (t.k === 'obj' && t.o.inst) {
      const i = this.infoOf(e);
      if (i) return i.t;
      const f = this.method(t.o.inst, t.o.inst.cls, e.n);
      return f && { k: 'fn', f };
    }
    if (t.k === 'set') return API['set.' + e.n] ? { k: 'api', n: 'set.' + e.n } : undefined;
    if (t.k === 'dict') return API['dict.' + e.n] ? { k: 'api', n: 'dict.' + e.n } : undefined;
    if (t.k === 'obj') {
      if (t.o.c === 'EV3Brick' && BRICK_PARTS[e.n]) return { k: 'obj', o: { c: BRICK_PARTS[e.n], id: BRICK_PARTS[e.n] } };
      if (t.o.c === 'Screen' && (e.n === 'width' || e.n === 'height')) return INT;
      const k = `${t.o.c}.${e.n}`;
      return API[k] ? { k: 'api', n: k } : undefined;
    }
    if (t.k === 'str') return API['str.' + e.n] ? { k: 'api', n: 'str.' + e.n } : undefined;
    if (t.k === 'tup') return TUP.includes(e.n) ? { k: 'api', n: 'list.' + e.n } : undefined;
    if (t.k === 'list') return API['list.' + e.n] ? { k: 'api', n: 'list.' + e.n } : undefined;
    return undefined;
  }
  private callType(e: ExprOf<'call'>): T | undefined {
    if (this.isSuper(e)) return { k: 'super', n: 'super', i: this.fn!.inst!, c: this.fn!.cls!.base };
    const f = this.infer(e.f);
    if (f?.k === 'class') {
      const o = this.instance(f.c, e);
      return o && { k: 'obj', o };
    }
    if (f?.k === 'fn') {
      const g = this.at(f.f, e);
      return g.ret ?? (this.hasReturn(g) ? undefined : NONE);
    }
    if (f?.k === 'cls' && f.n === 'Font') return { k: 'enum', c: 'Font', v: this.font(e, false) };
    if (f?.k === 'cls') {
      const o = this.make(f.n, e, false);
      return o ? { k: 'obj', o } : undefined;
    }
    if (f?.k !== 'api') return undefined;
    const r = API[f.n][1];
    if (r !== 'special') return BASIC[r];
    const a = e.args.map((x) => asList(this.infer(x)));
    const d = e.f.t === 'attr' ? this.infer(e.f.o) : undefined;
    if (d?.k === 'dict') {
      if (f.n === 'dict.keys') return { k: 'list', e: d.key };
      if (f.n === 'dict.values') return { k: 'list', e: d.val };
      if (f.n === 'dict.get' || f.n === 'dict.pop') {
        const x = e.args[1] ?? e.kw.find((k) => k.n === 'default')?.e;
        return join(d.val ?? undefined, x && this.infer(x)) ?? d.val ?? undefined;
      }
      return undefined;
    }
    switch (f.n) {
      case 'ColorSensor.rgb':
        return { k: 'tup', ts: [INT, INT, INT] };
      case 'InfraredSensor.beacon':
        return { k: 'tup', ts: [INT, INT] };
      case 'Pixy2.largest':
      case 'Pixy2.signature':
      case 'OpenMV.blob':
        return { k: 'tup', ts: [INT, INT, INT, INT, INT] };
      case 'Pixy2.color_code':
        return { k: 'tup', ts: [INT, INT, INT, INT, INT, INT] };
      case 'Pixy2.line':
        return { k: 'tup', ts: [INT, INT, INT, INT] };
      case 'Pixy2.rgb':
        return { k: 'tup', ts: [INT, INT, INT] };
      case 'OpenMV.line':
        return { k: 'tup', ts: [INT, INT, INT] };
      case 'OpenMV.tag':
        return { k: 'tup', ts: [INT, INT, INT, INT] };
      case 'OpenMV.read':
        return { k: 'tup', ts: Array.from({ length: 8 }, () => INT) };
      case 'OpenMV.victim':
        return { k: 'tup', ts: [INT, INT, INT, INT] };
      case 'DriveBase.state':
        return { k: 'tup', ts: [INT, INT, INT, INT] };
      case 'builtin.set':
        return { k: 'set', e: e.args[0] ? this.flat(this.shapeOf(e.args[0])) : null };
      case 'builtin.dict': {
        const s = e.args[0] && this.shapeOf(e.args[0]);
        return a[0]?.k === 'list' && d === undefined && this.infer(e.args[0])?.k === 'dict' ? this.infer(e.args[0]) : { k: 'dict', key: Array.isArray(s) ? this.flat(s[0]) : null, val: Array.isArray(s) ? this.flat(s[1]) : null };
      }
      case 'list.copy':
        return d;
      case 'str.split':
        return { k: 'list', e: STRT };
      case 'builtin.abs':
        return a[0]?.k === 'bool' ? INT : a[0];
      case 'builtin.round':
        return e.args.length > 1 || e.kw.length ? FLOAT : INT;
      case 'builtin.min':
      case 'builtin.max':
      case 'builtin.sum':
      case 'random.choice': {
        if (a.length === 1) {
          const t = a[0]?.k === 'list' ? (a[0].e ?? undefined) : undefined;
          return f.n === 'builtin.sum' && t?.k === 'bool' ? INT : t;
        }
        let t: T | undefined;
        for (const x of a) t = join(t, x) ?? t;
        return t;
      }
      case 'builtin.sorted':
      case 'builtin.list':
        return { k: 'list', e: e.args[0] ? this.flat(this.shapeOf(e.args[0])) : null };
      case 'list.pop': {
        const t = e.f.t === 'attr' ? this.infer(e.f.o) : undefined;
        return t?.k === 'list' ? (t.e ?? undefined) : undefined;
      }
    }
    return undefined;
  }
  /** 글꼴은 펌웨어에 있는 두 가지 — 14 이상이면 큰 글꼴 */
  private font(e: ExprOf<'call'>, loud: boolean): number {
    const b = this.bind('Font', e, loud);
    if (b?.size && b.size.t !== 'num' && loud) this.fail(b.size, L('글꼴 크기에는 숫자를 바로 적어 주세요 — 14 이상이면 큰 글꼴이에요', 'Write a plain number for the font size — 14 or more uses the big font'));
    return b?.size?.t === 'num' && b.size.v >= 14 ? ENUMS.Font.BIG : ENUMS.Font.DEFAULT;
  }
  private isSuper(e: Expr): boolean {
    return e.t === 'call' && e.f.t === 'name' && e.f.n === 'super' && !this.look('super') && !!this.fn?.inst && !e.args.length;
  }
  private hasReturn(f: Fn): boolean {
    for (const s of eachStmt(f.def.body)) if (s.t === 'return' && s.e) return true;
    return false;
  }

  /** Motor(Port.A) 같은 것 — loud 면 잘못을 알림 */
  private make(cls: string, e: ExprOf<'call'>, loud: boolean): ObjInfo | undefined {
    if (cls === 'DataLog') return { c: cls, id: 'log' + this.nid(e) };
    const b = this.bind(cls, e, loud);
    if (!b) return undefined;
    const bad = (p: Pos, m: string) => {
      if (loud) this.fail(p, m);
      return undefined;
    };
    if (cls === 'EV3Brick') return { c: cls, id: cls };
    if (cls === 'StopWatch') return { c: cls, id: 'sw' + this.nid(e), home: this.fn };
    const site = this.nid(e);
    if (cls === 'Thread') {
      if (e.args.length) return bad(e.args[0], L('Thread(target=함수이름) 처럼 target= 을 붙여 주세요', 'Write it as Thread(target=function_name)'));
      const f = this.infer(b.target!);
      if (f?.k !== 'fn') return bad(b.target!, L('target 에는 함수 이름만 적어요 — 뒤에 괄호 ( ) 를 붙이지 마세요', 'Give target just the function name, without parentheses ( )'));
      return { c: cls, id: 'th' + site, fn: f.f };
    }
    if (cls.startsWith('Bluetooth')) return { c: cls, id: cls };
    if (cls.endsWith('Mailbox')) {
      if (b.name?.t !== 'str') return bad(b.name ?? e, L("상자 이름은 'msg' 처럼 글자로 바로 적어 주세요", "Write the mailbox name as plain text, like 'msg'"));
      const k = b.connection && this.infer(b.connection);
      if (k?.k !== 'obj' || !k.o.c.startsWith('Bluetooth')) return bad(b.connection ?? e, L('둘째 칸에는 BluetoothMailboxServer( ) 나 BluetoothMailboxClient( ) 로 만든 것을 넣어 주세요', 'The second value must be a BluetoothMailboxServer( ) or BluetoothMailboxClient( )'));
      return { c: cls, id: 'mb' + b.name.v, name: b.name.v };
    }
    if (cls === 'DriveBase') {
      const l = b.left_motor && this.infer(b.left_motor);
      const r = b.right_motor && this.infer(b.right_motor);
      if (l?.k !== 'obj' || l.o.c !== 'Motor') return bad(b.left_motor ?? e, L('첫째 칸에는 왼쪽 모터(Motor)를 넣어 주세요', 'The first value must be the left Motor'));
      if (r?.k !== 'obj' || r.o.c !== 'Motor') return bad(b.right_motor ?? e, L('둘째 칸에는 오른쪽 모터(Motor)를 넣어 주세요', 'The second value must be the right Motor'));
      if ((l.o.layer ?? 0) !== (r.o.layer ?? 0)) return bad(e, L('왼쪽 · 오른쪽 모터는 같은 브릭(brick)에 꽂아야 해요', 'The left and right motors must be on the same brick'));
      if (l.o.port === r.o.port) return bad(e, L('왼쪽 · 오른쪽 모터의 포트가 같아요', 'The left and right motors use the same port'));
      if ((l.o.gear ?? 1) !== (r.o.gear ?? 1)) return bad(e, L('왼쪽 · 오른쪽 모터의 톱니(gears)가 같아야 해요', 'The left and right motors must use the same gears'));
      return { c: cls, id: 'db' + site, left: l.o, right: r.o };
    }
    const p = b.port && this.infer(b.port);
    const motor = cls === 'Motor';
    if (p?.k !== 'enum' || p.c !== 'Port') return bad(b.port ?? e, motor ? L('포트는 Port.A ~ Port.D 로 적어 주세요', 'Write the port as Port.A to Port.D') : L('포트는 Port.S1 ~ Port.S4 로 적어 주세요', 'Write the port as Port.S1 to Port.S4'));
    if (motor !== p.v < 10) return bad(b.port!, motor ? L('모터는 Port.A ~ Port.D 에 꽂아요', 'Motors go on Port.A to Port.D') : L('센서는 Port.S1 ~ Port.S4 에 꽂아요', 'Sensors go on Port.S1 to Port.S4'));
    let dir = 1;
    if (b.positive_direction) {
      const d = this.infer(b.positive_direction);
      if (d?.k !== 'enum' || d.c !== 'Direction') return bad(b.positive_direction, L('Direction.CLOCKWISE 나 Direction.COUNTERCLOCKWISE 를 넣어 주세요', 'Use Direction.CLOCKWISE or Direction.COUNTERCLOCKWISE'));
      dir = d.v;
    }
    let gear = 1;
    if (b.gears) {
      // [12, 36] · [[12, 36], [20, 40]] — 맞물린 첫 톱니와 끝 톱니
      const g = b.gears;
      const trains = g.t === 'list' && g.items.every((x) => x.t === 'list') ? g.items : [g];
      for (const x of trains) {
        const ns = x.t === 'list' ? x.items.map((y) => (y.t === 'num' && y.v > 0 ? y.v : 0)) : [];
        if (ns.length < 2 || ns.includes(0)) return bad(g, L('gears 에는 [12, 36] 처럼 톱니 수를 모터 쪽부터 적어 주세요', 'Write gears as tooth counts starting at the motor, like [12, 36]'));
        gear *= ns[ns.length - 1] / ns[0];
      }
    }
    let layer = 0;
    if (b.brick) {
      const k = b.brick;
      if (k.t !== 'num' || !k.int || k.v < 1 || k.v > 4) return bad(k, L('brick 에는 1 ~ 4 를 바로 적어 주세요 — 1 이 컴퓨터와 이은 브릭, 2 ~ 4 는 그 뒤로 이어 붙인 브릭', 'Write brick as a plain number from 1 to 4 — 1 is the brick linked to the computer, 2 to 4 are the bricks chained after it'));
      layer = (k as ExprOf<'num'>).v - 1;
    }
    return { c: cls, id: `${layer ? 'L' + layer : ''}${cls}${p.v}${dir}${gear === 1 ? '' : 'g' + gear}`, port: p.v, layer, dir, gear };
  }

  /** 인자를 이름에 맞춤 */
  private bind(key: string, e: ExprOf<'call'>, loud: boolean): Record<string, Expr | undefined> | undefined {
    const sig = API[key][0];
    const names = sig ? sig.split(',') : [];
    const label = key.replace(/^(builtin|tools)\./, '');
    const out: Record<string, Expr | undefined> = {};
    const bare = names.map((n) => n.replace('=', ''));
    if (e.args.length > bare.length) {
      if (!loud) return undefined;
      this.fail(e.args[bare.length], L(`${label}( ) 에 넣은 값이 너무 많아요 — ${bare.length ? `${bare.join(', ')} 까지예요` : '괄호 안을 비워 주세요'}`, `Too many values for ${label}( ) — ${bare.length ? `it takes ${bare.join(', ')}` : 'leave the parentheses empty'}`));
    }
    e.args.forEach((a, i) => (out[bare[i]] = a));
    for (const k of e.kw) {
      if (!bare.includes(k.n) || out[k.n]) {
        if (!loud) return undefined;
        this.fail(k.e, !bare.includes(k.n) ? L(`${label}( ) 에는 '${k.n}' 칸이 없거나 아직 지원하지 않아요`, `${label}( ) has no '${k.n}', or it is not supported yet`) : L(`'${k.n}' 을(를) 두 번 넣었어요`, `'${k.n}' is given twice`));
      }
      out[k.n] = k.e;
    }
    for (const n of names) {
      if (n.endsWith('=') || out[n]) continue;
      if (!loud) return undefined;
      this.fail(e, L(`${label}( ) 에 '${n}' 값이 빠졌어요`, `${label}( ) is missing '${n}'`));
    }
    return out;
  }

  // ── 자리(임시 값) ─────────────────────────────
  // 임시 자리는 문장이 끝나면 다시 쓴다. 함수마다 따로라 부른 쪽 값을 덮지 않는다(되풀이 호출은 막음).
  private free = new Map<Ty, Var[]>();
  private used: Var[] = [];
  private temps = new Set<Var>();
  private tmp(ty: Ty): Var {
    const v = this.free.get(ty)?.pop() ?? this.slot(ty);
    this.used.push(v);
    this.temps.add(v);
    this.origin.delete(v);
    return v;
  }
  private release(mark = 0): void {
    while (this.used.length > mark) {
      const v = this.used.pop()!;
      const f = this.free.get(v.ty);
      if (f) f.push(v);
      else this.free.set(v.ty, [v]);
    }
  }
  /** 계속 쓰는 자리 */
  private slot(ty: Ty, name?: string): Var {
    const v = this.place(ty, name);
    this.mine?.add(v);
    return v;
  }
  private place(ty: Ty, name?: string): Var {
    const v = this.G.alloc(ty, ty === 's' ? STR : undefined, name);
    if (ty === 'a') this.init.op('ARRAY.CREATEF', 0, v);
    return v;
  }
  /** 지금 만드는 재귀 함수가 쓰는 자리 */
  private mine: Set<Var> | undefined;
  private keep = new Map<string, Var>();
  private state(key: string, ty: Ty): Var {
    let v = this.keep.get(key);
    if (!v) this.keep.set(key, (v = key.startsWith('site') ? this.slot(ty, key) : this.place(ty, key)));
    return v;
  }
  /** 식이 있는 곳마다 하나씩 두는 자리(목록 만들기) — 동시에 도는 일은 서로 다른 자리 */
  private ids = new Map<object, number>();
  private ctx = 0;
  private nid(e: object): number {
    let n = this.ids.get(e);
    if (!n) this.ids.set(e, (n = this.ids.size + 1));
    return n;
  }
  private site(e: object, ty: Ty, tag = ''): Var {
    return this.state(`site${this.nid(e)}:${this.ctx}${tag}`, ty);
  }
  private ty(t: T): Ty {
    return t.k === 'float' ? 'f' : t.k === 'bool' ? 'b' : t.k === 'str' ? 's' : isArr(t) ? 'a' : 'w';
  }
  private store(t: T): boolean {
    return t.k in BASIC || isArr(t);
  }
  private varOf(i: Info): Var {
    if (!i.v) i.v = i.alias ? this.G.alloc('a', undefined, i.n) : this.place(this.ty(i.t!), i.n);
    return i.v;
  }

  // ── 값 바꾸기 ─────────────────────────────
  private move(src: Arg, dst: Var): void {
    if (src === dst) return;
    const op = { b: 'MOVE8_8', h: 'MOVE16_16', w: 'MOVE32_32', f: 'MOVEF_F', s: 'STRINGS.DUPLICATE', a: 'ARRAY.COPY' }[dst.ty];
    this.c.op(op, src, dst);
  }
  /** 숫자 → 정해진 꼴(w · f · h · b). w 로 갈 때 실수는 0 쪽으로 버림 */
  private as(v: Arg, to: 'w' | 'f' | 'h' | 'b'): Arg {
    if (typeof v === 'number') return to === 'f' ? v : Math.trunc(v);
    if (!isVar(v) || v.ty === to) return v;
    const n = { b: '8', h: '16', w: '32', f: 'F' } as Record<string, string>;
    const t = this.tmp(to);
    this.c.op(`MOVE${n[v.ty]}_${n[to]}`, v, t);
    return t;
  }
  private round(v: Arg, to: 'w' | 'h' | 'b'): Arg {
    if (typeof v === 'number') return Math.round(v);
    if (isVar(v) && v.ty !== 'f') return this.as(v, to);
    const f = this.tmp('f');
    this.c.op('MATH.ROUND', v, f);
    return this.as(f, to);
  }
  private conv(v: Val, t: T, p: Pos): Arg {
    if (isNum(v.t) && isNum(t)) return this.as(v.a, this.ty(t) as 'w');
    if (v.t.k === t.k || ((v.t.k === 'tup' || t.k === 'tup') && join(v.t, t))) return v.a;
    if (v.t.k === 'none' && t.k === 'color') return 0;
    return this.fail(p, L(`${tname(v.t)} 자리가 아니라 ${tname(t)} 이(가) 와야 해요`, `Expected ${tname(t)} but got ${tname(v.t)}`));
  }
  /** 숫자 인자 */
  private num(e: Expr, to: 'w' | 'f' | 'h' | 'b'): Arg {
    const v = this.value(e);
    if (!isNum(v.t)) this.fail(e, L(`여기에는 숫자가 와야 하는데 ${tname(v.t)} 이(가) 왔어요`, `Expected a number here but got ${tname(v.t)}`));
    return this.as(v.a, to);
  }
  private nums(es: Expr[], to: 'w' | 'f' | 'h'): Arg[] {
    return es.map((e, i) => {
      const a = this.num(e, to);
      return this.guard(a, es.slice(i + 1));
    });
  }
  /** 뒤에 오는 식이 함수를 부르면 앞 값을 따로 담아 둠(함수가 그 변수를 바꿀 수 있어서) */
  private guard(a: Arg, later: Expr[]): Arg {
    if (!isVar(a) || this.temps.has(a) || a.ty === 'a') return a;
    let calls = false;
    for (const e of later) eachExpr(e, (x) => x.t === 'call' && ['fn', 'class'].includes(this.infer(x.f)?.k ?? '') && (calls = true));
    if (!calls) return a;
    const t = this.tmp(a.ty);
    this.move(a, t);
    return t;
  }
  private clamp(v: Arg, lo: number, hi: number): Arg {
    if (typeof v === 'number') return Math.max(lo, Math.min(hi, v));
    const c = this.c;
    const t = this.tmp('f');
    const a = c.label();
    const b = c.label();
    c.op('MOVEF_F', v, t);
    c.op('JR_GTEQF', t, lo, { lab: a });
    c.op('MOVEF_F', lo, t);
    c.mark(a);
    c.op('JR_LTEQF', t, hi, { lab: b });
    c.op('MOVEF_F', hi, t);
    c.mark(b);
    return t;
  }
  private f(op: string, a: Arg, b: Arg): Arg {
    if (typeof a === 'number' && typeof b === 'number') return op === 'ADDF' ? a + b : op === 'SUBF' ? a - b : op === 'MULF' ? a * b : a / b;
    const t = this.tmp('f');
    this.c.op(op, a, b, t);
    return t;
  }

  // ── 글자 ─────────────────────────────
  private strConst(s: string, p: Pos): Arg {
    if (bytes(s) > MAX_STR) this.fail(p, L(`글자는 ${MAX_STR}바이트까지예요(한글은 한 글자에 3바이트)`, `Text is limited to ${MAX_STR} bytes`));
    return { str: s };
  }
  private concat(a: Arg, b: Arg, p: Pos): Arg {
    const ka = typeof a === 'object' && 'str' in a ? a.str : undefined;
    const kb = typeof b === 'object' && 'str' in b ? b.str : undefined;
    if (ka !== undefined && kb !== undefined) return this.strConst(ka + kb, p);
    if (ka === '') return b;
    if (kb === '') return a;
    // 펌웨어는 길이를 보지 않고 쓰므로 넘치면 뒤를 붙이지 않음
    const c = this.c;
    const t = this.tmp('s');
    const la = this.tmp('h');
    const lb = this.tmp('h');
    const over = c.label();
    const end = c.label();
    if (ka === undefined) c.op('STRINGS.GET_SIZE', a, la);
    else c.op('MOVE16_16', bytes(ka), la);
    if (kb === undefined) c.op('STRINGS.GET_SIZE', b, lb);
    else c.op('MOVE16_16', bytes(kb), lb);
    c.op('ADD16', la, lb, la);
    c.op('JR_GT16', la, MAX_STR, { lab: over });
    c.op('STRINGS.ADD', a, b, t);
    c.op('JR', { lab: end });
    c.mark(over);
    c.op('STRINGS.DUPLICATE', a, t);
    c.mark(end);
    return t;
  }
  private numText(a: Arg, float: boolean): Arg {
    const c = this.c;
    if (typeof a === 'number' && !float && Number.isInteger(a)) return { str: String(a) };
    if (typeof a === 'number') {
      const s = String(Number(Math.fround(a).toFixed(4)));
      return { str: float && Number.isInteger(Number(s)) ? s + '.0' : s };
    }
    const f = this.as(a, 'f');
    const t = this.tmp('s');
    c.op('STRINGS.VALUE_TO_STRING', f, -62, float ? 4 : 2, t);
    if (!float) {
      // 실수로는 정확히 못 나타내는 큰 정수
      if (isVar(a) && a.ty === 'w') {
        const big = c.label();
        const ok = c.label();
        c.op('JR_GT32', a, 1 << 24, { lab: big });
        c.op('JR_GTEQ32', a, -(1 << 24), { lab: ok });
        c.mark(big);
        c.op('STRINGS.NUMBER_FORMATTED', a, { str: '%d' }, 16, t);
        c.mark(ok);
      }
      return t;
    }
    // 파이썬처럼 3.0 은 '3.0'
    const fl = this.tmp('f');
    const r = this.tmp('f');
    c.op('MATH.ROUND', this.f('MULF', f, 10000), r);
    c.op('DIVF', r, 10000, r);
    c.op('MATH.FLOOR', r, fl);
    const done = c.label();
    c.op('JR_NEQF', r, fl, { lab: done });
    const x = this.tmp('s');
    c.op('STRINGS.ADD', t, { str: '.0' }, x);
    c.op('STRINGS.DUPLICATE', x, t);
    c.mark(done);
    return t;
  }
  private pick(v: Arg, names: [number, string][], other: string): Arg {
    const c = this.c;
    const t = this.tmp('s');
    const end = c.label();
    c.op('STRINGS.DUPLICATE', { str: other }, t);
    for (const [n, s] of names) {
      const no = c.label();
      c.op('JR_NEQ32', v, n, { lab: no });
      c.op('STRINGS.DUPLICATE', { str: s }, t);
      c.op('JR', { lab: end });
      c.mark(no);
    }
    c.mark(end);
    return t;
  }
  private text(v: Val, p: Pos): Arg {
    switch (v.t.k) {
      case 'str':
        return v.a;
      case 'int':
        return this.numText(v.a, false);
      case 'float':
        return this.numText(v.a, true);
      case 'bool':
        if (typeof v.a === 'number') return { str: v.a ? 'True' : 'False' };
        return this.pick(this.as(v.a, 'w'), [[1, 'True']], 'False');
      case 'none':
        return { str: 'None' };
      case 'color': {
        const names = Object.entries(ENUMS.Color).map(([n, k]) => [k, 'Color.' + n] as [number, string]);
        if (typeof v.a === 'number') return { str: names.find((x) => x[0] === v.a)?.[1] ?? 'None' };
        return this.pick(v.a, names, 'None');
      }
      case 'enum':
        return { str: tname(v.t) };
      case 'tup': {
        const c = this.c;
        const ts = v.t.ts;
        const out = this.tmp('s');
        c.op('STRINGS.DUPLICATE', { str: '(' }, out);
        ts.forEach((_, i) => this.move(this.concat(i ? this.concat(out, { str: ', ' }, p) : out, this.quoted(this.part(v, i), p), p), out));
        return this.concat(out, { str: ts.length === 1 ? ',)' : ')' }, p);
      }
      case 'set':
      case 'list': {
        // [1, 2, 3] · {1, 2, 3} · 빈 집합은 set()
        const set = v.t.k === 'set';
        const l: Val = { a: v.a, t: asList(v.t)! };
        const c = this.c;
        const out = this.tmp('s');
        const i = this.tmp('w');
        const n = this.tmp('w');
        const top = c.label();
        const end = c.label();
        const first = c.label();
        c.op('STRINGS.DUPLICATE', { str: set ? '{' : '[' }, out);
        c.op('MOVE32_32', 0, i);
        c.op('ARRAY.SIZE', v.a, n);
        c.mark(top);
        c.op('JR_GTEQ32', i, n, { lab: end });
        c.op('JR_EQ32', i, 0, { lab: first });
        this.move(this.concat(out, { str: ', ' }, p), out);
        c.mark(first);
        this.move(this.concat(out, this.quoted(this.read(l, i), p), p), out);
        c.op('ADD32', i, 1, i);
        c.op('JR', { lab: top });
        c.mark(end);
        if (set) {
          const some = c.label();
          const fin = this.tmp('s');
          const done = c.label();
          c.op('JR_GT32', n, 0, { lab: some });
          c.op('STRINGS.DUPLICATE', { str: 'set()' }, fin);
          c.op('JR', { lab: done });
          c.mark(some);
          this.move(this.concat(out, { str: '}' }, p), fin);
          c.mark(done);
          return fin;
        }
        return this.concat(out, { str: ']' }, p);
      }
      case 'dict': {
        const c = this.c;
        const out = this.tmp('s');
        c.op('STRINGS.DUPLICATE', { str: '{' }, out);
        this.entries(v, (k, x, i) => {
          const first = c.label();
          c.op('JR_EQ32', i, 0, { lab: first });
          this.move(this.concat(out, { str: ', ' }, p), out);
          c.mark(first);
          this.move(this.concat(out, this.quoted(k, p), p), out);
          this.move(this.concat(out, { str: ': ' }, p), out);
          this.move(this.concat(out, this.quoted(x, p), p), out);
        });
        return this.concat(out, { str: '}' }, p);
      }
      case 'obj': {
        const i = v.t.o.inst;
        const f = i && (this.method(i, i.cls, '__str__') ?? this.method(i, i.cls, '__repr__'));
        if (f) {
          if (f.ret?.k !== 'str') this.fail(f.def, L(`${f.def.n} 은(는) 글자를 돌려줘야 해요`, `${f.def.n} must return text`));
          return this.run(f, []).a;
        }
        return this.fail(p, L(`${tname(v.t)} 은(는) 글자로 바꿀 수 없어요`, `${tname(v.t)} cannot be shown as text`) + (i ? L(' — class 안에 def __str__(self): 로 보여 줄 글을 돌려주세요', ' — add def __str__(self): to the class and return the text to show') : ''));
      }
      default:
        return this.fail(p, L(`${tname(v.t)} 은(는) 글자로 바꿀 수 없어요`, `${tname(v.t)} cannot be shown as text`));
    }
  }
  private quoted(v: Val, p: Pos): Arg {
    return v.t.k === 'str' ? this.concat(this.concat({ str: "'" }, v.a, p), { str: "'" }, p) : this.text(v, p);
  }
  /** f'{x:.2f}' */
  private format(v: Val, spec: string, p: Pos): Arg {
    if (!spec) return this.text(v, p);
    // 채울 글자 · 맞춤 · 부호 · 0 · 너비 · 소수 자리 · 꼴
    const m = /^(?:([ -~])?([<>^=]))?([+-])?(0)?(\d+)?(?:\.(\d+))?([dfs%])?$/.exec(spec);
    const num = isNum(v.t);
    const no = (): never => this.fail(p, L(`':${spec}' 꼴은 지원하지 않아요 — :.1f(소수 0 ~ 4자리) · :03d(0 채우기) · :>5 :<5 :^5(너비 맞추기) · :+d 처럼 써 주세요`, `':${spec}' is not supported — use forms like :.1f (0 to 4 decimals), :03d (zero fill), :>5 :<5 :^5 (width) or :+d`));
    if (!m) return no();
    const [, fill, align, sign, zero, width, dec, ty] = m;
    const pct = ty === '%';
    if ((ty === 'f' || pct) && dec === undefined) this.fail(p, L(`':${spec}' 에 소수 자리를 적어 주세요 — :.2${ty} 처럼(0 ~ 4)`, `Give the number of decimals in ':${spec}' — like :.2${ty} (0 to 4)`));
    if (dec !== undefined && (!(ty === 'f' || pct) || Number(dec) > 4)) no();
    if (ty === 'd' && v.t.k === 'float') this.fail(p, L(`':${spec}' 의 d 는 정수에만 쓸 수 있어요 — int( ) 로 바꾸거나 :.0f 를 쓰세요`, `'d' in ':${spec}' only works on whole numbers — use int( ) or :.0f`));
    if (num ? ty === 's' : (ty && ty !== 's') || sign || zero || align === '=') no();
    if (v.t.k === 'bool') v = { a: this.as(v.a, 'w'), t: INT };
    let s = dec !== undefined ? this.decimals(v, Number(dec), p, pct) : this.text(v, p);
    if (sign === '+') {
      if (typeof v.a === 'number') s = v.a < 0 ? s : this.concat({ str: '+' }, s, p);
      else {
        const t = this.tmp('s');
        const neg = this.c.label();
        this.move(s, t);
        this.c.op('JR_LTF', this.as(v.a, 'f'), 0, { lab: neg });
        this.move(this.concat({ str: '+' }, t, p), t);
        this.c.mark(neg);
        s = t;
      }
    }
    if (!width) return s;
    const how = align ? '<>^='.indexOf(align) : zero ? 3 : num ? 1 : 0;
    return this.pad(s, { str: fill ?? (zero ? '0' : ' ') }, Number(width), how);
  }
  /** 너비만큼 채우기 — how 0 왼쪽 맞춤 · 1 오른쪽 · 2 가운데 · 3 부호 뒤에 채움 · 4 center( ) 의 가운데 */
  private pad(s: Arg, fill: Arg, width: Arg, how: number): Arg {
    const out = this.tmp('s');
    const id = this.helper('pad', [{ dir: 'in', ty: 's', size: STR }, { dir: 'in', ty: 's', size: 2 }, { dir: 'in', ty: 'w' }, { dir: 'in', ty: 'w' }, { dir: 'out', ty: 's', size: STR }], (F, [s, fill, w, how, o]) => {
      const c = this.c;
      const [i, k, n, left, t] = ['i', 'k', 'n', 'left', 't'].map((x) => F.alloc('w', undefined, x));
      const [x, f] = [F.alloc('b'), F.alloc('b')];
      const io = this.chars(F);
      const [cap, sized, centre, lead, body, more, tail, end, noSign, odd] = Array.from({ length: 10 }, () => c.label());
      c.op('READ8', fill, 0, f);
      c.op('JR_LTEQ32', w, MAX_STR, { lab: cap });
      c.op('MOVE32_32', MAX_STR, w);
      c.mark(cap);
      io.len(s, n);
      c.op('MOVE32_32', 0, i);
      c.op('MOVE32_32', 0, k);
      c.op('SUB32', w, n, left);
      c.op('JR_GTEQ32', left, 0, { lab: sized });
      c.op('MOVE32_32', 0, left);
      c.mark(sized);
      c.op('JR_EQ32', how, 2, { lab: centre });
      c.op('JR_EQ32', how, 4, { lab: centre });
      c.op('JR_NEQ32', how, 0, { lab: lead });
      c.op('MOVE32_32', 0, left);
      c.op('JR', { lab: lead });
      c.mark(centre);
      // center( ) 는 남는 한 칸을 왼쪽에 둘 때가 있음
      c.op('AND32', left, w, t);
      c.op('AND32', t, 1, t);
      c.op('DIV32', left, 2, left);
      c.op('JR_EQ32', how, 2, { lab: lead });
      c.op('ADD32', left, t, left);
      c.mark(lead);
      c.op('JR_NEQ32', how, 3, { lab: noSign });
      c.op('READ8', s, 0, x);
      c.op('JR_EQ8', x, 45, { lab: odd });
      c.op('JR_NEQ8', x, 43, { lab: noSign });
      c.mark(odd);
      io.put(o, k, x);
      c.op('MOVE32_32', 1, i);
      c.mark(noSign);
      c.op('JR_LTEQ32', left, 0, { lab: body });
      io.put(o, k, f);
      c.op('SUB32', left, 1, left);
      c.op('JR', { lab: noSign });
      c.mark(body);
      c.mark(more);
      io.get(s, i, x);
      c.op('JR_EQ8', x, 0, { lab: tail });
      io.put(o, k, x);
      c.op('ADD32', i, 1, i);
      c.op('JR', { lab: more });
      c.mark(tail);
      c.op('JR_GTEQ32', k, w, { lab: end });
      io.put(o, k, f);
      c.op('JR', { lab: tail });
      c.mark(end);
      io.stop(o, k);
    });
    this.c.op('CALL', id, s, fill, width, how, out);
    return out;
  }
  /** 글자를 한 자씩 읽고 쓰는 도우미들(글자 명령 안에서) */
  private chars(F: Frame) {
    const c = this.c;
    const [kb, y, z] = [F.alloc('b'), F.alloc('b'), F.alloc('b')];
    const [j, q] = [F.alloc('w'), F.alloc('w')];
    const h = F.alloc('h');
    const get = (s: Var, i: Var, x: Var): void => {
      c.op('MOVE32_8', i, kb);
      c.op('READ8', s, kb, x);
    };
    /** 127자가 넘으면 버림 */
    const put = (s: Var, k: Var, x: Arg): void => {
      const full = c.label();
      c.op('JR_GTEQ32', k, MAX_STR, { lab: full });
      c.op('MOVE32_8', k, kb);
      c.op('WRITE8', x, kb, s);
      c.op('ADD32', k, 1, k);
      c.mark(full);
    };
    const stop = (s: Var, k: Var): void => {
      c.op('MOVE32_8', k, kb);
      c.op('WRITE8', 0, kb, s);
    };
    const len = (s: Var, n: Var): void => {
      c.op('STRINGS.GET_SIZE', s, h);
      c.op('MOVE16_32', h, n);
    };
    /** s 의 i 자리에 sub 가 없으면 no 로 */
    const match = (s: Var, i: Var, sub: Var, no: Label): void => {
      const top = c.label();
      const ok = c.label();
      c.op('MOVE32_32', 0, j);
      c.mark(top);
      get(sub, j, y);
      c.op('JR_EQ8', y, 0, { lab: ok });
      c.op('ADD32', i, j, q);
      get(s, q, z);
      c.op('JR_NEQ8', y, z, { lab: no });
      c.op('ADD32', j, 1, j);
      c.op('JR', { lab: top });
      c.mark(ok);
    };
    return { get, put, stop, len, match };
  }
  /** 소수 n 자리로 */
  private decimals(v: Val, n: number, p: Pos, pct: boolean): Arg {
    if (pct) return this.concat(this.decimals({ a: typeof v.a === 'number' ? v.a * 100 : this.f('MULF', this.as(v.a, 'f'), 100), t: FLOAT }, n, p, false), { str: '%' }, p);
    if (typeof v.a === 'number') return { str: v.a.toFixed(n) };
    const c = this.c;
    const k = 10 ** n;
    const x = this.f('MULF', this.as(v.a, 'f'), k);
    const w = this.round(x, 'w') as Var;
    const out = this.tmp('s');
    const pos = c.label();
    const go = c.label();
    c.op('JR_GTEQ32', w, 0, { lab: pos });
    c.op('STRINGS.DUPLICATE', { str: '-' }, out);
    c.op('MUL32', w, -1, w);
    c.op('JR', { lab: go });
    c.mark(pos);
    c.op('STRINGS.DUPLICATE', { str: '' }, out);
    c.mark(go);
    const ip = this.tmp('w');
    c.op('DIV32', w, k, ip);
    this.move(this.concat(out, this.numText(ip, false), p), out);
    if (!n) return out;
    this.move(this.concat(out, { str: '.' }, p), out);
    const rest = this.tmp('w');
    c.op('MUL32', ip, k, ip);
    c.op('SUB32', w, ip, rest);
    for (let d = n - 1; d >= 0; d--) {
      const g = this.tmp('w');
      const mul = this.tmp('w');
      c.op('DIV32', rest, 10 ** d, g);
      this.move(this.concat(out, this.numText(g, false), p), out);
      c.op('MUL32', g, 10 ** d, mul);
      c.op('SUB32', rest, mul, rest);
    }
    return out;
  }

  // ── 목록 ─────────────────────────────
  private read(l: Val, i: Arg): Val {
    const f = this.tmp('f');
    this.c.op('ARRAY_READ', l.a, i, f);
    return this.decode(f, (l.t.k === 'list' && l.t.e) || FLOAT);
  }
  /** 튜플의 i 번째 */
  private part(v: Val, i: number): Val {
    const f = this.tmp('f');
    this.c.op('ARRAY_READ', v.a, i, f);
    return this.decode(f, (v.t as Extract<T, { k: 'tup' }>).ts[i] ?? FLOAT);
  }
  /** 배열에 담긴 수 → 값 */
  private decode(f: Var, t: T): Val {
    const c = this.c;
    if (t.k === 'str') {
      const s = this.tmp('s');
      c.op('CALL', this.unpool(), this.as(f, 'w'), s);
      return { a: s, t };
    }
    if (t.k === 'bool') {
      const b = this.tmp('b');
      c.op('CP_NEQF', f, 0, b);
      return { a: b, t };
    }
    if (t.k === 'tup') {
      const a = this.tmp('a');
      c.op('CALL', this.tupOut(), this.as(f, 'w'), t.ts.length, a);
      return { a, t };
    }
    if (isArr(t)) {
      const a = this.tmp('a');
      c.op('CALL', this.boxOut(), this.as(f, 'w'), a);
      this.origin.set(a, f);
      return { a, t };
    }
    return { a: t.k === 'float' ? f : this.as(f, 'w'), t };
  }
  private cell(v: Val, p: Pos): Arg {
    if (v.t.k === 'str') return this.intern(v.a);
    if (isArr(v.t)) {
      const f = this.tmp('f');
      if (v.t.k === 'tup') this.c.op('CALL', this.tupIn(), v.a, f);
      else this.c.op('CALL', this.boxIn(), -1, v.a, f);
      return f;
    }
    if (!isNum(v.t) && v.t.k !== 'color' && v.t.k !== 'none')
      this.fail(p, L(`목록 · 사전에는 숫자 · 글자 · 참/거짓 · 색 · 목록 · 튜플만 담을 수 있어요 (${tname(v.t)})`, `Lists and dictionaries can only hold numbers, text, True/False, colors, lists and tuples (got ${tname(v.t)})`));
    const a = this.as(v.a, 'f');
    return typeof a === 'number' ? { c: a, k: 'f' } : a;
  }

  // 글자는 펌웨어 배열에 담을 수 없어서, 나온 글자마다 번호를 매겨(글자 모음) 번호를 담는다.
  // 같은 글자는 늘 같은 번호라 비교 · 찾기도 번호로 한다.
  private pooled = new Map<string, number>();
  private pool(): { a: Var; n: Var } {
    let a = this.keep.get('pool');
    if (!a) {
      this.keep.set('pool', (a = this.G.alloc('a', undefined, 'pool')));
      this.init.op('ARRAY.CREATE8', 0, a);
    }
    return { a, n: this.state('pooln', 'w') };
  }
  /** 글자 → 번호. 글에 바로 적힌 글자는 시작할 때 차례로 넣어 두어 번호를 미리 앎 */
  private intern(s: Arg): Arg {
    if (typeof s === 'object' && 'str' in s) {
      let n = this.pooled.get(s.str);
      if (n === undefined) {
        n = this.pooled.size;
        this.pooled.set(s.str, n);
        this.init.op('CALL', this.interner(), s, this.state('pool0', 'f'));
      }
      return { c: n, k: 'f' };
    }
    const f = this.tmp('f');
    this.c.op('CALL', this.interner(), s, f);
    return f;
  }
  private interner(): number {
    const { a, n } = this.pool();
    return this.helper('intern', [{ dir: 'in', ty: 's', size: STR }, { dir: 'out', ty: 'f' }], (F, [s, out]) => {
      const c = this.c;
      const [i, at, k, m] = ['i', 'at', 'k', 'm'].map((x) => F.alloc('w', undefined, x));
      const [kb, x, y] = ['kb', 'x', 'y'].map((z) => F.alloc('b', undefined, z));
      const [top, add, cmp, next, copy, hit] = [1, 2, 3, 4, 5, 6].map(() => c.label());
      c.op('MOVE32_32', 0, i);
      c.mark(top);
      c.op('JR_GTEQ32', i, n, { lab: add });
      c.op('MOVE32_32', 0, k);
      c.op('MUL32', i, STR, at);
      c.mark(cmp);
      c.op('MOVE32_8', k, kb);
      c.op('READ8', s, kb, x);
      c.op('ARRAY_READ', a, at, y);
      c.op('JR_NEQ8', x, y, { lab: next });
      c.op('JR_EQ8', x, 0, { lab: hit });
      c.op('ADD32', k, 1, k);
      c.op('ADD32', at, 1, at);
      c.op('JR', { lab: cmp });
      c.mark(next);
      c.op('ADD32', i, 1, i);
      c.op('JR', { lab: top });
      c.mark(add);
      c.op('MUL32', i, STR, at);
      c.op('ADD32', at, STR, m);
      c.op('ARRAY.RESIZE', a, m);
      c.op('MOVE32_32', 0, k);
      c.mark(copy);
      c.op('MOVE32_8', k, kb);
      c.op('READ8', s, kb, x);
      c.op('ARRAY_WRITE', a, at, x);
      c.op('ADD32', k, 1, k);
      c.op('ADD32', at, 1, at);
      c.op('JR_NEQ8', x, 0, { lab: copy });
      c.op('ADD32', n, 1, n);
      c.mark(hit);
      c.op('MOVE32_F', i, out);
    });
  }
  private unpool(): number {
    const { a } = this.pool();
    return this.helper('unpool', [{ dir: 'in', ty: 'w' }, { dir: 'out', ty: 's', size: STR }], (F, [i, out]) => {
      const c = this.c;
      const [at, k] = ['at', 'k'].map((x) => F.alloc('w', undefined, x));
      const [kb, x] = ['kb', 'x'].map((z) => F.alloc('b', undefined, z));
      const top = c.label();
      const end = c.label();
      c.op('WRITE8', 0, 0, out);
      c.op('JR_LT32', i, 0, { lab: end });
      c.op('MUL32', i, STR, at);
      c.op('MOVE32_32', 0, k);
      c.mark(top);
      c.op('ARRAY_READ', a, at, x);
      c.op('MOVE32_8', k, kb);
      c.op('WRITE8', x, kb, out);
      c.op('ADD32', k, 1, k);
      c.op('ADD32', at, 1, at);
      c.op('JR_NEQ8', x, 0, { lab: top });
      c.mark(end);
    });
  }

  // ── 집합 — 같은 값은 한 번만 담는 배열 ─────────────────────────────
  /** 값이 있는 자리(없으면 −1) */
  private where(a: Arg, x: Arg): Var {
    return this.find(a, x, 1);
  }
  private addTo(a: Var, x: Arg): void {
    const c = this.c;
    const had = c.label();
    c.op('JR_GTEQ32', this.where(a, x), 0, { lab: had });
    this.push(a, x);
    c.mark(had);
  }
  /** 배열의 수를 하나씩(꼴을 바꾸지 않고) */
  private raw(a: Arg, f: (x: Var) => void): void {
    const c = this.c;
    const [i, n] = [this.tmp('w'), this.tmp('w')];
    const x = this.tmp('f');
    const top = c.label();
    const end = c.label();
    c.op('MOVE32_32', 0, i);
    c.op('ARRAY.SIZE', a, n);
    c.mark(top);
    c.op('JR_GTEQ32', i, n, { lab: end });
    c.op('ARRAY_READ', a, i, x);
    f(x);
    c.op('ADD32', i, 1, i);
    c.op('JR', { lab: top });
    c.mark(end);
  }
  /** a 의 값 가운데 b 에 있는(없는) 것만 out 에 */
  private sift(a: Arg, b: Arg, want: boolean, out: Var): void {
    const c = this.c;
    this.raw(a, (x) => {
      const no = c.label();
      c.op(want ? 'JR_LT32' : 'JR_GTEQ32', this.where(b, x), 0, { lab: no });
      this.push(out, x);
      c.mark(no);
    });
  }
  private setOp(op: string, l: Val, r: Val, p: Pos): Val {
    const t = join(l.t, r.t);
    if (!t) this.fail(p, L('담긴 값의 종류가 다른 집합은 함께 계산할 수 없어요', 'Cannot combine sets that hold different kinds of values'));
    const out = this.site(p, 'a');
    if (op === '|') {
      this.c.op('ARRAY.COPY', l.a, out);
      this.raw(r.a, (x) => this.addTo(out, x));
      return { a: out, t: t! };
    }
    this.c.op('ARRAY.RESIZE', out, 0);
    this.sift(l.a, r.a, op === '&', out);
    if (op === '^') this.sift(r.a, l.a, false, out);
    return { a: out, t: op === '^' ? t! : l.t };
  }
  /** a <= b — a 의 값이 모두 b 에 있음 */
  private subset(a: Arg, b: Arg, strict: boolean, out: Var): void {
    const c = this.c;
    const no = c.label();
    const end = c.label();
    this.raw(a, (x) => c.op('JR_LT32', this.where(b, x), 0, { lab: no }));
    if (strict) {
      const [n, m] = [this.tmp('w'), this.tmp('w')];
      c.op('ARRAY.SIZE', a, n);
      c.op('ARRAY.SIZE', b, m);
      c.op('JR_GTEQ32', n, m, { lab: no });
    }
    c.op('MOVE8_8', 1, out);
    c.op('JR', { lab: end });
    c.mark(no);
    c.op('MOVE8_8', 0, out);
    c.mark(end);
  }

  // ── 사전 ─────────────────────────────
  private entries(d: Val, f: (k: Val, v: Val, i: Var) => void): void {
    const c = this.c;
    const t = d.t as Extract<T, { k: 'dict' }>;
    const i = this.tmp('w');
    const n = this.tmp('w');
    const top = c.label();
    const end = c.label();
    c.op('MOVE32_32', 0, i);
    c.mark(top);
    c.op('ARRAY.SIZE', d.a, n);
    c.op('JR_GTEQ32', i, n, { lab: end });
    f(this.half(d.a, i, 0, t.key), this.half(d.a, i, 1, t.val), i);
    c.op('ADD32', i, 2, i);
    c.op('JR', { lab: top });
    c.mark(end);
  }
  // ── 목록 안의 목록 · 튜플 ─────────────────────────────
  // 펌웨어 배열에는 수만 담을 수 있어서 안쪽 것은 큰 배열 하나에 모아 두고 그 번호를 담는다.
  // 튜플은 바뀌지 않으므로 같은 튜플은 같은 번호(글자 모음처럼 비교 · 찾기도 번호로),
  // 목록 · 사전 · 집합은 저마다 번호를 갖고, 쓸 때 꺼내 와서 바꾼 뒤 다시 넣는다. 안 쓰게 된 자리는 돌려받지 않음.
  private heap(k: 'tp' | 'hp'): { a: Var; n: Var; cap: Var } {
    const had = this.keep.has(k);
    const r = { a: this.state(k, 'a'), n: this.state(k + 'n', 'w'), cap: this.state(k + 'c', 'w') };
    if (!had) {
      this.init.op('ARRAY.RESIZE', r.a, 64);
      this.init.op('MOVE32_32', 64, r.cap);
      this.init.op('MOVE32_32', k === 'hp' ? 1 : 0, r.n); // 0 번은 빈 목록
    }
    return r;
  }
  /** n + need 칸이 되도록 두 배씩 늘림 */
  private roomFor(h: { a: Var; n: Var; cap: Var }, need: Var, t: Var): void {
    const c = this.c;
    const [top, ok, fit] = [1, 2, 3].map(() => c.label());
    c.op('ADD32', h.n, need, t);
    c.op('JR_LTEQ32', t, h.cap, { lab: fit });
    c.mark(top);
    c.op('JR_LTEQ32', t, h.cap, { lab: ok });
    c.op('MUL32', h.cap, 2, h.cap);
    c.op('JR', { lab: top });
    c.mark(ok);
    c.op('ARRAY.RESIZE', h.a, h.cap);
    c.mark(fit);
  }
  /** a[i …] ← b[j …] k 개 */
  private span(a: Var, i: Var, b: Var, j: Var, k: Var, x: Var, n: Var): void {
    const c = this.c;
    const [top, end] = [c.label(), c.label()];
    c.op('MOVE32_32', 0, k);
    c.mark(top);
    c.op('JR_GTEQ32', k, n, { lab: end });
    c.op('ARRAY_READ', b, j, x);
    c.op('ARRAY_WRITE', a, i, x);
    c.op('ADD32', i, 1, i);
    c.op('ADD32', j, 1, j);
    c.op('ADD32', k, 1, k);
    c.op('JR', { lab: top });
    c.mark(end);
  }
  /** 튜플 → 번호 */
  private tupIn(): number {
    const h = this.heap('tp');
    return this.helper('tupin', [{ dir: 'in', ty: 'h' }, { dir: 'out', ty: 'f' }], (F, [s, out]) => {
      const c = this.c;
      const [n, id, i, k, m, t] = [1, 2, 3, 4, 5, 6].map(() => F.alloc('w'));
      const [x, y] = [F.alloc('f'), F.alloc('f')];
      const [top, cmp, next, add, hit] = [1, 2, 3, 4, 5].map(() => c.label());
      c.op('ARRAY.SIZE', s, n);
      c.op('MOVE32_32', 0, id);
      c.mark(top);
      c.op('JR_GTEQ32', id, h.n, { lab: add });
      c.op('ARRAY_READ', h.a, id, x);
      c.op('MOVEF_32', x, m);
      c.op('JR_NEQ32', m, n, { lab: next });
      c.op('ADD32', id, 1, i);
      c.op('MOVE32_32', 0, k);
      c.mark(cmp);
      c.op('JR_GTEQ32', k, n, { lab: hit });
      c.op('ARRAY_READ', h.a, i, x);
      c.op('ARRAY_READ', s, k, y);
      c.op('JR_NEQF', x, y, { lab: next });
      c.op('ADD32', i, 1, i);
      c.op('ADD32', k, 1, k);
      c.op('JR', { lab: cmp });
      c.mark(next);
      c.op('ADD32', id, m, id);
      c.op('ADD32', id, 1, id);
      c.op('JR', { lab: top });
      c.mark(add);
      c.op('ADD32', n, 1, m);
      this.roomFor(h, m, t);
      c.op('MOVE32_F', n, x);
      c.op('ARRAY_WRITE', h.a, id, x);
      c.op('ADD32', id, 1, i);
      c.op('MOVE32_32', 0, t);
      this.span(h.a, i, s, t, k, x, n);
      c.op('MOVE32_32', i, h.n);
      c.mark(hit);
      c.op('MOVE32_F', id, out);
    });
  }
  /** 번호 → 튜플(없는 번호면 0 으로 채운 n 칸) */
  private tupOut(): number {
    const h = this.heap('tp');
    return this.helper('tupout', [{ dir: 'in', ty: 'w' }, { dir: 'in', ty: 'w' }, { dir: 'in', ty: 'h' }], (F, [id, n, to]) => {
      const c = this.c;
      const [i, j, k] = [1, 2, 3].map(() => F.alloc('w'));
      const x = F.alloc('f');
      const [none, end] = [c.label(), c.label()];
      c.op('ARRAY.RESIZE', to, n);
      c.op('JR_LT32', id, 0, { lab: none });
      c.op('ADD32', id, 1, j);
      c.op('MOVE32_32', 0, i);
      this.span(to, i, h.a, j, k, x, n);
      c.op('JR', { lab: end });
      c.mark(none);
      c.op('ARRAY.FILL', to, { c: 0, k: 'f' });
      c.mark(end);
    });
  }
  /** 목록을 번호 자리에 넣음(0 보다 작으면 새 번호) — 번호 칸에는 묶음 [들어갈 수 있는 개수, 개수, 값 …] 의 자리 */
  private boxIn(): number {
    const h = this.heap('hp');
    return this.helper('boxin', [{ dir: 'in', ty: 'w' }, { dir: 'in', ty: 'h' }, { dir: 'out', ty: 'f' }], (F, [id, s, out]) => {
      const c = this.c;
      const [n, at, i, k, m, t] = [1, 2, 3, 4, 5, 6].map(() => F.alloc('w'));
      const x = F.alloc('f');
      const [old, grow, put] = [1, 2, 3].map(() => c.label());
      c.op('ARRAY.SIZE', s, n);
      c.op('JR_GT32', id, 0, { lab: old });
      c.op('MOVE32_32', 1, m);
      this.roomFor(h, m, t);
      c.op('MOVE32_32', h.n, id);
      c.op('ADD32', h.n, 1, h.n);
      c.op('JR', { lab: grow });
      c.mark(old);
      c.op('ARRAY_READ', h.a, id, x);
      c.op('MOVEF_32', x, at);
      c.op('ARRAY_READ', h.a, at, x);
      c.op('MOVEF_32', x, m);
      c.op('JR_LTEQ32', n, m, { lab: put });
      c.mark(grow);
      c.op('DIV32', n, 2, m);
      c.op('ADD32', m, n, m);
      c.op('ADD32', m, 4, k);
      this.roomFor(h, k, t);
      c.op('MOVE32_32', h.n, at);
      c.op('ADD32', h.n, k, h.n);
      c.op('ADD32', m, 2, m);
      c.op('MOVE32_F', m, x);
      c.op('ARRAY_WRITE', h.a, at, x);
      c.op('MOVE32_F', at, x);
      c.op('ARRAY_WRITE', h.a, id, x);
      c.mark(put);
      c.op('ADD32', at, 1, i);
      c.op('MOVE32_F', n, x);
      c.op('ARRAY_WRITE', h.a, i, x);
      c.op('ADD32', i, 1, i);
      c.op('MOVE32_32', 0, t);
      this.span(h.a, i, s, t, k, x, n);
      c.op('MOVE32_F', id, out);
    });
  }
  private boxOut(): number {
    const h = this.heap('hp');
    return this.helper('boxout', [{ dir: 'in', ty: 'w' }, { dir: 'in', ty: 'h' }], (F, [id, to]) => {
      const c = this.c;
      const [n, j, i, k] = [1, 2, 3, 4].map(() => F.alloc('w'));
      const x = F.alloc('f');
      const ok = c.label();
      const end = c.label();
      c.op('JR_GT32', id, 0, { lab: ok });
      c.op('ARRAY.RESIZE', to, 0);
      c.op('JR', { lab: end });
      c.mark(ok);
      c.op('ARRAY_READ', h.a, id, x);
      c.op('MOVEF_32', x, j);
      c.op('ADD32', j, 1, j);
      c.op('ARRAY_READ', h.a, j, x);
      c.op('MOVEF_32', x, n);
      c.op('ADD32', j, 1, j);
      c.op('ARRAY.RESIZE', to, n);
      c.op('MOVE32_32', 0, i);
      this.span(to, i, h.a, j, k, x, n);
      c.mark(end);
    });
  }
  /** g[y][x] 를 줄째 꺼내지 않고 — 한 칸의 자리(없는 자리면 −1 이라 목록처럼 오류로 멈춤) */
  private boxAt(): number {
    const h = this.heap('hp');
    return this.helper('boxat', [{ dir: 'in', ty: 'w' }, { dir: 'in', ty: 'w' }, { dir: 'out', ty: 'w' }], (F, [id, i, out]) => {
      const c = this.c;
      const [n, j] = [F.alloc('w'), F.alloc('w')];
      const x = F.alloc('f');
      const [ok, no, end] = [1, 2, 3].map(() => c.label());
      c.op('JR_LTEQ32', id, 0, { lab: no });
      c.op('ARRAY_READ', h.a, id, x);
      c.op('MOVEF_32', x, j);
      c.op('ADD32', j, 1, j);
      c.op('ARRAY_READ', h.a, j, x);
      c.op('MOVEF_32', x, n);
      c.op('JR_GTEQ32', i, 0, { lab: ok });
      c.op('ADD32', i, n, i);
      c.mark(ok);
      c.op('JR_LT32', i, 0, { lab: no });
      c.op('JR_GTEQ32', i, n, { lab: no });
      c.op('ADD32', j, 1, j);
      c.op('ADD32', j, i, out);
      c.op('JR', { lab: end });
      c.mark(no);
      c.op('MOVE32_32', -1, out);
      c.mark(end);
    });
  }
  /** a[i][j] 이고 둘 다 목록이면 그 칸의 자리 */
  private gridAt(e: ExprOf<'idx'>): Var | undefined {
    if (e.o.t !== 'idx' || this.infer(e.o)?.k !== 'list' || this.infer(e.o.o)?.k !== 'list') return undefined;
    const g = this.value(e.o.o);
    const f = this.tmp('f');
    this.c.op('ARRAY_READ', g.a, this.index(g.a, e.o.i), f);
    const i = this.whole(e.i);
    const at = this.tmp('w');
    this.c.op('CALL', this.boxAt(), this.as(f, 'w'), this.as(i, 'w'), at);
    return at;
  }
  /** 꺼내 온 안쪽 목록 → 그 번호 */
  private origin = new Map<Var, Var>();
  /** 꺼내 온 것을 바꾼 뒤 제자리에 다시 넣음 */
  private flush(a: Arg): void {
    const id = isVar(a) && this.origin.get(a);
    if (id) this.c.op('CALL', this.boxIn(), this.as(id, 'w'), a, this.tmp('f'));
  }
  /** 이름으로 바꾸는 곳이 있는 목록들 */
  private altered = new Set<string>();
  /** 사전의 키 · 집합의 값 · 찾을 값 */
  private keyCell(v: Val, p: Pos): Arg {
    if (box(v.t)) this.fail(p, L(`${tname(v.t)} 은(는) 사전의 키 · 집합의 값이 되거나 찾는 값이 될 수 없어요 — 튜플 (1, 2) 은 돼요`, `A ${tname(v.t)} cannot be a dictionary key, a set item or a value to search for — use a tuple like (1, 2)`));
    return this.cell(v, p);
  }
  private half(a: Arg, i: Arg, off: 0 | 1, t: T | null): Val {
    let at = i;
    if (off) this.c.op('ADD32', i, 1, (at = this.tmp('w')));
    const f = this.tmp('f');
    this.c.op('ARRAY_READ', a, at, f);
    return this.decode(f, t ?? FLOAT);
  }
  /** 키를 배열에 담는 수로 */
  private keyOf(d: Val, e: Expr): Arg {
    const t = (d.t as Extract<T, { k: 'dict' }>).key;
    const k = this.value(e);
    if (t && !joinE(t, k.t)) this.fail(e, L(`이 사전의 키는 ${tname(t)} 인데 ${tname(k.t)} 이(가) 왔어요`, `This dictionary uses ${tname(t)} keys, but got ${tname(k.t)}`));
    return this.keyCell(k, e);
  }
  /** 키가 있는 자리(없으면 −1) */
  private find(d: Arg, k: Arg, step = 2): Var {
    const c = this.c;
    const i = this.tmp('w');
    const n = this.tmp('w');
    const x = this.tmp('f');
    const [top, miss, hit] = [1, 2, 3].map(() => c.label());
    c.op('MOVE32_32', 0, i);
    c.op('ARRAY.SIZE', d, n);
    c.mark(top);
    c.op('JR_GTEQ32', i, n, { lab: miss });
    c.op('ARRAY_READ', d, i, x);
    c.op('JR_EQF', x, k, { lab: hit });
    c.op('ADD32', i, step, i);
    c.op('JR', { lab: top });
    c.mark(miss);
    c.op('MOVE32_32', -1, i);
    c.mark(hit);
    return i;
  }
  /** d[키] — 없으면 0 이나 빈 글자 */
  private lookup(d: Val, i: Var): Val {
    const c = this.c;
    const t = (d.t as Extract<T, { k: 'dict' }>).val ?? FLOAT;
    const f = this.tmp('f');
    const at = this.tmp('w');
    const no = c.label();
    c.op('MOVEF_F', t.k === 'str' || t.k === 'tup' ? -1 : 0, f);
    c.op('JR_LT32', i, 0, { lab: no });
    c.op('ADD32', i, 1, at);
    c.op('ARRAY_READ', d.a, at, f);
    c.mark(no);
    return this.decode(f, t);
  }
  private setKey(d: Arg, k: Arg, v: Arg): void {
    const c = this.c;
    const i = this.find(d, k);
    const n = this.tmp('w');
    const old = c.label();
    c.op('JR_GTEQ32', i, 0, { lab: old });
    c.op('ARRAY.SIZE', d, i);
    c.op('ADD32', i, 2, n);
    c.op('ARRAY.RESIZE', d, n);
    c.op('ARRAY_WRITE', d, i, k);
    c.mark(old);
    c.op('ADD32', i, 1, i);
    c.op('ARRAY_WRITE', d, i, v);
  }
  /** i 부터 cnt 칸을 빼고 앞으로 당김(없는 자리면 그대로) */
  private cut(a: Arg, i: Arg, cnt: number): void {
    const c = this.c;
    const [p, q, n] = [1, 2, 3].map(() => this.tmp('w'));
    const x = this.tmp('f');
    const [top, end, no] = [1, 2, 3].map(() => c.label());
    c.op('ARRAY.SIZE', a, n);
    c.op('JR_LT32', i, 0, { lab: no });
    c.op('JR_GTEQ32', i, n, { lab: no });
    c.op('MOVE32_32', i, p);
    c.mark(top);
    c.op('ADD32', p, cnt, q);
    c.op('JR_GTEQ32', q, n, { lab: end });
    c.op('ARRAY_READ', a, q, x);
    c.op('ARRAY_WRITE', a, p, x);
    c.op('ADD32', p, 1, p);
    c.op('JR', { lab: top });
    c.mark(end);
    c.op('SUB32', n, cnt, n);
    c.op('ARRAY.RESIZE', a, n);
    c.mark(no);
  }
  /** 사전의 키(0) · 값(1)만 모은 목록 */
  private column(d: Val, off: 0 | 1, e: object): Val {
    const c = this.c;
    const t = d.t as Extract<T, { k: 'dict' }>;
    const out = this.site(e, 'a', 'col');
    const [i, k, n] = [1, 2, 3].map(() => this.tmp('w'));
    const x = this.tmp('f');
    const top = c.label();
    const end = c.label();
    c.op('ARRAY.SIZE', d.a, n);
    c.op('DIV32', n, 2, k);
    c.op('ARRAY.RESIZE', out, k);
    c.op('MOVE32_32', off, i);
    c.op('MOVE32_32', 0, k);
    c.mark(top);
    c.op('JR_GTEQ32', i, n, { lab: end });
    c.op('ARRAY_READ', d.a, i, x);
    c.op('ARRAY_WRITE', out, k, x);
    c.op('ADD32', i, 2, i);
    c.op('ADD32', k, 1, k);
    c.op('JR', { lab: top });
    c.mark(end);
    return { a: out, t: { k: 'list', e: off ? t.val : t.key } };
  }
  private dictValue(e: ExprOf<'dict'>): Val {
    const c = this.c;
    const t = this.infer(e)!;
    const es = e.items.flatMap((x) => [x.k, x.v]);
    let kt: T | undefined;
    let vt: T | undefined;
    const cells = es.map((x, i) => {
      const v = this.value(x);
      const j = joinE(i % 2 ? vt : kt, v.t);
      if (j === null) this.fail(x, i % 2 ? L(`한 사전의 값은 한 종류여야 해요 (${tname(vt)} · ${tname(v.t)})`, `All values in a dictionary must be the same kind (${tname(vt)}, ${tname(v.t)})`) : L(`한 사전의 키는 한 종류여야 해요 (${tname(kt)} · ${tname(v.t)})`, `All keys in a dictionary must be the same kind (${tname(kt)}, ${tname(v.t)})`));
      if (i % 2) vt = j;
      else kt = j;
      return this.guard(i % 2 ? this.cell(v, x) : this.keyCell(v, x), es.slice(i + 1));
    });
    const d = this.site(e, 'a');
    const keys = cells.filter((_, i) => i % 2 === 0).map((k) => (typeof k === 'object' && 'c' in k ? k.c : NaN));
    const known = keys.every((k) => !Number.isNaN(k)) && new Set(keys).size === keys.length;
    if (!known) {
      c.op('ARRAY.RESIZE', d, 0);
      for (let i = 0; i < cells.length; i += 2) this.setKey(d, cells[i], cells[i + 1]);
      return { a: d, t };
    }
    c.op('ARRAY.RESIZE', d, cells.length);
    if (cells.every((x) => typeof x === 'object' && 'c' in x))
      for (let i = 0; i < cells.length; i += 30) {
        const part = cells.slice(i, i + 30);
        c.op('ARRAY.INITF', d, i, part.length, ...part);
      }
    else cells.forEach((x, i) => c.op('ARRAY_WRITE', d, i, x));
    return { a: d, t };
  }
  private whole(e: Expr): Arg {
    const v = this.value(e);
    if (v.t.k !== 'int' && v.t.k !== 'bool') this.fail(e, v.t.k === 'float' ? L('순번은 정수여야 해요 — int( ) 나 // 를 써 주세요', 'An index must be a whole number — use int( ) or //') : L(`순번은 정수여야 해요 (${tname(v.t)})`, `An index must be a whole number (got ${tname(v.t)})`));
    return v.a;
  }
  private index(l: Arg, e: Expr, len?: Arg): Arg {
    const v = { a: this.whole(e) };
    if (typeof v.a === 'number' && v.a >= 0) return v.a;
    const c = this.c;
    const i = this.tmp('w');
    this.move(this.as(v.a, 'w'), i);
    const ok = c.label();
    c.op('JR_GTEQ32', i, 0, { lab: ok });
    if (!len) c.op('ARRAY.SIZE', l, (len = this.tmp('w')));
    c.op('ADD32', i, len, i);
    c.mark(ok);
    return i;
  }
  /** 글자를 변수 자리에(글자 하나씩 읽으려고) + 길이 */
  private strVar(a: Arg): [Var, Var] {
    let v = a;
    if (!isVar(v)) this.move(a, (v = this.tmp('s')));
    const h = this.tmp('h');
    this.c.op('STRINGS.GET_SIZE', v, h);
    return [v as Var, this.as(h, 'w') as Var];
  }
  /** 글자[순번] — 없는 자리면 빈 글자 */
  private letter(a: Arg, i: Expr): Val {
    const c = this.c;
    const [s, n] = this.strVar(this.guard(a, [i]));
    const at = this.index(s, i, n);
    const out = this.tmp('s');
    const ch = this.tmp('b');
    const end = c.label();
    c.op('STRINGS.DUPLICATE', { str: '' }, out);
    c.op('JR_LT32', at, 0, { lab: end });
    c.op('JR_GTEQ32', at, n, { lab: end });
    c.op('READ8', s, this.as(at, 'b'), ch);
    c.op('WRITE8', ch, 0, out);
    c.op('WRITE8', 0, 1, out);
    c.mark(end);
    return { a: out, t: STRT };
  }
  /** a[시작:끝:간격] */
  private slice(e: ExprOf<'slice'>): Val {
    const c = this.c;
    const l = this.value(e.o);
    const text = l.t.k === 'str';
    if (l.t.k === 'tup') {
      const ids = this.cutTuple(e, l.t.ts.length);
      if (ids) {
        const t = this.sliced(e, l.t)!;
        const out = this.site(e, 'a');
        const x = this.tmp('f');
        c.op('ARRAY.RESIZE', out, ids.length);
        ids.forEach((j, i) => {
          c.op('ARRAY_READ', l.a, j, x);
          c.op('ARRAY_WRITE', out, i, x);
        });
        return { a: out, t };
      }
      l.t = this.listValue(e.o, l).t;
    }
    if (!text && l.t.k !== 'list') this.fail(e.o, L(`자르기 [a:b] 는 목록 · 글자에만 쓸 수 있어요 (${tname(l.t)})`, `Slicing [a:b] works on lists and text only (got ${tname(l.t)})`));
    let step = 1;
    if (e.c) {
      if (e.c.t !== 'num' || !e.c.int || !e.c.v) this.fail(e.c, L('자르기의 간격에는 0 이 아닌 정수를 바로 적어 주세요', 'Write a plain non-zero whole number for the slice step'));
      step = (e.c as ExprOf<'num'>).v;
    }
    const later = [e.a, e.b].filter((x) => x !== undefined);
    let src = l.a;
    let n: Var;
    if (text) [src, n] = this.strVar(this.guard(l.a, later));
    else c.op('ARRAY.SIZE', src, (n = this.tmp('w')));
    /** 순번을 0 ~ 개수 안으로 */
    const bound = (x: Expr | undefined, def: 'lo' | 'hi'): Var => {
      const v = this.tmp('w');
      const lo = step > 0 ? 0 : -1;
      if (!x || x.t === 'none') {
        if (def === 'lo') c.op('MOVE32_32', lo, v);
        else c.op('SUB32', n, step > 0 ? 0 : 1, v);
        return v;
      }
      this.move(this.index(src, x, n), v);
      const a = c.label();
      const b = c.label();
      c.op('JR_GTEQ32', v, 0, { lab: a });
      c.op('MOVE32_32', lo, v);
      c.mark(a);
      c.op('JR_LT32', v, n, { lab: b });
      c.op('SUB32', n, step > 0 ? 0 : 1, v);
      c.mark(b);
      return v;
    };
    const i = bound(e.a, step > 0 ? 'lo' : 'hi');
    const end = bound(e.b, step > 0 ? 'hi' : 'lo');
    const k = this.tmp('w');
    const out = text ? this.tmp('s') : this.site(e, 'a');
    const top = c.label();
    const done = c.label();
    c.op('MOVE32_32', 0, k);
    if (!text) c.op('ARRAY.RESIZE', out, n);
    c.mark(top);
    c.op(step > 0 ? 'JR_GTEQ32' : 'JR_LTEQ32', i, end, { lab: done });
    const x = this.tmp(text ? 'b' : 'f');
    if (text) {
      c.op('READ8', src, this.as(i, 'b'), x);
      c.op('WRITE8', x, this.as(k, 'b'), out);
    } else {
      c.op('ARRAY_READ', src, i, x);
      c.op('ARRAY_WRITE', out, k, x);
    }
    c.op('ADD32', i, step, i);
    c.op('ADD32', k, 1, k);
    c.op('JR', { lab: top });
    c.mark(done);
    if (text) c.op('WRITE8', 0, this.as(k, 'b'), out);
    else c.op('ARRAY.RESIZE', out, k);
    return { a: out, t: l.t };
  }
  private push(l: Var, x: Arg): void {
    const n = this.tmp('w');
    const m = this.tmp('w');
    this.c.op('ARRAY.SIZE', l, n);
    this.c.op('ADD32', n, 1, m);
    this.c.op('ARRAY.RESIZE', l, m);
    this.c.op('ARRAY_WRITE', l, n, x);
  }
  /** range( ) 의 처음 · 끝 · 간격 */
  private rangeOf(it: ExprOf<'call'>, i: Var, hi: Var): number {
    const a = it.args;
    if (it.kw.length || !a.length || a.length > 3) this.fail(it, L('range( ) 에는 숫자를 1 ~ 3개 넣어 주세요', 'range( ) takes 1 to 3 numbers'));
    for (const x of a) {
      const t = this.infer(x);
      if (t?.k === 'float') this.fail(x, L('range( ) 에는 정수만 넣을 수 있어요 — int( ) 로 바꿔 주세요', 'range( ) needs whole numbers — use int( )'));
    }
    const vs = this.nums(a, 'w');
    const step = vs[2] ?? 1;
    if (typeof step !== 'number') this.fail(a[2], L('range( ) 의 간격에는 숫자를 바로 적어 주세요', 'Write a plain number for the range( ) step'));
    if (step === 0) this.fail(a[2], L('range( ) 의 간격은 0 이 될 수 없어요', 'The range( ) step cannot be 0'));
    this.move(vs.length > 1 ? vs[0] : 0, i);
    this.move(vs.length > 1 ? vs[1] : vs[0], hi);
    return step as number;
  }
  /** 하나씩 꺼내 f — 한 줄 목록 · list( ) */
  private iterate(it: Expr, f: (x: Item, next: Label) => void): void {
    const c = this.c;
    const top = c.label();
    const next = c.label();
    const end = c.label();
    const q = this.iter(it, false);
    c.mark(top);
    q.test(end);
    f(q.get(), next);
    c.mark(next);
    q.step();
    c.op('JR', { lab: top });
    c.mark(end);
  }
  private noOrder(p: Pos): never {
    return this.fail(p, L('집합은 차례가 없어서 순번으로 꺼낼 수 없어요 — for 로 하나씩 꺼내거나 sorted( ) 로 목록을 만들어 주세요', 'A set has no order, so it has no index — use a for loop, or make a list with sorted( )'));
  }
  /**
   * 하나씩 꺼내기 — range · 목록 · 튜플 · 집합 · 사전 · 글자 · enumerate · zip · reversed · d.items( ).
   * loop 면(for 문) 문장이 끝나도 남는 자리를 씀. back 이면 뒤에서부터.
   */
  private iter(it: Expr, loop: boolean, back = false): Iter {
    const c = this.c;
    const at = (ty: Ty): Var => (loop ? this.slot(ty) : this.tmp(ty));
    const key = this.apiOf(it);
    const args = it.t === 'call' ? it.args : [];
    if (key === 'builtin.enumerate') {
      const b = this.bind(key, it as ExprOf<'call'>, true)!;
      if (back) this.fail(it, L('enumerate( ) 는 reversed( ) 로 뒤집을 수 없어요', 'enumerate( ) cannot be reversed'));
      const q = this.iter(b.iterable!, loop);
      const n = at('w');
      this.move(b.start ? this.num(b.start, 'w') : 0, n);
      return {
        test: q.test,
        get: () => [{ a: n, t: INT }, q.get()],
        step: () => {
          q.step();
          c.op('ADD32', n, 1, n);
        },
      };
    }
    if (key === 'builtin.zip') {
      if ((it as ExprOf<'call'>).kw.length || !args.length) this.fail(it, L('zip( ) 에는 목록을 두 개 넣어 주세요 — zip(a, b)', 'Give zip( ) two lists — zip(a, b)'));
      if (back) this.fail(it, L('zip( ) 은 reversed( ) 로 뒤집을 수 없어요', 'zip( ) cannot be reversed'));
      const qs = args.map((x) => this.iter(x, loop));
      return { test: (end) => qs.forEach((q) => q.test(end)), get: () => qs.map((q) => q.get()), step: () => qs.forEach((q) => q.step()) };
    }
    if (key === 'builtin.reversed') return this.iter(this.bind(key, it as ExprOf<'call'>, true)!.seq!, loop, !back);
    const i = at('w');
    const n = at('w');
    if (key === 'builtin.range') {
      let step = this.rangeOf(it as ExprOf<'call'>, i, n);
      if (back) {
        // 마지막 수부터 처음 수까지
        const d = this.tmp('w');
        c.op('SUB32', n, i, d);
        c.op('ADD32', d, step - Math.sign(step), d);
        const { q } = this.floorDiv(d, step);
        c.op('SUB32', i, step, n);
        c.op('MUL32', q, step, d);
        c.op('ADD32', n, d, i);
        step = -step;
      }
      return { test: (end) => c.op(step > 0 ? 'JR_GTEQ32' : 'JR_LTEQ32', i, n, { lab: end }), get: () => ({ a: i, t: INT }), step: () => c.op('ADD32', i, step, i) };
    }
    const pairs = key === 'dict.items';
    const v = this.value(pairs ? ((it as ExprOf<'call'>).f as ExprOf<'attr'>).o : it);
    let a = v.a;
    let step = 1;
    let get: () => Item;
    if (v.t.k === 'str') {
      // 도는 동안 글자가 바뀌어도 처음 것으로
      a = at('s');
      this.move(v.a, a as Var);
      const [, len] = this.strVar(a);
      this.move(len, n);
      get = () => this.charAt(a as Var, i);
    } else {
      if (isVar(a) && loop && this.temps.delete(a)) this.used = this.used.filter((x) => x !== a);
      const t = v.t;
      if (t.k === 'dict') {
        step = 2;
        get = pairs ? () => [this.half(a, i, 0, t.key), this.half(a, i, 1, t.val)] : () => this.half(a, i, 0, t.key);
      } else {
        if (!isArr(t)) this.fail(it, isNum(t) ? L('for … in 뒤에는 range( ) 나 목록이 와야 해요 — range(10) 처럼 써 보세요', "Use range( ) or a list after 'for … in', for example range(10)") : L(`for … in 뒤에는 range( ) 나 목록이 와야 해요 (${tname(t)})`, `Use range( ) or a list after 'for … in' (got ${tname(t)})`));
        if (back && t.k === 'set') this.noOrder(it);
        const l = t.k === 'set' ? { a, t: asList(t)! } : this.listValue(it, v);
        get = () => this.read(l, i);
      }
    }
    const size = (): void => {
      if (v.t.k !== 'str') c.op('ARRAY.SIZE', a, n);
    };
    if (back) {
      size();
      c.op('SUB32', n, step, i);
      return { test: (end) => c.op('JR_LT32', i, 0, { lab: end }), get, step: () => c.op('SUB32', i, step, i) };
    }
    c.op('MOVE32_32', 0, i);
    return {
      test: (end) => {
        size();
        c.op('JR_GTEQ32', i, n, { lab: end });
      },
      get,
      step: () => c.op('ADD32', i, step, i),
    };
  }
  /** 글자 한 자 */
  private charAt(s: Var, i: Var): Val {
    const out = this.tmp('s');
    const ch = this.tmp('b');
    this.c.op('READ8', s, this.as(i, 'b'), ch);
    this.c.op('WRITE8', ch, 0, out);
    this.c.op('WRITE8', 0, 1, out);
    return { a: out, t: STRT };
  }
  /** 묶음을 튜플 하나로 */
  private pack(x: Item, p: Pos): Val {
    if (!Array.isArray(x)) return x;
    const vs = x.map((y) => this.pack(y, p));
    const cells = vs.map((y) => this.cell(y, p));
    const out = this.tmp('a');
    this.c.op('ARRAY.RESIZE', out, cells.length);
    cells.forEach((y, i) => this.c.op('ARRAY_WRITE', out, i, y));
    return { a: out, t: { k: 'tup', ts: vs.map((y) => y.t) } };
  }
  /** for 의 변수에 넣기 */
  private setEach(to: Expr, x: Item, p: Pos): void {
    if (!Array.isArray(x) || to.t !== 'list') return this.setTo(to, this.pack(x, p), p);
    this.sameCount(to, x.length, to);
    to.items.forEach((y, i) => this.setEach(y, x[i], p));
  }
  private sameCount(to: ExprOf<'list'>, n: number, p: Pos): void {
    if (to.items.length !== n) this.fail(p, L(`왼쪽은 ${to.items.length}개, 오른쪽은 ${n}개예요 — 개수를 맞춰 주세요`, `${to.items.length} names on the left but ${n} values on the right`));
  }
  /** a, b = 튜플 · 목록 · 글자 */
  private unpack(to: ExprOf<'list'>, v: Val, p: Pos): void {
    if (v.t.k === 'tup') {
      this.sameCount(to, v.t.ts.length, p);
      to.items.forEach((x, i) => this.setTo(x, this.part(v, i), p));
    } else if (v.t.k === 'str') {
      const [s] = this.strVar(v.a);
      const vs = to.items.map((_, i) => this.letter(s, { t: 'num', v: i, int: true, line: p.line, col: p.col, end: p.end }));
      to.items.forEach((x, i) => this.setTo(x, vs[i], p));
    } else {
      if (!isArr(v.t)) this.fail(to, L(`${tname(v.t)} 하나를 변수 ${to.items.length}개로 나눌 수 없어요`, `Cannot split ${tname(v.t)} into ${to.items.length} names`));
      const l = this.listValue(to, v);
      to.items.forEach((x, i) => this.setTo(x, this.read(l, i), p));
    }
  }
  /** [식 for x in 목록 if 조건] */
  private comp(e: ExprOf<'comp'>): Val {
    const out = this.site(e, 'a');
    this.c.op('ARRAY.RESIZE', out, 0);
    const go = (fors: CompFor[]): void => {
      if (!fors.length && e.k) {
        const k = this.guard(this.keyCell(this.value(e.k), e.k), [e.e]);
        return this.setKey(out, k, this.cell(this.value(e.e), e.e));
      }
      if (!fors.length && e.set) return this.addTo(out, this.keyCell(this.value(e.e), e.e));
      if (!fors.length) return this.push(out, this.cell(this.value(e.e), e.e));
      const [x, ...rest] = fors;
      this.iterate(x.it, (v, next) => {
        this.setEach(x.to, v, x.to);
        for (const i of x.ifs) this.jump(i, false, next);
        go(rest);
      });
    };
    go(e.fors);
    return { a: out, t: this.infer(e)! };
  }
  /** 작은 것부터(reverse 면 큰 것부터) — 같은 값은 원래 차례 그대로 */
  private sort(l: Val, b: Record<string, Expr | undefined>, p: Pos): void {
    const c = this.c;
    if (l.t.k !== 'list') return;
    if (b.reverse && b.reverse.t !== 'bool') this.fail(b.reverse, L('reverse 에는 True 나 False 를 바로 적어 주세요', 'Write True or False for reverse'));
    const down = b.reverse?.t === 'bool' && b.reverse.v;
    let key: Fn | undefined;
    if (b.key) {
      const k = this.infer(b.key);
      if (k?.k !== 'fn') this.fail(b.key, L('key 에는 함수 이름이나 lambda 를 넣어 주세요', 'Give key a function name or a lambda'));
      this.value(b.key);
      key = (k as Extract<T, { k: 'fn' }>).f;
      if (key.ps.length !== 1) this.fail(b.key, L('key 함수는 값 하나를 받아야 해요', 'The key function must take one value'));
      if (!isNum(key.ret)) this.fail(b.key, L('key 함수는 숫자를 돌려줘야 해요', 'The key function must return a number'));
    }
    if (!key && l.t.e?.k === 'str') this.fail(p, L('글자 목록은 key 없이 정렬할 수 없어요 — key=lambda s: len(s) 처럼 숫자를 돌려주는 key 를 넣어 주세요', 'A list of text needs a key to sort by — give one that returns a number, like key=lambda s: len(s)'));
    if (!key && isArr(l.t.e ?? undefined)) this.fail(p, L('목록 · 튜플의 목록은 무엇으로 줄 세울지 key 로 알려 주세요 — key=lambda t: t[0] (첫 칸의 숫자로)', 'A list of lists or tuples needs a key to sort by — like key=lambda t: t[0] (the number in the first place)'));
    const rank = (x: Val): Arg => (key ? this.as(this.run(key, [this.conv(x, key.ps[0].t ?? x.t, p)]).a, 'f') : this.as(x.a, 'f'));
    const [n, i, j, m] = ['w', 'w', 'w', 'w'].map((t) => this.tmp(t as Ty));
    const [x, kx] = [this.tmp('f'), this.tmp('f')];
    const top = c.label();
    const end = c.label();
    const back = c.label();
    const put = c.label();
    c.op('ARRAY.SIZE', l.a, n);
    c.op('MOVE32_32', 1, i);
    c.mark(top);
    c.op('JR_GTEQ32', i, n, { lab: end });
    c.op('ARRAY_READ', l.a, i, x);
    this.move(rank(this.read(l, i)), kx);
    c.op('SUB32', i, 1, j);
    c.mark(back);
    c.op('ADD32', j, 1, m);
    c.op('JR_LT32', j, 0, { lab: put });
    c.op(down ? 'JR_GTEQF' : 'JR_LTEQF', rank(this.read(l, j)), kx, { lab: put });
    const y = this.tmp('f');
    c.op('ARRAY_READ', l.a, j, y);
    c.op('ADD32', j, 1, m);
    c.op('ARRAY_WRITE', l.a, m, y);
    c.op('SUB32', j, 1, j);
    c.op('JR', { lab: back });
    c.mark(put);
    c.op('ARRAY_WRITE', l.a, m, x);
    c.op('ADD32', i, 1, i);
    c.op('JR', { lab: top });
    c.mark(end);
  }
  private listValue(e: Expr, v: Val): Val {
    if (v.t.k === 'dict') return this.column(v, 0, e);
    if (v.t.k === 'tup' && oneOf(v.t.ts) === null) this.fail(e, L('종류가 다른 값이 섞인 튜플은 목록처럼 쓸 수 없어요 — a, b = … 로 나누거나 [0] 처럼 순번을 바로 적어 꺼내세요', 'A tuple that mixes different kinds cannot be used like a list — split it with a, b = … or read items with a plain index like [0]'));
    if (v.t.k === 'set' || v.t.k === 'tup') return { a: v.a, t: asList(v.t)! };
    if (v.t.k !== 'list') this.fail(e, L(`여기에는 목록이 와야 하는데 ${tname(v.t)} 이(가) 왔어요`, `Expected a list here but got ${tname(v.t)}`));
    return v;
  }
  private each(l: Val, f: (x: Val, end: Label) => void): void {
    const c = this.c;
    const i = this.tmp('w');
    const n = this.tmp('w');
    const top = c.label();
    const end = c.label();
    c.op('MOVE32_32', 0, i);
    c.op('ARRAY.SIZE', l.a, n);
    c.mark(top);
    c.op('JR_GTEQ32', i, n, { lab: end });
    f(this.read(l, i), end);
    c.op('ADD32', i, 1, i);
    c.op('JR', { lab: top });
    c.mark(end);
  }

  // ── 식 ─────────────────────────────
  private value(e: Expr): Val {
    const c = this.c;
    if (this.held?.e === e) return this.held.v;
    switch (e.t) {
      case 'num':
        return { a: e.v, t: e.int ? INT : FLOAT };
      case 'bool':
        return { a: e.v ? 1 : 0, t: BOOL };
      case 'none':
        return { a: 0, t: NONE };
      case 'str':
        return { a: this.strConst(e.v, e), t: STRT };
      case 'fstr': {
        let a: Arg = { str: '' };
        for (const p of e.parts) a = this.concat(a, typeof p === 'string' ? this.strConst(p, e) : this.format(this.value(p.e), p.spec, e), e);
        return { a, t: STRT };
      }
      case 'name': {
        const k = this.consts.get(e.n);
        const i = this.look(e.n);
        if (e.lam) this.defaults(e.lam);
        if (k !== undefined && i === this.globals.get(e.n)) return { a: k, t: FLOAT };
        if (!i) return this.noName(e);
        if (!i.t) return this.fail(e, i.bad ? L(`'${e.n}' 의 값 종류가 정해지지 않았어요`, `The kind of '${e.n}' could not be decided`) : L(`'${e.n}' 에 값을 넣은 적이 없어요`, `'${e.n}' never gets a value`) + this.outside(e.n));
        return { a: this.store(i.t) ? this.varOf(i) : 0, t: i.t };
      }
      case 'attr':
        return this.attr(e);
      case 'call':
        return this.call(e);
      case 'neg': {
        const v = this.value(e.e);
        if (!isNum(v.t)) this.fail(e, L(`${tname(v.t)} 앞에는 - 를 붙일 수 없어요`, `Cannot put - before ${tname(v.t)}`));
        if (typeof v.a === 'number') return { a: -v.a, t: v.t.k === 'float' ? FLOAT : INT };
        if (v.t.k === 'float') {
          const t = this.tmp('f');
          c.op('MATH.NEGATE', v.a, t);
          return { a: t, t: FLOAT };
        }
        const t = this.tmp('w');
        c.op('MUL32', this.as(v.a, 'w'), -1, t);
        return { a: t, t: INT };
      }
      case 'bin': {
        if (e.op === '*' && [e.l, e.r].some((x) => ['list', 'tup', 'str'].includes(this.infer(x)?.k ?? ''))) return this.repeat(e);
        const l = this.value(e.l);
        l.a = this.guard(l.a, [e.r]);
        return this.bin(e.op, l, this.value(e.r), e);
      }
      case 'not':
      case 'cmp': {
        if (e.t === 'cmp' && e.rest.length === 1) {
          const k = this.compare(e.l, e.rest[0].op, e.rest[0].e, e);
          return { a: k, t: BOOL };
        }
        return this.boolByJump(e);
      }
      case 'logic': {
        const lt = this.infer(e.l);
        const rt = this.infer(e.r);
        if (lt?.k === 'bool' && rt?.k === 'bool') return this.boolByJump(e);
        const t = join(lt, rt);
        if (!t || !this.store(t) || isArr(t)) return this.fail(e, L(`'${e.op}' 양쪽의 값 종류가 달라요 (${tname(lt)} · ${tname(rt)})`, `Both sides of '${e.op}' must be the same kind (${tname(lt)}, ${tname(rt)})`));
        const out = this.tmp(this.ty(t));
        const end = c.label();
        const l = this.value(e.l);
        this.move(this.conv(l, t, e.l), out);
        const b = this.truth({ a: out, t });
        c.op(e.op === 'and' ? 'JR_FALSE' : 'JR_TRUE', b, { lab: end });
        this.move(this.conv(this.value(e.r), t, e.r), out);
        c.mark(end);
        return { a: out, t };
      }
      case 'cond': {
        const at = this.infer(e.a);
        const bt = this.infer(e.b);
        const t = join(at, bt);
        if (!t || !this.store(t)) return this.fail(e, L(`if … else … 양쪽의 값 종류가 달라요 (${tname(at)} · ${tname(bt)})`, `Both sides of if … else … must be the same kind (${tname(at)}, ${tname(bt)})`));
        const out = this.tmp(this.ty(t));
        const no = c.label();
        const end = c.label();
        this.jump(e.c, false, no);
        this.move(this.conv(this.value(e.a), t, e.a), out);
        c.op('JR', { lab: end });
        c.mark(no);
        this.move(this.conv(this.value(e.b), t, e.b), out);
        c.mark(end);
        return { a: out, t };
      }
      case 'walrus':
        this.setTo(e.to, this.value(e.e), e);
        return this.value(e.to);
      case 'idx': {
        const at = this.gridAt(e);
        if (at) {
          const f = this.tmp('f');
          c.op('ARRAY_READ', this.heap('hp').a, at, f);
          return this.decode(f, this.infer(e) ?? FLOAT);
        }
        const l = this.value(e.o);
        if (l.t.k === 'str') return this.letter(l.a, e.i);
        if (l.t.k === 'dict') return this.lookup(l, this.find(l.a, this.keyOf(l, e.i)));
        if (l.t.k === 'set') this.noOrder(e);
        if (l.t.k === 'tup' && e.i.t === 'num' && e.i.int) {
          const n = l.t.ts.length;
          const i = e.i.v < 0 ? e.i.v + n : e.i.v;
          if (i < 0 || i >= n) this.fail(e.i, L(`이 튜플에는 ${n}개만 있어요 — 순번은 0 ~ ${n - 1}`, `This tuple has ${n} items — use an index from 0 to ${n - 1}`));
          return this.part(l, i);
        }
        const r = this.listValue(e.o, l);
        return this.read(r, this.index(l.a, e.i));
      }
      case 'slice':
        return this.slice(e);
      case 'comp':
        return this.comp(e);
      case 'dict':
        return this.dictValue(e);
      case 'set': {
        const out = this.site(e, 'a');
        const cells = e.items.map((x, i) => this.guard(this.keyCell(this.value(x), x), e.items.slice(i + 1)));
        c.op('ARRAY.RESIZE', out, 0);
        for (const x of cells) this.addTo(out, x);
        return { a: out, t: this.infer(e)! };
      }
      case 'list': {
        const t = this.infer(e)!;
        // 이 자리의 목록 하나를 다시 씀(변수에 넣을 때 복사되므로 안전)
        const l = this.site(e, 'a');
        const vals = e.items.map((x) => x);
        if (!e.tuple) {
          let k: T | undefined;
          for (const x of vals) {
            const j = joinE(k, this.infer(x));
            if (j === null) this.fail(x, L(`한 목록에는 한 종류만 담을 수 있어요 — ${tname(k)} 와(과) ${tname(this.infer(x))} 이(가) 섞여 있어요`, `A list can hold only one kind of value — this one mixes ${tname(k)} and ${tname(this.infer(x))}`));
            k = j ?? k;
          }
        }
        if (vals.every((x) => x.t === 'num' || x.t === 'bool')) {
          c.op('ARRAY.RESIZE', l, vals.length);
          const ks = vals.map((x) => ({ c: x.t === 'num' ? x.v : (x as ExprOf<'bool'>).v ? 1 : 0, k: 'f' as const }));
          for (let i = 0; i < ks.length; i += 30) {
            const part = ks.slice(i, i + 30);
            c.op('ARRAY.INITF', l, i, part.length, ...part);
          }
          return { a: l, t };
        }
        const cells = vals.map((x, i) => this.guard(this.cell(this.value(x), x), vals.slice(i + 1)));
        c.op('ARRAY.RESIZE', l, vals.length);
        cells.forEach((x, i) => c.op('ARRAY_WRITE', l, i, x));
        return { a: l, t };
      }
    }
  }
  /** [0] * 10 · [1, 2] * 3 · '-' * 8 */
  private repeat(e: ExprOf<'bin'>): Val {
    const c = this.c;
    const seq = (x: Expr) => ['list', 'tup', 'str'].includes(this.infer(x)?.k ?? '');
    const left = seq(e.l);
    if (left && seq(e.r)) this.fail(e, L('목록 · 글자는 정수로만 곱할 수 있어요', 'A list or text can only be multiplied by a whole number'));
    const [src, times] = left ? [e.l, e.r] : [e.r, e.l];
    const nt = this.infer(times);
    if (nt && nt.k !== 'int' && nt.k !== 'bool') this.fail(times, L('목록 · 글자는 정수로만 곱할 수 있어요', 'A list or text can only be multiplied by a whole number'));
    if (src.t === 'list' && src.items.length === 1) {
      const x = this.guard(this.cell(this.value(src.items[0]), src), left ? [times] : []);
      const n = this.num(times, 'w');
      const l = this.site(e, 'a');
      const m = this.clampLow(n);
      c.op('ARRAY.RESIZE', l, m);
      c.op('ARRAY.FILL', l, x);
      return { a: l, t: this.infer(e)! };
    }
    const v = this.value(src);
    v.a = this.guard(v.a, [times]);
    const n = this.num(times, 'w');
    const i = this.tmp('w');
    const top = c.label();
    const end = c.label();
    if (v.t.k === 'str') {
      const k = typeof v.a === 'object' && 'str' in v.a ? v.a.str : undefined;
      if (k !== undefined && typeof n === 'number') return { a: this.strConst(k.repeat(Math.max(0, Math.min(STR, n))), e), t: STRT };
      const out = this.tmp('s');
      this.move({ str: '' }, out);
      this.move(n, i);
      const ok = c.label();
      c.op('JR_LTEQ32', i, MAX_STR, { lab: ok });
      c.op('MOVE32_32', MAX_STR, i);
      c.mark(ok);
      c.mark(top);
      c.op('JR_LTEQ32', i, 0, { lab: end });
      this.move(this.concat(out, v.a, e), out);
      c.op('SUB32', i, 1, i);
      c.op('JR', { lab: top });
      c.mark(end);
      return { a: out, t: STRT };
    }
    const out = this.site(e, 'a');
    c.op('ARRAY.RESIZE', out, 0);
    this.move(n, i);
    c.mark(top);
    c.op('JR_LTEQ32', i, 0, { lab: end });
    this.raw(v.a, (x) => this.push(out, x));
    c.op('SUB32', i, 1, i);
    c.op('JR', { lab: top });
    c.mark(end);
    return { a: out, t: this.infer(e)! };
  }
  /** 0 보다 작으면 0 */
  private clampLow(n: Arg): Arg {
    if (typeof n === 'number') return Math.max(0, n);
    const t = this.tmp('w');
    const ok = this.c.label();
    this.move(n, t);
    this.c.op('JR_GTEQ32', t, 0, { lab: ok });
    this.c.op('MOVE32_32', 0, t);
    this.c.mark(ok);
    return t;
  }
  private boolByJump(e: Expr): Val {
    const c = this.c;
    const out = this.tmp('b');
    const no = c.label();
    const end = c.label();
    this.jump(e, false, no);
    c.op('MOVE8_8', 1, out);
    c.op('JR', { lab: end });
    c.mark(no);
    c.op('MOVE8_8', 0, out);
    c.mark(end);
    return { a: out, t: BOOL };
  }
  /** 참/거짓으로 */
  private truth(v: Val, p?: Pos): Arg {
    const k = v.t.k;
    if (v.t.k === 'obj' && v.t.o.inst) return 1;
    if (k === 'bool' || typeof v.a === 'number') {
      if (!this.store(v.t) && p) this.fail(p, L(`${tname(v.t)} 은(는) 조건이 될 수 없어요${v.t.k === 'api' || v.t.k === 'fn' ? ' — 뒤에 괄호 ( ) 가 빠졌나요?' : ''}`, `${tname(v.t)} cannot be a condition${v.t.k === 'api' || v.t.k === 'fn' ? ' — did you forget the parentheses ( )?' : ''}`));
      return typeof v.a === 'number' ? (v.a ? 1 : 0) : v.a;
    }
    const b = this.tmp('b');
    if (k === 'float') this.c.op('CP_NEQF', v.a, 0, b);
    else if (k === 'str') {
      if (typeof v.a === 'object' && 'str' in v.a) return v.a.str ? 1 : 0;
      const n = this.tmp('h');
      this.c.op('STRINGS.GET_SIZE', v.a, n);
      this.c.op('CP_NEQ16', n, 0, b);
    } else if (isArr(v.t)) {
      const n = this.tmp('w');
      this.c.op('ARRAY.SIZE', v.a, n);
      this.c.op('CP_NEQ32', n, 0, b);
    } else this.c.op('CP_NEQ32', v.a, 0, b);
    return b;
  }
  /** 식이 want(참/거짓)이면 lab 으로 */
  private jump(e: Expr, want: boolean, lab: Label): void {
    const c = this.c;
    if (e.t === 'not') return this.jump(e.e, !want, lab);
    if (e.t === 'logic') {
      if ((e.op === 'and') === want) {
        const skip = c.label();
        this.jump(e.l, !want, skip);
        this.jump(e.r, want, lab);
        c.mark(skip);
      } else {
        this.jump(e.l, want, lab);
        this.jump(e.r, want, lab);
      }
      return;
    }
    if (e.t === 'cmp' && e.rest.length > 1) {
      // a < b < c — b 를 두 번 셈하지 않게 담아 둠
      const skip = c.label();
      let l: Expr | Val = e.l;
      e.rest.forEach((r, i) => {
        const lv: Val = 'a' in (l as Val) && 't' in l && typeof (l as Val).t === 'object' ? (l as Val) : this.value(l as Expr);
        lv.a = this.guard(lv.a, [r.e]);
        const rv = this.value(r.e);
        const b = this.cmpVals(lv, r.op, rv, e);
        if (want && i === e.rest.length - 1) c.op('JR_TRUE', b, { lab });
        else c.op('JR_FALSE', b, { lab: want ? skip : lab });
        l = rv;
      });
      c.mark(skip);
      return;
    }
    const b = this.truth(this.value(e), e);
    if (typeof b === 'number') {
      if (!!b === want) c.op('JR', { lab });
      return;
    }
    c.op(want ? 'JR_TRUE' : 'JR_FALSE', b, { lab });
  }
  private compare(l: Expr, op: string, r: Expr, p: Pos): Arg {
    if (op === 'in' || op === 'not in') return this.isIn(l, r, op === 'in', p);
    const a = this.value(l);
    a.a = this.guard(a.a, [r]);
    return this.cmpVals(a, op, this.value(r), p);
  }
  private cmpVals(a: Val, op: string, b: Val, p: Pos): Arg {
    if (op === 'in' || op === 'not in') this.fail(p, L("'in' 은 다른 비교와 이어 쓸 수 없어요", "'in' cannot be chained with other comparisons"));
    const eq = op === '==' || op === '!=';
    const c = this.c;
    const name = { '==': 'EQ', '!=': 'NEQ', '<': 'LT', '>': 'GT', '<=': 'LTEQ', '>=': 'GTEQ' }[op]!;
    const no = (): never => this.fail(p, L(`${tname(a.t)} 와(과) ${tname(b.t)} 은(는) '${op}' 로 비교할 수 없어요`, `Cannot compare ${tname(a.t)} and ${tname(b.t)} with '${op}'`));
    if (isNum(a.t) && isNum(b.t)) {
      if (typeof a.a === 'number' && typeof b.a === 'number') {
        const x = a.a;
        const y = b.a;
        return (op === '==' ? x === y : op === '!=' ? x !== y : op === '<' ? x < y : op === '>' ? x > y : op === '<=' ? x <= y : x >= y) ? 1 : 0;
      }
      const f = a.t.k === 'float' || b.t.k === 'float';
      const t = this.tmp('b');
      c.op(`CP_${name}${f ? 'F' : '32'}`, this.as(a.a, f ? 'f' : 'w'), this.as(b.a, f ? 'f' : 'w'), t);
      return t;
    }
    if (a.t.k === 'set' && b.t.k === 'set') {
      if (!join(a.t, b.t)) return no();
      const t = this.tmp('b');
      if (eq) {
        // 개수가 같고 모두 들어 있으면 같음
        const [n, m] = [this.tmp('w'), this.tmp('w')];
        const end = c.label();
        c.op('ARRAY.SIZE', a.a, n);
        c.op('ARRAY.SIZE', b.a, m);
        c.op('CP_EQ32', n, m, t);
        c.op('JR_FALSE', t, { lab: end });
        this.subset(a.a, b.a, false, t);
        c.mark(end);
        if (op === '!=') c.op('CP_EQ8', t, 0, t);
      } else if (op[0] === '<') this.subset(a.a, b.a, op === '<', t);
      else this.subset(b.a, a.a, op === '>', t);
      return t;
    }
    if (!eq) return no();
    if ((a.t.k === 'list' || a.t.k === 'tup') && (b.t.k === 'list' || b.t.k === 'tup')) {
      if (a.t.k !== b.t.k || !join(a.t, b.t)) {
        const none = (t: T) => t.k === 'list' && !t.e;
        if (a.t.k !== b.t.k || !(none(a.t) || none(b.t))) return op === '==' ? 0 : 1;
      }
      const t = this.tmp('b');
      if (deep(a.t) || deep(b.t)) {
        // 안쪽 목록은 번호가 달라도 내용이 같으면 같음
        const no = c.label();
        const [n, m] = [this.tmp('w'), this.tmp('w')];
        c.op('MOVE8_8', 0, t);
        c.op('ARRAY.SIZE', a.a, n);
        c.op('ARRAY.SIZE', b.a, m);
        c.op('JR_NEQ32', n, m, { lab: no });
        const sameAt = (x: Val, y: Val) => {
          const r = this.cmpVals(x, '==', y, p);
          if (r === 0) c.op('JR', { lab: no });
          else if (r !== 1) c.op('JR_FALSE', r, { lab: no });
        };
        if (a.t.k === 'tup') a.t.ts.forEach((_, i) => sameAt(this.part(a, i), this.part(b, i)));
        else {
          const i = this.tmp('w');
          const [top, end] = [c.label(), c.label()];
          c.op('MOVE32_32', 0, i);
          c.mark(top);
          c.op('JR_GTEQ32', i, n, { lab: end });
          if (a.t.e && b.t.k === 'list' && b.t.e) sameAt(this.read(a, i), this.read(b, i));
          c.op('ADD32', i, 1, i);
          c.op('JR', { lab: top });
          c.mark(end);
        }
        c.op('MOVE8_8', 1, t);
        c.mark(no);
        if (op === '!=') c.op('CP_EQ8', t, 0, t);
        return t;
      }
      c.op('CALL', this.sameList(), a.a, b.a, t);
      if (op === '!=') c.op('CP_EQ8', t, 0, t);
      return t;
    }
    if (a.t.k === 'str' && b.t.k === 'str') {
      const t = this.tmp('b');
      c.op('STRINGS.COMPARE', a.a, b.a, t);
      if (op === '!=') c.op('CP_EQ8', t, 0, t);
      return t;
    }
    const colorish = (t: T) => t.k === 'color' || t.k === 'none';
    if (colorish(a.t) && colorish(b.t)) {
      if (typeof a.a === 'number' && typeof b.a === 'number') return (a.a === b.a) === (op === '==') ? 1 : 0;
      const t = this.tmp('b');
      c.op(`CP_${name}32`, a.a, b.a, t);
      return t;
    }
    if (a.t.k === 'none' || b.t.k === 'none') return op === '==' ? 0 : 1;
    if (a.t.k === 'obj' && b.t.k === 'obj') return (a.t.o.id === b.t.o.id) === (op === '==') ? 1 : 0;
    if (a.t.k === 'enum' && b.t.k === 'enum' && a.t.c === b.t.c) return (a.t.v === b.t.v) === (op === '==') ? 1 : 0;
    return no();
  }
  /** 두 배열이 처음부터 끝까지 같은지 */
  private sameList(): number {
    return this.helper('samelist', [{ dir: 'in', ty: 'h' }, { dir: 'in', ty: 'h' }, { dir: 'out', ty: 'b' }], (F, [a, b, out]) => {
      const c = this.c;
      const [i, n, m] = [F.alloc('w'), F.alloc('w'), F.alloc('w')];
      const [x, y] = [F.alloc('f'), F.alloc('f')];
      const [top, no, yes, end] = [1, 2, 3, 4].map(() => c.label());
      c.op('ARRAY.SIZE', a, n);
      c.op('ARRAY.SIZE', b, m);
      c.op('JR_NEQ32', n, m, { lab: no });
      c.op('MOVE32_32', 0, i);
      c.mark(top);
      c.op('JR_GTEQ32', i, n, { lab: yes });
      c.op('ARRAY_READ', a, i, x);
      c.op('ARRAY_READ', b, i, y);
      c.op('JR_NEQF', x, y, { lab: no });
      c.op('ADD32', i, 1, i);
      c.op('JR', { lab: top });
      c.mark(yes);
      c.op('MOVE8_8', 1, out);
      c.op('JR', { lab: end });
      c.mark(no);
      c.op('MOVE8_8', 0, out);
      c.mark(end);
    });
  }
  private isIn(l: Expr, r: Expr, yes: boolean, p: Pos): Arg {
    const c = this.c;
    const set = this.infer(r)?.k === 'set';
    const rt = set ? asList(this.infer(r)) : this.infer(r);
    const out = this.tmp('b');
    if (rt?.k === 'buttons') {
      const bt = this.infer(l);
      if (bt?.k !== 'enum' || bt.c !== 'Button') this.fail(l, L("'in' 왼쪽에는 Button.CENTER 같은 버튼을 적어 주세요", "Put a button such as Button.CENTER on the left of 'in'"));
      const ir = this.apiOf(r) === 'InfraredSensor.buttons';
      if (r.t === 'call' && ir !== bt.v >= 10) this.fail(l, ir ? L('리모컨 버튼은 Button.LEFT_UP · LEFT_DOWN · RIGHT_UP · RIGHT_DOWN · BEACON 이에요', 'Remote buttons are Button.LEFT_UP, LEFT_DOWN, RIGHT_UP, RIGHT_DOWN and BEACON') : L('브릭 버튼은 Button.UP · DOWN · LEFT · RIGHT · CENTER 예요', 'Brick buttons are Button.UP, DOWN, LEFT, RIGHT and CENTER'));
      if (r.t === 'call' && !ir) c.op('UI_BUTTON.PRESSED', bt.v, out);
      else {
        const t = this.tmp('w');
        c.op('AND32', this.value(r).a, 1 << bt.v, t);
        c.op('CP_NEQ32', t, 0, out);
      }
      if (!yes) c.op('CP_EQ8', out, 0, out);
      return out;
    }
    if (rt?.k === 'dict' || set || (rt?.k === 'list' && (rt.e?.k === 'str' || (rt.e?.k === 'tup' && !deep(rt.e))) && r.t !== 'list')) {
      const x = this.value(l);
      const d = this.value(r);
      const et = rt?.k === 'dict' ? rt.key : rt?.k === 'list' ? rt.e : null;
      if (et && !joinE(et, x.t)) this.fail(l, L(`안에 ${tname(et)} 이(가) 들어 있어서 ${tname(x.t)} 은(는) 찾을 수 없어요`, `It holds ${tname(et)}, so ${tname(x.t)} cannot be found in it`));
      const k = this.keyCell(x, l);
      if (rt?.k === 'dict' || set) c.op(yes ? 'CP_GTEQ32' : 'CP_LT32', this.find(d.a, k, set ? 1 : 2), 0, out);
      else {
        c.op('MOVE8_8', yes ? 0 : 1, out);
        const i = this.tmp('w');
        const n = this.tmp('w');
        const f = this.tmp('f');
        const [top, next, stop] = [1, 2, 3].map(() => c.label());
        c.op('MOVE32_32', 0, i);
        c.op('ARRAY.SIZE', d.a, n);
        c.mark(top);
        c.op('JR_GTEQ32', i, n, { lab: stop });
        c.op('ARRAY_READ', d.a, i, f);
        c.op('JR_NEQF', f, k, { lab: next });
        c.op('MOVE8_8', yes ? 1 : 0, out);
        c.op('JR', { lab: stop });
        c.mark(next);
        c.op('ADD32', i, 1, i);
        c.op('JR', { lab: top });
        c.mark(stop);
      }
      return out;
    }
    if (rt?.k === 'str') {
      const x = this.value(l);
      if (x.t.k !== 'str') this.fail(l, L(`글자 안에서는 글자만 찾을 수 있어요 (${tname(x.t)})`, `Only text can be found inside text (got ${tname(x.t)})`));
      const sub = this.guard(x.a, [r]);
      c.op(yes ? 'CP_GTEQ32' : 'CP_LT32', this.findText(this.value(r).a, sub), 0, out);
      return out;
    }
    const hit = c.label();
    const end = c.label();
    const a = this.value(l);
    a.a = this.guard(a.a, [r]);
    if (r.t === 'list') {
      for (const x of r.items) {
        const b = this.cmpVals(a, '==', this.value(x), p);
        if (b === 1) c.op('JR', { lab: hit });
        else if (b !== 0) c.op('JR_TRUE', b, { lab: hit });
      }
    } else {
      let v = this.value(r);
      if (v.t.k === 'tup') v = this.listValue(r, v);
      if (v.t.k !== 'list') this.fail(r, L(`'in' 오른쪽에는 목록이 와야 해요 (${tname(v.t)})`, `The right side of 'in' must be a list (got ${tname(v.t)})`));
      this.each(v, (x) => c.op('JR_TRUE', this.cmpVals(a, '==', x, p), { lab: hit }));
    }
    c.op('MOVE8_8', yes ? 0 : 1, out);
    c.op('JR', { lab: end });
    c.mark(hit);
    c.op('MOVE8_8', yes ? 1 : 0, out);
    c.mark(end);
    return out;
  }

  private bin(op: string, l: Val, r: Val, p: Pos): Val {
    const c = this.c;
    if (op === '+' && l.t.k === 'str' && r.t.k === 'str') return { a: this.concat(l.a, r.a, p), t: STRT };
    if (l.t.k === 'set' && r.t.k === 'set' && ['|', '&', '-', '^'].includes(op)) return this.setOp(op, l, r, p);
    if (!isNum(l.t) || !isNum(r.t)) {
      if (op === '+' && (l.t.k === 'str' || r.t.k === 'str')) this.fail(p, L("글자와 숫자는 + 로 이을 수 없어요 — str( ) 로 바꾸거나 f'…{값}' 을 쓰세요", "Cannot add text and a number — use str( ) or f'…{value}'"));
      if (op === '%' && l.t.k === 'str') this.fail(p, L("글자 끼워 넣기는 f'…{값}' 을 써 주세요", "Use f'…{value}' to put values into text"));
      if (op === '+' && ((l.t.k === 'list' && r.t.k === 'list') || (l.t.k === 'tup' && r.t.k === 'tup'))) {
        const t = l.t.k === 'tup' && r.t.k === 'tup' ? ({ k: 'tup', ts: [...l.t.ts, ...r.t.ts] } as T) : join(l.t, r.t);
        if (!t) this.fail(p, L('담긴 값의 종류가 다른 목록은 더할 수 없어요', 'Cannot add lists that hold different kinds of values'));
        const out = this.site(p, 'a');
        c.op('ARRAY.COPY', l.a, out);
        this.raw(r.a, (x) => this.push(out, x));
        return { a: out, t: t! };
      }
      if (op === '+' && l.t.k === 'list') this.fail(p, L("목록에는 목록만 더할 수 있어요 — 값 하나는 append( ) 나 + [값]", "Only a list can be added to a list — use append( ) or + [value] for one item"));
      this.fail(p, L(`${tname(l.t)} 와(과) ${tname(r.t)} 은(는) '${op}' 로 계산할 수 없어요`, `Cannot use '${op}' with ${tname(l.t)} and ${tname(r.t)}`));
    }
    const x = l.a;
    const y = r.a;
    const ints = l.t.k !== 'float' && r.t.k !== 'float';
    const kx = typeof x === 'number' ? x : undefined;
    const ky = typeof y === 'number' ? y : undefined;
    if (ky === 0 && (op === '/' || op === '//' || op === '%')) this.fail(p, L('0 으로 나눌 수 없어요', 'Cannot divide by zero'));
    if (kx !== undefined && ky !== undefined) {
      const fl = Math.floor(kx / ky);
      const v: Record<string, () => number> = {
        '+': () => kx + ky,
        '-': () => kx - ky,
        '*': () => kx * ky,
        '/': () => kx / ky,
        '//': () => fl,
        '%': () => kx - fl * ky,
        '**': () => kx ** ky,
        '&': () => kx & ky,
        '|': () => kx | ky,
        '^': () => kx ^ ky,
        '<<': () => kx * 2 ** ky,
        '>>': () => Math.floor(kx / 2 ** ky),
      };
      const n = v[op]();
      const t = op === '/' || !ints || !Number.isInteger(n) ? FLOAT : INT;
      if (t === INT && Math.abs(n) > 2147483647) this.fail(p, L('계산 결과가 너무 커요(21억까지)', 'The result is too large (limit 2147483647)'));
      return { a: n, t };
    }
    if ('&|^'.includes(op) || op === '<<' || op === '>>') {
      if (!ints) this.fail(p, L(`'${op}' 은(는) 정수에만 쓸 수 있어요`, `'${op}' only works on whole numbers`));
      const a = this.as(x, 'w');
      const b = this.as(y, 'w');
      const t = this.tmp('w');
      if (op === '<<' || op === '>>') {
        if (typeof b !== 'number' || b < 0 || b > 30) this.fail(p, L(`'${op}' 오른쪽에는 0 ~ 30 숫자를 바로 적어 주세요`, `Write a number from 0 to 30 on the right of '${op}'`));
        if (op === '>>') return { a: this.floorDiv(a, 2 ** (b as number)).q, t: INT };
        c.op('MUL32', a, 2 ** (b as number), t);
      } else c.op({ '&': 'AND32', '|': 'OR32', '^': 'XOR32' }[op]!, a, b, t);
      return { a: t, t: INT };
    }
    if (op === '/') {
      return { a: this.f('DIVF', this.as(x, 'f'), this.as(y, 'f')), t: FLOAT };
    }
    if (op === '**') {
      const t = this.tmp('f');
      c.op('MATH.POW', this.as(x, 'f'), this.as(y, 'f'), t);
      if (ints && !(ky !== undefined && ky < 0)) return { a: this.round(t, 'w'), t: INT };
      return { a: t, t: FLOAT };
    }
    if (ints) {
      const a = this.as(x, 'w');
      const b = this.as(y, 'w');
      if (op === '//' || op === '%') {
        const d = this.floorDiv(a, b);
        return { a: op === '//' ? d.q : d.r, t: INT };
      }
      const t = this.tmp('w');
      c.op({ '+': 'ADD32', '-': 'SUB32', '*': 'MUL32' }[op]!, a, b, t);
      return { a: t, t: INT };
    }
    const a = this.as(x, 'f');
    const b = this.as(y, 'f');
    const t = this.tmp('f');
    if (op === '//' || op === '%') {
      c.op('DIVF', a, b, t);
      c.op('MATH.FLOOR', t, t);
      if (op === '//') return { a: t, t: FLOAT };
      c.op('MULF', t, b, t);
      c.op('SUBF', a, t, t);
      return { a: t, t: FLOAT };
    }
    c.op({ '+': 'ADDF', '-': 'SUBF', '*': 'MULF' }[op]!, a, b, t);
    return { a: t, t: FLOAT };
  }
  /** 파이썬 나눗셈 — 몫은 아래쪽, 나머지는 나누는 수와 같은 부호 */
  private floorDiv(a: Arg, b: Arg): { q: Var; r: Var } {
    const c = this.c;
    const q = this.tmp('w');
    const r = this.tmp('w');
    c.op('DIV32', a, b, q);
    c.op('MUL32', q, b, r);
    c.op('SUB32', a, r, r);
    const ok = c.label();
    c.op('JR_EQ32', r, 0, { lab: ok });
    const s = this.tmp('w');
    c.op('XOR32', r, b, s);
    c.op('JR_GTEQ32', s, 0, { lab: ok });
    c.op('SUB32', q, 1, q);
    c.op('ADD32', r, b, r);
    c.mark(ok);
    return { q, r };
  }

  private attr(e: ExprOf<'attr'>): Val {
    const t = this.infer(e);
    const o = this.value(e.o);
    if (o.t.k === 'media') return { a: this.media(MEDIA[o.t.n], e.n, e), t: STRT };
    if (!t) {
      const ot = o.t;
      if (ot.k === 'dict' && e.n === 'add') this.fail(e, L('{ } 는 빈 사전이에요 — 빈 집합은 set( ) 로 만들어 주세요', '{ } is an empty dictionary — make an empty set with set( )'));
      if (ot.k === 'super') this.fail(e, L(`위 class 에 '${e.n}' 메서드가 없어요`, `The parent class has no method '${e.n}'`));
      if (ot.k === 'class' && [...this.line(ot.c)].some((x) => x.methods.has(e.n))) this.fail(e, L(`메서드는 객체에서 불러요 — x = ${ot.n}( ) 로 만든 뒤 x.${e.n}( )`, `Call methods on an object — make one with x = ${ot.n}( ), then x.${e.n}( )`));
      const list =
        ot.k === 'class' ? [...this.line(ot.c)].flatMap((x) => [...x.scope.vars.keys()])
        : ot.k === 'obj' && ot.o.inst ? [...ot.o.inst.fields.keys(), ...[...this.line(ot.o.inst.cls)].flatMap((x) => [...x.scope.vars.keys(), ...x.methods.keys()])].filter((k) => !k.startsWith('__'))
        : ot.k === 'tup' ? TUP : ot.k === 'dict' || ot.k === 'set' || ot.k === 'list' || ot.k === 'str' ? Object.keys(API).filter((k) => k.startsWith(ot.k + '.')).map((k) => k.slice(ot.k.length + 1)) :
        ot.k === 'enumcls' ? Object.keys(ENUMS[ot.n])
        : ot.k === 'mod' ? Object.keys(MODULES[ot.n])
        : ot.k === 'obj' && ot.o.c === 'EV3Brick' ? Object.keys(BRICK_PARTS)
        : ot.k === 'obj' ? Object.keys(API).filter((k) => k.startsWith(ot.o.c + '.')).map((k) => k.slice(ot.o.c.length + 1))
        : [];
      const h = near(e.n, list);
      const who = ot.k === 'obj' ? ot.o.c : tname(ot);
      this.fail(e, L(`${who} 에는 '${e.n}' 이(가) 없거나 아직 지원하지 않아요`, `${who} has no '${e.n}', or it is not supported yet`) + (h ? L(` — 혹시 '${h}' 인가요?`, ` — did you mean '${h}'?`) : list.length ? L(` — 쓸 수 있는 것: ${list.join(', ')}`, ` — available: ${list.join(', ')}`) : ''));
    }
    if (o.t.k === 'class' || (o.t.k === 'obj' && o.t.o.inst)) {
      const i = this.infoOf(e);
      return { a: i && this.store(t) ? this.varOf(i) : 0, t };
    }
    if (t.k === 'color') return { a: ENUMS.Color[e.n], t };
    if (t.k === 'float') return { a: e.n === 'pi' ? Math.PI : Math.E, t };
    if (t.k === 'int') return { a: e.n === 'width' ? 178 : 128, t };
    return { a: 0, t };
  }

  // ── 부르기 ─────────────────────────────
  private call(e: ExprOf<'call'>): Val {
    if (this.isSuper(e)) return { a: 0, t: this.callType(e)! };
    if (e.f.t === 'name' && e.f.n === 'super' && !this.look('super')) this.fail(e, L('super( ) 는 메서드 안에서 괄호를 비워 써요', 'Use super( ) inside a method, with empty parentheses'));
    if (e.f.t === 'attr' && e.f.n === '__init__' && this.isSuper(e.f.o) && !this.infer(e.f) && !e.args.length && !e.kw.length) return { a: 0, t: NONE };
    // 목록 · 글자의 명령은 callApi 가 점 앞을 셈함 — 여기서 또 셈하면 앞의 함수를 두 번 부름
    const on = e.f.t === 'attr' ? this.infer(e.f.o) : undefined;
    const ft = on && (on.k === 'str' || isArr(on)) ? this.infer(e.f) : undefined;
    const f: Val = ft?.k === 'api' ? { a: 0, t: ft } : this.value(e.f);
    if (f.t.k === 'class') return this.create(f.t.c, e);
    if (f.t.k === 'fn') return this.callFn(this.at(f.t.f, e), e);
    if (f.t.k === 'cls' && f.t.n === 'Font') return { a: 0, t: { k: 'enum', c: 'Font', v: this.font(e, true) } };
    if (f.t.k === 'cls') {
      const o = this.make(f.t.n, e, true)!;
      if (f.t.n === 'Thread' || f.t.n === 'StopWatch') this.noNew(e);
      this.construct(o, e);
      return { a: 0, t: { k: 'obj', o } };
    }
    if (f.t.k !== 'api') return this.fail(e.f, L(`${tname(f.t)} 뒤에는 괄호 ( ) 를 붙일 수 없어요`, `${tname(f.t)} cannot be called with ( )`));
    const key = f.t.n;
    // 목록 안의 목록을 바꾸는 명령 — 꺼내서 바꾸고 다시 넣음
    const on2 = e.f.t === 'attr' && CHANGES.has(e.f.n) ? (key === 'random.shuffle' ? e.args[0] : e.f.o) : undefined;
    if (on2?.t === 'idx' && isArr(this.infer(on2))) {
      const was = this.held;
      const v = this.value(on2);
      this.held = { e: on2, v };
      const a = this.callApi(key, e);
      this.held = was;
      this.flush(v.a);
      return { a: a ?? 0, t: this.callType(e) ?? NONE };
    }
    const a = this.callApi(key, e);
    return { a: a ?? 0, t: this.callType(e) ?? NONE };
  }
  private held: { e: Expr; v: Val } | undefined;
  private noNew(e: Pos): void {
    if (this.fn?.rec) this.fail(e, L(`자기를 다시 부르는 함수(${this.fn.def.n}) 안에서는 객체를 만들 수 없어요 — 함수 밖에서 만들어 주세요`, `Objects cannot be created inside a recursive function (${this.fn.def.n}) — create them outside`));
  }
  /** 객체 만들기 — class 변수를 물려받은 칸을 처음 값으로 두고 __init__ */
  private create(cls: Cls, e: ExprOf<'call'>): Val {
    this.noNew(e);
    const o = this.instance(cls, e);
    if (!o) return this.fail(e, L(`'${cls.def.n}' 을(를) 만들 수 없어요`, `Cannot create '${cls.def.n}'`));
    for (const [n, i] of o.inst!.fields) {
      const cv = this.classVar(cls, n);
      if (cv?.t && i.t && this.store(i.t)) this.move(this.conv({ a: this.varOf(cv), t: cv.t }, i.t, e), this.varOf(i));
    }
    const init = this.initOf(o);
    if (init) this.callFn(init, e);
    else if (e.args.length || e.kw.length) this.fail(e, L(`'${cls.def.n}' 에는 __init__ 이 없어서 값을 넣을 수 없어요`, `'${cls.def.n}' has no __init__, so it takes no values`));
    return { a: 0, t: { k: 'obj', o } };
  }
  private callFn(f: Fn, e: ExprOf<'call'>): Val {
    const n = f.def.n;
    if (f.busy && !(f.deep && f === this.fn)) this.fail(e, L(`함수 '${n}' 이(가) 다른 함수를 거쳐 자기 자신을 다시 불러요 — 자기 안에서 바로 부르는 재귀만 돼요`, `Function '${n}' calls itself through another function — only direct recursion works`));
    if (f.busy && !f.ret && this.hasReturn(f)) this.fail(e, L(`함수 '${n}' 에 멈추는 조건이 없어요 — 자기를 부르지 않고 값을 돌려주는 return 이 있어야 해요 (예: if n == 0: return 0)`, `Function '${n}' never stops — it needs a return that does not call itself (for example, if n == 0: return 0)`));
    const mark = this.used.length;
    const c2 = this.c;
    const slots: (Expr | undefined)[] = f.ps.map(() => undefined);
    if (e.args.length > f.ps.length) this.fail(e.args[f.ps.length], L(`'${n}' 함수에 넣은 값이 너무 많아요 (${f.ps.length}개까지)`, `Too many values for '${n}' (it takes ${f.ps.length})`));
    e.args.forEach((a, i) => (slots[i] = a));
    for (const k of e.kw) {
      const i = f.ps.findIndex((p) => p.n === k.n);
      if (i < 0 || slots[i]) this.fail(k.e, L(`'${n}' 함수에 '${k.n}' 을(를) 넣을 수 없어요`, `Cannot pass '${k.n}' to '${n}'`));
      slots[i] = k.e;
    }
    f.def.ps.forEach((p, i) => {
      slots[i] ??= p.def;
      if (!slots[i]) this.fail(e, L(`'${n}' 함수에 '${p.n}' 값이 빠졌어요`, `'${n}' is missing a value for '${p.n}'`));
    });
    const vals = slots.map((s, i) => {
      const t = f.ps[i].t;
      const d = s === f.def.ps[i].def;
      if (d && f.dv?.[i]) return this.varOf(f.dv[i]!);
      const fn = this.fn;
      if (d) this.fn = f.inst ? f : (f.outer ?? null);
      const v = this.value(s!);
      this.fn = fn;
      if (!t) return null;
      if (!this.store(t)) return null;
      const a = this.conv(v, t, s!);
      return this.guard(a, slots.slice(i + 1) as Expr[]);
    });
    // 안쪽 목록 g[0] 을 넘겨받아 바꾸는 함수면 바뀐 것을 다시 넣음
    const back = vals.filter((a, i): a is Var => isVar(a) && this.origin.has(a) && this.altered.has(f.ps[i].n));
    const ids = back.map((a) => this.origin.get(a)!);
    const r = this.run(f, vals, back.length ? this.used.length : mark);
    back.forEach((a, i) => c2.op('CALL', this.boxIn(), this.as(ids[i], 'w'), a, this.tmp('f')));
    return r;
  }
  /** 기본값은 파이썬처럼 함수를 만드는 때의 값 — 바로 적은 값이 아니면 셈해 둠 */
  private defaults(d: FnDef): void {
    const f = this.fns.find((x) => x.def === d);
    if (!f?.called) return;
    d.ps.forEach((p, i) => {
      const t = f.ps[i].t;
      if (!p.def || fixed(p.def) || !t || !this.store(t) || isArr(t)) return;
      const to = ((f.dv ??= [])[i] ??= { n: p.n, t });
      this.move(this.conv(this.value(p.def), t, p.def), this.varOf(to));
      this.mine?.add(this.varOf(to));
    });
  }
  /** 칸에 값을 넣고 부름(null = 모터처럼 이름만인 것) */
  private run(f: Fn, vals: (Arg | null)[], mark = this.used.length): Val {
    if (f.deep && f.busy && f === this.fn) return this.again(f, f.deep, vals, mark);
    if (f.busy) this.fail(f.def, L(`함수 '${f.def.n}' 이(가) 자기 자신을 다시 불러요`, `Function '${f.def.n}' calls itself`));
    if (!f.id) this.emitFn(f);
    vals.forEach((a, i) => {
      if (a === null) return;
      const p = f.ps[i];
      if (isArr(p.t)) this.c.op('MOVE16_16', a, this.varOf(p));
      else this.move(a, this.varOf(p));
    });
    this.c.op('CALL', f.id!);
    if (!f.ret || !f.retV) return { a: 0, t: f.ret ?? NONE };
    const out = this.tmp(f.retV.ty);
    this.move(f.retV, out);
    return { a: out, t: f.ret };
  }
  /** 자기 자신을 다시 부름 */
  private again(f: Fn, d: Deep, vals: (Arg | null)[], mark: number): Val {
    const c = this.c;
    vals.forEach((a, i) => {
      if (a === null) return;
      const arr = isArr(f.ps[i].t);
      const to = (d.next[i] ??= this.place(arr ? 'h' : this.ty(f.ps[i].t!)));
      if (arr) c.op('MOVE16_16', a, to);
      else this.move(a, to);
    });
    // 넘길 값을 셈하느라 쓴 자리는 이제 필요 없음(목록은 부른 함수가 씀)
    const dead = new Set([...[...this.free.values()].flat(), ...this.used.slice(mark).filter((v) => v.ty !== 'a')]);
    const call = { go: c.label(), back: c.label(), live: [...d.mine].filter((v) => !dead.has(v)) };
    d.calls.push(call);
    c.op('JR', { lab: call.go });
    c.mark(call.back);
    if (!f.ret || !f.retV) return { a: 0, t: f.ret ?? NONE };
    const out = this.tmp(f.retV.ty);
    this.move(f.retV, out);
    return { a: out, t: f.ret };
  }
  /** 재귀 함수의 끝 — 쌓기 · 되돌리기 */
  private unwind(f: Fn, d: Deep): void {
    const c = this.c;
    const st = this.G.alloc('a', undefined, 'stack');
    this.init.op('ARRAY.CREATE32', 0, st);
    const [sp, cap, depth, x] = ['sp', 'cap', 'depth', 'x'].map((n) => this.G.alloc('w', undefined, n));
    let text: { st: Var; sp: Var; cap: Var } | undefined;
    const locals = [...f.vars.values()].flatMap((i) => (i.v ? [i.v] : []));
    const alias = new Set([...f.vars.values()].flatMap((i) => (i.v && i.alias ? [i.v] : [])));
    const all = d.calls.map((k) => ({ ...k, live: [...new Set([...locals, ...k.live])] }));
    const own = (v: Var) => v.ty === 'a' && !alias.has(v);
    // 펌웨어의 배열은 프로그램마다 250개까지
    const most = (g: (v: Var) => boolean) => Math.max(0, ...all.map((k) => k.live.filter(g).length));
    const limit = Math.floor(Math.min(1000, 150 / (most(own) || 0.1), 2e5 / (most((v) => v.ty !== 's') * 4 + most((v) => v.ty === 's') * STR + 4)));
    const over = c.label();
    c.mark(d.exit);
    const outs = all.map(() => c.label());
    all.forEach((_, i) => c.op('JR_EQ32', d.cur, i + 1, { lab: outs[i] }));
    c.op('RETURN');
    const room = (at: Var, size: Var, arr: Var, n: number) => {
      const ok = c.label();
      c.op('ADD32', at, n, x);
      c.op('JR_LTEQ32', x, size, { lab: ok });
      c.op('ADD32', x, n * 7, size);
      c.op('ARRAY.RESIZE', arr, size);
      c.mark(ok);
    };
    all.forEach((k, i) => {
      const words = k.live.filter((v) => v.ty !== 's');
      const strs = k.live.filter((v) => v.ty === 's');
      // 쌓기
      c.mark(k.go);
      c.op('JR_GTEQ32', depth, limit, { lab: over });
      c.op('ADD32', depth, 1, depth);
      room(sp, cap, st, words.length + 1);
      for (const v of [d.cur, ...words]) {
        // 실수도 비트 그대로
        if (v.ty === 'w' || v.ty === 'f') c.op('ARRAY_WRITE', st, sp, { ...v, ty: 'w' });
        else {
          c.op(v.ty === 'b' ? 'MOVE8_32' : 'MOVE16_32', v, x);
          c.op('ARRAY_WRITE', st, sp, x);
        }
        c.op('ADD32', sp, 1, sp);
        if (own(v)) c.op('ARRAY.CREATEF', 0, v);
      }
      if (strs.length) {
        if (!text) {
          text = { st: this.G.alloc('a', undefined, 'texts'), sp: this.G.alloc('w'), cap: this.G.alloc('w') };
          this.init.op('ARRAY.CREATE8', 0, text.st);
        }
        room(text.sp, text.cap, text.st, strs.length * STR);
        for (const v of strs) {
          c.op('CALL', this.textPush(), text.st, text.sp, v);
          c.op('ADD32', text.sp, STR, text.sp);
        }
      }
      f.ps.forEach((p, j) => {
        const from = d.next[j];
        if (!from) return;
        if (isArr(p.t)) c.op('MOVE16_16', from, this.varOf(p));
        else this.move(from, this.varOf(p));
      });
      c.op('MOVE32_32', i + 1, d.cur);
      c.op('JR', { lab: d.top });
      // 되돌리기
      c.mark(outs[i]);
      for (const v of [...strs].reverse()) {
        c.op('SUB32', text!.sp, STR, text!.sp);
        c.op('CALL', this.textPop(), text!.st, text!.sp, v);
      }
      for (const v of [d.cur, ...words].reverse()) {
        if (own(v)) c.op('ARRAY.DELETE', v);
        c.op('SUB32', sp, 1, sp);
        if (v.ty === 'w' || v.ty === 'f') c.op('ARRAY_READ', st, sp, { ...v, ty: 'w' });
        else {
          c.op('ARRAY_READ', st, sp, x);
          c.op(v.ty === 'b' ? 'MOVE32_8' : 'MOVE32_16', x, v);
        }
      }
      c.op('SUB32', depth, 1, depth);
      c.op('JR', { lab: k.back });
    });
    c.mark(over);
    for (const ly of this.motorLayers) c.op('OUTPUT_STOP', ly, 15, 0);
    this.printLine({ str: 'RecursionError' });
    const t = this.G.alloc('w');
    c.op('TIMER_WAIT', 5000, t);
    c.op('TIMER_READY', t);
    c.op('PROGRAM_STOP', -1);
  }
  private textPush(): number {
    return this.helper('textpush', [{ dir: 'in', ty: 'h' }, { dir: 'in', ty: 'w' }, { dir: 'in', ty: 's', size: STR }], (F, [a, at, s]) => this.letters(F, at, (kb, x) => {
      this.c.op('READ8', s, kb, x);
      this.c.op('ARRAY_WRITE', a, at, x);
    }));
  }
  private textPop(): number {
    return this.helper('textpop', [{ dir: 'in', ty: 'h' }, { dir: 'in', ty: 'w' }, { dir: 'out', ty: 's', size: STR }], (F, [a, at, s]) => this.letters(F, at, (kb, x) => {
      this.c.op('ARRAY_READ', a, at, x);
      this.c.op('WRITE8', x, kb, s);
    }));
  }
  /** 글자 하나씩 끝(0)까지 */
  private letters(F: Frame, at: Var, f: (kb: Var, x: Var) => void): void {
    const c = this.c;
    const k = F.alloc('w');
    const [kb, x] = [F.alloc('b'), F.alloc('b')];
    const top = c.label();
    c.op('MOVE32_32', 0, k);
    c.mark(top);
    c.op('MOVE32_8', k, kb);
    f(kb, x);
    c.op('ADD32', k, 1, k);
    c.op('ADD32', at, 1, at);
    c.op('JR_NEQ8', x, 0, { lab: top });
  }
  private emitFn(f: Fn): void {
    const code = new Code();
    const obj: ObjDef = { kind: 'sub', code, locals: 0, params: [] };
    this.objs.push(obj);
    f.id = this.objs.length;
    const keep = { c: this.c, fn: this.fn, loops: this.loops, free: this.free, used: this.used, mine: this.mine };
    Object.assign(this, { c: code, fn: f, loops: [], free: new Map(), used: [], mine: undefined });
    f.busy = true;
    for (const p of f.ps) if (isArr(p.t)) p.alias = true;
    if (f.ret && this.store(f.ret)) f.retV = this.slot(this.ty(f.ret), f.def.n + '()');
    f.deep = f.rec ? { top: code.label(), exit: code.label(), cur: this.G.alloc('w', undefined, 'cur'), mine: (this.mine = new Set()), next: [], calls: [] } : undefined;
    if (f.deep) code.mark(f.deep.top);
    this.body(f.def.body);
    this.mine = undefined;
    if (f.deep) this.unwind(f, f.deep);
    code.op('RETURN');
    code.op('OBJECT_END');
    f.busy = false;
    Object.assign(this, keep);
  }
  /** 함수 밖에서도 보이는 객체인가 — 전역 변수나, 그런 객체의 칸에 담긴 것 */
  private shared(o: ObjInfo, seen = new Set<string>(), around = this.outs[this.outs.length - 1]?.fns): boolean {
    if (!o.home || around?.has(o.home)) return true;
    if (seen.has(o.id)) return false;
    seen.add(o.id);
    const holds = (is: Iterable<Info>) => [...is].some((i) => i.t?.k === 'obj' && i.t.o.id === o.id);
    return holds(this.globals.values()) || [...this.insts.values()].some((x) => holds(x.inst!.fields.values()) && this.shared(x, seen, around));
  }
  /** 상태를 담는 이름 — 함수 안에서만 쓰는 객체는 동시에 도는 일마다 따로 */
  private own(o: ObjInfo): string {
    // 바깥 함수의 것이면 그 함수가 도는 일의 것
    for (let i = this.outs.length - 1; i >= 0; i--) if (!this.shared(o, undefined, this.outs[i].fns)) return `${o.id}~${this.outs[i].ctx}`;
    return o.id;
  }
  /** 지금 만드는 일들(안쪽이 뒤) — fns 는 그 일의 함수를 감싼 바깥 함수들 */
  private outs: { ctx: number; fns: Set<Fn> }[] = [];
  /** Thread 를 쓰는 글인가 */
  private multi = false;
  private threads = new Map<string, ThreadInfo>();
  /**
   * 동시에 도는 일. 변수 자리가 정해져 있으므로, 그 일이 부르는 함수는 모두 따로 한 벌 더 만들어
   * 본문이나 다른 일과 값이 섞이지 않게 한다(global 변수 · 목록은 함께 씀).
   */
  private thread(o: ObjInfo, b: Record<string, Expr | undefined>, e: ExprOf<'call'>): void {
    const f = o.fn!;
    const n = f.def.n;
    this.value(b.target!);
    if (b.daemon && b.daemon.t !== 'bool') this.fail(b.daemon, L('daemon 에는 True 나 False 를 바로 적어 주세요', 'Write True or False for daemon'));
    if (b.args && b.args.t !== 'list') this.fail(b.args, L('args 에는 (1, 2) 처럼 묶어 넣어 주세요 — 하나면 (1,)', 'Give args as a tuple like (1, 2), or (1,) for one value'));
    const given = b.args?.t === 'list' ? b.args.items : [];
    if (given.length > f.ps.length) this.fail(b.args!, L(`'${n}' 함수에 넣은 값이 너무 많아요 (${f.ps.length}개까지)`, `Too many values for '${n}' (it takes ${f.ps.length})`));
    let th = this.threads.get(o.id);
    if (!th) {
      const code = new Code();
      this.objs.push({ kind: 'thread', code, locals: 0 });
      th = { id: this.objs.length, on: this.slot('b'), args: [], daemon: b.daemon?.t === 'bool' && b.daemon.v };
      this.threads.set(o.id, th);
      // 안쪽 함수를 맡기면 바깥 함수의 변수는 함께 씀
      const fns = new Set(this.around(f.outer));
      const was = this.fns.map((x) => ({ x, id: x.id, retV: x.retV, busy: x.busy, deep: x.deep, vs: fns.has(x) ? [] : [...x.vars.values()].map((v) => [v, v.v] as const) }));
      this.outs.push({ ctx: this.objs.length, fns });
      const mine = [...this.insts.values()].filter((x) => !this.shared(x)).flatMap((x) => [...x.inst!.fields.values()].map((v) => [v, v.v] as const));
      for (const [v] of mine) v.v = undefined;
      const keep = { c: this.c, fn: this.fn, loops: this.loops, free: this.free, used: this.used, ctx: this.ctx, mine: this.mine };
      for (const w of was) {
        Object.assign(w.x, { id: undefined, retV: undefined, busy: false });
        for (const [v] of w.vs) v.v = undefined;
      }
      Object.assign(this, { c: code, fn: null, loops: [], free: new Map(), used: [], ctx: this.objs.length });
      this.emitFn(f);
      code.op('CALL', f.id!);
      code.op('MOVE8_8', 0, th.on);
      code.op('OBJECT_END');
      for (const p of f.ps) if (p.t && this.store(p.t)) th.args.push({ from: this.slot(isArr(p.t) ? 'h' : this.ty(p.t)), to: this.varOf(p) });
      for (const w of was) {
        Object.assign(w.x, { id: w.id, retV: w.retV, busy: w.busy, deep: w.deep });
        for (const [v, at] of w.vs) v.v = at;
      }
      for (const [v, at] of mine) v.v = at;
      Object.assign(this, keep);
      this.outs.pop();
    }
    let k = 0;
    f.ps.forEach((p, i) => {
      const x = given[i] ?? f.def.ps[i].def;
      if (!x) this.fail(e, L(`'${n}' 함수에 '${p.n}' 값이 빠졌어요 — args=( ) 에 넣어 주세요`, `'${n}' is missing a value for '${p.n}' — put it in args=( )`));
      const dv = given[i] ? undefined : f.dv?.[i];
      const v = dv ? { a: this.varOf(dv), t: dv.t! } : this.value(x);
      if (!p.t || !this.store(p.t)) return;
      const to = th.args[k++].from;
      const a = this.conv(v, p.t, x);
      if (isArr(p.t)) this.c.op('MOVE16_16', a, to);
      else this.move(a, to);
    });
  }
  /** 여러 곳에서 부르는 작은 일 — 한 번만 만들어 둠 */
  private helpers = new Map<string, number>();
  private helper(name: string, params: NonNullable<ObjDef['params']>, make: (F: Frame, ps: Var[]) => void): number {
    let id = this.helpers.get(name);
    if (id) return id;
    const code = new Code();
    const obj: ObjDef = { kind: 'sub', code, locals: 0, params };
    this.objs.push(obj);
    id = this.objs.length;
    this.helpers.set(name, id);
    const { c, mine } = this;
    this.mine = undefined;
    this.c = code;
    const F = new Frame(false);
    make(F, params.map((p) => F.alloc(p.ty, p.size)));
    code.op('RETURN');
    code.op('OBJECT_END');
    obj.locals = F.size;
    this.c = c;
    this.mine = mine;
    return id;
  }

  // ── 모터 · 센서 · 화면 · 소리 ─────────────────────────────
  private construct(o: ObjInfo, e: ExprOf<'call'>): void {
    const c = this.c;
    if (o.c === 'DataLog') return this.logOpen(o, e);
    const b = this.bind(o.c, e, true)!;
    if (o.c.endsWith('Mailbox')) {
      this.mailbox(o, e);
    } else if (o.c === 'Motor') {
      this.usesMotor = true;
      // 큰 · 중간 모터마다 최고 속도가 달라 꽂힌 것을 보고 정함
      const type = this.tmp('b');
      const mode = this.tmp('b');
      const k = this.state('k' + this.pk(o), 'f');
      const big = c.label();
      c.op('MOVEF_F', 100 / DPS_LARGE, k);
      c.op('INPUT_DEVICE.GET_TYPEMODE', this.ly(o), 16 + o.port!, type, mode);
      c.op('JR_NEQ8', type, 8, { lab: big });
      c.op('MOVEF_F', 100 / DPS_MEDIUM, k);
      c.mark(big);
      this.resetAngle(o, 0);
    } else if (o.c === 'DriveBase') {
      // DriveBase(Motor(Port.B), Motor(Port.C), …) 처럼 바로 적은 모터도 준비(속도 계수 · 각도)
      for (const m of [b.left_motor, b.right_motor]) if (m?.t === 'call') this.call(m);
      const d = this.num(b.wheel_diameter!, 'f');
      const dd = this.guard(d, [b.axle_track!]);
      const a = this.num(b.axle_track!, 'f');
      if (d === 0) this.fail(b.wheel_diameter!, L('바퀴 지름은 0 보다 커야 해요', 'The wheel diameter must be above 0'));
      const dpm = this.state(o.id + 'dpm', 'f');
      c.op('DIVF', 360 / Math.PI, dd, dpm);
      c.op('DIVF', a, dd, this.state(o.id + 'ax', 'f'));
      c.op('MOVEF_F', 40, this.state(o.id + 'sp', 'f'));
      c.op('MOVEF_F', 30, this.state(o.id + 'tp', 'f'));
      this.driveReset(o);
    } else if (o.c === 'Thread') {
      this.thread(o, b, e);
    } else if (o.c === 'StopWatch') {
      c.op('TIMER_READ', this.state(this.own(o) + 't0', 'w'));
      c.op('MOVE32_32', 0, this.state(this.own(o) + 'acc', 'w'));
      c.op('MOVE8_8', 1, this.state(this.own(o) + 'on', 'b'));
    } else if (o.port !== undefined) {
      const kinds: Record<string, SensorKind> = { TouchSensor: 'touch', ColorSensor: 'color', UltrasonicSensor: 'ultra', InfraredSensor: 'ir', GyroSensor: 'gyro', Pixy2: 'pixy', OpenMV: 'openmv' };
      const i = o.port - 10;
      const k = kinds[o.c];
      // 이 브릭(층 0)은 실행 화면 · 가상 브릭이 보는 목록에, 이어 붙인 브릭은 따로 겹침만 봄
      const was = o.layer ? this.chained.get(o.layer * 10 + i) ?? 'none' : this.sensors[i];
      const where = o.layer ? L(` (브릭 ${o.layer + 1})`, ` (brick ${o.layer + 1})`) : '';
      if (was !== 'none' && was !== k) this.fail(e, L(`Port.S${i + 1}${where} 에 센서를 두 가지 꽂았어요`, `Two different sensors are on Port.S${i + 1}${where}`));
      if (o.layer) this.chained.set(o.layer * 10 + i, k);
      else this.sensors[i] = k;
      if (o.c === 'GyroSensor') this.gyroReset(o, 0);
    }
  }
  /** 브릭 층(데이지체인) */
  private ly(o: ObjInfo): number {
    return o.layer ?? 0;
  }
  /** 브릭마다 따로인 자리 이름 */
  private pk(o: ObjInfo): string {
    return o.layer ? `${o.layer}_${o.port}` : String(o.port);
  }
  private si(o: ObjInfo, mode: number): Var {
    const f = this.tmp('f');
    this.c.op('INPUT_DEVICE.READY_SI', this.ly(o), o.port! - 10, 0, mode, f);
    return f;
  }
  /** Pixy2(레고판) — I2C 주소 1 에 명령 바이트를 쓰고 n 바이트를 읽음(펌웨어 INPUT_DEVICE SETUP). 0 ~ 255, signed 자리는 −128 ~ 127 */
  private pixy(o: ObjInfo, out: Arg[], n: number, signed: number[] = []): Var[] {
    const c = this.c;
    const k = 'px' + this.pk(o);
    const arr = (s: string, size: number): Var => {
      let a = this.keep.get(k + s);
      if (!a) {
        this.keep.set(k + s, (a = this.G.alloc('a', undefined, k + s)));
        this.init.op('ARRAY.CREATE8', size, a);
      }
      return a;
    };
    const w = arr('w', 6);
    const r = arr('r', 6);
    c.op('ARRAY_WRITE', w, 0, 1);
    out.forEach((x, i) => c.op('ARRAY_WRITE', w, i + 1, x));
    c.op('INPUT_DEVICE.SETUP', this.ly(o), o.port! - 10, 1, 0, out.length + 1, { hnd: w }, n, { hnd: r });
    return Array.from({ length: n }, (_, i) => {
      const b = this.tmp('b');
      c.op('ARRAY_READ', r, i, b);
      const x = this.tmp('w');
      c.op('MOVE8_32', b, x);
      if (!signed.includes(i)) c.op('AND32', x, 255, x);
      return x;
    });
  }
  private sis(o: ObjInfo, mode: number, n: number): Var[] {
    const vs = Array.from({ length: n }, () => this.tmp('f'));
    this.c.op('INPUT_DEVICE.READY_SI', this.ly(o), o.port! - 10, 0, mode, ...vs);
    return vs;
  }
  private channel(e: Expr): number {
    if (e.t !== 'num' || !e.int || e.v < 1 || e.v > 4) this.fail(e, L('채널에는 1 ~ 4 를 바로 적어 주세요', 'Write a plain channel number from 1 to 4'));
    return (e as ExprOf<'num'>).v - 1;
  }
  /** 정수들 → 튜플 */
  private tuple(xs: Arg[]): Var {
    const out = this.tmp('a');
    const fs = xs.map((x) => this.as(x, 'f'));
    this.c.op('ARRAY.RESIZE', out, fs.length);
    fs.forEach((x, i) => this.c.op('ARRAY_WRITE', out, i, typeof x === 'number' ? { c: x, k: 'f' } : x));
    return out;
  }
  private gyroRaw(o: ObjInfo, mode: number): Arg {
    const f = this.si(o, mode);
    return o.dir === -1 ? this.f('MULF', f, -1) : f;
  }
  private gyroReset(o: ObjInfo, to: Arg): void {
    this.c.op('SUBF', to, this.gyroRaw(o, 0), this.state('gy' + this.pk(o), 'f'));
  }
  private count(o: ObjInfo): Var {
    const w = this.tmp('w');
    this.c.op('OUTPUT_GET_COUNT', this.ly(o), o.port!, w);
    if (o.dir === -1) this.c.op('MUL32', w, -1, w);
    return (o.gear ?? 1) === 1 ? w : (this.round(this.f('DIVF', this.as(w, 'f'), o.gear!), 'w') as Var);
  }
  private resetAngle(o: ObjInfo, to: Arg): void {
    this.c.op('SUB32', to, this.count(o), this.state('off' + this.pk(o) + o.dir, 'w'));
  }
  private angle(o: ObjInfo): Var {
    const w = this.count(o);
    this.c.op('ADD32', w, this.state('off' + this.pk(o) + o.dir, 'w'), w);
    return w;
  }
  /** 속도(도/초) → 펌웨어 속도(−100 ~ 100) */
  private pct(o: ObjInfo, dps: Arg, dir = o.dir!): Arg {
    const x = this.f('MULF', this.geared(o, dps), this.state('k' + this.pk(o), 'f'));
    return this.clamp(dir === -1 ? this.f('MULF', x, -1) : x, -100, 100);
  }
  /** 끝 톱니의 값 → 모터의 값 */
  private geared(o: ObjInfo, x: Arg): Arg {
    return (o.gear ?? 1) === 1 ? x : this.f('MULF', x, o.gear!);
  }
  /** stalled( ) 가 볼 것 — 시킨 빠르기의 1/4 · 시킨 때 · 끝이 있는 일인지 */
  private watch(o: ObjInfo, p: Arg, job: 0 | 1): void {
    if (!this.stalls) return;
    const cmd = this.state('cmd' + this.pk(o), 'f');
    this.c.op('DIVF', this.as(p, 'f'), 4, cmd);
    this.c.op('MATH.ABS', cmd, cmd);
    this.c.op('TIMER_READ', this.state('mov' + this.pk(o), 'w'));
    this.c.op('MOVE8_8', job, this.state('job' + this.pk(o), 'b'));
  }
  /** 도는 중인가(시간 · 각도를 정한 것만) */
  private doing(nos: number, ly = 0): Var {
    const t = this.tmp('b');
    this.c.op('OUTPUT_TEST', ly, nos, t);
    return t;
  }
  private then(e: Expr | undefined): number {
    if (!e) return 1;
    const t = this.infer(e);
    if (t?.k !== 'enum' || t.c !== 'Stop') this.fail(e, L('Stop.HOLD · Stop.BRAKE · Stop.COAST 가운데 하나를 넣어 주세요', 'Use Stop.HOLD, Stop.BRAKE or Stop.COAST'));
    return t.v ? 1 : 0;
  }
  private waitMotors(nos: number, e: Expr | undefined, ly = 0): void {
    const c = this.c;
    const skip = c.label();
    if (e) this.jump(e, false, skip);
    this.ready(nos, ly);
    c.mark(skip);
  }
  /**
   * 모터가 끝날 때까지 기다림. 이어 붙인 브릭(층 1 ~ 3)은 펌웨어 OUTPUT_READY 가 바쁨 값을 버려서(lms2012 c_output.c
   * cOutputReady 의 `Bits = 0;`) 기다리지 않음 → OUTPUT_TEST(이건 데이지 바쁨을 읽음)를 되풀이 — 블록 버전과 같음.
   */
  private ready(nos: number, ly: number): void {
    const c = this.c;
    if (!ly) {
      c.op('OUTPUT_READY', ly, nos);
      return;
    }
    const top = c.label();
    c.mark(top);
    c.op('JR_TRUE', this.doing(nos, ly), { lab: top });
  }
  /** 거리가 음수면 속도를 뒤집고, 0 이면(펌웨어는 '계속'이 됨) 건너뜀 */
  private steps(speed: Arg, dist: Arg, run: (s: Arg, d: Arg) => void): void {
    const c = this.c;
    const s = this.tmp('f');
    const d = this.tmp('w');
    const pos = c.label();
    const skip = c.label();
    c.op('MOVEF_F', speed, s);
    this.move(this.round(dist, 'w'), d);
    c.op('JR_EQ32', d, 0, { lab: skip });
    c.op('JR_GT32', d, 0, { lab: pos });
    c.op('MUL32', d, -1, d);
    c.op('MATH.NEGATE', s, s);
    c.mark(pos);
    run(this.round(s, 'b'), d);
    c.mark(skip);
  }
  private driveReset(o: ObjInfo): void {
    for (const m of [o.left!, o.right!]) this.move(this.count(m), this.state(o.id + 'o' + m.port, 'w'));
  }
  /** 두 바퀴가 간 각도(왼쪽, 오른쪽) */
  private driven(o: ObjInfo): [Var, Var] {
    return [o.left!, o.right!].map((m) => {
      const w = this.count(m);
      this.c.op('SUB32', w, this.state(o.id + 'o' + m.port, 'w'), w);
      return this.as(w, 'f') as Var;
    }) as [Var, Var];
  }
  private driveSync(o: ObjInfo, speed: Arg, deg: Arg, spin: boolean, b: Record<string, Expr | undefined>): void {
    const l = o.left!;
    const r = o.right!;
    const sl = l.dir!;
    const sr = spin ? -r.dir! : r.dir!;
    const [a, z] = l.port! < r.port! ? [sl, sr] : [sr, sl];
    const nos = (1 << l.port!) | (1 << r.port!);
    const ly = this.ly(l);
    const brake = this.then(b.then);
    this.steps(a === -1 ? this.f('MULF', speed, -1) : speed, this.geared(l, deg), (s, d) => {
      this.c.op('OUTPUT_STEP_SYNC', ly, nos, s, a === z ? 0 : 200, d, brake);
      this.waitMotors(nos, b.wait, ly);
    });
  }

  private print(e: ExprOf<'call'>): void {
    let sep: Arg = { str: ' ' };
    let end = '\n';
    for (const k of e.kw) {
      if (k.n === 'sep') {
        const v = this.value(k.e);
        if (v.t.k !== 'str') this.fail(k.e, L('sep 에는 글자를 넣어 주세요', 'sep must be text'));
        sep = v.a;
      } else if (k.n === 'end') {
        if (k.e.t !== 'str') this.fail(k.e, L("end 에는 '' 나 ' ' 처럼 글자를 바로 적어 주세요", "Write plain text for end, like '' or ' '"));
        end = k.e.v;
      } else this.fail(k.e, L(`print( ) 의 '${k.n}' 은(는) 지원하지 않아요`, `print( ) does not support '${k.n}'`));
    }
    let s: Arg = { str: '' };
    e.args.forEach((x, i) => {
      const v = this.value(x);
      this.ascii(v.a, x);
      const t = this.text(v, x);
      s = this.concat(i ? this.concat(s, sep, e) : s, t, e);
    });
    if (this.inline) {
      // end='' — 줄을 바꾸지 않고 다음 print 가 이어서 씀
      const stay = !end.endsWith('\n');
      s = this.concat(s, { str: stay ? end : end.slice(0, -1) }, e);
      this.c.op('MOVE8_8', stay ? 1 : 0, this.state('stay', 'b'));
      return this.printLine(s);
    }
    if (typeof s === 'object' && 'str' in (s as object) && (s as { str: string }).str.includes('\n')) {
      for (const line of (s as { str: string }).str.split('\n')) this.printLine({ str: line });
    } else this.printLine(s);
  }
  /** 글꼴 바꾸기 · 줄 안 바꾸기 · stalled( ) 를 쓰는 글인가 — 안 쓰면 실행 파일에 넣지 않음 */
  private fonts = false;
  private inline = false;
  private stalls = false;

  // ── 기록(DataLog) · 메시지 ─────────────────────────────
  private logOpen(o: ObjInfo, e: ExprOf<'call'>): void {
    const c = this.c;
    let name = 'log';
    let ext = 'csv';
    let add = false;
    for (const k of e.kw) {
      const x = k.e;
      if (k.n === 'name' && x.t === 'str') name = x.v;
      else if (k.n === 'extension' && x.t === 'str') ext = x.v.replace(/^\./, '');
      else if (k.n === 'timestamp' && x.t === 'bool') continue; // 브릭은 날짜를 몰라 이름에 붙이지 않음
      else if (k.n === 'append' && x.t === 'bool') add = x.v;
      else this.fail(x, ['name', 'extension', 'timestamp', 'append'].includes(k.n) ? L(`${k.n} 에는 값을 바로 적어 주세요`, `Write a plain value for ${k.n}`) : L(`DataLog( ) 에는 '${k.n}' 칸이 없어요`, `DataLog( ) has no '${k.n}'`));
    }
    if (!/^[A-Za-z0-9_-]{1,24}$/.test(name) || !/^[A-Za-z0-9]{1,4}$/.test(ext)) this.fail(e, L('파일 이름은 영어 · 숫자로 24자까지예요', 'The file name can use up to 24 English letters and digits'));
    const h = this.state(o.id + 'h', 'h');
    c.op(add ? 'FILE.OPEN_APPEND' : 'FILE.OPEN_WRITE', { str: `${name}.${ext}` }, h);
    if (e.args.length) this.logWrite(h, e);
  }
  private logLine(e: ExprOf<'call'>): void {
    const t = this.infer((e.f as ExprOf<'attr'>).o);
    if (e.kw.length) this.fail(e.kw[0].e, L('log( ) 에는 값만 넣어 주세요', 'log( ) only takes values'));
    this.logWrite(this.state((t as Extract<T, { k: 'obj' }>).o.id + 'h', 'h'), e);
  }
  private logWrite(h: Var, e: ExprOf<'call'>): void {
    let s: Arg = { str: '' };
    e.args.forEach((x, i) => {
      const t = this.text(this.value(x), x);
      s = this.concat(i ? this.concat(s, { str: ', ' }, e) : s, t, e);
    });
    // 6 = 줄바꿈으로 나눔
    this.c.op('FILE.WRITE_TEXT', h, 6, s);
  }
  private boxes = new Map<string, { no: number; c: string }>();
  private mailbox(o: ObjInfo, p: Pos): number {
    const had = this.boxes.get(o.name!);
    if (had) {
      if (had.c !== o.c) this.fail(p, L(`상자 '${o.name}' 을(를) 다른 종류로도 만들었어요 — 이름을 나눠 주세요`, `Mailbox '${o.name}' is also made with another type — use separate names`));
      return had.no;
    }
    if (this.boxes.size >= 30) this.fail(p, L('메시지 상자는 30개까지예요', 'Up to 30 mailboxes are allowed'));
    const no = this.boxes.size;
    this.boxes.set(o.name!, { no, c: o.c });
    this.init.op('MAILBOX_CLOSE', no);
    this.init.op('MAILBOX_OPEN', no, this.strConst(o.name!, p), this.boxType(o), 0, 0);
    return no;
  }
  /** 이어진 브릭이 n 대가 될 때까지 기다림 */
  private linked(n: Arg): void {
    const c = this.c;
    const b = this.tmp('b');
    const top = c.label();
    const ok = c.label();
    c.mark(top);
    c.op('COM_GET.CONNEC_ITEMS', 2, b);
    c.op('JR_GTEQ32', this.as(b, 'w'), n, { lab: ok });
    this.wait(200);
    c.op('JR', { lab: top });
    c.mark(ok);
  }
  private boxType(o: ObjInfo): number {
    return o.c === 'NumericMailbox' ? 3 : o.c === 'LogicMailbox' ? 0 : 4;
  }
  private boxRead(o: ObjInfo, no: number): Var {
    const c = this.c;
    if (o.c === 'TextMailbox') {
      // 펌웨어가 250 바이트까지 씀
      let buf = this.keep.get('mail');
      if (!buf) this.keep.set('mail', (buf = this.G.alloc('s', 252, 'mail')));
      c.op('MAILBOX_READ', no, 250, buf);
      c.op('MOVE8_8', 0, { g: buf.g, off: buf.off + MAX_STR, ty: 'b', size: 1 } as Var);
      const t = this.tmp('s');
      c.op('STRINGS.DUPLICATE', buf, t);
      return t;
    }
    const num = o.c === 'NumericMailbox';
    const t = this.tmp(num ? 'f' : 'b');
    c.op('MAILBOX_READ', no, num ? 4 : 1, t);
    return t;
  }
  private boxCall(o: ObjInfo, fn: string, b: Record<string, Expr | undefined>, e: ExprOf<'call'>): Arg | void {
    const c = this.c;
    const no = this.mailbox(o, e);
    if (fn === 'send') {
      const v = this.value(b.value!);
      const want = { NumericMailbox: FLOAT, LogicMailbox: BOOL, TextMailbox: STRT }[o.c as 'TextMailbox'];
      const a = want.k === 'bool' ? this.truth(v, b.value!) : this.conv(v, want, b.value!);
      let to: Arg = { str: '' }; // 비우면 이어진 브릭 모두에게
      if (b.brick) {
        const x = this.value(b.brick);
        if (x.t.k !== 'str') this.fail(b.brick, L('brick 에는 브릭 이름(글자)을 넣어 주세요', 'Give brick the name of a brick as text'));
        to = x.a;
      }
      c.op('MAILBOX_WRITE', to, 2, this.strConst(o.name!, e), this.boxType(o), want.k === 'float' && typeof a === 'number' ? { c: a, k: 'f' } : a);
      return;
    }
    if (fn !== 'read') {
      const busy = this.tmp('b');
      const top = c.label();
      const got = c.label();
      c.mark(top);
      c.op('MAILBOX_TEST', no, busy);
      c.op('JR_EQ8', busy, 0, { lab: got });
      this.wait(10);
      c.op('JR', { lab: top });
      c.mark(got);
      if (fn === 'wait') {
        // 읽어야 '안 옴'으로 돌아감
        this.boxRead(o, no);
        return;
      }
    }
    return this.boxRead(o, no);
  }
  /** 원을 그리며 — 바깥 바퀴가 정한 빠르기로, 안쪽은 반지름에 맞춰 느리게(반대로 돌기도) */
  private arc(o: ObjInfo, b: Record<string, Expr | undefined>, e: ExprOf<'call'>): void {
    if (!b.angle === !b.distance) this.fail(e, L('angle(각도)이나 distance(거리) 가운데 하나만 넣어 주세요', 'Give either angle or distance, not both'));
    const c = this.c;
    const l = o.left!;
    const r = o.right!;
    const nos = (1 << l.port!) | (1 << r.port!);
    const ly = this.ly(l);
    const brake = this.then(b.then);
    const [rad, far] = this.nums([b.radius!, b.angle ?? b.distance!], 'f');
    const dpm = this.state(o.id + 'dpm', 'f');
    const R = this.tmp('f');
    c.op('MATH.ABS', rad, R);
    // 두 바퀴 사이의 반 — ax = 사이 ÷ 지름, dpm = 360 ÷ (π × 지름)
    const half = this.f('DIVF', this.f('MULF', this.state(o.id + 'ax', 'f'), 180 / Math.PI), dpm);
    const out = this.f('ADDF', R, half);
    const ratio = this.f('DIVF', this.f('SUBF', R, half), out);
    const turns = b.angle ? far : this.f('DIVF', this.f('MULF', far, 180 / Math.PI), R);
    const deg = this.geared(l, this.f('MULF', this.f('MULF', this.f('MULF', turns, out), dpm), Math.PI / 180));
    const mag = this.round(this.f('SUBF', 100, this.f('MULF', ratio, 100 * l.dir! * r.dir!)), 'h');
    const go = (outer: ObjInfo, inner: ObjInfo) => {
      const t = this.tmp('h');
      if (outer.port! < inner.port!) this.move(mag, t);
      else c.op('MUL16', mag, -1, t);
      const sp = this.state(o.id + 'sp', 'f');
      this.steps(outer.dir === -1 ? this.f('MULF', sp, -1) : sp, deg, (s, d) => {
        c.op('OUTPUT_STEP_SYNC', ly, nos, s, t, d, brake);
        this.waitMotors(nos, b.wait, ly);
      });
    };
    const left = c.label();
    const end = c.label();
    c.op('JR_LTF', rad, 0, { lab: left });
    go(l, r);
    c.op('JR', { lab: end });
    c.mark(left);
    go(r, l);
    c.mark(end);
  }
  private printLine(s: Arg): void {
    const row = this.state('row', 'w');
    // 동시에 도는 일이 있으면 글을 파라미터로 — 펌웨어가 앞 부르기가 끝날 때까지 기다려 줘서 줄이 섞이지 않음
    const multi = this.multi;
    const own = multi ? undefined : this.state('print', 's');
    if (own) this.c.op('STRINGS.DUPLICATE', s, own);
    this.c.op(
      'CALL',
      this.helper('print', multi ? [{ dir: 'in', ty: 's', size: STR }] : [], (_, ps) => {
        const c = this.c;
        const buf = own ?? ps[0];
        const y = this.slot('w');
        const yh = this.slot('h');
        const room = c.label();
        if (this.fonts || this.inline) {
          // row · col 은 픽셀 — 글꼴마다 줄 높이가 달라서
          const [font, col] = [this.state('font', 'b'), this.state('col', 'w')];
          const [ht, wd] = [this.slot('w'), this.slot('w')];
          const [big, fits] = [c.label(), c.label()];
          const [n, xh] = [this.slot('h'), this.slot('h')];
          const len = this.slot('w');
          c.op('MOVE32_32', 16, ht);
          c.op('MOVE32_32', 16, wd);
          c.op('JR_EQ8', font, 2, { lab: big });
          c.op('MOVE32_32', ROW_H, ht);
          c.op('MOVE32_32', 8, wd);
          c.mark(big);
          c.op('ADD32', row, ht, y);
          c.op('JR_LTEQ32', y, 128, { lab: fits });
          c.op('MOVE32_16', ht, yh);
          c.op('UI_DRAW.SCROLL', yh);
          c.op('SUB32', row, ht, row);
          c.mark(fits);
          c.op('MOVE32_16', row, yh);
          c.op('MOVE32_16', col, xh);
          c.op('UI_DRAW.SELECT_FONT', font);
          c.op('UI_DRAW.TEXT', 1, xh, yh, buf);
          c.op('UI_DRAW.UPDATE');
          const stay = c.label();
          const end = c.label();
          c.op('JR_TRUE', this.state('stay', 'b'), { lab: stay });
          c.op('ADD32', row, ht, row);
          c.op('MOVE32_32', 0, col);
          c.op('JR', { lab: end });
          c.mark(stay);
          c.op('STRINGS.GET_SIZE', buf, n);
          c.op('MOVE16_32', n, len);
          c.op('MUL32', len, wd, len);
          c.op('ADD32', col, len, col);
          c.mark(end);
          return;
        }
        c.op('JR_LT32', row, ROWS, { lab: room });
        c.op('UI_DRAW.SCROLL', ROW_H);
        c.op('MOVE32_32', ROWS - 1, row);
        c.mark(room);
        c.op('MUL32', row, ROW_H, y);
        c.op('MOVE32_16', y, yh);
        c.op('UI_DRAW.SELECT_FONT', 0);
        c.op('UI_DRAW.TEXT', 1, 0, yh, buf);
        c.op('UI_DRAW.UPDATE');
        c.op('ADD32', row, 1, row);
      }),
      ...(multi ? [s] : []),
    );
  }
  private ascii(a: Arg, p: Pos): void {
    if (typeof a === 'object' && 'str' in a && /[^\x00-\x7f]/.test(a.str)) this.warn(p, L('EV3 화면은 한글을 보여 줄 수 없어요 — 영어 · 숫자로 적어 주세요', 'The EV3 screen can only show English letters, numbers and symbols'));
  }
  /** 그리는 색 — 흰색이면 0, 나머지는 검정 */
  private ink(e: Expr | undefined): Arg {
    if (!e) return 1;
    const v = this.value(e);
    if (v.t.k !== 'color') this.fail(e, L('Color.BLACK 이나 Color.WHITE 를 넣어 주세요', 'Use Color.BLACK or Color.WHITE'));
    if (typeof v.a === 'number') return v.a === ENUMS.Color.WHITE ? 0 : 1;
    const b = this.tmp('b');
    this.c.op('CP_NEQ32', v.a, ENUMS.Color.WHITE, b);
    return b;
  }
  /** 함께 보낼 소리 · 그림 */
  files: PyMedia[] = [];
  private media(kind: 'rsf' | 'rgf', name: string, p: Pos, maybe = false): Arg {
    if (!/^[A-Za-z0-9 _\-()]{1,28}$/.test(name)) this.fail(p, L('소리 · 그림 이름은 영어 · 숫자로 28자까지예요 — 파일 이름을 영어로 바꿔 주세요', 'Sound and image names can use up to 28 English letters and digits'));
    const had = this.files.find((x) => x.kind === kind && x.name === name);
    if (!had) this.files.push({ kind, name, line: p.line, maybe });
    else if (!maybe) had.maybe = false;
    return { str: name };
  }
  /** 소리 · 그림 이름 칸 */
  private mediaArg(kind: 'rsf' | 'rgf', e: Expr): Arg {
    if (e.t === 'str') return this.media(kind, e.v.replace(/\.(rsf|rgf)$/i, ''), e);
    if (e.t === 'attr') {
      const c = this.infer(e.o);
      if (c?.k === 'media' && MEDIA[c.n] !== kind) this.fail(e, kind === 'rsf' ? L('소리는 SoundFile 에서 골라 주세요', 'Choose sounds from SoundFile') : L('그림은 ImageFile 에서 골라 주세요', 'Choose images from ImageFile'));
    }
    const v = this.value(e);
    if (v.t.k !== 'str') this.fail(e, L(`파일 이름(글자)이 와야 해요 (${tname(v.t)})`, `Expected a file name in quotes (got ${tname(v.t)})`));
    // 변수로 넘긴 이름 — 글에 적힌 글자 가운데 보관함에 있는 것을 모두 보냄
    if (e.t !== 'attr') for (const x of this.texts) if (/^[A-Za-z0-9 _\-()]{1,28}$/.test(x.v)) this.media(kind, x.v, x, true);
    return v.a;
  }
  private texts: ExprOf<'str'>[] = [];
  private wait(ms: Arg): void {
    const t = this.tmp('w');
    this.c.op('TIMER_WAIT', ms, t);
    this.c.op('TIMER_READY', t);
  }
  private volume(): Var {
    let v = this.keep.get('vol');
    if (!v) {
      v = this.state('vol', 'b');
      this.init.op('MOVE8_8', 50, v);
    }
    return v;
  }

  /** 정해진 이름 부르기 — 돌려주는 값이 있으면 그 자리 */
  private callApi(key: string, e: ExprOf<'call'>): Arg | void {
    const c = this.c;
    if (key === 'builtin.print' || key === 'Screen.print') return this.print(e);
    if (key === 'DataLog.log') return this.logLine(e);
    if (key === 'builtin.range') return this.fail(e, L('range( ) 는 for 문에서만 쓸 수 있어요', 'range( ) can only be used in a for loop'));
    if (key === 'builtin.min' || key === 'builtin.max') return this.minMax(key === 'builtin.min', e);
    if (key === 'builtin.zip') return this.fail(e, L('zip( ) 은 for x, y in zip(a, b): 처럼 for 에서만 쓸 수 있어요', 'zip( ) can only be used in a for loop:  for x, y in zip(a, b):'));
    if (key === 'str.format') return this.fail(e, L("format( ) 은 '…{}…'.format(값) 처럼 바로 적은 글에만 쓸 수 있어요 — f'…{값}…' 이 더 쉬워요", "format( ) only works on text written right there, like '…{}…'.format(value) — f'…{value}…' is easier"));
    const b = this.bind(key, e, true)!;
    const ot = e.f.t === 'attr' ? this.infer(e.f.o) : undefined;
    const o = ot?.k === 'obj' ? ot.o : undefined;
    const [group, fn] = key.split('.');

    if (group === 'Motor' && o) {
      const nos = 1 << o.port!;
      const ly = this.ly(o);
      let pctv: Arg;
      switch (fn) {
        case 'run':
          this.watch(o, (pctv = this.pct(o, this.num(b.speed!, 'f'))), 0);
          c.op('OUTPUT_SPEED', ly, nos, this.round(pctv, 'b'));
          c.op('OUTPUT_START', ly, nos);
          return;
        case 'dc': {
          const d = this.num(b.duty!, 'f');
          this.watch(o, d, 0);
          c.op('OUTPUT_POWER', ly, nos, this.round(this.clamp(o.dir === -1 ? this.f('MULF', d, -1) : d, -100, 100), 'b'));
          c.op('OUTPUT_START', ly, nos);
          return;
        }
        case 'run_time': {
          const [s, ms] = this.nums([b.speed!, b.time!], 'f');
          const p = this.round(this.pct(o, s), 'b');
          const t = this.round(ms, 'w');
          const brake = this.then(b.then);
          const skip = c.label();
          c.op('JR_LTEQ32', t, 0, { lab: skip });
          this.watch(o, p, 1);
          c.op('OUTPUT_TIME_SPEED', ly, nos, p, 0, t, 0, brake);
          this.waitMotors(nos, b.wait, ly);
          c.mark(skip);
          return;
        }
        case 'run_angle':
        case 'run_target': {
          const [s, g] = this.nums([b.speed!, b.rotation_angle ?? b.target_angle!], 'f');
          let p = this.pct(o, s);
          let d = g;
          if (fn === 'run_target') {
            // 목표로 가는 쪽은 저절로 정해짐 — 속도의 부호는 보지 않음
            const a = this.tmp('f');
            c.op('MATH.ABS', p, a);
            p = o.dir === -1 ? this.f('MULF', a, -1) : a;
            d = this.f('SUBF', g, this.as(this.angle(o), 'f'));
          }
          const brake = this.then(b.then);
          this.steps(p, this.geared(o, d), (sp, n) => {
            this.watch(o, sp, 1);
            c.op('OUTPUT_STEP_SPEED', ly, nos, sp, 0, n, 0, brake);
            this.waitMotors(nos, b.wait, ly);
          });
          return;
        }
        case 'run_until_stalled': {
          // 정한 속도의 1/4 보다 느려지면 막힌 것으로 봄
          const p = this.pct(o, this.num(b.speed!, 'f'));
          const lim = this.tmp('f');
          const sp = this.tmp('b');
          const n = this.tmp('w');
          const now = this.tmp('f');
          c.op('MATH.ABS', p, lim);
          c.op('DIVF', lim, 4, lim);
          if (b.duty_limit) {
            // 힘을 정한 만큼만 — 속도 맞추기 없이
            const most = this.num(b.duty_limit, 'f');
            if (typeof most !== 'number' || most <= 0) this.fail(b.duty_limit, L('duty_limit 에는 1 ~ 100 을 바로 적어 주세요', 'Write a plain number from 1 to 100 for duty_limit'));
            c.op('OUTPUT_POWER', ly, nos, this.round(this.clamp(p, -most, most as number), 'b'));
          } else c.op('OUTPUT_SPEED', ly, nos, this.round(p, 'b'));
          c.op('OUTPUT_START', ly, nos);
          this.wait(300);
          const top = c.label();
          c.mark(top);
          this.wait(20);
          c.op('OUTPUT_READ', ly, o.port!, sp, n);
          c.op('MOVE8_F', sp, now);
          c.op('MATH.ABS', now, now);
          c.op('JR_GTF', now, lim, { lab: top });
          c.op('OUTPUT_STOP', ly, nos, b.then ? this.then(b.then) : 0);
          return this.angle(o);
        }
        case 'track_target': {
          // 펌웨어에 '따라가기'가 없어서 — 남은 각도만큼 빠르게 그 자리까지 가기를 부를 때마다 다시 시킴
          const d = this.tmp('w');
          const a = this.tmp('f');
          const go = c.label();
          const end = c.label();
          c.op('SUB32', this.num(b.target_angle!, 'w'), this.angle(o), d);
          c.op('JR_NEQ32', d, 0, { lab: go });
          c.op('OUTPUT_STOP', ly, nos, 1);
          c.op('JR', { lab: end });
          c.mark(go);
          const g = this.geared(o, this.as(d, 'f'));
          c.op('MATH.ABS', g, a);
          const p = this.clamp(a, 8, 100);
          this.steps(o.dir === -1 ? this.f('MULF', p, -1) : p, g, (sp, n) => {
            this.watch(o, sp, 1);
            c.op('OUTPUT_STEP_SPEED', ly, nos, sp, 0, n, 0, 1);
          });
          c.mark(end);
          return;
        }
        case 'done': {
          const t = this.doing(nos, ly);
          c.op('CP_EQ8', t, 0, t);
          return t;
        }
        case 'stalled': {
          // 시킨 빠르기의 1/4 보다 느린 채로 0.2초가 지나면 막힌 것
          const [st, sp, n, now] = [this.tmp('b'), this.tmp('b'), this.tmp('w'), this.tmp('w')];
          const cmd = this.state('cmd' + this.pk(o), 'f');
          const t0 = this.state('mov' + this.pk(o), 'w');
          const x = this.tmp('f');
          const [slow, end] = [c.label(), c.label()];
          c.op('MOVE8_8', 0, st);
          c.op('TIMER_READ', now);
          c.op('OUTPUT_READ', ly, o.port!, sp, n);
          c.op('MOVE8_F', sp, x);
          c.op('MATH.ABS', x, x);
          c.op('JR_LTF', x, cmd, { lab: slow });
          c.op('MOVE32_32', now, t0);
          c.op('JR', { lab: end });
          c.mark(slow);
          const job = this.state('job' + this.pk(o), 'b');
          const go = c.label();
          c.op('JR_FALSE', job, { lab: go });
          c.op('JR_FALSE', this.doing(nos, ly), { lab: end });
          c.mark(go);
          c.op('SUB32', now, t0, now);
          c.op('CP_GT32', now, 200, st);
          c.mark(end);
          return st;
        }
        case 'stop':
        case 'brake':
        case 'hold':
          this.watch(o, 0, 0);
          c.op('OUTPUT_STOP', ly, nos, fn === 'stop' ? 0 : 1);
          return;
        case 'angle':
          return this.angle(o);
        case 'speed': {
          const s = this.tmp('b');
          const w = this.tmp('w');
          c.op('OUTPUT_READ', ly, o.port!, s, w);
          const v = this.f('DIVF', this.f('DIVF', this.as(s, 'f'), this.state('k' + this.pk(o), 'f')), o.gear ?? 1);
          return this.round(o.dir === -1 ? this.f('MULF', v, -1) : v, 'w');
        }
        case 'reset_angle':
          return this.resetAngle(o, b.angle ? this.num(b.angle, 'w') : 0);
      }
    }
    if (group === 'DriveBase' && o) {
      const dpm = this.state(o.id + 'dpm', 'f');
      const ax = this.state(o.id + 'ax', 'f');
      const nos = (1 << o.left!.port!) | (1 << o.right!.port!);
      const ly = this.ly(o.left!);
      switch (fn) {
        case 'arc':
          return this.arc(o, b, e);
        case 'done': {
          const t = this.doing(nos, ly);
          c.op('CP_EQ8', t, 0, t);
          return t;
        }
        case 'state': {
          // (간 거리, 속도, 돈 각도, 도는 빠르기)
          const [l, r] = this.driven(o);
          const sp = [o.left!, o.right!].map((m) => {
            const [s, w] = [this.tmp('b'), this.tmp('w')];
            c.op('OUTPUT_READ', ly, m.port!, s, w);
            const v = this.f('DIVF', this.f('DIVF', this.as(s, 'f'), this.state('k' + this.pk(m), 'f')), m.gear ?? 1);
            return m.dir === -1 ? this.f('MULF', v, -1) : v;
          });
          const half = (op: string, x: Arg, y: Arg, by: Arg) => this.round(this.f('DIVF', this.f('DIVF', this.f(op, x, y), 2), by), 'w');
          return this.tuple([half('ADDF', l, r, dpm), half('ADDF', sp[0], sp[1], dpm), half('SUBF', l, r, ax), half('SUBF', sp[0], sp[1], ax)]);
        }
        case 'straight':
          return this.driveSync(o, this.state(o.id + 'sp', 'f'), this.f('MULF', this.num(b.distance!, 'f'), dpm), false, b);
        case 'turn':
          return this.driveSync(o, this.state(o.id + 'tp', 'f'), this.f('MULF', this.num(b.angle!, 'f'), ax), true, b);
        case 'drive': {
          const [v, w] = this.nums([b.speed!, b.turn_rate!], 'f');
          const base = this.f('MULF', v, dpm);
          const diff = this.f('MULF', w, ax);
          const l = this.round(this.pct(o.left!, this.f('ADDF', base, diff)), 'b');
          const r = this.round(this.pct(o.right!, this.f('SUBF', base, diff)), 'b');
          c.op('OUTPUT_SPEED', ly, 1 << o.left!.port!, l);
          c.op('OUTPUT_SPEED', ly, 1 << o.right!.port!, r);
          c.op('OUTPUT_START', ly, nos);
          return;
        }
        case 'stop':
        case 'brake':
          c.op('OUTPUT_STOP', ly, nos, fn === 'stop' ? 0 : 1);
          return;
        case 'reset':
          return this.driveReset(o);
        case 'distance': {
          const [l, r] = this.driven(o);
          return this.round(this.f('DIVF', this.f('DIVF', this.f('ADDF', l, r), 2), dpm), 'w');
        }
        case 'angle': {
          const [l, r] = this.driven(o);
          return this.round(this.f('DIVF', this.f('DIVF', this.f('SUBF', l, r), 2), ax), 'w');
        }
        case 'settings': {
          const set = (x: Expr | undefined, by: Var, to: string) => {
            if (!x) return;
            const s = this.pct(o.left!, this.f('MULF', this.num(x, 'f'), by), 1);
            c.op('MATH.ABS', s, this.state(o.id + to, 'f'));
          };
          set(b.straight_speed, dpm, 'sp');
          set(b.turn_rate, ax, 'tp');
          return;
        }
      }
    }
    if (o && o.port !== undefined) {
      switch (key) {
        case 'TouchSensor.pressed':
        case 'UltrasonicSensor.presence': {
          const t = this.tmp('b');
          // 0.5 보다 크면 — 센서가 꽂혀 있지 않으면 브릭은 NaN 을 주는데, '0 이 아님' 으로 보면 늘 눌린 것이 됨
          c.op('CP_GTF', this.si(o, group === 'TouchSensor' ? 0 : 2), 0.5, t);
          return t;
        }
        case 'ColorSensor.color':
          return this.round(this.si(o, 2), 'w');
        case 'ColorSensor.reflection':
        case 'InfraredSensor.distance':
          return this.round(this.si(o, 0), 'w');
        case 'ColorSensor.ambient':
          return this.round(this.si(o, 1), 'w');
        case 'ColorSensor.rgb': {
          // 펌웨어 모드 4 — 빨강 · 초록 · 파랑 원래 값(흰 종이가 400쯤)을 0 ~ 100 으로
          const v = this.sis(o, 4, 3);
          return this.tuple(v.map((x) => this.round(this.clamp(this.f('DIVF', x, 4.4), 0, 100), 'w')));
        }
        case 'InfraredSensor.beacon': {
          // 모드 1 — 채널마다 방향(−25 ~ 25) · 거리(못 찾으면 −128)
          const v = this.sis(o, 1, 8);
          const ch = this.channel(b.channel!);
          const [h, d] = [v[ch * 2], v[ch * 2 + 1]];
          const ok = c.label();
          c.op('JR_GTEQF', d, 0, { lab: ok });
          c.op('MOVEF_F', 100, d);
          c.op('MOVEF_F', 0, h);
          c.mark(ok);
          return this.tuple([this.round(d, 'w'), this.round(this.f('MULF', h, 3), 'w')]);
        }
        case 'Pixy2.largest': {
          // 0x50 — 가장 큰 물체: 서명(2바이트) · x · y · 너비 · 높이
          const v = this.pixy(o, [0x50], 6);
          const sig = this.tmp('w');
          c.op('MUL32', v[1], 256, sig);
          c.op('ADD32', sig, v[0], sig);
          return this.tuple([sig, v[2], v[3], v[4], v[5]]);
        }
        case 'Pixy2.signature': {
          // 0x51 ~ 0x57 — 그 서명의 물체 수 · 가장 큰 것의 x · y · 너비 · 높이
          const x = b.number!;
          let cmd: Arg;
          if (x.t === 'num') {
            if (!x.int || x.v < 1 || x.v > 7) this.fail(x, L('서명 번호는 1 ~ 7 이에요', 'The signature number is 1 to 7'));
            cmd = 0x50 + x.v;
          } else cmd = this.as(this.f('ADDF', this.clamp(this.num(x, 'f'), 1, 7), 0x50), 'b');
          return this.tuple(this.pixy(o, [cmd], 5));
        }
        case 'Pixy2.color_code': {
          // 0x58 + 컬러 코드(2바이트) — 수 · x · y · 너비 · 높이 · 각도(바이트 × 128 / 91 = 도)
          const x = b.code!;
          const ok = x.t === 'num' && x.int && /^[1-7]{2,5}$/.test(String(x.v));
          if (!ok) this.fail(x, L('컬러 코드는 12 · 135 처럼 서명 번호(1 ~ 7)를 2 ~ 5 개 이어 적어 주세요', 'Write the color code as 2 to 5 signature numbers (1 to 7) in a row, like 12 or 135'));
          const cc = parseInt(String((x as ExprOf<'num'>).v), 8);
          const v = this.pixy(o, [0x58, cc & 255, cc >> 8], 6, [5]);
          v[5] = this.round(this.f('DIVF', this.f('MULF', this.as(v[5], 'f'), 128), 91), 'w') as Var;
          return this.tuple(v);
        }
        case 'Pixy2.lamp':
          this.pixy(o, [0x62, this.as(this.num(b.on!, 'w'), 'b')], 1);
          return;
        case 'Pixy2.line': {
          // 0x5a 선 추적 — 다음 갈림길에서 갈 방향(도, 0 곧장 · + 왼쪽 · − 오른쪽, ±180 = ±127) · 뒤집기 0 · 조명 0
          // 답: 벡터 머리 x(0 ~ 128) · 바코드 · 갈래 수 · 머리가 아래쪽이면 1 — 없는 것은 −1 로 바꿔 돌려줌
          let turn: Arg = 0;
          if (b.turn) turn = this.as(this.round(this.f('DIVF', this.f('MULF', this.clamp(this.num(b.turn, 'f'), -180, 180), 127), 180), 'w'), 'b');
          const v = this.pixy(o, [0x5a, turn, 0, 0], 4, [1, 2]);
          const ok = c.label();
          c.op('JR_NEQ32', v[0], 255, { lab: ok });
          c.op('MOVE32_32', -1, v[0]);
          c.mark(ok);
          return this.tuple(v);
        }
        case 'Pixy2.rgb': {
          // 0x5e — 그림의 (x, y)(0 ~ 255, 왼쪽 위 0) 자리 색 · 채도 보정 0
          const at = (e: Expr) => this.as(this.round(this.clamp(this.num(e, 'f'), 0, 255), 'w'), 'b');
          return this.tuple(this.pixy(o, [0x5e, at(b.x!), at(b.y!), 0], 3));
        }
        case 'OpenMV.blob':
        case 'OpenMV.line':
        case 'OpenMV.tag':
        case 'OpenMV.read':
        case 'OpenMV.victim': {
          // 우리 OpenMV 프로그램의 모드 — 0 색 물체 · 1 선 · 2 AprilTag · 3 내가 정한 값 8개 · 4 레스큐 메이즈 피해자
          const [mode, n] = ({ 'OpenMV.blob': [0, 5], 'OpenMV.line': [1, 3], 'OpenMV.tag': [2, 4], 'OpenMV.read': [3, 8], 'OpenMV.victim': [4, 4] } as Record<string, number[]>)[key];
          return this.tuple(this.sis(o, mode, n).map((x) => this.round(x, 'w')));
        }
        case 'InfraredSensor.buttons': {
          const v = this.as(this.sis(o, 2, 4)[this.channel(b.channel!)], 'w');
          const B = ENUMS.Button;
          const m = this.tmp('w');
          const end = c.label();
          c.op('MOVE32_32', 0, m);
          [[B.LEFT_UP], [B.LEFT_DOWN], [B.RIGHT_UP], [B.RIGHT_DOWN], [B.LEFT_UP, B.RIGHT_UP], [B.LEFT_UP, B.RIGHT_DOWN], [B.LEFT_DOWN, B.RIGHT_UP], [B.LEFT_DOWN, B.RIGHT_DOWN], [B.BEACON], [B.LEFT_UP, B.LEFT_DOWN], [B.RIGHT_UP, B.RIGHT_DOWN]].forEach((ids, i) => {
            const no = c.label();
            c.op('JR_NEQ32', v, i + 1, { lab: no });
            c.op('MOVE32_32', ids.reduce((x, id) => x | (1 << id), 0), m);
            c.op('JR', { lab: end });
            c.mark(no);
          });
          c.mark(end);
          return m;
        }
        case 'UltrasonicSensor.distance':
          if (b.silent && b.silent.t !== 'bool') this.fail(b.silent, L('silent 에는 True 나 False 를 바로 적어 주세요', 'Write True or False for silent'));
          return this.round(this.f('MULF', this.si(o, b.silent?.t === 'bool' && b.silent.v ? 3 : 0), 10), 'w');
        case 'GyroSensor.angle':
          return this.round(this.f('ADDF', this.gyroRaw(o, 0), this.state('gy' + this.pk(o), 'f')), 'w');
        case 'GyroSensor.speed':
          return this.round(this.gyroRaw(o, 1), 'w');
        case 'GyroSensor.reset_angle':
          return this.gyroReset(o, b.angle ? this.num(b.angle, 'f') : 0);
      }
    }
    if (o && o.c.endsWith('Mailbox')) return this.boxCall(o, fn, b, e);
    switch (key) {
      case 'BluetoothMailboxServer.wait_for_connection': {
        const n = b.count ? this.num(b.count, 'w') : 1;
        c.op('COM_SET.SET_ON_OFF', 2, 1);
        return this.linked(n);
      }
      case 'BluetoothMailboxClient.connect': {
        const x = this.value(b.brick!);
        if (x.t.k !== 'str') this.fail(b.brick!, L('이을 브릭의 이름(글자)을 넣어 주세요', 'Give the name of the brick as text'));
        c.op('COM_SET.SET_ON_OFF', 2, 1);
        c.op('COM_SET.SET_CONNECTION', 2, x.a, 1);
        return this.linked(1);
      }
      case 'Buttons.pressed': {
        const m = this.tmp('w');
        const p = this.tmp('b');
        c.op('MOVE32_32', 0, m);
        for (const id of Object.values(ENUMS.Button).filter((x) => x < 10)) {
          const no = c.label();
          c.op('UI_BUTTON.PRESSED', id, p);
          c.op('JR_FALSE', p, { lab: no });
          c.op('ADD32', m, 1 << id, m);
          c.mark(no);
        }
        return m;
      }
      case 'Screen.set_font': {
        const t = this.infer(b.font!);
        if (t?.k !== 'enum' || t.c !== 'Font') this.fail(b.font!, L('Font(size=24) 처럼 만든 글꼴을 넣어 주세요', 'Use a font made with Font(size=24)'));
        this.value(b.font!);
        c.op('MOVE8_8', t.v, this.state('font', 'b'));
        return;
      }
      case 'Battery.voltage':
      case 'Battery.current': {
        const x = this.tmp('f');
        c.op(fn === 'voltage' ? 'UI_READ.GET_VBATT' : 'UI_READ.GET_IBATT', x);
        return this.round(this.f('MULF', x, 1000), 'w');
      }
      // 화면
      case 'Screen.clear':
        c.op('UI_DRAW.FILLWINDOW', 0, 0, 0);
        c.op('UI_DRAW.UPDATE');
        c.op('MOVE32_32', 0, this.state('row', 'w'));
        if (this.inline) c.op('MOVE32_32', 0, this.state('col', 'w'));
        return;
      case 'Screen.draw_text': {
        const [x, y] = this.nums([b.x!, b.y!], 'h');
        const v = this.value(b.text!);
        this.ascii(v.a, b.text!);
        const s = this.text(v, b.text!);
        const col = this.ink(b.text_color);
        c.op('UI_DRAW.SELECT_FONT', this.fonts ? this.state('font', 'b') : 0);
        c.op('UI_DRAW.TEXT', col, x, y, s);
        c.op('UI_DRAW.UPDATE');
        return;
      }
      case 'Screen.draw_line': {
        const p = this.nums([b.x1!, b.y1!, b.x2!, b.y2!], 'h');
        c.op('UI_DRAW.LINE', this.ink(b.color), ...p);
        c.op('UI_DRAW.UPDATE');
        return;
      }
      case 'Screen.draw_pixel':
        c.op('UI_DRAW.PIXEL', this.ink(b.color), ...this.nums([b.x!, b.y!], 'h'));
        c.op('UI_DRAW.UPDATE');
        return;
      case 'Screen.draw_box':
      case 'Screen.draw_circle': {
        const box = fn === 'draw_box';
        const p = this.nums(box ? [b.x1!, b.y1!, b.x2!, b.y2!] : [b.x!, b.y!, b.r!], 'h');
        if (box) {
          // 끝 점 → 너비 · 높이
          for (const i of [0, 1]) {
            const t = this.tmp('h');
            c.op('SUB16', p[2 + i], p[i], t);
            c.op('ADD16', t, 1, t);
            p[2 + i] = t;
          }
        }
        const col = this.ink(b.color);
        const shape = box ? 'RECT' : 'CIRCLE';
        const no = c.label();
        const end = c.label();
        if (b.fill) {
          this.jump(b.fill, false, no);
          c.op('UI_DRAW.FILL' + shape, col, ...p);
          c.op('JR', { lab: end });
        }
        c.mark(no);
        c.op('UI_DRAW.' + shape, col, ...p);
        c.mark(end);
        c.op('UI_DRAW.UPDATE');
        return;
      }
      case 'Screen.load_image':
      case 'Screen.draw_image': {
        const load = fn === 'load_image';
        let [x, y]: Arg[] = load ? [0, 0] : this.nums([b.x!, b.y!], 'h');
        const s = this.mediaArg('rgf', b.source!);
        if (load) {
          // 크기를 알면 가운데에
          const f = typeof s === 'object' && 'str' in s ? this.opt.media?.('rgf', s.str) : undefined;
          if (f) [x, y] = [Math.max(0, (178 - f[0]) >> 1), Math.max(0, (128 - f[1]) >> 1)];
          c.op('UI_DRAW.FILLWINDOW', 0, 0, 0);
          c.op('MOVE32_32', 0, this.state('row', 'w'));
        }
        c.op('UI_DRAW.BMPFILE', 1, x, y, s);
        c.op('UI_DRAW.UPDATE');
        return;
      }
      // 소리
      case 'Speaker.play_file':
        c.op('SOUND.PLAY', this.volume(), this.mediaArg('rsf', b.file!));
        c.op('SOUND_READY');
        return;
      case 'Speaker.beep': {
        const fr = b.frequency ? this.guard(this.num(b.frequency, 'h'), b.duration ? [b.duration] : []) : 500;
        const ms = b.duration ? this.num(b.duration, 'h') : 100;
        c.op('SOUND.TONE', this.volume(), fr, ms);
        c.op('SOUND_READY');
        return;
      }
      case 'Speaker.set_volume':
        c.op('MOVE8_8', this.round(this.clamp(this.num(b.volume!, 'f'), 0, 100), 'b'), this.volume());
        return;
      case 'Speaker.play_notes': {
        const l = b.notes!;
        const tempo = b.tempo ? (b.tempo.t === 'num' ? b.tempo.v : this.fail(b.tempo, L('tempo 에는 숫자를 바로 적어 주세요', 'Write a plain number for tempo'))) : 120;
        if (l.t !== 'list') this.fail(l, L("음은 ['C4/4', 'D4/4'] 처럼 목록으로 바로 적어 주세요", "Write the notes as a list, like ['C4/4', 'D4/4']"));
        for (const x of l.items) {
          const m = x.t === 'str' ? /^([A-G][#b]?\d|R)\/(\d+)(\.?)(_?)$/.exec(x.v.trim()) : null;
          if (!m || !Number(m[2])) this.fail(x, L("음은 'C4/4'(도 · 4분음표) · 'F#4/8' · 쉼표 'R/4' 처럼 적어요", "Write notes like 'C4/4', 'F#4/8' or a rest 'R/4'"));
          const ms = Math.round((240000 / tempo / Number(m![2])) * (m![3] ? 1.5 : 1));
          const on = m![4] ? ms : Math.round((ms * 7) / 8);
          if (m![1] === 'R') this.wait(ms);
          else {
            c.op('SOUND.TONE', this.volume(), noteFreq(m![1]), on);
            this.wait(ms);
          }
        }
        return;
      }
      // 불빛 — 펌웨어 무늬 0 꺼짐 · 1 초록 · 2 빨강 · 3 주황
      case 'Light.on': {
        const v = this.value(b.color!);
        const pat: Record<number, number> = { 0: 0, [ENUMS.Color.GREEN]: 1, [ENUMS.Color.RED]: 2, [ENUMS.Color.ORANGE]: 3, [ENUMS.Color.YELLOW]: 3 };
        if (v.t.k !== 'color' && v.t.k !== 'none') this.fail(b.color!, L('Color.RED 같은 색을 넣어 주세요', 'Use a color such as Color.RED'));
        if (typeof v.a === 'number') {
          if (pat[v.a] === undefined) this.fail(b.color!, L('EV3 불빛은 초록 · 빨강 · 주황(노랑)만 돼요', 'The EV3 light can only be green, red or orange (yellow)'));
          c.op('UI_WRITE.LED', pat[v.a]);
          return;
        }
        const end = c.label();
        for (const [k, n] of Object.entries(pat)) {
          const no = c.label();
          c.op('JR_NEQ32', v.a, Number(k), { lab: no });
          c.op('UI_WRITE.LED', n);
          c.op('JR', { lab: end });
          c.mark(no);
        }
        c.op('UI_WRITE.LED', 0);
        c.mark(end);
        return;
      }
      case 'Light.off':
        c.op('UI_WRITE.LED', 0);
        return;
      // 시간
      case 'tools.wait':
        return this.wait(this.num(b.time!, 'w'));
      case 'time.sleep':
        return this.wait(this.round(this.f('MULF', this.num(b.seconds!, 'f'), 1000), 'w'));
      case 'sys.exit':
        // 프로그램 끝 — 모터를 멈추고 다른 줄(Thread)까지 모두 끝냄
        for (const ly of this.motorLayers) c.op('OUTPUT_STOP', ly, 15, 0);
        c.op('PROGRAM_STOP', -1);
        return;
      case 'time.time': {
        const w = this.tmp('w');
        c.op('TIMER_READ', w);
        return this.f('DIVF', this.as(w, 'f'), 1000);
      }
      case 'StopWatch.time':
      case 'StopWatch.reset':
      case 'StopWatch.pause':
      case 'StopWatch.resume': {
        const t0 = this.state(this.own(o!) + 't0', 'w');
        const acc = this.state(this.own(o!) + 'acc', 'w');
        const on = this.state(this.own(o!) + 'on', 'b');
        const skip = c.label();
        if (fn === 'reset') {
          c.op('TIMER_READ', t0);
          c.op('MOVE32_32', 0, acc);
        } else if (fn === 'resume') {
          c.op('JR_TRUE', on, { lab: skip });
          c.op('TIMER_READ', t0);
          c.op('MOVE8_8', 1, on);
          c.mark(skip);
        } else {
          const r = this.tmp('w');
          const now = this.tmp('w');
          c.op('MOVE32_32', acc, r);
          c.op('JR_FALSE', on, { lab: skip });
          c.op('TIMER_READ', now);
          c.op('SUB32', now, t0, now);
          c.op('ADD32', r, now, r);
          c.mark(skip);
          if (fn === 'time') return r;
          c.op('MOVE32_32', r, acc);
          c.op('MOVE8_8', 0, on);
        }
        return;
      }
      // 동시 실행
      case 'Thread.start': {
        // 이미 도는 중이면 그대로 둠
        const th = this.threads.get(o!.id);
        if (!th) return;
        const skip = c.label();
        c.op('JR_TRUE', th.on, { lab: skip });
        c.op('OBJECT_WAIT', th.id);
        c.op('MOVE8_8', 1, th.on);
        for (const a of th.args) c.op(a.to.ty === 'a' ? 'MOVE16_16' : { b: 'MOVE8_8', h: 'MOVE16_16', w: 'MOVE32_32', f: 'MOVEF_F', s: 'STRINGS.DUPLICATE' }[a.to.ty as 'b'], a.from, a.to);
        c.op('OBJECT_START', th.id);
        c.mark(skip);
        return;
      }
      case 'Thread.join': {
        const th = this.threads.get(o!.id);
        if (th) c.op('OBJECT_WAIT', th.id);
        return;
      }
      case 'Thread.is_alive':
        return this.threads.get(o!.id)?.on ?? 0;
      // 무작위
      case 'random.randint': {
        const [x, y] = this.nums([b.a!, b.b!], 'h');
        const t = this.tmp('h');
        c.op('RANDOM', x, y, t);
        return this.as(t, 'w');
      }
      case 'random.random': {
        const t = this.tmp('h');
        c.op('RANDOM', 0, 32766, t);
        return this.f('DIVF', this.as(t, 'f'), 32767);
      }
      case 'random.choice': {
        const l = this.listValue(b.seq!, this.value(b.seq!));
        const n = this.tmp('w');
        const t = this.tmp('h');
        c.op('ARRAY.SIZE', l.a, n);
        c.op('SUB32', n, 1, n);
        c.op('RANDOM', 0, this.as(n, 'h'), t);
        return this.read(l, this.as(t, 'w')).a;
      }
      // 내장 함수
      case 'builtin.abs': {
        const v = this.value(b.x!);
        if (!isNum(v.t)) this.num(b.x!, 'f');
        if (typeof v.a === 'number') return Math.abs(v.a);
        const t = this.tmp(v.t.k === 'float' ? 'f' : 'w');
        if (t.ty === 'f') c.op('MATH.ABS', v.a, t);
        else {
          const ok = c.label();
          this.move(this.as(v.a, 'w'), t);
          c.op('JR_GTEQ32', t, 0, { lab: ok });
          c.op('MUL32', t, -1, t);
          c.mark(ok);
        }
        return t;
      }
      case 'builtin.sum': {
        const l = this.listValue(b.seq!, this.value(b.seq!));
        const t = this.callType(e);
        if (t && !isNum(t)) this.fail(b.seq!, L('sum( ) 은 숫자만 더할 수 있어요', 'sum( ) only adds numbers'));
        const s = this.tmp(t?.k === 'float' ? 'f' : 'w');
        this.move(0, s);
        this.each(l, (x) => c.op(s.ty === 'f' ? 'ADDF' : 'ADD32', s, this.as(x.a, s.ty as 'w'), s));
        return s;
      }
      case 'builtin.round': {
        if (!b.ndigits) return this.round(this.num(b.x!, 'f'), 'w');
        if (b.ndigits.t !== 'num') this.fail(b.ndigits, L('소수 자리에는 숫자를 바로 적어 주세요', 'Write a plain number for the decimals'));
        const k = 10 ** b.ndigits.v;
        const x = this.f('MULF', this.num(b.x!, 'f'), k);
        if (typeof x === 'number') return Math.round(x) / k;
        const t = this.tmp('f');
        c.op('MATH.ROUND', x, t);
        return this.f('DIVF', t, k);
      }
      case 'builtin.int':
      case 'builtin.float': {
        const v = this.value(b.x!);
        if (v.t.k === 'str') {
          const t = this.tmp('f');
          c.op('STRINGS.STRING_TO_VALUE', v.a, t);
          return fn === 'int' ? this.as(t, 'w') : t;
        }
        if (!isNum(v.t)) this.fail(b.x!, L(`${tname(v.t)} 은(는) 숫자로 바꿀 수 없어요`, `${tname(v.t)} cannot be turned into a number`));
        return this.as(v.a, fn === 'int' ? 'w' : 'f');
      }
      case 'builtin.str':
        return this.text(this.value(b.x!), b.x!);
      case 'builtin.bool':
      case 'builtin.any':
      case 'builtin.all': {
        const v = this.value(b.x!);
        const all = fn === 'all';
        if (v.t.k === 'set' || v.t.k === 'tup') v.t = this.listValue(b.x!, v).t;
        if (fn !== 'bool' && v.t.k === 'list') {
          const t = this.tmp('b');
          const end = c.label();
          c.op('MOVE8_8', all ? 1 : 0, t);
          this.each(v, (x) => {
            const no = c.label();
            c.op(all ? 'JR_TRUE' : 'JR_FALSE', this.truth(x), { lab: no });
            c.op('MOVE8_8', all ? 0 : 1, t);
            c.op('JR', { lab: end });
            c.mark(no);
          });
          c.mark(end);
          return t;
        }
        if (all) this.fail(b.x!, L('all( ) 에는 목록을 넣어 주세요', 'Give all( ) a list'));
        if (fn === 'any' && v.t.k !== 'buttons') this.fail(b.x!, L('any( ) 에는 목록이나 ev3.buttons.pressed( ) 를 넣어 주세요', 'Give any( ) a list or ev3.buttons.pressed( )'));
        return this.truth(v, b.x!);
      }
      case 'builtin.len': {
        const v = this.value(b.x!);
        const t = this.tmp('w');
        if (v.t.k === 'list' || v.t.k === 'set' || v.t.k === 'tup') c.op('ARRAY.SIZE', v.a, t);
        else if (v.t.k === 'dict') {
          c.op('ARRAY.SIZE', v.a, t);
          c.op('DIV32', t, 2, t);
        }
        else if (v.t.k === 'str') {
          const h = this.tmp('h');
          c.op('STRINGS.GET_SIZE', v.a, h);
          return this.as(h, 'w');
        } else if (v.t.k === 'buttons') {
          const x = this.tmp('w');
          c.op('MOVE32_32', 0, t);
          for (const id of Object.values(ENUMS.Button)) {
            const no = c.label();
            c.op('AND32', v.a, 1 << id, x);
            c.op('JR_EQ32', x, 0, { lab: no });
            c.op('ADD32', t, 1, t);
            c.mark(no);
          }
        } else this.fail(b.x!, L(`${tname(v.t)} 의 길이는 잴 수 없어요`, `${tname(v.t)} has no length`));
        return t;
      }
      case 'builtin.list': {
        const x = b.x!;
        const out = this.site(e, 'a');
        if (this.loose(x)) {
          c.op('ARRAY.RESIZE', out, 0);
          this.iterate(x, (v) => this.push(out, this.cell(this.pack(v, x), x)));
        } else c.op('ARRAY.COPY', this.listValue(x, this.value(x)).a, out);
        return out;
      }
      case 'builtin.sorted': {
        const x = b.iterable!;
        const out = this.site(e, 'a');
        if (this.loose(x)) {
          c.op('ARRAY.RESIZE', out, 0);
          this.iterate(x, (v) => this.push(out, this.cell(this.pack(v, x), x)));
        } else c.op('ARRAY.COPY', this.listValue(x, this.value(x)).a, out);
        this.sort({ a: out, t: this.callType(e)! }, b, e);
        return out;
      }
      // 목록
      case 'list.sort':
        return this.sort(this.value((e.f as ExprOf<'attr'>).o), b, e);
      case 'list.append': {
        const l = this.value((e.f as ExprOf<'attr'>).o);
        this.push(l.a as Var, this.cell(this.value(b.x!), b.x!));
        return;
      }
      case 'builtin.enumerate':
        return this.fail(e, L('enumerate( ) 는 for i, x in enumerate(a): 처럼 for 에서만 쓸 수 있어요', 'enumerate( ) can only be used in a for loop:  for i, x in enumerate(a):'));
      case 'builtin.reversed':
        return this.fail(e, L('reversed( ) 는 for 나 list( ) 안에서 써 주세요 — 거꾸로 된 목록은 a[::-1]', 'Use reversed( ) in a for loop or inside list( ) — for a reversed list write a[::-1]'));
      case 'builtin.map':
      case 'builtin.filter':
        return this.fail(e, L(`${fn}( ) 에는 함수와 목록을 넣어 주세요 — ${fn}(함수, 목록)`, `Give ${fn}( ) a function and a list — ${fn}(function, list)`));
      case 'random.shuffle': {
        const l = this.value(b.x!);
        if (l.t.k === 'tup') this.fixedTuple(b.x!);
        if (l.t.k !== 'list') this.fail(b.x!, L('shuffle( ) 에는 목록을 넣어 주세요', 'Give shuffle( ) a list'));
        const [i, j] = [this.tmp('w'), this.tmp('w')];
        const h = this.tmp('h');
        const [x, y] = [this.tmp('f'), this.tmp('f')];
        const top = c.label();
        const end = c.label();
        c.op('ARRAY.SIZE', l.a, i);
        c.mark(top);
        c.op('SUB32', i, 1, i);
        c.op('JR_LTEQ32', i, 0, { lab: end });
        c.op('RANDOM', 0, this.as(i, 'h'), h);
        c.op('MOVE16_32', h, j);
        c.op('ARRAY_READ', l.a, i, x);
        c.op('ARRAY_READ', l.a, j, y);
        c.op('ARRAY_WRITE', l.a, i, y);
        c.op('ARRAY_WRITE', l.a, j, x);
        c.op('JR', { lab: top });
        c.mark(end);
        return;
      }
      case 'list.extend': {
        const l = this.value((e.f as ExprOf<'attr'>).o);
        const x = b.iterable!;
        if (this.loose(x)) return this.iterate(x, (v) => this.push(l.a as Var, this.cell(this.pack(v, x), x)));
        return this.raw(this.listValue(x, this.value(x)).a, (y) => this.push(l.a as Var, y));
      }
      case 'list.copy': {
        const out = this.site(e, 'a');
        c.op('ARRAY.COPY', this.value((e.f as ExprOf<'attr'>).o).a, out);
        return out;
      }
      case 'list.insert': {
        const l = this.value((e.f as ExprOf<'attr'>).o);
        const i = this.tmp('w');
        this.move(this.index(l.a, b.index!), i);
        const x = this.cell(this.value(b.x!), b.x!);
        const [n, m, k] = [1, 2, 3].map(() => this.tmp('w'));
        const y = this.tmp('f');
        const [lo, hi, top, end] = [1, 2, 3, 4].map(() => c.label());
        c.op('ARRAY.SIZE', l.a, n);
        c.op('JR_GTEQ32', i, 0, { lab: lo });
        c.op('MOVE32_32', 0, i);
        c.mark(lo);
        c.op('JR_LTEQ32', i, n, { lab: hi });
        c.op('MOVE32_32', n, i);
        c.mark(hi);
        c.op('ADD32', n, 1, m);
        c.op('ARRAY.RESIZE', l.a, m);
        // 뒤에서부터 한 칸씩 밀기
        c.op('MOVE32_32', n, k);
        c.mark(top);
        c.op('JR_LTEQ32', k, i, { lab: end });
        c.op('SUB32', k, 1, m);
        c.op('ARRAY_READ', l.a, m, y);
        c.op('ARRAY_WRITE', l.a, k, y);
        c.op('MOVE32_32', m, k);
        c.op('JR', { lab: top });
        c.mark(end);
        c.op('ARRAY_WRITE', l.a, i, x);
        return;
      }
      case 'list.remove':
      case 'list.index':
      case 'list.count': {
        const l = this.value((e.f as ExprOf<'attr'>).o);
        const v = this.value(b.x!);
        const et = l.t.k === 'tup' ? oneOf(l.t.ts) : l.t.k === 'list' ? l.t.e : undefined;
        if (et && !joinE(et, v.t)) this.fail(b.x!, L(`안에 ${tname(et)} 이(가) 들어 있어서 ${tname(v.t)} 은(는) 찾을 수 없어요`, `It holds ${tname(et)}, so ${tname(v.t)} cannot be found in it`));
        const x = this.keyCell(v, b.x!);
        if (fn === 'index') return this.where(l.a, x);
        if (fn === 'remove') return this.cut(l.a, this.where(l.a, x), 1);
        const n = this.tmp('w');
        c.op('MOVE32_32', 0, n);
        this.raw(l.a, (y) => {
          const no = c.label();
          c.op('JR_NEQF', x, y, { lab: no });
          c.op('ADD32', n, 1, n);
          c.mark(no);
        });
        return n;
      }
      case 'list.reverse': {
        const l = this.value((e.f as ExprOf<'attr'>).o);
        const [i, j] = [this.tmp('w'), this.tmp('w')];
        const [x, y] = [this.tmp('f'), this.tmp('f')];
        const top = c.label();
        const end = c.label();
        c.op('MOVE32_32', 0, i);
        c.op('ARRAY.SIZE', l.a, j);
        c.op('SUB32', j, 1, j);
        c.mark(top);
        c.op('JR_GTEQ32', i, j, { lab: end });
        c.op('ARRAY_READ', l.a, i, x);
        c.op('ARRAY_READ', l.a, j, y);
        c.op('ARRAY_WRITE', l.a, i, y);
        c.op('ARRAY_WRITE', l.a, j, x);
        c.op('ADD32', i, 1, i);
        c.op('SUB32', j, 1, j);
        c.op('JR', { lab: top });
        c.mark(end);
        return;
      }
      case 'list.pop': {
        const l = this.value((e.f as ExprOf<'attr'>).o);
        if (b.index) {
          const i = this.index(l.a, b.index);
          const v = this.read(l, i);
          this.cut(l.a, i, 1);
          return v.a;
        }
        const n = this.tmp('w');
        c.op('ARRAY.SIZE', l.a, n);
        c.op('SUB32', n, 1, n);
        const v = this.read(l, n);
        c.op('ARRAY.RESIZE', l.a, n);
        return v.a;
      }
      // 집합
      case 'builtin.set': {
        const out = this.site(e, 'a');
        if (!b.x) {
          c.op('ARRAY.RESIZE', out, 0);
          return out;
        }
        if (this.loose(b.x)) {
          c.op('ARRAY.RESIZE', out, 0);
          this.iterate(b.x, (v) => this.addTo(out, this.keyCell(this.pack(v, e), e)));
          return out;
        }
        const l = this.listValue(b.x, this.value(b.x));
        c.op('ARRAY.RESIZE', out, 0);
        this.raw(l.a, (x) => this.addTo(out, x));
        return out;
      }
      case 'set.add':
      case 'set.remove':
      case 'set.discard': {
        const s = this.value((e.f as ExprOf<'attr'>).o);
        const v = this.value(b.x!);
        const et = (s.t as Extract<T, { k: 'set' }>).e;
        if (et && !joinE(et, v.t)) this.fail(b.x!, L(`이 집합에는 ${tname(et)} 이(가) 담겨 있는데 ${tname(v.t)} 이(가) 왔어요`, `This set holds ${tname(et)}, but got ${tname(v.t)}`));
        const x = this.keyCell(v, b.x!);
        if (fn === 'add') this.addTo(s.a as Var, x);
        else this.cut(s.a, this.where(s.a, x), 1);
        return;
      }
      case 'set.update': {
        const s = this.value((e.f as ExprOf<'attr'>).o);
        if (this.loose(b.other!)) return this.iterate(b.other!, (v) => this.addTo(s.a as Var, this.keyCell(this.pack(v, e), e)));
        const l = this.listValue(b.other!, this.value(b.other!));
        this.raw(l.a, (x) => this.addTo(s.a as Var, x));
        return;
      }
      // 사전
      case 'builtin.dict': {
        const d = this.site(e, 'a');
        if (b.x && this.infer(b.x)?.k === 'dict') {
          this.move(this.value(b.x).a, d);
          return d;
        }
        c.op('ARRAY.RESIZE', d, 0);
        if (!b.x) return d;
        const two = this.shapeOf(b.x);
        if (!Array.isArray(two) || two.length !== 2) this.fail(b.x, L('dict( ) 에는 비워 두거나 사전 · zip(키 목록, 값 목록)을 넣어 주세요', 'Leave dict( ) empty, or give it a dictionary or zip(keys, values)'));
        this.iterate(b.x, (v) => {
          const [k, x] = (v as Item[]).map((y, i) => (i ? this.cell(this.pack(y, e), e) : this.keyCell(this.pack(y, e), e)));
          this.setKey(d, k, x);
        });
        return d;
      }
      case 'dict.keys':
      case 'dict.values':
        return this.column(this.value((e.f as ExprOf<'attr'>).o), fn === 'keys' ? 0 : 1, e).a;
      case 'dict.items':
        return this.fail(e, L('items( ) 는 for k, v in d.items( ): 에서만 쓸 수 있어요', 'items( ) can only be used in  for k, v in d.items( ):'));
      case 'dict.get':
      case 'dict.pop': {
        const d = this.value((e.f as ExprOf<'attr'>).o);
        const dt = (d.t as Extract<T, { k: 'dict' }>).val ?? undefined;
        const t = this.callType(e);
        if (b.default && join(dt, this.infer(b.default)) === null) this.fail(b.default, L(`이 사전의 값은 ${tname(dt)} 인데 ${tname(this.infer(b.default))} 이(가) 왔어요`, `This dictionary holds ${tname(dt)}, but got ${tname(this.infer(b.default))}`));
        const i = this.find(d.a, this.keyOf(d, b.key!));
        const got = this.lookup(d, i);
        if (fn === 'pop') this.cut(d.a, i, 2);
        if (!b.default || !t || !this.store(t)) return got.a;
        const out = this.tmp(this.ty(t));
        const has = c.label();
        if (!dt && out.ty === 'a') c.op('ARRAY.RESIZE', out, 0);
        else this.move(dt ? this.conv(got, t, e) : out.ty === 's' ? { str: '' } : 0, out);
        c.op('JR_GTEQ32', i, 0, { lab: has });
        this.move(this.conv(this.value(b.default), t, b.default), out);
        c.mark(has);
        return out;
      }
      case 'dict.update': {
        const d = this.value((e.f as ExprOf<'attr'>).o);
        const x = this.value(b.other!);
        if (x.t.k !== 'dict') this.fail(b.other!, L(`update( ) 에는 사전을 넣어 주세요 (${tname(x.t)})`, `Give update( ) a dictionary (got ${tname(x.t)})`));
        const [i, n, j] = [1, 2, 3].map(() => this.tmp('w'));
        const [k, v] = [this.tmp('f'), this.tmp('f')];
        const top = c.label();
        const end = c.label();
        c.op('MOVE32_32', 0, i);
        c.op('ARRAY.SIZE', x.a, n);
        c.mark(top);
        c.op('JR_GTEQ32', i, n, { lab: end });
        c.op('ADD32', i, 1, j);
        c.op('ARRAY_READ', x.a, i, k);
        c.op('ARRAY_READ', x.a, j, v);
        this.setKey(d.a, k, v);
        c.op('ADD32', i, 2, i);
        c.op('JR', { lab: top });
        c.mark(end);
        return;
      }
      case 'dict.clear':
      case 'set.clear':
      case 'list.clear':
        c.op('ARRAY.RESIZE', this.value((e.f as ExprOf<'attr'>).o).a, 0);
        return;
    }
    if (group === 'str') return this.textApi(fn, e, b);
    if (group === 'math') return this.math(fn, b);
    this.fail(e, L(`'${fn}' 은(는) 아직 지원하지 않아요`, `'${fn}' is not supported yet`));
  }
  /** 배열 하나로 바로 나오지 않아서 하나씩 꺼내야 하는 것 */
  private loose(e: Expr): boolean {
    return ['builtin.range', 'builtin.enumerate', 'builtin.zip', 'builtin.reversed', 'dict.items'].includes(this.apiOf(e) ?? '') || this.infer(e)?.k === 'str';
  }
  /** s 안에서 sub 가 처음 나오는 자리(없으면 −1) */
  private findText(s: Arg, sub: Arg): Var {
    const at = this.tmp('w');
    const id = this.helper('find', [{ dir: 'in', ty: 's', size: STR }, { dir: 'in', ty: 's', size: STR }, { dir: 'out', ty: 'w' }], (F, [s, sub, out]) => {
      const c = this.c;
      const i = F.alloc('w');
      const x = F.alloc('b');
      const io = this.chars(F);
      const [top, next, none, end] = [1, 2, 3, 4].map(() => c.label());
      c.op('MOVE32_32', 0, i);
      c.mark(top);
      io.match(s, i, sub, next);
      c.op('MOVE32_32', i, out);
      c.op('JR', { lab: end });
      c.mark(next);
      io.get(s, i, x);
      c.op('JR_EQ8', x, 0, { lab: none });
      c.op('ADD32', i, 1, i);
      c.op('JR', { lab: top });
      c.mark(none);
      c.op('MOVE32_32', -1, out);
      c.mark(end);
    });
    this.c.op('CALL', id, s, sub, at);
    return at;
  }
  /** 글자의 명령 — s.upper( ) · s.split(',') … */
  private textApi(fn: string, e: ExprOf<'call'>, b: Record<string, Expr | undefined>): Arg {
    const c = this.c;
    const S = { dir: 'in', ty: 's', size: STR } as const;
    const OUT = { dir: 'out', ty: 's', size: STR } as const;
    const o = (e.f as ExprOf<'attr'>).o;
    const str = (x: Expr): Arg => {
      const v = this.value(x);
      if (v.t.k !== 'str') this.fail(x, L(`여기에는 글자가 와야 하는데 ${tname(v.t)} 이(가) 왔어요`, `Expected text here but got ${tname(v.t)}`));
      return v.a;
    };
    const s = this.guard(this.value(o).a, [...e.args, ...e.kw.map((k) => k.e)]);
    const out = (): Var => this.tmp('s');
    switch (fn) {
      case 'upper':
      case 'lower': {
        const t = out();
        const id = this.helper('case', [S, { dir: 'in', ty: 'b' }, { dir: 'in', ty: 'b' }, OUT], (F, [s, lo, add, o]) => {
          const c = this.c;
          const i = F.alloc('w');
          const [x, hi] = [F.alloc('b'), F.alloc('b')];
          const io = this.chars(F);
          const [top, same, end] = [1, 2, 3].map(() => c.label());
          c.op('ADD8', lo, 25, hi);
          c.op('MOVE32_32', 0, i);
          c.mark(top);
          io.get(s, i, x);
          c.op('JR_EQ8', x, 0, { lab: end });
          c.op('JR_LT8', x, lo, { lab: same });
          c.op('JR_GT8', x, hi, { lab: same });
          c.op('ADD8', x, add, x);
          c.mark(same);
          io.put(o, i, x);
          c.op('JR', { lab: top });
          c.mark(end);
          io.stop(o, i);
        });
        c.op('CALL', id, s, fn === 'upper' ? 97 : 65, fn === 'upper' ? -32 : 32, t);
        return t;
      }
      case 'strip':
      case 'lstrip':
      case 'rstrip': {
        const set = b.chars && b.chars.t !== 'none' ? str(b.chars) : { str: ' \t\n\r' };
        const t = out();
        const id = this.helper('strip', [S, S, { dir: 'in', ty: 'b' }, OUT], (F, [s, set, how, o]) => {
          const c = this.c;
          const [i, n, k, j] = [1, 2, 3, 4].map(() => F.alloc('w'));
          const [x, y, m] = [1, 2, 3].map(() => F.alloc('b'));
          const io = this.chars(F);
          /** x 가 버릴 글자가 아니면 no 로 */
          const inSet = (no: Label): void => {
            const [top, ok] = [c.label(), c.label()];
            c.op('MOVE32_32', 0, j);
            c.mark(top);
            io.get(set, j, y);
            c.op('JR_EQ8', y, 0, { lab: no });
            c.op('JR_EQ8', x, y, { lab: ok });
            c.op('ADD32', j, 1, j);
            c.op('JR', { lab: top });
            c.mark(ok);
          };
          const [left, right, copy, next, end] = [1, 2, 3, 4, 5].map(() => c.label());
          c.op('MOVE32_32', 0, i);
          c.op('MOVE32_32', 0, k);
          io.len(s, n);
          c.op('AND8', how, 1, m);
          c.op('JR_EQ8', m, 0, { lab: right });
          c.mark(left);
          c.op('JR_GTEQ32', i, n, { lab: copy });
          io.get(s, i, x);
          inSet(right);
          c.op('ADD32', i, 1, i);
          c.op('JR', { lab: left });
          c.mark(right);
          c.op('AND8', how, 2, m);
          c.op('JR_EQ8', m, 0, { lab: copy });
          c.mark(next);
          c.op('JR_GTEQ32', i, n, { lab: copy });
          c.op('SUB32', n, 1, n);
          io.get(s, n, x);
          const keep = c.label();
          inSet(keep);
          c.op('JR', { lab: next });
          c.mark(keep);
          c.op('ADD32', n, 1, n);
          c.mark(copy);
          c.op('JR_GTEQ32', i, n, { lab: end });
          io.get(s, i, x);
          io.put(o, k, x);
          c.op('ADD32', i, 1, i);
          c.op('JR', { lab: copy });
          c.mark(end);
          io.stop(o, k);
        });
        c.op('CALL', id, s, set, { strip: 3, lstrip: 1, rstrip: 2 }[fn]!, t);
        return t;
      }
      case 'replace': {
        const from = this.guard(str(b.old!), [b.new!]);
        const to = str(b.new!);
        const t = out();
        const id = this.helper('replace', [S, S, S, OUT], (F, [s, from, to, o]) => {
          const c = this.c;
          const [i, k, n, j] = [1, 2, 3, 4].map(() => F.alloc('w'));
          const x = F.alloc('b');
          const io = this.chars(F);
          const [top, plain, put, done, end] = [1, 2, 3, 4, 5].map(() => c.label());
          c.op('MOVE32_32', 0, i);
          c.op('MOVE32_32', 0, k);
          io.len(from, n);
          c.mark(top);
          c.op('JR_EQ32', n, 0, { lab: plain });
          io.match(s, i, from, plain);
          c.op('ADD32', i, n, i);
          c.op('MOVE32_32', 0, j);
          c.mark(put);
          io.get(to, j, x);
          c.op('JR_EQ8', x, 0, { lab: done });
          io.put(o, k, x);
          c.op('ADD32', j, 1, j);
          c.op('JR', { lab: put });
          c.mark(done);
          c.op('JR', { lab: top });
          c.mark(plain);
          io.get(s, i, x);
          c.op('JR_EQ8', x, 0, { lab: end });
          io.put(o, k, x);
          c.op('ADD32', i, 1, i);
          c.op('JR', { lab: top });
          c.mark(end);
          io.stop(o, k);
        });
        c.op('CALL', id, s, from, to, t);
        return t;
      }
      case 'find':
        return this.findText(s, str(b.sub!));
      case 'count': {
        const n = this.tmp('w');
        const id = this.helper('counttext', [S, S, { dir: 'out', ty: 'w' }], (F, [s, sub, out]) => {
          const c = this.c;
          const [i, n, m, k] = [1, 2, 3, 4].map(() => F.alloc('w'));
          const io = this.chars(F);
          const [top, no, end, some] = [1, 2, 3, 4].map(() => c.label());
          c.op('MOVE32_32', 0, i);
          c.op('MOVE32_32', 0, k);
          io.len(s, n);
          io.len(sub, m);
          c.op('JR_GT32', m, 0, { lab: some });
          c.op('MOVE32_32', 1, m);
          c.mark(some);
          c.mark(top);
          c.op('JR_GT32', i, n, { lab: end });
          io.match(s, i, sub, no);
          c.op('ADD32', k, 1, k);
          c.op('ADD32', i, m, i);
          c.op('JR', { lab: top });
          c.mark(no);
          c.op('ADD32', i, 1, i);
          c.op('JR', { lab: top });
          c.mark(end);
          c.op('MOVE32_32', k, out);
        });
        c.op('CALL', id, s, str(b.sub!), n);
        return n;
      }
      case 'startswith':
      case 'endswith': {
        const t = this.tmp('b');
        const sub = str((b.prefix ?? b.suffix)!);
        const id = this.helper('starts', [S, S, { dir: 'in', ty: 'b' }, { dir: 'out', ty: 'b' }], (F, [s, sub, tail, out]) => {
          const c = this.c;
          const [i, n] = [F.alloc('w'), F.alloc('w')];
          const io = this.chars(F);
          const [go, no, end] = [1, 2, 3].map(() => c.label());
          c.op('MOVE32_32', 0, i);
          c.op('JR_EQ8', tail, 0, { lab: go });
          io.len(s, i);
          io.len(sub, n);
          c.op('SUB32', i, n, i);
          c.op('JR_LT32', i, 0, { lab: no });
          c.mark(go);
          io.match(s, i, sub, no);
          c.op('MOVE8_8', 1, out);
          c.op('JR', { lab: end });
          c.mark(no);
          c.op('MOVE8_8', 0, out);
          c.mark(end);
        });
        c.op('CALL', id, s, sub, fn === 'endswith' ? 1 : 0, t);
        return t;
      }
      case 'isdigit':
      case 'isalpha': {
        const t = this.tmp('b');
        // 글자마다 두 구간 가운데 하나에 드는지
        const id = this.helper('every', [S, { dir: 'in', ty: 'b' }, { dir: 'in', ty: 'b' }, { dir: 'in', ty: 'b' }, { dir: 'in', ty: 'b' }, { dir: 'out', ty: 'b' }], (F, [s, a, z, a2, z2, out]) => {
          const c = this.c;
          const i = F.alloc('w');
          const x = F.alloc('b');
          const io = this.chars(F);
          const [top, two, ok, no, end] = [1, 2, 3, 4, 5].map(() => c.label());
          c.op('MOVE32_32', 0, i);
          c.op('MOVE8_8', 0, out);
          c.mark(top);
          io.get(s, i, x);
          c.op('JR_EQ8', x, 0, { lab: end });
          c.op('JR_LT8', x, a, { lab: two });
          c.op('JR_LTEQ8', x, z, { lab: ok });
          c.mark(two);
          c.op('JR_LT8', x, a2, { lab: no });
          c.op('JR_GT8', x, z2, { lab: no });
          c.mark(ok);
          c.op('MOVE8_8', 1, out);
          c.op('ADD32', i, 1, i);
          c.op('JR', { lab: top });
          c.mark(no);
          c.op('MOVE8_8', 0, out);
          c.mark(end);
        });
        c.op('CALL', id, s, ...(fn === 'isdigit' ? [48, 57, 48, 57] : [65, 90, 97, 122]), t);
        return t;
      }
      case 'zfill':
        return this.pad(s, { str: '0' }, this.num(b.width!, 'w'), 3);
      case 'ljust':
      case 'rjust':
      case 'center': {
        const w = this.guard(this.num(b.width!, 'w'), [b.fillchar].filter((x) => x !== undefined));
        return this.pad(s, b.fillchar ? str(b.fillchar) : { str: ' ' }, w, { ljust: 0, rjust: 1, center: 4 }[fn]!);
      }
      case 'split': {
        const l = this.site(e, 'a');
        const words = !b.sep || b.sep.t === 'none';
        const sep = words ? undefined : str(b.sep!);
        if (sep && typeof sep === 'object' && 'str' in sep && !sep.str) this.fail(b.sep!, L("split('') 은 쓸 수 없어요 — 한 자씩 나누려면 list(글자)", "split('') does not work — use list(text) to split into letters"));
        c.op('ARRAY.RESIZE', l, 0);
        const id = this.helper(words ? 'words' : 'split', [S, ...(words ? [] : [S]), { dir: 'in', ty: 'h' }], (F, ps) => {
          const c = this.c;
          const s = ps[0];
          const sep = words ? undefined : ps[1];
          const arr = ps[ps.length - 1];
          const [i, k, n, m] = [1, 2, 3, 4].map(() => F.alloc('w'));
          const x = F.alloc('b');
          const f = F.alloc('f');
          const buf = F.alloc('s', STR);
          const io = this.chars(F);
          const add = this.interner();
          const flush = (): void => {
            io.stop(buf, k);
            c.op('CALL', add, buf, f);
            c.op('ARRAY.SIZE', arr, n);
            c.op('ADD32', n, 1, k);
            c.op('ARRAY.RESIZE', arr, k);
            c.op('ARRAY_WRITE', arr, n, f);
            c.op('MOVE32_32', 0, k);
          };
          const [top, plain, last, skip, end] = [1, 2, 3, 4, 5].map(() => c.label());
          c.op('MOVE32_32', 0, i);
          c.op('MOVE32_32', 0, k);
          if (sep) io.len(sep, m);
          c.mark(top);
          io.get(s, i, x);
          c.op('JR_EQ8', x, 0, { lab: last });
          if (sep) {
            c.op('JR_EQ32', m, 0, { lab: plain });
            io.match(s, i, sep, plain);
            flush();
            c.op('ADD32', i, m, i);
            c.op('JR', { lab: top });
          } else {
            c.op('JR_GT8', x, 32, { lab: plain });
            c.op('JR_LT8', x, 0, { lab: plain });
            c.op('ADD32', i, 1, i);
            c.op('JR_EQ32', k, 0, { lab: skip });
            flush();
            c.mark(skip);
            c.op('JR', { lab: top });
          }
          c.mark(plain);
          io.put(buf, k, x);
          c.op('ADD32', i, 1, i);
          c.op('JR', { lab: top });
          c.mark(last);
          if (!sep) c.op('JR_EQ32', k, 0, { lab: end });
          flush();
          c.mark(end);
        });
        c.op('CALL', id, s, ...(sep ? [sep] : []), l);
        return l;
      }
      case 'join': {
        const t = out();
        const some = this.tmp('b');
        this.move({ str: '' }, t);
        c.op('MOVE8_8', 0, some);
        if (this.shapeOf(b.iterable!) === null) return { str: '' }; // 빈 목록
        this.iterate(b.iterable!, (x) => {
          if (Array.isArray(x) || x.t.k !== 'str') this.fail(b.iterable!, L('join( ) 은 글자 목록만 이을 수 있어요 — 숫자는 [str(x) for x in a] 로 바꿔 주세요', 'join( ) only joins text — turn numbers into text with [str(x) for x in a]'));
          const first = c.label();
          c.op('JR_FALSE', some, { lab: first });
          this.move(this.concat(t, s, e), t);
          c.mark(first);
          c.op('MOVE8_8', 1, some);
          this.move(this.concat(t, (x as Val).a, e), t);
        });
        return t;
      }
    }
    return this.fail(e, L(`'${fn}' 은(는) 아직 지원하지 않아요`, `'${fn}' is not supported yet`));
  }
  private math(fn: string, b: Record<string, Expr | undefined>): Arg {
    const c = this.c;
    const D = 180 / Math.PI;
    const un = (sub: string, a: Arg): Var => {
      const t = this.tmp('f');
      c.op('MATH.' + sub, a, t);
      return t;
    };
    if (fn === 'atan2') {
      const [y, x] = this.nums([b.y!, b.x!], 'f');
      const r = this.tmp('f');
      const zero = c.label();
      const end = c.label();
      const neg = c.label();
      c.op('JR_EQF', x, 0, { lab: zero });
      c.op('DIVF', y, x, r);
      c.op('MATH.ATAN', r, r);
      c.op('JR_GTF', x, 0, { lab: end });
      c.op('JR_LTF', y, 0, { lab: neg });
      c.op('ADDF', r, 180, r);
      c.op('JR', { lab: end });
      c.mark(neg);
      c.op('SUBF', r, 180, r);
      c.op('JR', { lab: end });
      c.mark(zero);
      c.op('MOVEF_F', 0, r);
      c.op('JR_EQF', y, 0, { lab: end });
      c.op('MOVEF_F', 90, r);
      c.op('JR_GTF', y, 0, { lab: end });
      c.op('MOVEF_F', -90, r);
      c.mark(end);
      return this.f('DIVF', r, D);
    }
    const x = this.num(b.x!, 'f');
    switch (fn) {
      case 'sqrt':
        return un('SQRT', x);
      case 'fabs':
        return un('ABS', x);
      case 'exp':
        return un('EXP', x);
      case 'log':
        return un('LN', x);
      case 'log10':
        return un('LOG', x);
      case 'sin':
      case 'cos':
      case 'tan':
        return un(fn.toUpperCase(), this.f('MULF', x, D)); // 펌웨어는 도(°)
      case 'asin':
      case 'acos':
      case 'atan':
        return this.f('DIVF', un(fn.toUpperCase(), x), D);
      case 'degrees':
        return this.f('MULF', x, D);
      case 'radians':
        return this.f('DIVF', x, D);
      default:
        return this.as(un(fn.toUpperCase(), x), 'w'); // floor · ceil
    }
  }
  private minMax(min: boolean, e: ExprOf<'call'>): Arg {
    const c = this.c;
    if (e.kw.length || !e.args.length) this.fail(e, L(`${min ? 'min' : 'max'}( ) 에는 숫자들이나 목록을 넣어 주세요`, `Give ${min ? 'min' : 'max'}( ) some numbers or a list`));
    const t = this.callType(e);
    if (e.args.length > 1 && !isNum(t)) e.args.forEach((x) => this.num(x, 'f'));
    const out = this.tmp(t?.k === 'float' ? 'f' : 'w');
    const take = (a: Arg) => {
      const no = c.label();
      c.op(`JR_${min ? 'GTEQ' : 'LTEQ'}${out.ty === 'f' ? 'F' : '32'}`, a, out, { lab: no });
      this.move(a, out);
      c.mark(no);
    };
    if (e.args.length === 1) {
      const l = this.listValue(e.args[0], this.value(e.args[0]));
      if (t && !isNum(t)) this.fail(e.args[0], L(`${min ? 'min' : 'max'}( ) 은 숫자에만 쓸 수 있어요`, `${min ? 'min' : 'max'}( ) only works on numbers`));
      this.move(this.as(this.read(l, 0).a, out.ty as 'w'), out);
      this.each(l, (x) => take(this.as(x.a, out.ty as 'w')));
      return out;
    }
    e.args.forEach((x, i) => {
      const a = this.num(x, out.ty as 'w');
      if (i) take(a);
      else this.move(a, out);
    });
    return out;
  }

  // ── 문장 ─────────────────────────────
  private body(ss: Stmt[]): void {
    for (const s of ss) {
      try {
        this.stmt(s);
      } catch (e) {
        this.report(e);
      }
      this.release();
    }
  }
  private stmt(s: Stmt): void {
    const c = this.c;
    switch (s.t) {
      case 'pass':
      case 'global':
      case 'nonlocal':
      case 'import':
      case 'from':
        return;
      case 'def':
        return this.defaults(s);
      case 'class': {
        const c = this.classes.find((x) => x.def === s);
        if (!c) return;
        const fn = this.fn;
        this.fn = c.scope;
        this.body(c.scope.def.body);
        this.fn = fn;
        return;
      }
      case 'del':
        for (const x of s.to as ExprOf<'idx'>[]) {
          const l = this.value(x.o);
          if (!isArr(l.t)) this.fail(x, L(`del 은 사전 · 목록의 한 칸에만 쓸 수 있어요 (${tname(l.t)})`, `del only works on one item of a dictionary or list (got ${tname(l.t)})`));
          if (l.t.k === 'tup') this.fixedTuple(x);
          if (l.t.k === 'set') this.noOrder(x);
          if (l.t.k === 'dict') this.cut(l.a, this.find(l.a, this.keyOf(l, x.i)), 2);
          else this.cut(l.a, this.index(l.a, x.i), 1);
          this.flush(l.a);
        }
        return;
      case 'expr': {
        if (s.e.t === 'str') return; // 설명 글
        const v = this.value(s.e);
        if (s.e.t !== 'call') this.warn(s, v.t.k === 'api' || v.t.k === 'fn' ? L('뒤에 괄호 ( ) 가 없어서 실행되지 않아요', 'This does nothing without parentheses ( )') : L('이 줄은 아무 일도 하지 않아요', 'This line does nothing'));
        return;
      }
      case 'assign':
        return this.assign(s);
      case 'aug': {
        const name = s.to.t === 'idx' ? s.to.i : s.to;
        eachExpr(name, (x) => {
          if (x.t === 'call') this.fail(x, L(`${s.op}= 의 순번 안에서는 함수를 부를 수 없어요`, `Cannot call a function inside the index with ${s.op}=`));
        });
        return this.setTo(s.to, this.value({ ...s, t: 'bin', l: s.to, r: s.e, op: s.op }), s);
      }
      case 'if': {
        const no = c.label();
        const end = c.label();
        this.jump(s.c, false, no);
        this.release();
        this.body(s.a);
        if (s.b.length) c.op('JR', { lab: end });
        c.mark(no);
        this.body(s.b);
        c.mark(end);
        return;
      }
      case 'while': {
        const top = c.label();
        const end = c.label();
        c.mark(top);
        this.jump(s.c, false, end);
        this.release();
        this.loop(s.body, end, top);
        c.op('JR', { lab: top });
        c.mark(end);
        return;
      }
      case 'for':
        return this.forLoop(s);
      case 'break':
      case 'continue': {
        const l = this.loops[this.loops.length - 1];
        if (!l) this.fail(s, L(`${s.t} 는 while · for 안에서만 쓸 수 있어요`, `${s.t} can only be used inside while or for`));
        c.op('JR', { lab: s.t === 'break' ? l.brk : l.cont });
        return;
      }
      case 'return': {
        if (!this.fn) this.fail(s, L('return 은 함수(def) 안에서만 쓸 수 있어요', 'return can only be used inside a function (def)'));
        if (s.e) {
          const v = this.value(s.e);
          if (v.t.k === 'obj' && v.t.o.inst && v.t.o.home === this.fn) this.fail(s.e, L('함수 안에서 만든 객체는 돌려줄 수 없어요 — 객체는 함수 밖에서 만들어 주세요', 'An object made inside a function cannot be returned — create it outside the function'));
          if (v.t.k === 'fn' && v.t.f.outer && !this.fn.maker) this.fail(s.e, L('안에서 만든 함수는 return 이름 꼴로 바로 돌려줘야 해요', 'Return an inner function directly by its name'));
          if (this.fn.ret && this.fn.retV) this.move(this.conv(v, this.fn.ret, s.e), this.fn.retV);
        }
        if (this.fn.deep) c.op('JR', { lab: this.fn.deep.exit });
        else c.op('RETURN');
        return;
      }
    }
  }
  private loop(body: Stmt[], brk: Label, cont: Label): void {
    this.loops.push({ brk, cont });
    this.body(body);
    this.loops.pop();
  }
  private assign(s: Extract<Stmt, { t: 'assign' }>): void {
    for (const to of s.to) {
      if (to.t !== 'list') continue;
      // a, b = b, a — 오른쪽을 모두 셈한 뒤 넣음
      if (s.to.length > 1) this.fail(s, L('a = b, c = … 꼴은 지원하지 않아요', 'This kind of assignment is not supported'));
      if (s.e.t === 'list') {
        this.sameCount(to, s.e.items.length, s);
        const vals = s.e.items.map((x) => {
          const v = this.value(x);
          if (isVar(v.a) && !this.temps.has(v.a) && (v.a.ty !== 'a' || x.t === 'name' || x.t === 'attr')) {
            const t = this.tmp(v.a.ty);
            this.move(v.a, t);
            return { a: t, t: v.t };
          }
          return v;
        });
        to.items.forEach((x, i) => this.setTo(x, vals[i], s));
      } else this.unpack(to, this.value(s.e), s);
      return;
    }
    const v = this.value(s.e);
    const copied = (s.e.t === 'name' || s.e.t === 'attr') && isArr(v.t) && v.t.k !== 'tup';
    if (copied) this.warn(s, v.t.k === 'set' ? L('여기서는 집합이 복사돼요 (PC 파이썬은 두 이름이 같은 집합을 가리켜요)', 'The set is copied here (in desktop Python both names would share it)') : v.t.k === 'dict' ? L('여기서는 사전이 복사돼요 (PC 파이썬은 두 이름이 같은 사전을 가리켜요)', 'The dictionary is copied here (in desktop Python both names would share it)') : L('여기서는 목록이 복사돼요 (PC 파이썬은 두 이름이 같은 목록을 가리켜요)', 'The list is copied here (in desktop Python both names would share one list)'));
    for (const to of s.to) this.setTo(to, v, s);
  }
  private fixedTuple(p: Pos): never {
    return this.fail(p, L('튜플 ( ) 은 만든 뒤에 바꿀 수 없어요 — 바꾸려면 목록 [ ] 으로 만들어 주세요', 'A tuple ( ) cannot be changed — use a list [ ] instead'));
  }
  private setTo(to: Expr, v: Val, p: Pos): void {
    if (to.t === 'list') return this.unpack(to, v, p);
    if (to.t === 'name' || to.t === 'attr') {
      if (to.t === 'attr')
        eachExpr(to.o, (x) => {
          if (x.t === 'call') this.fail(x, L("'=' 왼쪽에서는 함수를 부를 수 없어요 — 객체를 변수에 담아 쓰세요", "Cannot call a function on the left of '=' — keep the object in a variable"));
        });
      const i = this.infoOf(to);
      if (!i) this.fail(to, L('이 값에는 넣을 수 없어요 — 내가 만든 객체의 칸(self.이름)에만 넣을 수 있어요', 'This cannot be assigned — only fields of your own objects (self.name) can'));
      if (i.bad || !i.t) return;
      if (this.consts.has(to.n) && i === this.globals.get(to.n)) this.fail(to, L(`'${to.n}' 은(는) 바꿀 수 없는 값이에요`, `'${to.n}' cannot be changed`));
      if (!this.store(i.t)) return; // 모터 · 포트 같은 것은 이름만
      if (i.alias) this.fail(to, L(`함수로 받은 목록 · 사전 '${to.n}' 을(를) 통째로 바꿀 수 없어요 — 다른 이름을 쓰세요`, `Cannot replace the list parameter '${to.n}' — use another name`));
      const a = this.conv(v, i.t, p);
      if (isVar(a) && this.origin.has(a) && to.t === 'name' && this.altered.has(to.n)) this.warn(p, L(`여기서는 안쪽 ${tname(v.t)} 이(가) '${plainName(to.n)}' 에 복사돼요 — '${plainName(to.n)}' 을(를) 바꿔도 원래 것은 그대로예요. a[i][j] = … 처럼 바로 바꿔 주세요`, `The inner ${tname(v.t)} is copied into '${plainName(to.n)}' here, so changing '${plainName(to.n)}' leaves the original as it is — change it directly, like a[i][j] = …`));
      this.move(a, this.varOf(i));
      return;
    }
    if (to.t !== 'idx') this.fail(to, L('여기에는 변수가 와야 해요', 'Expected a variable here'));
    const at = this.gridAt(to);
    if (at) {
      this.c.op('ARRAY_WRITE', this.heap('hp').a, at, this.cell(v, p));
      return;
    }
    const d = this.value(to.o);
    if (d.t.k === 'dict') {
      if (d.t.val && !joinE(d.t.val, v.t)) this.fail(p, L(`이 사전의 값은 ${tname(d.t.val)} 인데 ${tname(v.t)} 을(를) 넣었어요`, `This dictionary holds ${tname(d.t.val)}, but got ${tname(v.t)}`));
      const x = this.guard(this.cell(v, p), [to.i]);
      this.setKey(d.a, this.keyOf(d, to.i), x);
      return this.flush(d.a);
    }
    if (d.t.k === 'set') this.noOrder(to);
    if (d.t.k === 'tup') this.fixedTuple(to);
    const l = this.listValue(to.o, d);
    const x = this.cell(v, p);
    this.c.op('ARRAY_WRITE', l.a, this.index(l.a, to.i), x);
    this.flush(d.a);
  }
  private forLoop(s: Extract<Stmt, { t: 'for' }>): void {
    const c = this.c;
    const top = c.label();
    const next = c.label();
    const end = c.label();
    if (s.it.t === 'list' && s.it.items.some((x) => ['str', 'list', 'tup'].includes(this.infer(x)?.k ?? ''))) {
      // 글자 · 묶음의 목록은 순번으로 골라 넣음
      const items = s.it.items;
      const i = this.slot('w');
      c.op('MOVE32_32', 0, i);
      c.mark(top);
      const go = c.label();
      items.forEach((x, k) => {
        const no = c.label();
        c.op('JR_NEQ32', i, k, { lab: no });
        this.setTo(s.to, this.value(x), x);
        c.op('JR', { lab: go });
        c.mark(no);
        this.release();
      });
      c.op('JR', { lab: end });
      c.mark(go);
      this.loop(s.body, end, next);
      c.mark(next);
      c.op('ADD32', i, 1, i);
      c.op('JR', { lab: top });
      c.mark(end);
      return;
    }
    const q = this.iter(s.it, true);
    this.release();
    c.mark(top);
    q.test(end);
    this.setEach(s.to, q.get(), s);
    this.release();
    this.loop(s.body, end, next);
    c.mark(next);
    q.step();
    this.release();
    c.op('JR', { lab: top });
    c.mark(end);
  }

  /** 글 안의 모든 글자(소리 · 그림 이름 후보) */
  private gather(ss: Stmt[]): void {
    for (const s of eachStmt(ss)) {
      if (s.t === 'def' || s.t === 'class') this.gather(s.body);
      for (const e of stmtExprs(s)) eachExpr(e, (x) => x.t === 'str' && this.texts.push(x));
      const root = (e: Expr): void => {
        while (e.t === 'idx') e = e.o;
        if (e.t === 'name') this.altered.add(e.n);
      };
      for (const x of s.t === 'assign' || s.t === 'del' ? s.to : s.t === 'aug' ? [s.to] : []) if (x.t === 'idx') root(x);
      for (const e of stmtExprs(s)) eachExpr(e, (x) => x.t === 'call' && x.f.t === 'attr' && CHANGES.has(x.f.n) && root(x.f.n === 'shuffle' && x.args[0] ? x.args[0] : x.f.o));
    }
  }
  compile(src: string): PyResult {
    const done = (rbf?: Uint8Array): PyResult => {
      const by = (a: PyProblem, b: PyProblem) => a.line - b.line || a.col - b.col;
      return { rbf, errors: this.errors.sort(by), warnings: this.warnings.sort(by), sensors: this.sensors, media: this.files };
    };
    let ast: Stmt[];
    try {
      ast = parsePython(src);
    } catch (e) {
      this.report(e);
      return done();
    }
    this.gather(ast);
    this.fonts = /\bset_font\b/.test(src);
    this.inline = /\bend\s*=/.test(src);
    this.stalls = /\bstalled\b/.test(src);
    this.collect(ast);
    if (this.errors.length) return done();
    this.inferAll(ast);
    this.multi = [...this.globals.values()].some((i) => (i.t?.k === 'cls' && i.t.n === 'Thread') || (i.t?.k === 'mod' && i.t.n === 'threading'));
    const main: ObjDef = { kind: 'thread', code: this.c, locals: 0 };
    this.objs.push(main);
    // 화면에 글을 쓰는 프로그램은 시작할 때 화면부터 지움 — 브릭이 그리던 화면이 남아 겹쳐 보여서
    // 이어 붙인 브릭 — 재귀 오류 때 · 끝날 때 멈출 모터 층을 미리 앎(모터를 만들기 전에 그 코드가 나올 수 있어서)
    for (const m of src.matchAll(/\bMotor\s*\([^)]*\bbrick\s*=\s*([234])\b/g)) this.motorLayers.add(Number(m[1]) - 1);
    if (/\bprint\s*\(|\.screen\b/.test(src)) {
      this.init.op('UI_DRAW.FILLWINDOW', 0, 0, 0);
      this.init.op('UI_DRAW.UPDATE');
    }
    this.body(ast);
    const spot = (f: Fn) => `${f.def.line}:${f.def.col}`;
    const used = new Set(this.fns.filter((f) => f.called).map(spot));
    for (const f of this.fns) if (!used.has(spot(f)) && this.around(f.outer).every((x) => used.has(spot(x))) && !f.inst && !f.def.n.startsWith('lambda#')) this.warn(f.def, L(`함수 '${f.def.n}' 을(를) 부르는 곳이 없어요 — 실행 파일에 넣지 않았어요`, `Function '${f.def.n}' is never called, so it is left out`));
    for (const c of this.classes) if (!c.made && c.methods.size && !this.classes.some((x) => x.made && [...this.line(x)].includes(c))) this.warn(c.def, L(`class '${c.def.n}' 로 만든 객체가 없어요 — 실행 파일에 넣지 않았어요`, `No object of class '${c.def.n}' is created, so it is left out`));
    // 동시에 도는 일이 다 끝나기를 기다림(서로를 시작할 수 있어 두 번 봄)
    const ths = [...this.threads.values()];
    for (let i = 0; i < Math.min(2, ths.length); i++) for (const t of ths) if (!t.daemon) this.c.op('OBJECT_WAIT', t.id);
    // Pybricks 처럼 프로그램이 끝나면 모터를 멈춤
    if (this.usesMotor) for (const ly of this.motorLayers) this.c.op('OUTPUT_STOP', ly, 15, 0);
    if (ths.some((t) => t.daemon)) this.c.op('PROGRAM_STOP', -1);
    this.c.op('OBJECT_END');
    if (this.errors.length) return done();
    try {
      const merged = new Code();
      merged.raw(...this.init.finish());
      for (const b of this.c.finish()) merged.raw(b);
      main.code = merged;
      return done(buildImage(this.objs, Math.ceil(this.G.size / 4) * 4));
    } catch (e) {
      this.errors.push({ line: 1, col: 0, end: 1, text: L('프로그램이 너무 길어요 — 함수로 나눠 주세요: ', 'The program is too long — split it into functions: ') + (e as Error).message });
      return done();
    }
  }
}

export function compilePython(src: string, opt?: PyOptions): PyResult {
  return new PyCompiler(opt).compile(src);
}
