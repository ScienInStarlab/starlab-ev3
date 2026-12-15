// .ev3p(프로그램 하나) 읽기 — NI LabVIEW SourceModel XML → model/types.ts
import { L } from '../i18n';
import { mutateTerminal, unescapeName } from '../blocks/registry';
import type {
  BlockNode,
  CaseDiagram,
  CommentNode,
  Diagram,
  Joint,
  LoopNode,
  Node,
  Program,
  Rect,
  SwitchNode,
  Term,
  TunnelNode,
  Wire,
} from '../model/types';
import { find, kid, kids, parseXml } from './xml';

/** XML 노드를 모델 객체에 몰래 붙여 둔다(4단계 저장 때 ConfiguredValue 만 바꾸려고). JSON · 스냅샷에는 안 나옴 */
const XML = new WeakMap<object, Element>();
export function xmlOf(o: object): Element | undefined {
  return XML.get(o);
}
function keep<T extends object>(o: T, el: Element): T {
  XML.set(o, el);
  return o;
}

export function parseRect(s: string | null): Rect {
  const n = (s || '').trim().split(/\s+/).map(Number);
  return { x: n[0] || 0, y: n[1] || 0, w: n[2] || 0, h: n[3] || 0 };
}

/** 이스케이프 안 된 첫 ':' 자리 (뒤돌아보기 정규식은 사파리 13 이 못 읽어서 직접 셈) */
function unescapedColon(s: string): number {
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === ':') return i;
  }
  return s.length;
}

/** 'N(n1:SequenceOut) v(22) h(101) N(n18:Boolean) B(0) ...' */
export function parseJoints(s: string): Joint[] {
  const out: Joint[] = [];
  const re = /([NvhB])\(((?:\\.|[^)])*)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const arg = m[2];
    if (m[1] === 'N') {
      const i = unescapedColon(arg);
      out.push({ t: 'N', node: unescapeName(arg.slice(0, i)), term: unescapeName(arg.slice(i + 1)) });
    } else if (m[1] === 'B') out.push({ t: 'B', i: Number(arg) || 0 });
    else out.push({ t: m[1] as 'v' | 'h', d: Number(arg) || 0 });
  }
  return out;
}

interface Ctx {
  version?: string;
}

function term(el: Element, param: boolean, value: string | undefined, target: string, ctx: Ctx): Term {
  const id = unescapeName(el.getAttribute('Id') || '');
  const dt = el.getAttribute('DataType') || '';
  const hot = (el.getAttribute('Hotspot') || '0.5 0.5').split(/\s+/).map(Number);
  const t: Term = {
    id,
    canon: param ? mutateTerminal(target, id, ctx.version) : id,
    dir: el.getAttribute('Direction') === 'Output' ? 'out' : 'in',
    type: /Sequence/i.test(dt) ? 'seq' : dt,
    rect: parseRect(el.getAttribute('Bounds')),
    hot: [hot[0] ?? 0.5, hot[1] ?? 0.5],
    param,
  };
  const w = el.getAttribute('Wire');
  if (w) t.wire = w;
  if (value !== undefined) t.value = value;
  return t;
}

/** 요소 바로 아래 Terminal · ConfigurableMethodTerminal 들 */
function terms(el: Element, target: string, ctx: Ctx): Term[] {
  const out: Term[] = [];
  for (const c of kids(el)) {
    if (c.localName === 'Terminal') out.push(term(c, false, undefined, target, ctx));
    else if (c.localName === 'ConfigurableMethodTerminal') {
      const t = kid(c, 'Terminal');
      if (!t) continue;
      const v = c.getAttribute('ConfiguredValue');
      out.push(keep(term(t, true, v === null ? undefined : v, target, ctx), c));
    }
  }
  return out;
}

function block(el: Element, ctx: Ctx): BlockNode {
  const target = unescapeName(el.getAttribute('Target') || '');
  const b: BlockNode = {
    kind: 'block',
    id: el.getAttribute('Id') || '',
    tag: el.localName,
    rect: parseRect(el.getAttribute('Bounds')),
    target,
    terms: terms(el, target, ctx),
  };
  const p = el.getAttribute('PairedStructure');
  if (p) b.paired = p;
  const a = el.getAttribute('AccessorType');
  if (a) b.accessor = a;
  const note = el.getAttribute('Comment');
  if (note) b.note = note;
  return keep(b, el);
}

function tunnel(el: Element): TunnelNode {
  const links = (el.getAttribute('Terminals') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [side, wire] = s.split('=').map((x) => x.trim());
      return { side, wire };
    });
  return keep({ kind: 'tunnel', id: el.getAttribute('Id') || '', tag: el.localName, rect: parseRect(el.getAttribute('Bounds')), links }, el);
}

const BLOCK_TAGS = new Set(['ConfigurableMethodCall', 'ConfigurableWaitFor', 'StartBlock', 'PairedConfigurableMethodCall', 'ConfigurableMegaAccessor']);

/** 다이어그램(또는 루프 몸통 · 스위치 칸) 안의 요소들 */
function diagram(id: string, children: Element[], ctx: Ctx): Diagram {
  const d: Diagram = { id, nodes: [], wires: [] };
  for (const c of children) {
    const n = c.localName;
    if (n === 'Wire') d.wires.push(keep<Wire>({ id: c.getAttribute('Id') || '', joints: parseJoints(c.getAttribute('Joints') || '') }, c));
    else if (BLOCK_TAGS.has(n)) d.nodes.push(block(c, ctx));
    else if (n === 'ConfigurableWhileLoop') d.nodes.push(loop(c, ctx));
    else if (n === 'ConfigurableCaseStructure' || n === 'ConfigurableFlatCaseStructure') d.nodes.push(sw(c, ctx));
    else if (n === 'SequenceNode')
      d.nodes.push(keep({ kind: 'seq', id: c.getAttribute('Id') || '', tag: n, rect: parseRect(c.getAttribute('Bounds')), terms: terms(c, '', ctx) }, c));
    else if (n === 'Comment') {
      const cm: CommentNode = { kind: 'comment', id: '', rect: parseRect(c.getAttribute('Bounds')), text: kid(c, 'Content')?.textContent ?? '' };
      d.nodes.push(keep(cm, c));
    } else if (c.hasAttribute('Bounds') && !n.includes('.')) {
      d.nodes.push(keep({ kind: 'other', id: c.getAttribute('Id') || '', tag: n, rect: parseRect(c.getAttribute('Bounds')), terms: terms(c, '', ctx) }, c));
    }
    // 그 밖(Terminal 등 구조 자체에 딸린 것)은 부모가 따로 읽음
  }
  return d;
}

function loop(el: Element, ctx: Ctx): LoopNode {
  const l: LoopNode = {
    kind: 'loop',
    id: el.getAttribute('Id') || '',
    tag: el.localName,
    rect: parseRect(el.getAttribute('Bounds')),
    terms: terms(el, '', ctx),
    tunnels: [],
    body: { id: el.getAttribute('DiagramId') || '', nodes: [], wires: [] },
  };
  const ir = el.getAttribute('InterruptName');
  if (ir) l.interrupt = ir;
  const rest: Element[] = [];
  for (const c of kids(el)) {
    const n = c.localName;
    if (n === 'ConfigurableWhileLoop.BuiltInMethod') {
      const call = kid(c, 'ConfigurableMethodCall');
      if (!call) continue;
      const b = block(call, ctx);
      if (c.getAttribute('CallType') === 'LoopIndex') l.index = b;
      else l.stop = b;
    } else if (n.endsWith('Tunnel')) l.tunnels.push(tunnel(c));
    else if (n !== 'Terminal') rest.push(c);
  }
  l.body = keep(diagram(l.body.id, rest, ctx), el);
  return keep(l, el);
}

function sw(el: Element, ctx: Ctx): SwitchNode {
  const s: SwitchNode = {
    kind: 'switch',
    id: el.getAttribute('Id') || '',
    tag: el.localName,
    flat: el.localName === 'ConfigurableFlatCaseStructure',
    rect: parseRect(el.getAttribute('Bounds')),
    dataType: el.getAttribute('DataType') || '',
    terms: terms(el, '', ctx),
    tunnels: [],
    cases: [],
  };
  const sel = el.getAttribute('Selected');
  if (sel) s.selected = sel;
  const def = el.getAttribute('Default');
  if (def) s.defaultCase = def;
  const pc = el.getAttribute('PairedConfigurableMethodCall');
  if (pc) s.pairedId = pc;
  for (const c of kids(el)) {
    const n = c.localName;
    if (n.endsWith('.Case')) {
      const cd = diagram(c.getAttribute('Id') || '', kids(c), ctx) as CaseDiagram;
      cd.rect = parseRect(c.getAttribute('Bounds'));
      cd.pattern = c.getAttribute('Pattern') ?? '';
      s.cases.push(keep(cd, c));
    } else if (n.endsWith('Tunnel')) s.tunnels.push(tunnel(c));
  }
  return keep(s, el);
}

/** .ev3p 글 → 프로그램 */
export function parseProgram(file: string, text: string): Program {
  const doc = parseXml(text);
  const vi = find(doc, 'VirtualInstrument');
  const root = find(doc, 'BlockDiagram');
  if (!root) throw new Error(L('BlockDiagram 이 없어요', 'BlockDiagram is missing'));
  const ctx: Ctx = { version: vi?.getAttribute('Version') || undefined };
  const p: Program = {
    file,
    name: file.replace(/\.ev3p$/i, ''),
    root: keep(diagram(root.getAttribute('Name') || '__RootDiagram__', kids(root), ctx), root),
  };
  if (ctx.version) p.version = ctx.version;
  return keep(p, doc.documentElement);
}

/** 프로그램 안의 모든 블록(루프 조건 · 반복 횟수 · 스위치 칸 안 포함) */
export function* walkBlocks(d: Diagram): Generator<BlockNode> {
  for (const n of d.nodes) yield* walkNode(n);
}
function* walkNode(n: Node): Generator<BlockNode> {
  if (n.kind === 'block') yield n;
  else if (n.kind === 'loop') {
    if (n.index) yield n.index;
    if (n.stop) yield n.stop;
    yield* walkBlocks(n.body);
  } else if (n.kind === 'switch') for (const c of n.cases) yield* walkBlocks(c);
}

/** 프로그램 안의 모든 다이어그램 */
export function* walkDiagrams(d: Diagram): Generator<Diagram> {
  yield d;
  for (const n of d.nodes) {
    if (n.kind === 'loop') yield* walkDiagrams(n.body);
    else if (n.kind === 'switch') for (const c of n.cases) yield* walkDiagrams(c);
  }
}
