// 고급 수식(MathEquation) — 'a+b*(c-d)' 같은 글을 나무로 읽는다. 바이트코드는 compile 쪽이 만든다.
// 연산: + - * / % ^, 단항 -, 괄호, 함수 abs sqrt floor ceil round log ln sin cos tan asin acos atan (각도는 도 — 펌웨어 MATH 와 같음)

import { L } from '../i18n';
export type Expr =
  | { t: 'num'; v: number }
  | { t: 'var'; v: 'a' | 'b' | 'c' | 'd' }
  | { t: 'neg'; e: Expr }
  | { t: 'bin'; op: '+' | '-' | '*' | '/' | '%' | '^'; l: Expr; r: Expr }
  | { t: 'fn'; f: string; e: Expr };

export const EXPR_FNS = ['abs', 'sqrt', 'floor', 'ceil', 'round', 'log', 'ln', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan'];

export class ExprError extends Error {}

export function parseExpr(src: string): Expr {
  const s = src.replace(/\s+/g, '');
  let i = 0;
  const peek = () => s[i];
  const fail = (what: string): never => {
    throw new ExprError(L(`수식 '${src}' — ${what}`, `Formula '${src}' — ${what}`));
  };

  function primary(): Expr {
    const c = peek();
    if (c === undefined) fail(L('끝이 모자라요', 'unexpected end'));
    if (c === '(') {
      i++;
      const e = add();
      if (peek() !== ')') fail(L("')' 가 없어요", "missing ')'"));
      i++;
      return e;
    }
    if (c === '-') {
      i++;
      return { t: 'neg', e: power() };
    }
    if (c === '+') {
      i++;
      return power();
    }
    const num = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i));
    if (num) {
      i += num[0].length;
      return { t: 'num', v: Number(num[0]) };
    }
    const id = /^[a-z]+/i.exec(s.slice(i));
    if (id) {
      const w = id[0].toLowerCase();
      i += id[0].length;
      if (peek() === '(') {
        if (!EXPR_FNS.includes(w)) fail(L(`모르는 함수 ${w}`, `unknown function ${w}`));
        i++;
        const e = add();
        if (peek() !== ')') fail(L("')' 가 없어요", "missing ')'"));
        i++;
        return { t: 'fn', f: w, e };
      }
      if (w === 'a' || w === 'b' || w === 'c' || w === 'd') return { t: 'var', v: w };
      if (w === 'pi') return { t: 'num', v: Math.PI };
      fail(L(`모르는 이름 ${w}`, `unknown name ${w}`));
    }
    return fail(L(`모르는 글자 '${c}'`, `unexpected character '${c}'`));
  }
  // ^ 는 오른쪽부터
  function power(): Expr {
    const l = primary();
    if (peek() === '^') {
      i++;
      return { t: 'bin', op: '^', l, r: power() };
    }
    return l;
  }
  function mul(): Expr {
    let l = power();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = s[i++] as '*' | '/' | '%';
      l = { t: 'bin', op, l, r: power() };
    }
    return l;
  }
  function add(): Expr {
    let l = mul();
    while (peek() === '+' || peek() === '-') {
      const op = s[i++] as '+' | '-';
      l = { t: 'bin', op, l, r: mul() };
    }
    return l;
  }
  if (!s) fail(L('비어 있어요', 'empty'));
  const e = add();
  if (i < s.length) fail(L(`'${s.slice(i)}' 를 읽지 못했어요`, `couldn't read '${s.slice(i)}'`));
  return e;
}

/** 시험용 — 펌웨어와 같은 뜻으로 계산 */
export function evalExpr(e: Expr, v: Record<'a' | 'b' | 'c' | 'd', number>): number {
  const deg = Math.PI / 180;
  switch (e.t) {
    case 'num':
      return e.v;
    case 'var':
      return v[e.v];
    case 'neg':
      return -evalExpr(e.e, v);
    case 'bin': {
      const l = evalExpr(e.l, v);
      const r = evalExpr(e.r, v);
      if (e.op === '+') return l + r;
      if (e.op === '-') return l - r;
      if (e.op === '*') return l * r;
      if (e.op === '/') return l / r;
      if (e.op === '%') return l % r; // C fmod 과 같은 부호
      return Math.pow(l, r);
    }
    case 'fn': {
      const x = evalExpr(e.e, v);
      switch (e.f) {
        case 'abs':
          return Math.abs(x);
        case 'sqrt':
          return Math.sqrt(x);
        case 'floor':
          return Math.floor(x);
        case 'ceil':
          return Math.ceil(x);
        case 'round':
          return x < 0 ? Math.ceil(x - 0.5) : Math.floor(x + 0.5);
        case 'log':
          return Math.log10(x);
        case 'ln':
          return Math.log(x);
        case 'sin':
          return Math.sin(x * deg);
        case 'cos':
          return Math.cos(x * deg);
        case 'tan':
          return Math.tan(x * deg);
        case 'asin':
          return Math.asin(x) / deg;
        case 'acos':
          return Math.acos(x) / deg;
        default:
          return Math.atan(x) / deg;
      }
    }
  }
}
