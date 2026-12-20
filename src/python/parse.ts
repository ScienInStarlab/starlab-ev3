// 파이썬 글 → 문장 나무(AST). 파이썬 문법 가운데 EV3 기본 펌웨어로 옮길 수 있는 부분만 읽고,
// 못 읽는 문법은 '무엇이 안 되는지'를 그 줄에 알려 준다.
import { L } from '../i18n';

export class PyError extends Error {
  constructor(
    readonly line: number,
    readonly col: number,
    msg: string,
    readonly end = col + 1,
  ) {
    super(msg);
  }
}

export interface Pos {
  line: number;
  col: number;
  end: number;
}
export type Expr = Pos &
  (
    | { t: 'num'; v: number; int: boolean }
    | { t: 'str'; v: string }
    | { t: 'fstr'; parts: (string | { e: Expr; spec: string })[] }
    | { t: 'bool'; v: boolean }
    | { t: 'none' }
    /** lam — lambda 식이 있던 자리(이름은 지어 붙임) */
    | { t: 'name'; n: string; lam?: FnDef }
    | { t: 'list'; items: Expr[]; tuple: boolean }
    | { t: 'neg'; e: Expr }
    | { t: 'not'; e: Expr }
    | { t: 'bin'; op: string; l: Expr; r: Expr }
    | { t: 'logic'; op: 'and' | 'or'; l: Expr; r: Expr }
    | { t: 'cmp'; l: Expr; rest: { op: string; e: Expr }[] }
    | { t: 'call'; f: Expr; args: Expr[]; kw: { n: string; e: Expr }[] }
    | { t: 'attr'; o: Expr; n: string }
    | { t: 'idx'; o: Expr; i: Expr }
    | { t: 'slice'; o: Expr; a?: Expr; b?: Expr; c?: Expr }
    /** [e for to in it if …] — to 의 이름은 겹치지 않게 x#3 꼴로 바꿔 둠 */
    /** k 가 있으면 {k: e for …} */
    /** set 이면 {e for …} */
    | { t: 'comp'; k?: Expr; set?: boolean; e: Expr; fors: CompFor[] }
    | { t: 'set'; items: Expr[] }
    | { t: 'dict'; items: { k: Expr; v: Expr }[] }
    | { t: 'cond'; c: Expr; a: Expr; b: Expr }
    /** (이름 := 식) */
    | { t: 'walrus'; to: Pos & { t: 'name'; n: string; lam?: FnDef }; e: Expr }
  );
export interface CompFor {
  to: Expr;
  it: Expr;
  ifs: Expr[];
}
export type ExprOf<T extends Expr['t']> = Extract<Expr, { t: T }>;

export interface Param {
  n: string;
  def?: Expr;
}
export type Stmt = Pos &
  (
    | { t: 'expr'; e: Expr }
    | { t: 'assign'; to: Expr[]; e: Expr }
    | { t: 'aug'; to: Expr; op: string; e: Expr }
    | { t: 'if'; c: Expr; a: Stmt[]; b: Stmt[] }
    | { t: 'while'; c: Expr; body: Stmt[] }
    | { t: 'for'; to: Expr; it: Expr; body: Stmt[] }
    | { t: 'def'; n: string; ps: Param[]; body: Stmt[] }
    | { t: 'class'; n: string; base?: Expr; body: Stmt[] }
    | { t: 'del'; to: Expr[] }
    | { t: 'return'; e?: Expr }
    | { t: 'global' | 'nonlocal'; ns: string[] }
    | { t: 'import'; mod: string; as?: string }
    | { t: 'from'; mod: string; names: { n: string; as?: string }[] }
    | { t: 'break' | 'continue' | 'pass' }
  );
export type FnDef = Extract<Stmt, { t: 'def' }>;
export type ClassDef = Extract<Stmt, { t: 'class' }>;

interface Tok extends Pos {
  k: 'name' | 'num' | 'str' | 'fstr' | 'op' | 'nl' | 'in' | 'out' | 'eof';
  v: string;
}

const KEYWORDS = new Set(
  'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(' '),
);
const OPS = ['**=', '//=', '>>=', '<<=', '...', '!=', '>=', '<=', '==', '->', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**', '//', '<<', '>>', ':='];

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  const lines = src.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const indents = [0];
  let depth = 0;
  let joined = false;
  let last: Tok | undefined;
  const push = (k: Tok['k'], v: string, line: number, col: number, end: number) => out.push((last = { k, v, line, col, end }));
  for (let ln = 0; ln < lines.length; ln++) {
    const s = lines[ln];
    const line = ln + 1;
    let i = 0;
    if (!depth && !joined) {
      let w = 0;
      while (s[i] === ' ' || s[i] === '\t') {
        w = s[i] === '\t' ? (Math.floor(w / 8) + 1) * 8 : w + 1;
        i++;
      }
      if (i >= s.length || s[i] === '#') continue;
      if (w > indents[indents.length - 1]) {
        indents.push(w);
        push('in', '', line, 0, i);
      } else {
        while (w < indents[indents.length - 1]) {
          indents.pop();
          push('out', '', line, 0, i);
        }
        if (w !== indents[indents.length - 1]) throw new PyError(line, 0, L('들여쓰기 칸 수가 위 줄들과 맞지 않아요', 'Indentation does not match any line above'), Math.max(1, i));
      }
    }
    joined = false;
    while (i < s.length) {
      const c = s[i];
      if (c === ' ' || c === '\t' || c === '\f') {
        i++;
        continue;
      }
      if (c === '#') break;
      if (c === '\\' && i === s.length - 1) {
        joined = true;
        break;
      }
      const at = i;
      // 글(따옴표)
      const sm = /^([rRbBuUfF]{0,2})('''|"""|'|")/.exec(s.slice(i));
      if (sm) {
        const pre = sm[1].toLowerCase();
        if (pre.includes('b')) throw new PyError(line, at, L("b'…' (바이트)는 지원하지 않아요", "b'…' (bytes) is not supported"));
        const q = sm[2];
        i += sm[0].length;
        let v = '';
        const startLine = line;
        let cur = s;
        for (;;) {
          if (i >= cur.length) {
            if (q.length === 3 && ln + 1 < lines.length) {
              v += '\n';
              cur = lines[++ln];
              i = 0;
              continue;
            }
            throw new PyError(startLine, at, L('따옴표가 닫히지 않았어요', 'The string is not closed'), s.length);
          }
          if (cur.startsWith(q, i)) {
            i += q.length;
            break;
          }
          if (cur[i] === '\\' && !pre.includes('r') && i + 1 < cur.length) {
            const n = cur[i + 1];
            v += n === 'n' ? '\n' : n === 't' ? '\t' : n === 'r' ? '\r' : n === '0' ? '\0' : /[\\'"]/.test(n) ? n : '\\' + n;
            i += 2;
            continue;
          }
          v += cur[i++];
        }
        push(pre.includes('f') ? 'fstr' : 'str', v, startLine, at, ln + 1 === startLine ? i : s.length);
        if (ln + 1 !== startLine) {
          // 여러 줄 글이 끝난 줄의 나머지를 이어 읽음
          lines[ln] = ' '.repeat(i) + cur.slice(i);
          if (cur.slice(i).trim() === '' || cur.slice(i).trim().startsWith('#')) break;
          throw new PyError(ln + 1, i, L('여러 줄 글 뒤에는 줄을 바꿔 주세요', 'Start a new line after a multi-line string'));
        }
        continue;
      }
      const nm = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(s.slice(i));
      if (nm) {
        i += nm[0].length;
        push('name', nm[0].normalize('NFC'), line, at, i);
        continue;
      }
      const num = /^(0[xX][0-9a-fA-F_]+|0[bB][01_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?)/.exec(s.slice(i));
      if (num) {
        i += num[0].length;
        if (/[\p{L}_]/u.test(s[i] ?? '')) throw new PyError(line, at, L('이름은 숫자로 시작할 수 없어요', 'A name cannot start with a digit'), i + 1);
        push('num', num[0].replace(/_/g, ''), line, at, i);
        continue;
      }
      const op = OPS.find((o) => s.startsWith(o, i)) ?? c;
      if (!/^[-+*/%@&|^~<>()[\]{},:;.=!]/.test(op) || op === '!') throw new PyError(line, at, L(`'${c}' 는 쓸 수 없는 글자예요`, `'${c}' is not allowed here`));
      i += op.length;
      if ('([{'.includes(op)) depth++;
      if (')]}'.includes(op)) depth = Math.max(0, depth - 1);
      push('op', op, line, at, i);
    }
    if (!depth && !joined && last && last.k !== 'nl' && last.k !== 'in' && last.k !== 'out') push('nl', '', line, s.length, s.length + 1);
  }
  const eof = lines.length;
  if (last && last.k !== 'nl') push('nl', '', eof, 0, 1);
  while (indents.length > 1) {
    indents.pop();
    push('out', '', eof, 0, 1);
  }
  push('eof', '', eof, 0, 1);
  return out;
}

const NOT_YET: Record<string, [string, string]> = {
  try: ['try / except 는 지원하지 않아요', 'try / except is not supported'],
  raise: ['raise 는 지원하지 않아요', 'raise is not supported'],
  with: ['with 는 지원하지 않아요', 'with is not supported'],
  assert: ['assert 는 지원하지 않아요', 'assert is not supported'],
  yield: ['yield 는 지원하지 않아요', 'yield is not supported'],
  async: ['async 는 지원하지 않아요', 'async is not supported'],
  await: ['await 는 지원하지 않아요', 'await is not supported'],
};

/** 지어 붙인 이름의 번호(x#1 · lambda#2) — 화면에 보일 때는 # 뒤를 뗌 */
let made = 0;
export const plainName = (s: string): string => s.replace(/#\d+/g, '');
/** 식 안의 이름 바꾸기 */
function rename(e: unknown, from: Map<string, string>): void {
  if (Array.isArray(e)) return e.forEach((x) => rename(x, from));
  if (!e || typeof e !== 'object') return;
  const o = e as Record<string, unknown>;
  if (o.t === 'name' && from.has(o.n as string)) o.n = from.get(o.n as string)!;
  if (o.t === 'def') {
    // lambda 의 자기 칸은 그대로
    const own = new Set((o.ps as Param[]).map((p) => p.n));
    (o.ps as Param[]).forEach((p) => rename(p.def, from));
    from = new Map([...from].filter(([k]) => !own.has(k)));
    return rename(o.body, from);
  }
  for (const k of Object.keys(o)) if (typeof o[k] === 'object') rename(o[k], from);
}

/** 함수 · 클래스를 한 벌 더 — 객체마다 메서드를 따로 만들 때. lambda 이름도 새로 지음 */
export function cloneDef(d: FnDef): FnDef {
  const c = structuredClone(d);
  const go = (e: unknown): void => {
    if (Array.isArray(e)) return e.forEach(go);
    if (!e || typeof e !== 'object') return;
    const o = e as Record<string, unknown>;
    if (o.lam) o.n = (o.lam as FnDef).n = 'lambda#' + ++made;
    for (const k of Object.keys(o)) if (typeof o[k] === 'object') go(o[k]);
  };
  go(c);
  return c;
}

const PREC: Record<string, number> = { '|': 1, '^': 2, '&': 3, '<<': 4, '>>': 4, '+': 5, '-': 5, '*': 6, '/': 6, '//': 6, '%': 6, '@': 6 };

class Parser {
  i = 0;
  constructor(readonly toks: Tok[]) {}
  get p(): Tok {
    return this.toks[this.i];
  }
  fail(msg: string, t: Tok = this.p): never {
    throw new PyError(t.line, t.col, msg, Math.max(t.end, t.col + 1));
  }
  is(v: string): boolean {
    const t = this.p;
    return (t.k === 'op' || (t.k === 'name' && KEYWORDS.has(t.v))) && t.v === v;
  }
  eat(v: string): boolean {
    if (!this.is(v)) return false;
    this.i++;
    return true;
  }
  need(v: string): void {
    if (this.eat(v)) return;
    if (v === ':') {
      // 빠진 콜론은 앞 줄 끝에 표시
      const b = this.toks[this.i - 1] ?? this.p;
      if (this.is('=')) this.fail(L("조건에서 같은지 볼 때는 = 이 아니라 == 예요", 'Use == (not =) to compare values'));
      throw new PyError(b.line, b.end, L("줄 끝에 ':' 이 빠졌어요", "Missing ':' at the end of the line"));
    }
    const got = this.p.k === 'nl' || this.p.k === 'eof' ? L('줄이 끝났어요', 'the line ended') : L(`'${this.p.v}' 이(가) 있어요`, `found '${this.p.v}'`);
    this.fail(L(`여기에 '${v}' 이(가) 있어야 하는데 ${got}`, `Expected '${v}' but ${got}`));
  }
  ident(): Tok {
    const t = this.p;
    if (t.k !== 'name') this.fail(L('여기에 이름이 있어야 해요', 'Expected a name here'));
    if (KEYWORDS.has(t.v)) this.fail(L(`'${t.v}' 은(는) 파이썬이 쓰는 말이라 이름으로 쓸 수 없어요`, `'${t.v}' is a Python keyword and cannot be used as a name`));
    this.i++;
    return t;
  }
  pos(a: Pos, b: Pos = this.toks[this.i - 1]): Pos {
    return { line: a.line, col: a.col, end: b && b.line === a.line ? b.end : a.end };
  }

  file(): Stmt[] {
    const out: Stmt[] = [];
    while (this.p.k !== 'eof') {
      if (this.p.k === 'in') this.fail(L('이 줄은 들여쓰지 않아야 해요', 'Unexpected indent'));
      this.stmt(out);
    }
    return out;
  }
  block(): Stmt[] {
    this.need(':');
    const out: Stmt[] = [];
    if (this.p.k !== 'nl') {
      this.simpleLine(out);
      return out;
    }
    this.i++;
    if ((this.p.k as string) !== 'in') this.fail(L("':' 다음 줄은 안쪽으로 들여써야 해요 (빈칸 4개)", "The line after ':' must be indented (4 spaces)"));
    this.i++;
    while (!['out', 'eof'].includes(this.p.k)) {
      if ((this.p.k as string) === 'in') this.fail(L('이 줄은 위 줄과 들여쓰기가 달라요', 'Unexpected indent'));
      this.stmt(out);
    }
    if ((this.p.k as string) === 'out') this.i++;
    return out;
  }
  stmt(out: Stmt[]): void {
    const s = this.p;
    if (s.k === 'name') {
      const bad = NOT_YET[s.v];
      if (bad) this.fail(L(bad[0], bad[1]));
      if (s.v === 'else' || s.v === 'elif') this.fail(L(`짝이 되는 if 가 없어요 — ${s.v} 의 들여쓰기를 if 와 맞춰 주세요`, `No matching if — line up '${s.v}' with its 'if'`));
    }
    if (this.is('@')) this.fail(L('데코레이터(@)는 지원하지 않아요', 'Decorators (@) are not supported'));
    if (this.is('if')) {
      out.push(this.ifStmt());
      return;
    }
    if (this.eat('while')) {
      const c = this.expr();
      const p = this.pos(s);
      this.loopElse(out, { t: 'while', c, body: this.block(), ...p }, p);
      return;
    }
    if (this.eat('for')) {
      const to = this.target();
      this.need('in');
      const it = this.exprList();
      const p = this.pos(s);
      this.loopElse(out, { t: 'for', to, it, body: this.block(), ...p }, p);
      return;
    }
    if (this.isMatch()) return this.match(out);
    if (this.eat('class')) {
      out.push(this.classDef(s));
      return;
    }
    if (this.eat('def')) {
      const n = this.ident().v;
      this.need('(');
      const ps: Param[] = [];
      while (!this.is(')')) {
        if (this.is('*') || this.is('**')) this.fail(L('*args · **kwargs 는 지원하지 않아요', '*args / **kwargs are not supported'));
        const t = this.ident();
        if (ps.some((x) => x.n === t.v)) this.fail(L(`'${t.v}' 이(가) 두 번 있어요`, `'${t.v}' appears twice`), t);
        if (this.eat(':')) this.expr();
        const def = this.eat('=') ? this.expr() : undefined;
        if (!def && ps.some((x) => x.def)) this.fail(L('기본값이 있는 칸 뒤에는 기본값이 없는 칸을 둘 수 없어요', 'A parameter without a default cannot follow one with a default'), t);
        ps.push({ n: t.v, def });
        if (!this.eat(',')) break;
      }
      this.need(')');
      if (this.eat('->')) this.expr();
      const p = this.pos(s);
      out.push({ t: 'def', n, ps, body: this.block(), ...p });
      return;
    }
    this.simpleLine(out);
  }
  classDef(s: Tok): Stmt {
    const n = this.ident().v;
    let base: Expr | undefined;
    if (this.eat('(')) {
      if (!this.is(')')) base = this.expr();
      if (this.is(',')) this.fail(L('물려받는 클래스는 하나만 쓸 수 있어요', 'A class can inherit from only one class'));
      this.need(')');
    }
    const p = this.pos(s);
    const body = this.block();
    for (const b of body) {
      const bad = (m: string): never => {
        throw new PyError(b.line, b.col, m, b.end);
      };
      if (b.t === 'def') {
        if (/^__\w+__$/.test(b.n) && !['__init__', '__str__', '__repr__'].includes(b.n)) bad(L(`${b.n} 은(는) 아직 지원하지 않아요 — __init__ · __str__ 만 돼요`, `${b.n} is not supported yet — only __init__ and __str__`));
        if (!b.ps.length || b.ps[0].def) bad(L(`메서드 '${b.n}' 의 첫 칸에는 self 를 적어 주세요 — def ${b.n}(self):`, `Put self first in method '${b.n}' — def ${b.n}(self):`));
      } else if (b.t === 'assign' ? b.to.some((x) => x.t !== 'name') : b.t !== 'pass' && !(b.t === 'expr' && b.e.t === 'str')) bad(L('class 바로 안에는 메서드(def)와 변수 = 값 만 둘 수 있어요', 'Only methods (def) and name = value lines can go directly inside a class'));
    }
    return { t: 'class', n, base, body, ...p };
  }
  /** 반복문의 else — break 없이 끝났을 때만. break 했는지 적어 두는 변수로 바꿔 둠 */
  private loopElse(out: Stmt[], s: Stmt & { t: 'while' | 'for' }, p: Pos): void {
    if (!this.eat('else')) {
      out.push(s);
      return;
    }
    const b = this.block();
    const n = 'else#' + ++made;
    const set = (v: boolean): Stmt => ({ t: 'assign', to: [{ t: 'name', n, ...p }], e: { t: 'bool', v, ...p }, ...p });
    let any = false;
    const go = (ss: Stmt[]): Stmt[] =>
      ss.flatMap((x) => {
        if (x.t === 'if') return [{ ...x, a: go(x.a), b: go(x.b) }];
        if (x.t !== 'break') return [x];
        any = true;
        return [set(true), x];
      });
    const body = go(s.body);
    if (!any) out.push(s, ...b);
    else out.push(set(false), { ...s, body }, { t: 'if', c: { t: 'not', e: { t: 'name', n, ...p }, ...p }, a: b, b: [], ...p });
  }
  /** match · case → if · elif. match 는 이름으로도 쓸 수 있는 말이라 줄 끝이 ':' 인지 봄 */
  private isMatch(): boolean {
    if (this.p.k !== 'name' || this.p.v !== 'match') return false;
    let j = this.i + 1;
    if (this.toks[j].k === 'nl' || (this.toks[j].k === 'op' && /^[=.,:)]$|^.=$/.test(this.toks[j].v))) return false;
    while (!['nl', 'eof'].includes(this.toks[j].k)) j++;
    return this.toks[j - 1].v === ':' && this.toks[j + 1]?.k === 'in' && this.toks[j + 2]?.v === 'case';
  }
  private match(out: Stmt[]): void {
    const s = this.p;
    this.i++;
    const x = this.exprList();
    const p = this.pos(s);
    let on = x;
    if (x.t !== 'name') {
      on = { t: 'name', n: 'match#' + ++made, ...p };
      out.push({ t: 'assign', to: [on], e: x, ...p });
    }
    this.need(':');
    this.i += 2; // 줄 끝 · 들여쓰기
    const cases: { c?: Expr; body: Stmt[]; p: Pos }[] = [];
    while (this.p.k === 'name' && this.p.v === 'case') {
      const a = this.p;
      this.i++;
      const { c, to } = this.pattern(on);
      let cond = c;
      let put = to;
      if (this.eat('if')) {
        const g = this.expr();
        // if 조건이 그 이름을 쓰므로 조건보다 먼저 넣음
        const let_ = to.map((y): Expr => ({ t: 'cmp', l: { t: 'walrus', to: y.to, e: y.e, ...p }, rest: [{ op: '==', e: y.to }], ...p }));
        cond = [...(c ? [c] : []), ...let_, g].reduce((l, r): Expr => ({ t: 'logic', op: 'and', l, r, ...p }));
        put = [];
      }
      const q = this.pos(a);
      const body = this.block();
      if (cases.some((y) => !y.c)) throw new PyError(a.line, a.col, L('case _ 는 맨 뒤에 한 번만 쓸 수 있어요', 'case _ must be the last case'), a.end);
      cases.push({ c: cond, body: [...put.map((y): Stmt => ({ t: 'assign', to: [y.to], e: y.e, ...q })), ...body], p: q });
    }
    if (this.p.k !== 'out') this.fail(L('match 안에는 case … : 만 올 수 있어요', 'Only case … : lines can go inside match'));
    this.i++;
    let rest: Stmt[] = [];
    for (const c of cases.reverse()) rest = c.c ? [{ t: 'if', c: c.c, a: c.body, b: rest, ...c.p }] : c.body;
    out.push(...rest);
  }
  /** case 뒤의 꼴 → 조건 + 넣을 이름들 */
  private pattern(on: Expr, top = true): { c?: Expr; to: { to: ExprOf<'walrus'>['to']; e: Expr }[] } {
    const s = this.p;
    const one = (): { c?: Expr; to: { to: ExprOf<'walrus'>['to']; e: Expr }[] } => {
      const t = this.p;
      const nx = this.toks[this.i + 1];
      if (t.k === 'name' && !KEYWORDS.has(t.v) && !(nx?.k === 'op' && (nx.v === '.' || nx.v === '('))) {
        this.i++;
        return { to: t.v === '_' ? [] : [{ to: { t: 'name', n: t.v, ...this.pos(t, t) }, e: on }] };
      }
      if (this.is('(') || this.is('[')) {
        const close = this.is('(') ? ')' : ']';
        this.i++;
        return this.parts(on, close);
      }
      if (this.is('{') || this.is('*') || (nx?.k === 'op' && nx.v === '(')) this.fail(L('case 에는 숫자 · 글자 · Color.RED 같은 값 · (값, 값) · 이름 · _ 만 쓸 수 있어요', 'case can only use numbers, text, values like Color.RED, (value, value), a name or _'));
      const v = this.unary();
      return { c: { t: 'cmp', l: { ...on }, rest: [{ op: '==', e: v }], ...this.pos(s) }, to: [] };
    };
    let r = one();
    while (this.is('|')) {
      const b = this.p;
      this.i++;
      const y = one();
      if (r.to.length || y.to.length || !r.c || !y.c) this.fail(L("'|' 로 묶은 case 에는 이름 · _ 를 쓸 수 없어요", "Names and _ cannot be used in a case joined with '|'"), b);
      r = { c: { t: 'logic', op: 'or', l: r.c!, r: y.c!, ...this.pos(s) }, to: [] };
    }
    if (top && this.is(',')) {
      this.i = this.toks.indexOf(s);
      return this.parts(on, '');
    }
    if (top && this.eat('as')) r.to.push({ to: { t: 'name', n: this.ident().v, ...this.pos(s) }, e: on });
    return r;
  }
  /** (꼴, 꼴, …) — 칸 수가 같고 칸마다 맞아야 함 */
  private parts(on: Expr, close: string): { c?: Expr; to: { to: ExprOf<'walrus'>['to']; e: Expr }[] } {
    const s = this.p;
    const cs: Expr[] = [];
    const to: { to: ExprOf<'walrus'>['to']; e: Expr }[] = [];
    let n = 0;
    let comma = false;
    while (close ? !this.is(close) : !this.is(':') && !this.is('if')) {
      const p = this.pos(this.p, this.p);
      const r = this.pattern({ t: 'idx', o: { ...on }, i: { t: 'num', v: n++, int: true, ...p }, ...p }, false);
      if (r.c) cs.push(r.c);
      to.push(...r.to);
      if (!this.eat(',')) break;
      comma = true;
    }
    if (close) this.need(close);
    const p = this.pos(s);
    if (close === ')' && n === 1 && !comma) this.fail(L('case ( ) 안에는 값을 두 개 넘게 적어 주세요', 'Write two or more values inside case ( )'), s);
    const len: Expr = { t: 'cmp', l: { t: 'call', f: { t: 'name', n: 'len', ...p }, args: [{ ...on }], kw: [], ...p }, rest: [{ op: '==', e: { t: 'num', v: n, int: true, ...p } }], ...p };
    return { c: [len, ...cs].reduce((l, r): Expr => ({ t: 'logic', op: 'and', l, r, ...p })), to };
  }
  ifStmt(): Stmt {
    const s = this.p;
    this.i++;
    const c = this.expr();
    const p = this.pos(s);
    const a = this.block();
    let b: Stmt[] = [];
    if (this.is('elif')) b = [this.ifStmt()];
    else if (this.eat('else')) b = this.block();
    return { t: 'if', c, a, b, ...p };
  }
  simpleLine(out: Stmt[]): void {
    for (;;) {
      out.push(this.simple());
      if (!this.eat(';')) break;
      if (this.p.k === 'nl') break;
    }
    if (this.p.k !== 'nl') {
      if (this.is(':')) this.fail(L("여기에 ':' 은 올 수 없어요", "Unexpected ':'"));
      this.fail(L(`'${this.p.v}' 앞에서 문장이 끊겼어요 — 빠진 기호나 오타가 있는지 봐 주세요`, `Unexpected '${this.p.v}' — check for a missing symbol or a typo`));
    }
    this.i++;
  }
  simple(): Stmt {
    const s = this.p;
    for (const k of ['break', 'continue', 'pass'] as const) if (this.eat(k)) return { t: k, ...this.pos(s) };
    if (s.k === 'name' && NOT_YET[s.v]) this.fail(L(NOT_YET[s.v][0], NOT_YET[s.v][1]));
    if (this.eat('return')) {
      const e = this.p.k === 'nl' || this.is(';') ? undefined : this.exprList();
      return { t: 'return', e, ...this.pos(s) };
    }
    if (this.eat('del')) {
      const e = this.exprList();
      const to = e.t === 'list' ? e.items : [e];
      if (to.length === 1 && to[0].t === 'slice') return this.splice(to[0], { t: 'list', items: [], tuple: false, ...this.pos(s) }, this.pos(s));
      for (const x of to) if (x.t !== 'idx') throw new PyError(x.line, x.col, L('del 은 사전 · 목록의 한 칸에만 쓸 수 있어요 — del d[키]', 'del only works on one item of a dictionary or list — del d[key]'), x.end);
      return { t: 'del', to, ...this.pos(s) };
    }
    for (const t of ['global', 'nonlocal'] as const)
      if (this.eat(t)) {
        const ns = [this.ident().v];
        while (this.eat(',')) ns.push(this.ident().v);
        return { t, ns, ...this.pos(s) };
      }
    if (this.eat('import')) {
      const mod = this.dotted();
      const as = this.eat('as') ? this.ident().v : undefined;
      if (this.is(',')) this.fail(L('import 는 한 줄에 하나씩 써 주세요', 'Write one import per line'));
      return { t: 'import', mod, as, ...this.pos(s) };
    }
    if (this.eat('from')) {
      const mod = this.dotted();
      this.need('import');
      const names: { n: string; as?: string }[] = [];
      if (this.eat('*')) names.push({ n: '*' });
      else {
        const par = this.eat('(');
        do {
          if (par && this.is(')')) break;
          const n = this.ident().v;
          names.push({ n, as: this.eat('as') ? this.ident().v : undefined });
        } while (this.eat(','));
        if (par) this.need(')');
      }
      return { t: 'from', mod, names, ...this.pos(s) };
    }
    const e = this.exprList();
    if (this.eat(':')) {
      // 변수 설명(x: int = 5) — 꼴 이름은 쓰지 않음
      this.expr();
      if (!this.eat('=')) return { t: 'pass', ...this.pos(s) };
      return { t: 'assign', to: [this.asTarget(e)], e: this.exprList(), ...this.pos(s) };
    }
    if (this.is('=')) {
      const all = [e];
      while (this.eat('=')) all.push(this.exprList());
      const v = all.pop()!;
      if (all.length === 1 && e.t === 'slice') return this.splice(e, v, this.pos(s));
      return { t: 'assign', to: all.map((x) => this.asTarget(x)), e: v, ...this.pos(s) };
    }
    const m = this.p.k === 'op' && /^(\*\*|\/\/|[-+*/%&|^]|<<|>>)=$/.exec(this.p.v);
    if (m) {
      this.i++;
      if (e.t !== 'name' && e.t !== 'idx' && e.t !== 'attr') throw new PyError(e.line, e.col, L('여기에는 변수가 와야 해요', 'Expected a variable here'), e.end);
      return { t: 'aug', to: e, op: m[1], e: this.exprList(), ...this.pos(s) };
    }
    return { t: 'expr', e, ...this.pos(s) };
  }
  /** a[i:j] = b → a = a[:i] + b + a[j:] */
  private splice(x: ExprOf<'slice'>, v: Expr, p: Pos): Stmt {
    if (x.c) throw new PyError(x.c.line, x.c.col, L('간격이 있는 자르기에는 값을 넣을 수 없어요', 'Cannot assign to a slice with a step'), x.c.end);
    if (x.o.t !== 'name' && x.o.t !== 'attr' && x.o.t !== 'idx') throw new PyError(x.line, x.col, L('여기에는 변수가 와야 해요', 'Expected a variable here'), x.end);
    const add = (l: Expr, r: Expr): Expr => ({ t: 'bin', op: '+', l, r, ...p });
    let e: Expr = v;
    if (x.a) e = add({ t: 'slice', o: structuredClone(x.o), b: x.a, ...p }, e);
    if (x.b) e = add(e, { t: 'slice', o: structuredClone(x.o), a: x.b, ...p });
    if (e === v) e = add(v, { t: 'list', items: [], tuple: false, ...p });
    return { t: 'assign', to: [x.o], e, ...p };
  }
  dotted(): string {
    let s = this.ident().v;
    while (this.eat('.')) s += '.' + this.ident().v;
    return s;
  }
  asTarget(e: Expr): Expr {
    if ((e.t === 'name' && !e.lam) || e.t === 'idx' || e.t === 'attr') return e;
    if (e.t === 'slice') throw new PyError(e.line, e.col, L('자른 자리에 넣기는 a[1:3] = [ … ] 한 줄로만 쓸 수 있어요', 'Slice assignment only works as a single line like a[1:3] = [ … ]'), e.end);
    if (e.t === 'list') {
      e.items.forEach((x) => this.asTarget(x));
      return e;
    }
    throw new PyError(e.line, e.col, L("'=' 왼쪽에는 변수 이름이 와야 해요 (같은지 볼 때는 ==)", "The left side of '=' must be a variable (use == to compare)"), e.end);
  }
  target(): Expr {
    const s = this.p;
    const one = (): Expr => {
      // for i, (a, b) in …
      if (this.eat('(')) {
        const t = this.target();
        this.need(')');
        return t;
      }
      const t = this.ident();
      return { t: 'name', n: t.v, ...this.pos(t, t) };
    };
    const items = [one()];
    while (this.eat(',')) items.push(one());
    return items.length === 1 ? items[0] : { t: 'list', items, tuple: true, ...this.pos(s) };
  }

  // ── 식 ─────────────────────────────
  exprList(): Expr {
    const s = this.p;
    const e = this.expr();
    if (!this.is(',')) return e;
    const items = [e];
    while (this.eat(',')) {
      if (this.p.k === 'nl' || this.is('=') || this.is(':')) break;
      items.push(this.expr());
    }
    return { t: 'list', items, tuple: true, ...this.pos(s) };
  }
  expr(): Expr {
    const s = this.p;
    const nx = this.toks[this.i + 1];
    if (s.k === 'name' && nx?.k === 'op' && nx.v === ':=') {
      this.ident();
      this.i++;
      const to = { t: 'name' as const, n: s.v, ...this.pos(s, s) };
      return { t: 'walrus', to, e: this.expr(), ...this.pos(s) };
    }
    if (this.eat('lambda')) return this.lambda(s);
    const a = this.or();
    if (!this.eat('if')) return a;
    const c = this.or();
    this.need('else');
    const b = this.expr();
    return { t: 'cond', c, a, b, ...this.pos(s) };
  }
  lambda(s: Tok): Expr {
    const ps: Param[] = [];
    while (!this.is(':')) {
      if (this.is('*') || this.is('**')) this.fail(L('*args · **kwargs 는 지원하지 않아요', '*args / **kwargs are not supported'));
      const t = this.ident();
      if (ps.some((x) => x.n === t.v)) this.fail(L(`'${t.v}' 이(가) 두 번 있어요`, `'${t.v}' appears twice`), t);
      const def = this.eat('=') ? this.expr() : undefined;
      if (!def && ps.some((x) => x.def)) this.fail(L('기본값이 있는 칸 뒤에는 기본값이 없는 칸을 둘 수 없어요', 'A parameter without a default cannot follow one with a default'), t);
      ps.push({ n: t.v, def });
      if (!this.eat(',')) break;
    }
    this.need(':');
    const e = this.expr();
    const p = this.pos(s);
    const n = 'lambda#' + ++made;
    return { t: 'name', n, lam: { t: 'def', n, ps, body: [{ t: 'return', e, line: e.line, col: e.col, end: e.end }], ...p }, ...p };
  }
  /** 값 뒤의 for … in … if … 를 읽어 한 줄 목록으로 */
  comp(e: Expr, s: Tok, k?: Expr): Expr {
    const fors: CompFor[] = [];
    const from = new Map<string, string>();
    while (this.eat('for')) {
      const to = this.target();
      this.need('in');
      const it = this.or();
      rename(it, from); // 앞 for 의 변수는 쓸 수 있음
      const names = (x: Expr): void => {
        if (x.t === 'list') x.items.forEach(names);
        else if (x.t === 'name') from.set(x.n, `${x.n}#${++made}`);
      };
      names(to);
      rename(to, from);
      const ifs: Expr[] = [];
      while (this.eat('if')) ifs.push(this.or());
      rename(ifs, from);
      fors.push({ to, it, ifs });
    }
    rename(e, from);
    rename(k, from);
    return { t: 'comp', k, e, fors, ...this.pos(s) };
  }
  or(): Expr {
    const s = this.p;
    let l = this.and();
    while (this.eat('or')) l = { t: 'logic', op: 'or', l, r: this.and(), ...this.pos(s) };
    return l;
  }
  and(): Expr {
    const s = this.p;
    let l = this.not();
    while (this.eat('and')) l = { t: 'logic', op: 'and', l, r: this.not(), ...this.pos(s) };
    return l;
  }
  not(): Expr {
    const s = this.p;
    if (this.eat('not')) return { t: 'not', e: this.not(), ...this.pos(s) };
    return this.cmp();
  }
  cmp(): Expr {
    const s = this.p;
    const l = this.bin(1);
    const rest: { op: string; e: Expr }[] = [];
    for (;;) {
      let op = '';
      for (const o of ['==', '!=', '<=', '>=', '<', '>']) if (this.eat(o)) op = o;
      if (!op && this.eat('in')) op = 'in';
      else if (!op && this.eat('is')) op = this.eat('not') ? '!=' : '==';
      else if (!op && this.is('not')) {
        this.i++;
        this.need('in');
        op = 'not in';
      }
      if (!op) break;
      rest.push({ op, e: this.bin(1) });
    }
    return rest.length ? { t: 'cmp', l, rest, ...this.pos(s) } : l;
  }
  bin(min: number): Expr {
    const s = this.p;
    let l = this.unary();
    for (;;) {
      const t = this.p;
      const pr = t.k === 'op' ? PREC[t.v] : undefined;
      if (!pr || pr < min) return l;
      if (t.v === '@') this.fail(L("'@' 계산은 지원하지 않아요", "'@' is not supported"));
      this.i++;
      const r = this.bin(pr + 1);
      l = t.v === '%' && l.t === 'str' ? this.percent(l.v, r, this.pos(s)) : { t: 'bin', op: t.v, l, r, ...this.pos(s) };
    }
  }
  unary(): Expr {
    const s = this.p;
    if (this.eat('-')) {
      const e = this.unary();
      return e.t === 'num' ? { ...e, v: -e.v, ...this.pos(s) } : { t: 'neg', e, ...this.pos(s) };
    }
    if (this.eat('+')) return this.unary();
    if (this.is('~')) this.fail(L("'~' 계산은 지원하지 않아요", "'~' is not supported"));
    const b = this.postfix();
    if (this.eat('**')) {
      const r = this.unary();
      return { t: 'bin', op: '**', l: b, r, ...this.pos(s) };
    }
    return b;
  }
  postfix(): Expr {
    const s = this.p;
    let e = this.atom();
    for (;;) {
      if (this.eat('.')) e = { t: 'attr', o: e, n: this.ident().v, ...this.pos(s) };
      else if (this.eat('(')) {
        const args: Expr[] = [];
        const kw: { n: string; e: Expr }[] = [];
        while (!this.is(')')) {
          if (this.is('*') || this.is('**')) this.fail(L('* 로 펼쳐 넣기는 지원하지 않아요', 'Unpacking with * is not supported'));
          const t = this.p;
          const nx = this.toks[this.i + 1];
          if (t.k === 'name' && !KEYWORDS.has(t.v) && nx?.k === 'op' && nx.v === '=') {
            this.i += 2;
            kw.push({ n: t.v, e: this.expr() });
          } else {
            if (kw.length) this.fail(L('이름을 붙인 값(a=1) 뒤에는 이름 없는 값을 둘 수 없어요', 'A positional value cannot follow a named one (a=1)'));
            const x = this.expr();
            args.push(this.is('for') ? this.comp(x, t) : x);
          }
          if (!this.eat(',')) break;
        }
        this.need(')');
        e = this.sugar({ t: 'call', f: e, args, kw, ...this.pos(s) });
      } else if (this.eat('[')) {
        const part = () => (this.is(':') || this.is(']') ? undefined : this.expr());
        let a = part();
        if (a && this.is(',')) {
          // d[x, y] = d[(x, y)]
          const items = [a];
          while (this.eat(',')) if (!this.is(']')) items.push(this.expr());
          a = { t: 'list', items, tuple: true, ...this.pos(s) };
        }
        if (this.eat(':')) {
          const b = part();
          const c = this.eat(':') ? part() : undefined;
          this.need(']');
          e = { t: 'slice', o: e, a, b, c, ...this.pos(s) };
          continue;
        }
        if (!a) this.fail(L('[ ] 안에 순번을 적어 주세요', 'Write an index inside [ ]'));
        this.need(']');
        e = { t: 'idx', o: e, i: a!, ...this.pos(s) };
      } else return e;
    }
  }
  /** '%d cm' % x → f 글로 */
  private percent(src: string, r: Expr, p: Pos): Expr {
    const vs = r.t === 'list' && r.tuple ? r.items : [r];
    const parts: (string | { e: Expr; spec: string })[] = [];
    let last = 0;
    let n = 0;
    const bad = (m: string): never => {
      throw new PyError(p.line, p.col, m, p.end);
    };
    const plain = (s: string) => {
      if (s.includes('%')) bad(L("글자 안의 % 를 읽지 못했어요 — %d · %s · %.2f · %5d 꼴로 적고, % 글자는 %% 로 적어 주세요", 'Could not read the % in the text — use %d, %s, %.2f or %5d, and write %% for a percent sign'));
      if (s) parts.push(s);
    };
    for (const m of src.matchAll(/%%|%(-)?(\+)?(0)?(\d+)?(?:\.(\d+))?([dsf])/g)) {
      plain(src.slice(last, m.index));
      last = m.index! + m[0].length;
      if (m[0] === '%%') {
        parts.push('%');
        continue;
      }
      const v = vs[n++];
      if (!v) bad(L(`${m[0]} 자리에 넣을 값이 빠졌어요`, `There is no value for ${m[0]}`));
      const [, left, plus, zero, width, dec, ty] = m;
      const e: Expr = ty === 'd' ? { t: 'call', f: { t: 'name', n: 'int', ...p }, args: [v], kw: [], ...p } : v;
      const w = width ? (left ? '<' : '>') + width : '';
      parts.push({ e, spec: ty === 'f' ? (zero && width ? (plus ?? '') + '0' + width : (width ? (left ? '<' : '>') : '') + (plus ?? '') + (width ?? '')) + `.${dec ?? 4}f` : ty === 'd' ? (zero && width ? (plus ?? '') + '0' + width : (width ? (left ? '<' : '>') : '') + (plus ?? '') + (width ?? '')) : w });
    }
    plain(src.slice(last));
    if (n < vs.length) bad(L(`글자 안의 % 자리는 ${n}개인데 값은 ${vs.length}개예요`, `The text has ${n} % places but ${vs.length} values`));
    return { t: 'fstr', parts, ...p };
  }
  /** map · filter 는 한 줄 목록으로, '…{}'.format( ) 은 f 글로 바꿔 둠 */
  private sugar(e: ExprOf<'call'>): Expr {
    const p: Pos = { line: e.line, col: e.col, end: e.end };
    const f = e.f;
    // key=len 처럼 바로 적은 내장 함수는 lambda 로
    if ((f.t === 'name' && f.n === 'sorted') || (f.t === 'attr' && f.n === 'sort')) {
      for (const k of e.kw) {
        const b = k.e;
        if (k.n !== 'key' || b.t !== 'name' || !['len', 'abs', 'int', 'float'].includes(b.n) || this.toks.some((t, i) => t.v === b.n && this.toks[i - 1]?.v === 'def')) continue;
        const n = 'lambda#' + ++made;
        const call: Expr = { t: 'call', f: b, args: [{ t: 'name', n: 'v', ...p }], kw: [], ...p };
        k.e = { t: 'name', n, lam: { t: 'def', n, ps: [{ n: 'v' }], body: [{ t: 'return', e: call, ...p }], ...p }, ...p };
      }
    }
    if (f.t === 'name' && (f.n === 'map' || f.n === 'filter') && e.args.length >= 2 && !e.kw.length && (f.n === 'map' || e.args.length === 2)) {
      // 같은 이름으로 내 함수 · 변수를 만들었으면 그것
      if (this.toks.some((t, i) => t.k === 'name' && t.v === f.n && (this.toks[i - 1]?.v === 'def' || this.toks[i + 1]?.v === '='))) return e;
      const [fn, ...its] = e.args;
      const xs = its.map((): Expr => ({ t: 'name', n: 'x#' + ++made, ...p }));
      const to: Expr = xs.length > 1 ? { t: 'list', items: xs, tuple: true, ...p } : xs[0];
      const it: Expr = its.length > 1 ? { t: 'call', f: { t: 'name', n: 'zip', ...p }, args: its, kw: [], ...p } : its[0];
      const use = (): Expr[] => xs.map((x) => ({ ...x }));
      const call: Expr = { t: 'call', f: fn, args: use(), kw: [], ...p };
      if (f.n === 'map') return { t: 'comp', e: call, fors: [{ to, it, ifs: [] }], ...p };
      return { t: 'comp', e: use()[0], fors: [{ to, it, ifs: [fn.t === 'none' ? use()[0] : call] }], ...p };
    }
    if (f.t === 'attr' && f.n === 'format' && f.o.t === 'str') {
      const parts: (string | { e: Expr; spec: string })[] = [];
      const src = f.o.v;
      let auto = 0;
      let last = 0;
      const bad = (): never => {
        throw new PyError(p.line, p.col, L("format( ) 의 { } 를 읽지 못했어요 — {} · {0} · {이름} · {:.2f} 꼴로 적어 주세요", 'Could not read the { } in format( ) — use {}, {0}, {name} or {:.2f}'), p.end);
      };
      const plain = (s: string): void => {
        if (/[{}]/.test(s)) bad();
        if (s) parts.push(s);
      };
      for (const m of src.matchAll(/\{\{|\}\}|\{([^{}:]*)(?::([^{}]*))?\}/g)) {
        plain(src.slice(last, m.index));
        last = m.index! + m[0].length;
        if (m[0] === '{{' || m[0] === '}}') {
          parts.push(m[0][0]);
          continue;
        }
        const v = m[1] === '' ? e.args[auto++] : /^\d+$/.test(m[1]) ? e.args[Number(m[1])] : e.kw.find((k) => k.n === m[1])?.e;
        if (!v) throw new PyError(p.line, p.col, L(`format( ) 에 ${m[0]} 자리에 넣을 값이 빠졌어요`, `format( ) is missing a value for ${m[0]}`), p.end);
        parts.push({ e: v, spec: m[2] ?? '' });
      }
      plain(src.slice(last));
      return { t: 'fstr', parts, ...p };
    }
    return e;
  }
  atom(): Expr {
    const s = this.p;
    this.i++;
    if (s.k === 'num') {
      const int = /^(0[xXbB]|\d+$)/.test(s.v);
      const v = Number(s.v);
      if (int && Math.abs(v) > 2147483647) this.fail(L('정수는 21억(2147483647)까지만 쓸 수 있어요', 'Integers are limited to 2147483647'), s);
      return { t: 'num', v, int, ...this.pos(s, s) };
    }
    if (s.k === 'str' || s.k === 'fstr') {
      const parts: (string | { e: Expr; spec: string })[] = [];
      let t = s;
      let f = false;
      for (;;) {
        if (t.k === 'fstr') {
          f = true;
          parts.push(...fparts(t));
        } else parts.push(t.v);
        if (this.p.k !== 'str' && this.p.k !== 'fstr') break;
        t = this.p;
        this.i++;
      }
      return f ? { t: 'fstr', parts, ...this.pos(s) } : { t: 'str', v: parts.join(''), ...this.pos(s) };
    }
    if (s.k === 'name') {
      if (s.v === 'True' || s.v === 'False') return { t: 'bool', v: s.v === 'True', ...this.pos(s, s) };
      if (s.v === 'None') return { t: 'none', ...this.pos(s, s) };
      if (NOT_YET[s.v]) this.fail(L(NOT_YET[s.v][0], NOT_YET[s.v][1]), s);
      if (KEYWORDS.has(s.v)) this.fail(L(`'${s.v}' 은(는) 여기에 올 수 없어요`, `'${s.v}' is not allowed here`), s);
      return { t: 'name', n: s.v, ...this.pos(s, s) };
    }
    if (s.k === 'op' && (s.v === '(' || s.v === '[')) {
      const close = s.v === '(' ? ')' : ']';
      const items: Expr[] = [];
      let comma = false;
      while (!this.is(close)) {
        items.push(this.expr());
        if (this.is('for') && items.length === 1 && !comma) {
          const c = this.comp(items[0], s);
          this.need(close);
          return c;
        }
        if (!this.eat(',')) break;
        comma = true;
      }
      this.need(close);
      if (s.v === '(' && items.length === 1 && !comma) return items[0];
      return { t: 'list', items, tuple: s.v === '(', ...this.pos(s) };
    }
    if (s.k === 'op' && s.v === '{') {
      const items: { k: Expr; v: Expr }[] = [];
      while (!this.is('}')) {
        const k = this.expr();
        if (!items.length && !this.is(':')) {
          // 집합 {1, 2} · {x for …}
          if (this.is('for')) {
            const c = this.comp(k, s);
            this.need('}');
            return { ...c, set: true } as Expr;
          }
          const vs = [k];
          while (this.eat(',') && !this.is('}')) vs.push(this.expr());
          if (this.is(':')) this.fail(L("{ } 안에 '키: 값' 과 값만 적은 것이 섞여 있어요", "Do not mix 'key: value' and plain values inside { }"));
          this.need('}');
          return { t: 'set', items: vs, ...this.pos(s) };
        }
        if (!this.is(':')) this.fail(L("사전의 { } 안에는  키: 값  을 적어 주세요", 'Write  key: value  inside a dictionary { }'));
        this.i++;
        const v = this.expr();
        if (this.is('for') && !items.length) {
          const c = this.comp(v, s, k);
          this.need('}');
          return c;
        }
        items.push({ k, v });
        if (!this.eat(',')) break;
      }
      this.need('}');
      return { t: 'dict', items, ...this.pos(s) };
    }
    if (s.k === 'nl' || s.k === 'eof') this.fail(L('줄이 끝났는데 값이 빠졌어요', 'The line ended but a value is missing'), s);
    this.fail(L(`'${s.v}' 자리에 값이 있어야 해요`, `Expected a value instead of '${s.v}'`), s);
  }
}

/** f'…{식:꼴}…' 나누기 */
function fparts(t: Tok): (string | { e: Expr; spec: string })[] {
  const out: (string | { e: Expr; spec: string })[] = [];
  const s = t.v;
  let cur = '';
  const bad = (m: string): never => {
    throw new PyError(t.line, t.col, m, t.end);
  };
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{' && s[i + 1] === '{') cur += s[++i];
    else if (s[i] === '}' && s[i + 1] === '}') cur += s[++i];
    else if (s[i] === '}') bad(L("f'…' 안의 } 짝이 맞지 않아요", "Unmatched } in the f-string"));
    else if (s[i] === '{') {
      let d = 0;
      let spec = -1;
      let j = i + 1;
      let quote = '';
      for (; j < s.length; j++) {
        const c = s[j];
        if (quote) {
          if (c === quote) quote = '';
        } else if (c === '"' || c === "'") quote = c;
        else if ('([{'.includes(c)) d++;
        else if (c === '}' && d === 0) break;
        else if (')]}'.includes(c)) d--;
        else if (c === ':' && d === 0 && spec < 0) spec = j;
      }
      if (j >= s.length) bad(L("f'…' 안의 { 가 닫히지 않았어요", "Unclosed { in the f-string"));
      const src = s.slice(i + 1, spec < 0 ? j : spec);
      if (!src.trim()) bad(L("f'…' 의 { } 안이 비어 있어요", 'Empty { } in the f-string'));
      let e: Expr;
      try {
        const p = new Parser(tokenize(src.trim()));
        e = p.expr();
        if (p.p.k !== 'nl') p.fail(L('식을 읽지 못했어요', 'Could not read the expression'));
      } catch (err) {
        return bad((err as Error).message);
      }
      if (cur) out.push(cur);
      cur = '';
      relocate(e, t);
      out.push({ e, spec: spec < 0 ? '' : s.slice(spec + 1, j) });
      i = j;
    } else cur += s[i];
  }
  if (cur) out.push(cur);
  return out;
}
/** f 글 안의 식은 글 전체 자리로 표시 */
function relocate(e: unknown, p: Pos): void {
  if (Array.isArray(e)) return e.forEach((x) => relocate(x, p));
  if (!e || typeof e !== 'object') return;
  const o = e as Record<string, unknown>;
  if ('line' in o) Object.assign(o, { line: p.line, col: p.col, end: p.end });
  for (const k of Object.keys(o)) if (typeof o[k] === 'object') relocate(o[k], p);
}

export function parsePython(src: string): Stmt[] {
  made = 0;
  return new Parser(tokenize(src)).file();
}
