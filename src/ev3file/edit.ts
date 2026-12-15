// 4-2 고치기 — 블록 넣기 · 지우기 · 옮기기 · 와이어 잇기/끊기.
// 원본 XML 글에 조각(patch)만 덧대고 다시 읽는다. 손대지 않은 부분의 글자는 그대로 남는다.
import { L } from '../i18n';
import { allStdBlocks, lookupBlock, unescapeName, type StdBlockDef, type StdParamDef } from '../blocks/registry';
import type { BlockNode, CaseDiagram, Diagram, LoopNode, Node, Program, SwitchNode, Term, TunnelNode, Wire } from '../model/types';
import { parseProgram, walkBlocks, xmlOf } from './program';
import type { Ev3Project, ProgramEntry } from './project';
import { escAttr, startTags, tagEnd } from './save';

export const SEQ_T = 'NationalInstruments:SourceModel:DataTypes:X3SequenceWireDataType';
export const INTR = 'InterruptsToListenFor_16B03592_CD76_4D58_8DC3_E3C3091E327A';
const BOM = '﻿';
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8');

/** LabVIEW 이름 이스케이프(. - 빈칸) */
export function escapeName(s: string): string {
  return s.replace(/([.\- ])/g, '\\$1');
}

export class EditError extends Error {}

// ───────────────────────── 글 조각 ─────────────────────────

interface Patch {
  at: number;
  end: number;
  text: string;
  seq: number;
  /** 이 범위 안의 다른 조각은 버림(지우기 · 바꿔 넣기) */
  cover?: boolean;
}

/** 요소의 끝(닫는 태그 뒤) — 자기 닫힘이면 '>' 뒤 */
export function elemEnd(xml: string, at: number): number {
  const te = tagEnd(xml, at);
  if (xml[te - 1] === '/') return te + 1;
  let depth = 1;
  let i = te + 1;
  while (i < xml.length) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) break;
    if (xml.startsWith('<!--', lt)) {
      i = xml.indexOf('-->', lt) + 3;
      continue;
    }
    if (xml.startsWith('<![CDATA[', lt)) {
      i = xml.indexOf(']]>', lt) + 3;
      continue;
    }
    const c = xml[lt + 1];
    if (c === '?' || c === '!') {
      i = xml.indexOf('>', lt) + 1;
      continue;
    }
    const e = tagEnd(xml, lt);
    if (c === '/') {
      depth--;
      if (depth === 0) return e + 1;
    } else if (xml[e - 1] !== '/') depth++;
    i = e + 1;
  }
  throw new EditError(L('XML 끝을 찾지 못했어요', "Couldn't find the end of the XML"));
}

/** 한 프로그램 파일을 고치는 동안의 글 · 조각들 */
export class TextEdit {
  readonly xml: string;
  private bom: boolean;
  private tags: number[];
  private order = new Map<Element, number>();
  private patches: Patch[] = [];
  private n = 0;

  constructor(raw: string, doc: Document) {
    this.bom = raw.startsWith(BOM);
    this.xml = this.bom ? raw.slice(1) : raw;
    this.tags = startTags(this.xml);
    const all = doc.getElementsByTagName('*');
    for (let i = 0; i < all.length; i++) this.order.set(all[i], i);
  }

  start(el: Element): number {
    const k = this.order.get(el);
    const at = k === undefined ? undefined : this.tags[k];
    if (at === undefined) throw new EditError(L('고칠 자리를 찾지 못했어요', "Couldn't find the place to edit"));
    return at;
  }

  private add(at: number, end: number, text: string): Patch {
    const p = { at, end, text, seq: this.n++ };
    this.patches.push(p);
    return p;
  }

  /** 속성 바꾸기(null 이면 지움, 없으면 태그 이름 뒤에 넣음) */
  private attrPatch = new Map<Element, Map<string, Patch>>();

  /** 이 묶음에서 이미 고친 속성인가 */
  touched(el: Element, name: string): boolean {
    return !!this.attrPatch.get(el)?.has(name);
  }

  setAttr(el: Element, name: string, value: string | null) {
    // 같은 속성을 한 번에 두 번 고치면 나중 값으로
    const prev = this.attrPatch.get(el)?.get(name);
    if (prev) {
      prev.text = value === null ? '' : ` ${name}="${escAttr(value)}"`;
      if (value === null) el.removeAttribute(name);
      else el.setAttribute(name, value);
      return;
    }
    const at = this.start(el);
    const end = tagEnd(this.xml, at);
    const tag = this.xml.slice(at, end);
    const re = new RegExp(`\\s${name.replace(/\./g, '\\.')}\\s*=\\s*("[^"]*"|'[^']*')`);
    const m = re.exec(tag);
    let pt: Patch | undefined;
    if (m) {
      const a = at + m.index;
      pt = this.add(a, a + m[0].length, value === null ? '' : ` ${name}="${escAttr(value)}"`);
    } else if (value !== null) {
      const ne = at + tag.search(/[\s/]|$/);
      pt = this.add(ne, ne, ` ${name}="${escAttr(value)}"`);
    }
    if (pt) {
      let mm = this.attrPatch.get(el);
      if (!mm) this.attrPatch.set(el, (mm = new Map()));
      mm.set(name, pt);
    }
    el.setAttribute(name, value ?? '');
    if (value === null) el.removeAttribute(name);
  }

  /** 요소 이름 바꾸기(여는 · 닫는 태그) */
  renameTag(el: Element, name: string) {
    const at = this.start(el);
    const old = /^[\w.:]+/.exec(this.xml.slice(at + 1))![0];
    this.add(at + 1, at + 1 + old.length, name);
    const end = elemEnd(this.xml, at);
    if (this.xml[end - 2] !== '/') {
      const close = this.xml.lastIndexOf('</', end - 1);
      this.add(close + 2, close + 2 + old.length, name);
    }
  }

  /** 요소를 줄째 지움 */
  remove(el: Element) {
    const at = this.start(el);
    const end = elemEnd(this.xml, at);
    let s = at;
    while (s > 0 && /[ \t]/.test(this.xml[s - 1])) s--;
    if (this.xml[s - 1] === '\n') s--;
    if (this.xml[s - 1] === '\r') s--;
    this.add(s, end, '').cover = true;
  }

  /** 요소를 새 XML 줄들로 바꿈(첫 줄은 그 자리, 다음 줄부터 같은 들여쓰기) */
  replace(el: Element, lines: string[]) {
    const at = this.start(el);
    const end = elemEnd(this.xml, at);
    const nl = this.xml.includes('\r\n') ? '\r\n' : '\n';
    const ind = this.indentOf(el);
    this.add(at, end, lines.map((l, i) => (i ? nl + ind : '') + l).join('')).cover = true;
  }

  /** 들여쓰기 — 요소 시작 줄의 앞 빈칸 */
  indentOf(el: Element): string {
    const at = this.start(el);
    let s = at;
    while (s > 0 && /[ \t]/.test(this.xml[s - 1])) s--;
    return this.xml.slice(s, at);
  }

  /** container 의 닫는 태그 바로 앞(마지막 자식 뒤)에 XML 줄들을 넣음 */
  append(container: Element, lines: string[]) {
    const at = this.start(container);
    const end = elemEnd(this.xml, at);
    const close = this.xml.lastIndexOf('</', end - 1);
    let s = close;
    while (s > 0 && /[ \t]/.test(this.xml[s - 1])) s--;
    if (this.xml[s - 1] === '\n') s--;
    if (this.xml[s - 1] === '\r') s--;
    const nl = this.xml.includes('\r\n') ? '\r\n' : '\n';
    const ind = this.indentOf(container) + '    ';
    this.add(s, s, lines.map((l) => nl + ind + l).join(''));
  }

  /** 요소 바로 뒤(다음 줄, 같은 들여쓰기)에 XML 줄들을 넣음 */
  after(el: Element, lines: string[]) {
    const at = this.start(el);
    const end = elemEnd(this.xml, at);
    const nl = this.xml.includes('\r\n') ? '\r\n' : '\n';
    const ind = this.indentOf(el);
    this.add(end, end, lines.map((l) => nl + ind + l).join(''));
  }

  result(): string {
    let out = this.xml;
    // 지우는 범위 안의 조각은 버림
    const big = this.patches.filter((p) => p.end > p.at && p.cover);
    const keep = this.patches.filter((p) => !big.some((r) => {
      if (r === p) return false;
      // 넣기(길이 0)는 범위 끝 · 처음에 붙는 것이면 남김(다음 줄에 넣는 것)
      if (p.at === p.end) return p.at > r.at && p.at < r.end;
      return p.at >= r.at && p.end <= r.end && (p.at > r.at || p.end < r.end || p.seq > r.seq);
    }));
    const ps = keep.sort((a, b) => b.at - a.at || b.seq - a.seq);
    let last = Infinity;
    for (const p of ps) {
      if (p.end > last) throw new EditError(L('고치는 자리가 겹쳐요', 'Edits overlap'));
      out = out.slice(0, p.at) + p.text + out.slice(p.end);
      last = p.at;
    }
    return (this.bom ? BOM : '') + out;
  }
}

// ───────────────────────── 프로그램 지도 ─────────────────────────

interface Place {
  node: Node;
  diagram: Diagram;
  /** 이 다이어그램을 가진 구조(루프 · 스위치), 맨 위면 없음 */
  owner?: LoopNode | SwitchNode;
}

export class ProgramMap {
  readonly places = new Map<Node, Place>();
  readonly diagramOwner = new Map<Diagram, LoopNode | SwitchNode | undefined>();
  readonly parentDiagram = new Map<Diagram, Diagram | undefined>();
  readonly ids = new Set<string>();
  readonly wireIds = new Set<string>();
  readonly diagramIds = new Set<string>();
  readonly interrupts = new Set<string>();

  constructor(readonly p: Program) {
    this.scan(p.root, undefined, undefined);
  }

  private scan(d: Diagram, owner: LoopNode | SwitchNode | undefined, parent: Diagram | undefined) {
    this.diagramOwner.set(d, owner);
    this.parentDiagram.set(d, parent);
    if (d.id) this.diagramIds.add(d.id);
    for (const w of d.wires) this.wireIds.add(w.id);
    for (const n of d.nodes) {
      this.places.set(n, { node: n, diagram: d, owner });
      if (n.id) this.ids.add(n.id);
      if (n.kind === 'loop') {
        if (n.interrupt) this.interrupts.add(n.interrupt);
        if (n.index) this.ids.add(n.index.id);
        if (n.stop) this.ids.add(n.stop.id);
        for (const t of n.tunnels) this.ids.add(t.id);
        this.scan(n.body, n, d);
      } else if (n.kind === 'switch') {
        for (const t of n.tunnels) this.ids.add(t.id);
        for (const c of n.cases) {
          this.diagramIds.add(c.id);
          this.scan(c, n, d);
        }
      }
    }
  }

  newId(prefix: 'n' | 'w' | 'd'): string {
    const set = prefix === 'w' ? this.wireIds : prefix === 'd' ? this.diagramIds : this.ids;
    let max = -1;
    for (const id of set) {
      const m = id.match(/^[nwdD](\d+)$/);
      if (m && id[0].toLowerCase() === prefix) max = Math.max(max, Number(m[1]));
    }
    const id = `${prefix}${max + 1}`;
    set.add(id);
    return id;
  }

  newInterrupt(): string {
    let k = 1;
    while (this.interrupts.has(String(k).padStart(2, '0'))) k++;
    const s = String(k).padStart(2, '0');
    this.interrupts.add(s);
    return s;
  }

  /** 루프 조건 · 반복 횟수 블록도 찾음 */
  find(id: string, d: Diagram): Node | undefined {
    return d.nodes.find((n) => n.id === id);
  }
}

// ───────────────────────── 새 블록 XML ─────────────────────────

function isPortParam(p: StdParamDef): boolean {
  return /^(MotorPort|Ports|Port)$/.test(p.name) || (!!p.directive && /Port/.test(p.directive));
}
function hiddenParam(p: StdParamDef, def: StdBlockDef, inWait: boolean): boolean {
  if (/^InterruptsToListenFor/.test(p.name)) return true;
  if (isPortParam(p)) return true;
  if (p.name === 'name' && def.group === 'Variable') return true;
  if (inWait && p.dir === 'Output' && p.name === 'Result' && p.type === 'Boolean') return true;
  return false;
}
function dataType(p: StdParamDef): string {
  return p.type || 'Single';
}

export interface Built {
  lines: string[];
  w: number;
  h: number;
  id: string;
  /** 들어오고 나가는 실행 순서 터미널 — 스위치는 들어옴이 짝 블록에 */
  inNode: string;
  outNode: string;
  inTerm: string;
  outTerm: string;
  /** 실행 순서 점의 세로 자리(블록 위쪽 기준) */
  seqY: number;
}

function termLine(id: string, dir: 'Input' | 'Output', type: string, bounds: string, wire?: string, hot = '0.5 1'): string {
  return `<Terminal Id="${escAttr(escapeName(id))}" Direction="${dir}"${wire ? ` Wire="${wire}"` : ''} DataType="${escAttr(type)}" Hotspot="${hot}" Bounds="${bounds}" />`;
}

/** 표준 블록 하나(ConfigurableMethodCall · ConfigurableWaitFor · PairedConfigurableMethodCall) */
export function blockXml(
  def: StdBlockDef,
  o: {
    id: string; x: number; y: number; tag?: string; seqIn?: string; seqOut?: string; extra?: string; noSeqOut?: boolean;
    /** 파라미터 이름 → 넣을 값 · 와이어(모드 바꾸기에서 이어받음) */
    values?: Record<string, string>;
    wires?: Record<string, string>;
  },
): { lines: string[]; w: number; h: number } {
  const tag = o.tag ?? 'ConfigurableMethodCall';
  const inWait = tag === 'ConfigurableWaitFor';
  // 이 블록 정의에 인터럽트 칸이 없으면 EV3 Lab 처럼 하나 넣음
  const params = def.params.slice();
  if (!params.some((p) => /^InterruptsToListenFor/.test(p.name)) && tag !== 'PairedConfigurableMethodCall')
    params.push({ name: INTR, type: 'Int32', dir: 'Input', default: '0' });
  let slot = 0;
  const body: string[] = [];
  for (const p of params) {
    const vis = !hiddenParam(p, def, inWait);
    const b = vis ? `${54 + 31 * slot++} 56 30 27` : '0 0 0 0';
    const v0 = o.values?.[p.name];
    const val = p.dir === 'Input' ? ` ConfiguredValue="${escAttr(v0 ?? p.default ?? defaultFor(p))}"` : '';
    body.push(`<ConfigurableMethodTerminal${val}>`);
    body.push('    ' + termLine(p.name, p.dir, dataType(p), b, o.wires?.[p.name]));
    body.push('</ConfigurableMethodTerminal>');
  }
  const w = slot === 0 ? 75 : 70 + 31 * slot;
  const h = 91;
  body.push(termLine('SequenceIn', 'Input', SEQ_T, '0 33 18 18', o.seqIn, '0 0.5'));
  body.push(termLine('SequenceOut', 'Output', SEQ_T, o.noSeqOut ? '0 0 0 0' : `${w - 18} 33 18 18`, o.seqOut, '1 0.5'));
  const lines = [
    `<${tag} Id="${o.id}" Bounds="${o.x} ${o.y} ${w} ${h}" Target="${escAttr(escapeName(def.vix))}"${o.extra ?? ''}>`,
    ...body.map((l) => '    ' + l),
    `</${tag}>`,
  ];
  return { lines, w, h };
}

function defaultFor(p: StdParamDef): string {
  const t = dataType(p);
  if (t === 'Boolean') return 'False';
  if (t === 'String') return '';
  if (/\[\]$/.test(t)) return '[]';
  return '0';
}

function wireLine(id: string, a: string, b: string): string {
  return `<Wire Id="${id}" Joints="${escAttr(`N(${a}) N(${b})`)}" />`;
}

export type NewThing =
  /** values = 처음 넣을 값(파라미터 이름 → 값) */
  | { kind: 'block'; vix: string; values?: Record<string, string> }
  | { kind: 'wait'; vix: string }
  | { kind: 'loop'; vix: string }
  | { kind: 'switch'; vix: string }
  /** 시작 블록 하나 더 — 시작 블록마다 따로 동시에 실행됨(EV3 Lab 멀티태스킹) */
  | { kind: 'start'; vix: string }
  /** 내 블록 — file = 'LineTracing.ev3p', params = 그 .mbxml 의 칸 */
  | { kind: 'my'; vix: string; params: StdParamDef[] };

/** 내 블록 정의(.mbxml)의 칸들 — 이름 · 방향 · 종류 · 처음 값 */
export function myBlockParams(proj: Ev3Project, file: string): StdParamDef[] {
  const raw = proj.files.get(file + '.mbxml');
  if (!raw) throw new EditError(L(`내 블록 정의를 찾지 못했어요: ${file}`, `Couldn't find the My Block definition: ${file}`));
  const text = new TextDecoder().decode(raw).replace(/^\uFEFF/, '');
  const out: StdParamDef[] = [];
  const unx = (v: string) => v.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  for (const m of text.matchAll(/<ParamInfo\b([^>]*?)\/?>/g)) {
    const at: Record<string, string> = {};
    for (const a of m[1].matchAll(/([\w:]+)="([^"]*)"/g)) at[a[1]] = unx(a[2]);
    if (!at.Name) continue;
    out.push({ name: at.Name, dir: at.Direction === 'Output' ? 'Output' : 'Input', type: at.DataType || 'Single', default: at.DefaultValue });
  }
  return out;
}

/** from 내 블록이 (안에서 다시 부르는 것까지) target 을 부르는지 — 자기 자신 포함 */
function callsInto(proj: Ev3Project, from: string, target: string, seen = new Set<string>()): boolean {
  if (from === target) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  const raw = proj.files.get(from);
  if (!raw) return false;
  const text = new TextDecoder().decode(raw);
  for (const m of text.matchAll(/Target="([^"]+\\?\.ev3p)"/g)) {
    if (callsInto(proj, unescapeName(m[1]), target, seen)) return true;
  }
  return false;
}

/** 내 블록 넣을 것 */
export function myBlockThing(proj: Ev3Project, file: string): NewThing {
  return { kind: 'my', vix: file, params: myBlockParams(proj, file) };
}

export function defOf(vix: string): StdBlockDef {
  const d = allStdBlocks().find((b) => b.vix === vix) ?? lookupBlock(vix).def;
  if (!d) throw new EditError(L(`모르는 블록이에요: ${vix}`, `Unknown block: ${vix}`));
  return d;
}

/** 새로 만들 것의 XML (실행 순서 와이어는 나중에 이음 — seqIn/seqOut 자리 비움) */
export function buildNew(map: ProgramMap, thing: NewThing, x: number, seqY: number, seqIn: string | undefined, seqOut: string | undefined): Built {
  if (thing.kind === 'my') {
    // EV3 Lab 처럼 인터럽트 칸을 맨 앞에
    const def: StdBlockDef = {
      vix: thing.vix, group: 'MyBlock', family: 'MyBlock' as StdBlockDef['family'], mode: 'MyBlock',
      params: [{ name: INTR, type: 'Int32', dir: 'Input', default: '0' }, ...thing.params],
    };
    const id = map.newId('n');
    const r = blockXml(def, { id, x, y: seqY - 33, seqIn, seqOut });
    return { ...r, id, inNode: id, outNode: id, inTerm: 'SequenceIn', outTerm: 'SequenceOut', seqY: 33 };
  }
  const def = defOf(thing.vix);
  if (thing.kind === 'block' || thing.kind === 'wait') {
    const id = map.newId('n');
    const r = blockXml(def, { id, x, y: seqY - 33, tag: thing.kind === 'wait' ? 'ConfigurableWaitFor' : undefined, seqIn, seqOut, values: thing.kind === 'block' ? thing.values : undefined });
    return { ...r, id, inNode: id, outNode: id, inTerm: 'SequenceIn', outTerm: 'SequenceOut', seqY: 33 };
  }
  if (thing.kind === 'loop') {
    const id = map.newId('n');
    const di = map.newId('d');
    const idx = map.newId('n');
    const stop = map.newId('n');
    const wa = map.newId('w');
    const stopX = 47 + 40;
    const sb = blockXml(def, { id: stop, x: stopX, y: 41, seqIn: wa, noSeqOut: true });
    const W = stopX + sb.w + 18;
    // EV3 Lab 이 만드는 반복과 같은 높이 · 실행 순서 자리(위아래 가운데)
    const H = 176;
    const seq = 93;
    const lines = [
      `<ConfigurableWhileLoop Id="${id}" Bounds="${x} ${seqY - (seq - 9)} ${W} ${H}" DiagramId="${di}" InterruptName="${map.newInterrupt()}">`,
      '    ' + termLine('SequenceIn', 'Input', SEQ_T, `0 ${seq - 9} 18 18`, seqIn, '0 0.5'),
      '    ' + termLine('SequenceOut', 'Output', SEQ_T, `${W - 18} ${seq - 9} 18 18`, seqOut, '1 0.5'),
      '    <ConfigurableWhileLoop.BuiltInMethod CallType="LoopIndex">',
      `        <ConfigurableMethodCall Id="${idx}" Bounds="0 41 47 91" Target="LoopIndex\\.vix">`,
      '            <ConfigurableMethodTerminal ConfiguredValue="0">',
      '                ' + termLine('LoopIterationCount', 'Input', 'Int32', '0 0 0 0'),
      '            </ConfigurableMethodTerminal>',
      '            <ConfigurableMethodTerminal>',
      '                ' + termLine('Loop Index', 'Output', 'Single', '0 56 30 27'),
      '            </ConfigurableMethodTerminal>',
      '            ' + termLine('SequenceIn', 'Input', SEQ_T, '0 33 0 0', undefined, '0 0.5'),
      '            ' + termLine('SequenceOut', 'Output', SEQ_T, '29 33 18 18', wa, '1 0.5'),
      '        </ConfigurableMethodCall>',
      '    </ConfigurableWhileLoop.BuiltInMethod>',
      '    <ConfigurableWhileLoop.BuiltInMethod CallType="StopCondition">',
      ...sb.lines.map((l) => '        ' + l),
      '    </ConfigurableWhileLoop.BuiltInMethod>',
      '    ' + wireLine(wa, `${idx}:SequenceOut`, `${stop}:SequenceIn`),
      '</ConfigurableWhileLoop>',
    ];
    return { lines, w: W, h: H, id, inNode: id, outNode: id, inTerm: 'SequenceIn', outTerm: 'SequenceOut', seqY: seq };
  }
  // 스위치 — 짝 조건 블록 + 칸 두 개(참/거짓 또는 숫자 0/1 또는 글자)
  const sid = map.newId('n');
  const pid = map.newId('n');
  const sel = def.interface === 'Selector' || /Numeric/.test(def.vix);
  const str = /String/.test(def.vix);
  const dt = str ? 'String' : sel ? 'Int32' : 'Boolean';
  const pats = str ? ['a', 'b'] : sel ? ['0', '1'] : ['True', 'False'];
  const flat = dt === 'Boolean';
  const tag = flat ? 'ConfigurableFlatCaseStructure' : 'ConfigurableCaseStructure';
  const pb = blockXml(def, { id: pid, x, y: seqY - 33, tag: 'PairedConfigurableMethodCall', seqIn, noSeqOut: true, extra: ` PairedStructure="${sid}"` });
  const cw = 200;
  const ch = 150;
  const cases = pats.map((pat) => ({ pat, id: map.newId('d'), w: map.newId('w') }));
  const sx = x + pb.w;
  const W = cw + 20;
  const H = flat ? ch * cases.length + 10 * (cases.length + 1) : ch + 40;
  const outY = flat ? Math.round(H / 2) - 9 : 84;
  const lines = [...pb.lines];
  lines.push(
    `<${tag} Id="${sid}" Bounds="${sx} ${seqY - outY} ${W} ${H}" DataType="${dt}" UserSelectorBounds="0 0 0 0"${flat ? '' : ` Selected="${cases[0].id}"`} Default="${cases[0].id}" PairedConfigurableMethodCall="${pid}">`,
  );
  lines.push('    ' + termLine('SequenceOut', 'Output', SEQ_T, `${W - 18} ${outY} 18 18`, seqOut, '1 0.5'));
  cases.forEach((c, i) => {
    const cy = flat ? 4 + i * (ch + 10) : 30;
    lines.push(`    <${tag}.Case Id="${c.id}" Bounds="10 ${cy} ${cw} ${ch}" Pattern="${escAttr(c.pat)}">`);
    lines.push(`        <SequenceNode Id="Output" Bounds="0 ${Math.round(ch / 2) - 9} 18 18">`);
    lines.push('            ' + termLine('SequenceTerminal', 'Output', SEQ_T, '0 0 18 18', c.w, '1 0.5'));
    lines.push('        </SequenceNode>');
    lines.push(`        <SequenceNode Id="Input" Bounds="${cw - 19} ${Math.round(ch / 2) - 9} 18 18">`);
    lines.push('            ' + termLine('SequenceTerminal', 'Input', SEQ_T, '0 0 18 18', c.w, '0 0.5'));
    lines.push('        </SequenceNode>');
    lines.push('        ' + wireLine(c.w, 'Output:SequenceTerminal', 'Input:SequenceTerminal'));
    lines.push(`    </${tag}.Case>`);
  });
  lines.push(`</${tag}>`);
  return { lines, w: pb.w + W, h: H, id: sid, inNode: pid, outNode: sid, inTerm: 'SequenceIn', outTerm: 'SequenceOut', seqY: 33 };
}

// ───────────────────────── 실행 순서 도우미 ─────────────────────────

/** 노드에서 실행 순서가 나가는 (노드 Id, 터미널) */
export function seqOutOf(n: Node): { node: string; term: string } | null {
  if (n.kind === 'seq') return n.id === 'Output' ? { node: n.id, term: 'SequenceTerminal' } : null;
  if (n.kind === 'comment') return null;
  if (n.kind === 'block' && n.tag === 'PairedConfigurableMethodCall') return null;
  if (n.terms.some((t) => t.id === 'SequenceOut')) return { node: n.id, term: 'SequenceOut' };
  return null;
}

/** 노드로 실행 순서가 들어오는 (노드 Id, 터미널) — 스위치는 짝 블록 */
export function seqInOf(n: Node, d: Diagram): { node: string; term: string } | null {
  if (n.kind === 'seq') return n.id === 'Input' ? { node: n.id, term: 'SequenceTerminal' } : null;
  if (n.kind === 'switch') return n.pairedId && d.nodes.some((x) => x.id === n.pairedId) ? { node: n.pairedId, term: 'SequenceIn' } : null;
  if (n.kind === 'comment') return null;
  if (n.terms.some((t) => t.id === 'SequenceIn')) return { node: n.id, term: 'SequenceIn' };
  return null;
}

export function endpoints(w: Wire): { node: string; term: string }[] {
  return w.joints.filter((j) => j.t === 'N').map((j) => ({ node: (j as { node: string }).node, term: (j as { term: string }).term }));
}

export function wireAt(d: Diagram, node: string, term: string): Wire | undefined {
  return d.wires.find((w) => endpoints(w).some((e) => e.node === node && e.term === term));
}

/** 와이어 Joints — 첫 끝이 내보내는 쪽, 나머지는 거기서 가지 */
export function joints(src: { node: string; term: string; raw?: string }, sinks: { node: string; term: string; raw?: string }[]): string {
  const n = (e: { node: string; term: string; raw?: string }) => `N(${escapeName(e.node)}:${e.raw ?? escapeName(e.term)})`;
  return [n(src), ...sinks.map((s, i) => (i === 0 ? n(s) : `B(0) ${n(s)}`))].join(' ');
}

// ───────────────────────── 고치기 묶음 ─────────────────────────

/** 프로젝트 안 한 프로그램을 고치는 일 하나(되돌리기 한 칸) */
export class ProgramEdit {
  readonly ed: TextEdit;
  readonly map: ProgramMap;
  private readonly before: Uint8Array;

  constructor(readonly proj: Ev3Project, readonly entry: ProgramEntry) {
    const p = entry.program;
    if (!p) throw new EditError(L('읽지 못한 프로그램은 고칠 수 없어요', "A program that couldn't be read can't be edited"));
    const root = xmlOf(p);
    if (!root) throw new EditError(L('고칠 수 없어요', "Can't edit this"));
    this.before = proj.files.get(entry.file)!;
    this.ed = new TextEdit(dec.decode(this.before), root.ownerDocument);
    this.map = new ProgramMap(p);
  }

  el(o: object): Element {
    const e = xmlOf(o);
    if (!e) throw new EditError(L('고칠 자리를 찾지 못했어요', "Couldn't find the place to edit"));
    return e;
  }

  /** 다이어그램을 담은 요소(맨 위 BlockDiagram · 루프 · 스위치 칸) */
  container(d: Diagram): Element {
    return this.el(d);
  }

  /** 노드의 터미널 요소(파라미터면 ConfigurableMethodTerminal 안) */
  termEl(nodeId: string, term: string, d: Diagram): Element {
    const n = d.nodes.find((x) => x.id === nodeId) ?? this.innerNode(nodeId, d);
    if (!n) throw new EditError(L(`블록 ${nodeId} 를 찾지 못했어요`, `Couldn't find block ${nodeId}`));
    const el = this.el(n);
    for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
      if (c.localName === 'Terminal' && unescapeName(c.getAttribute('Id') || '') === term) return c;
      if (c.localName === 'ConfigurableMethodTerminal') {
        const t = c.firstElementChild;
        if (t && unescapeName(t.getAttribute('Id') || '') === term) return t;
      }
    }
    throw new EditError(L(`터미널 ${term} 을 찾지 못했어요`, `Couldn't find terminal ${term}`));
  }

  /** 루프 몸통의 반복 횟수 · 끝 조건 블록 */
  private innerNode(id: string, d: Diagram): Node | undefined {
    const owner = this.map.diagramOwner.get(d);
    if (owner?.kind === 'loop') {
      if (owner.index?.id === id) return owner.index;
      if (owner.stop?.id === id) return owner.stop;
    }
    return undefined;
  }

  setWireAttr(nodeId: string, term: string, d: Diagram, wire: string | null) {
    this.ed.setAttr(this.termEl(nodeId, term, d), 'Wire', wire);
  }

  /** 이번 고치기에서 정한 자리(여러 번 밀어도 쌓이게) */
  private pend = new Map<object, { x: number; y: number; w: number; h: number }>();
  cur(o: { rect: { x: number; y: number; w: number; h: number } }): { x: number; y: number; w: number; h: number } {
    return this.pend.get(o) ?? o.rect;
  }
  /** 터미널 자리 */
  setTermBounds(te: Element, t: { rect: { x: number; y: number; w: number; h: number } }, r: { x: number; y: number; w: number; h: number }) {
    this.pend.set(t, r);
    this.ed.setAttr(te, 'Bounds', `${Math.round(r.x)} ${Math.round(r.y)} ${Math.round(r.w)} ${Math.round(r.h)}`);
  }

  setBounds(o: { rect: { x: number; y: number; w: number; h: number } }, r: { x: number; y: number; w: number; h: number }) {
    this.pend.set(o, r);
    this.ed.setAttr(this.el(o), 'Bounds', `${Math.round(r.x)} ${Math.round(r.y)} ${Math.round(r.w)} ${Math.round(r.h)}`);
  }

  /** 다 고친 글을 저장하고 프로그램을 다시 읽음. 되돌리기용 이전 바이트를 돌려줌 */
  commit(): Uint8Array {
    const text = this.ed.result();
    const program = parseProgram(this.entry.file, text.replace(/^﻿/, ''));
    this.proj.files.set(this.entry.file, enc.encode(text));
    this.entry.program = program;
    this.entry.error = undefined;
    this.proj.dirty = true;
    return this.before;
  }
}

/** 되돌리기 — 이전 바이트로 */
export function restore(proj: Ev3Project, entry: ProgramEntry, bytes: Uint8Array) {
  proj.files.set(entry.file, bytes);
  entry.program = parseProgram(entry.file, dec.decode(bytes).replace(/^﻿/, ''));
  proj.dirty = true;
}

// ───────────────────────── 자리 옮기기(밀기) ─────────────────────────

/** d 안에서 from 노드부터 실행 순서를 따라 오른쪽으로 dx 만큼 밀고, 끝에 닿으면 감싼 구조를 넓힘 */
/** 밀지 않고 건너뛸 노드(옮기는 중인 블록) */
let SKIP: Set<string> | null = null;

export function shiftChain(pe: ProgramEdit, d: Diagram, fromId: string | undefined, dx: number, moved: Set<string>) {
  if (!dx) return;
  let id = fromId;
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    seen.add(id);
    let n = d.nodes.find((x) => x.id === id);
    if (n && SKIP?.has(n.id)) {
      if (n.kind === 'block' && n.tag === 'PairedConfigurableMethodCall') n = d.nodes.find((x) => x.kind === 'switch' && x.pairedId === n!.id) ?? n;
      const o = seqOutOf(n);
      const w = o && wireAt(d, o.node, o.term);
      id = w ? endpoints(w).find((e) => !(e.node === o!.node && e.term === o!.term))?.node : undefined;
      continue;
    }
    const owner = pe.map.diagramOwner.get(d);
    // 루프 끝 조건 블록 · 스위치 칸 끝(Input) = 다이어그램 끝
    if (!n && owner?.kind === 'loop' && owner.stop?.id === id) {
      const sr = pe.cur(owner.stop);
      pe.setBounds(owner.stop, { ...sr, x: sr.x + dx });
      growStructure(pe, owner, dx, moved);
      return;
    }
    if (!n) return;
    if (n.kind === 'seq') {
      if (n.id === 'Input' && owner?.kind === 'switch') growStructure(pe, owner, dx, moved);
      return;
    }
    // 스위치로 들어가는 짝 블록이면 스위치도 같이
    if (n.kind === 'block' && n.tag === 'PairedConfigurableMethodCall') {
      const pr = pe.cur(n);
      pe.setBounds(n, { ...pr, x: pr.x + dx });
      moved.add(n.id);
      const s = d.nodes.find((x) => x.kind === 'switch' && x.pairedId === n!.id);
      if (!s) return;
      n = s;
    }
    if (n.kind !== 'comment') {
      const nr = pe.cur(n);
      pe.setBounds(n, { ...nr, x: nr.x + dx });
      moved.add(n.id);
    }
    const out = seqOutOf(n);
    if (!out) return;
    const w = wireAt(d, out.node, out.term);
    const next = w && endpoints(w).find((e) => !(e.node === out.node && e.term === out.term));
    id = next?.node;
  }
}

/** 구조(루프 · 스위치)를 dx 만큼 넓히고, 그 뒤 실행 순서를 밈 */
function growStructure(pe: ProgramEdit, s: LoopNode | SwitchNode, dx: number, moved: Set<string>) {
  const r = pe.cur(s);
  pe.setBounds(s, { ...r, w: Math.max(60, r.w + dx) });
  const out = s.terms.find((t) => t.id === 'SequenceOut');
  if (out) {
    const parentD = pe.map.places.get(s)!.diagram;
    const te = pe.termEl(s.id, 'SequenceOut', parentD);
    const or = pe.cur(out);
    pe.setTermBounds(te, out, { ...or, x: or.x + dx });
  }
  if (s.kind === 'switch') {
    for (const c of s.cases) {
      const cr = pe.cur(c);
      pe.setBounds(c, { ...cr, w: Math.max(40, cr.w + dx) });
      const inp = c.nodes.find((x) => x.kind === 'seq' && x.id === 'Input');
      if (inp) {
        const ir = pe.cur(inp);
        pe.setBounds(inp, { ...ir, x: ir.x + dx });
      }
    }
  }
  const place = pe.map.places.get(s);
  if (!place) return;
  const out2 = seqOutOf(s);
  if (!out2) return;
  const w = wireAt(place.diagram, out2.node, out2.term);
  const next = w && endpoints(w).find((e) => !(e.node === out2.node && e.term === out2.term));
  if (next) shiftChain(pe, place.diagram, next.node, dx, moved);
}

/** 옮긴 노드에 닿은 데이터 와이어의 꺾임 점(v · h)을 지움 — 화면이 다시 그림 */
export function straighten(pe: ProgramEdit, d: Diagram, moved: Set<string>) {
  for (const w of d.wires) {
    if (!w.joints.some((j) => j.t === 'v' || j.t === 'h')) continue;
    const eps = endpoints(w);
    if (!eps.some((e) => moved.has(e.node))) continue;
    if (pe.ed.touched(pe.el(w), 'Joints')) continue;
    pe.ed.setAttr(pe.el(w), 'Joints', rawJoints(pe, d, eps));
  }
}

/** 끝점들(원래 Joints 의 차례 = 첫째가 내보내는 쪽)로 새 Joints 글 */
export function rawJoints(pe: ProgramEdit, d: Diagram, eps: { node: string; term: string }[]): string {
  const withRaw = eps.map((e) => ({ ...e, raw: rawTermId(pe, d, e.node, e.term) }));
  return joints(withRaw[0], withRaw.slice(1));
}

function rawTermId(pe: ProgramEdit, d: Diagram, node: string, term: string): string {
  try {
    return pe.termEl(node, term, d).getAttribute('Id') || escapeName(term);
  } catch {
    return escapeName(term);
  }
}

// ───────────────────────── 넣기 · 지우기 · 옮기기 · 와이어 ─────────────────────────

export function placeOf(p: Program, n: Node): { diagram: Diagram; owner?: LoopNode | SwitchNode } | undefined {
  return new ProgramMap(p).places.get(n);
}

/** 실행 순서용 자리 — 루프 반복 횟수 블록은 그 루프 안쪽 칸 */
function seqPlace(map: ProgramMap, n: Node): Diagram | undefined {
  const pl = map.places.get(n);
  if (pl) return pl.diagram;
  for (const x of map.places.keys()) if (x.kind === 'loop' && x.index === n) return x.body;
  return undefined;
}

export type Where =
  | { after: Node }
  /** 루프 안 맨 앞 */
  | { loopStart: LoopNode }
  /** 스위치 칸 맨 앞 */
  | { caseStart: SwitchNode; caseId: string };

/** 옮길 자리 — before: 앞이 비어 있는 블록 바로 앞(그 블록은 그대로, 옮긴 것이 왼쪽에 붙음) */
export type Spot = Where | { before: Node };

/** 실행 순서의 그 자리에 새것을 넣음 — after 가 스위치 짝 블록이면 스위치 뒤 */
export function insertAfter(proj: Ev3Project, entry: ProgramEntry, after: Node, thing: NewThing): string {
  return insertAt(proj, entry, { after }, thing);
}

/** 새로 넣을 것의 크기와 실행 순서 줄 높이(위에서부터) — 끄는 동안 그림자용 */
export function newShape(thing: NewThing): { w: number; h: number; seq: number } {
  if (thing.kind === 'start') return { w: 70, h: 91, seq: 42 };
  let i = 0;
  const fake = { newId: (p: string) => `${p}~${i++}`, newInterrupt: () => 'i' } as unknown as ProgramMap;
  const b = buildNew(fake, thing, 0, 1000, undefined, undefined);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of b.lines) {
    if (/^\s/.test(l)) continue;
    const m = l.match(/\sBounds="(-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+)"/);
    if (!m) continue;
    const [x, y, w, h] = m.slice(1).map(Number);
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h);
  }
  if (!isFinite(x0)) return { w: b.w, h: b.h, seq: 42 };
  return { w: x1 - x0, h: y1 - y0, seq: 1009 - y0 };
}

/** 앞이 빈 블록(bef) 바로 왼쪽에 새 블록 — 그 블록은 그대로 */
function insertBefore(pe: ProgramEdit, bef: Node, thing: NewThing): string {
  const bp = pe.map.places.get(bef);
  if (!bp) throw new EditError(L('그 블록 앞에는 넣을 수 없어요', "Can't insert before that block"));
  const d = bp.diagram;
  let tHead: Node = bef;
  if (bef.kind === 'switch' && bef.pairedId) tHead = d.nodes.find((x) => x.id === (bef as SwitchNode).pairedId) ?? bef;
  const ti = seqInOf(tHead, d);
  if (!ti) throw new EditError(L('그 블록 앞에는 넣을 수 없어요', "Can't insert before that block"));
  if (wireAt(d, ti.node, ti.term)) throw new EditError(L('그 블록 앞은 이미 이어져 있어요', 'Something is already connected before that block'));
  const tr = pe.cur(tHead);
  const c = tr.y + seqInY(tHead); // 실행 순서 줄
  const w = newShape(thing).w;
  const outWire = pe.map.newId('w');
  const b = buildNew(pe.map, thing, Math.round(tr.x - w), Math.round(c - 9), undefined, outWire);
  pe.ed.append(pe.container(d), b.lines);
  pe.setWireAttr(ti.node, ti.term, d, outWire);
  pe.ed.append(pe.container(d), [wireLine(outWire, `${b.outNode}:${b.outTerm}`, `${escapeName(ti.node)}:${rawTermId(pe, d, ti.node, ti.term)}`)]);
  pe.commit();
  return b.id;
}

const VAR_X3: Record<string, string> = { Single: 'X3Numeric', Boolean: 'X3Boolean', String: 'X3String', NumericArray: 'X3NumericArray', BooleanArray: 'X3BooleanArray' };

/** 변수 블록(X3.Lib:GlobalGetSingle …)이 쓰는 변수 꼴(X3Numeric …) — 변수 블록이 아니면 null */
export function varTypeOfVix(vix: string): string | null {
  const m = /Global(?:Get|Set)(Single|Boolean|String|NumericArray|BooleanArray)$/.exec(vix);
  return m ? VAR_X3[m[1]] : null;
}

/** 그 꼴의 변수 이름들(프로젝트 목록 순서) */
export function varNamesOf(proj: Ev3Project, type: string): string[] {
  return proj.variables.filter((v) => v.type === type).map((v) => v.name);
}

/** 변수 블록 — 변수 이름이 비었으면 그 꼴의 첫 변수로(EV3 Lab 처럼 바로 이름이 보이게) */
function varDefault(proj: Ev3Project, vix: string, name: string | undefined): string | undefined {
  if (name) return name;
  const ty = varTypeOfVix(vix);
  return ty ? varNamesOf(proj, ty)[0] : undefined;
}
function withDefaults(proj: Ev3Project, thing: NewThing): NewThing {
  if (thing.kind !== 'block') return thing;
  const n = varDefault(proj, thing.vix, thing.values?.name);
  return n ? { ...thing, values: { ...thing.values, name: n } } : thing;
}

export function insertAt(proj: Ev3Project, entry: ProgramEntry, where: Spot, thing: NewThing): string {
  if (thing.kind === 'start') return addStart(proj, entry);
  thing = withDefaults(proj, thing);
  if (thing.kind === 'my' && callsInto(proj, thing.vix, entry.file)) throw new EditError(L('내 블록이 자기 자신을 부르게 될 수는 없어요', "A My Block can't call itself"));
  const pe = new ProgramEdit(proj, entry);
  if ('before' in where) return insertBefore(pe, where.before, thing);
  let d: Diagram;
  let after: Node;
  if ('after' in where) {
    after = where.after;
    const place = pe.map.places.get(after);
    if (place) d = place.diagram;
    else {
      // 루프 반복 횟수 블록이면 그 루프 안 맨 앞
      const lp = [...pe.map.places.keys()].find((x) => x.kind === 'loop' && x.index === after) as LoopNode | undefined;
      if (!lp) throw new EditError(L('넣을 자리를 찾지 못했어요', "Couldn't find a place to insert"));
      d = lp.body;
    }
  } else if ('loopStart' in where) {
    if (!where.loopStart.index) throw new EditError(L('이 루프에는 넣을 자리가 없어요', "There's no place to insert in this loop"));
    after = where.loopStart.index;
    d = where.loopStart.body;
  } else {
    const c = where.caseStart.cases.find((x) => x.id === where.caseId);
    const o = c?.nodes.find((x) => x.kind === 'seq' && x.id === 'Output');
    if (!c || !o) throw new EditError(L('넣을 자리를 찾지 못했어요', "Couldn't find a place to insert"));
    after = o;
    d = c;
  }
  let src: Node = after;
  if (after.kind === 'block' && after.tag === 'PairedConfigurableMethodCall') {
    const s = d.nodes.find((x) => x.kind === 'switch' && x.pairedId === after.id);
    if (s) src = s;
  }
  const out = seqOutOf(src);
  if (!out) throw new EditError(L('이 블록 뒤에는 넣을 수 없어요', "Can't insert after this block"));
  const srcTerm = 'terms' in src ? src.terms.find((t) => t.id === out.term) : undefined;
  const seqAbsY = src.rect.y + (srcTerm ? srcTerm.rect.y + srcTerm.rect.h / 2 : 42);
  const x = src.rect.x + src.rect.w;
  const old = wireAt(d, out.node, out.term);
  const dst = old && endpoints(old).find((e) => !(e.node === out.node && e.term === out.term));
  const inWire = old?.id ?? pe.map.newId('w');
  const outWire = dst ? pe.map.newId('w') : undefined;
  const b = buildNew(pe.map, thing, x, Math.round(seqAbsY - 9) + 0, inWire, outWire);
  // 블록 seqY 기준으로 위치를 다시 맞춤 (buildNew 는 seqY = 실행 순서 점 위쪽)
  const moved = new Set<string>();
  if (dst) shiftChain(pe, d, dst.node, b.w, moved);
  straighten(pe, d, moved);
  pe.ed.append(pe.container(d), b.lines);
  const srcRaw = rawTermId(pe, d, out.node, out.term);
  if (old) pe.ed.setAttr(pe.el(old), 'Joints', `N(${escapeName(out.node)}:${srcRaw}) N(${b.inNode}:${b.inTerm})`);
  else {
    pe.setWireAttr(out.node, out.term, d, inWire);
    pe.ed.append(pe.container(d), [wireLine(inWire, `${escapeName(out.node)}:${srcRaw}`, `${b.inNode}:${b.inTerm}`)]);
  }
  if (dst && outWire) {
    pe.setWireAttr(dst.node, dst.term, d, outWire);
    pe.ed.append(pe.container(d), [wireLine(outWire, `${b.outNode}:${b.outTerm}`, `${escapeName(dst.node)}:${rawTermId(pe, d, dst.node, dst.term)}`)]);
  }
  pe.commit();
  return b.id;
}

export const isStart = (n: Node) => n.kind === 'block' && n.tag === 'StartBlock';

/**
 * 시작 블록 하나 더 — EV3 Lab 처럼 시작 블록마다 따로 동시에(멀티태스킹) 실행됨.
 * at(맨 위 그림 좌표, 블록 왼쪽 위)이 없으면 지금 있는 것들 아래.
 */
export function addStart(proj: Ev3Project, entry: ProgramEntry, at?: { x: number; y: number }): string {
  const pe = new ProgramEdit(proj, entry);
  const root = entry.program!.root;
  let x: number, y: number;
  if (at) {
    x = at.x;
    y = at.y;
  } else {
    const first = root.nodes.find(isStart) as BlockNode | undefined;
    let bottom = -Infinity;
    for (const n of root.nodes) if (n.kind !== 'seq' && n.kind !== 'comment') bottom = Math.max(bottom, n.rect.y + n.rect.h);
    x = first ? first.rect.x : 0;
    y = isFinite(bottom) ? bottom + 40 : 0;
  }
  const id = pe.map.newId('n');
  pe.ed.append(pe.container(root), [
    `<StartBlock Id="${id}" Bounds="${Math.round(x)} ${Math.round(y)} 70 91" Target="X3\\.Lib:StartBlockTest">`,
    '<ConfigurableMethodTerminal>',
    '<Terminal Id="Result" Direction="Output" DataType="Boolean" Hotspot="0.5 1" Bounds="0 0 0 0" />',
    '</ConfigurableMethodTerminal>',
    `<Terminal Id="SequenceOut" Direction="Output" DataType="${SEQ_T}" Hotspot="1 0.5" Bounds="52 33 18 18" />`,
    '</StartBlock>',
  ]);
  pe.commit();
  return id;
}

/**
 * 아무 데도 잇지 않고 그 자리에 놓기(EV3 Lab 처럼 팔레트 블록을 캔버스에 꺼내 둠) — at = 블록 왼쪽 위.
 * 실행 순서에 이어지지 않은 블록은 실행되지 않음(나중에 끌어 붙임).
 */
export function insertLoose(proj: Ev3Project, entry: ProgramEntry, at: { x: number; y: number }, thing: NewThing): string {
  if (thing.kind === 'start') return addStart(proj, entry, at);
  thing = withDefaults(proj, thing);
  if (thing.kind === 'my' && callsInto(proj, thing.vix, entry.file)) throw new EditError(L('내 블록이 자기 자신을 부르게 될 수는 없어요', "A My Block can't call itself"));
  const pe = new ProgramEdit(proj, entry);
  const sh = newShape(thing);
  // buildNew 의 seqY = 실행 순서 줄 — 위쪽 끝이 at.y 가 되게
  const b = buildNew(pe.map, thing, Math.round(at.x), Math.round(at.y + sh.seq - 9), undefined, undefined);
  pe.ed.append(pe.container(entry.program!.root), b.lines);
  pe.commit();
  return b.id;
}

/** 노드 지우기 — 앞뒤 실행 순서는 다시 이음, 데이터 와이어는 끊음 */
export function deleteNode(proj: Ev3Project, entry: ProgramEntry, n: Node): void {
  if (isStart(n) && entry.program!.root.nodes.filter(isStart).length < 2) throw new EditError(L('시작 블록이 하나뿐이면 지울 수 없어요', "Can't delete the only Start block"));
  if (n.kind === 'seq') throw new EditError(L('이것은 지울 수 없어요', "This can't be deleted"));
  const pe = new ProgramEdit(proj, entry);
  const place = pe.map.places.get(n);
  if (!place) throw new EditError(L('지울 블록을 찾지 못했어요 (루프 조건 블록은 지울 수 없어요)', "Couldn't find the block to delete (loop condition blocks can't be deleted)"));
  const d = place.diagram;
  let node: Node = n;
  let paired: Node | undefined;
  if (n.kind === 'block' && n.tag === 'PairedConfigurableMethodCall') {
    node = d.nodes.find((x) => x.kind === 'switch' && x.pairedId === n.id) ?? n;
  }
  if (node.kind === 'switch' && node.pairedId) paired = d.nodes.find((x) => x.id === node.pairedId);
  const gone = new Set<string>([node.id]);
  if (paired) gone.add(paired.id);
  if (node.kind === 'loop' || node.kind === 'switch') for (const t of node.tunnels) gone.add(t.id);

  const sin = seqInOf(node, d);
  const sout = seqOutOf(node);
  const win = sin && wireAt(d, sin.node, sin.term);
  const wout = sout && wireAt(d, sout.node, sout.term);
  const prev = win && endpoints(win).find((e) => !gone.has(e.node));
  const next = wout && endpoints(wout).find((e) => !gone.has(e.node));

  for (const w of d.wires) {
    const eps = endpoints(w);
    if (!eps.some((e) => gone.has(e.node))) continue;
    if (w === win || w === wout) continue;
    const src = eps[0];
    if (gone.has(src.node)) {
      pe.ed.remove(pe.el(w));
      for (const e of eps.slice(1)) if (!gone.has(e.node)) safeWire(pe, d, e, null);
    } else {
      const rest = eps.slice(1).filter((e) => !gone.has(e.node));
      if (!rest.length) {
        pe.ed.remove(pe.el(w));
        safeWire(pe, d, src, null);
      } else pe.ed.setAttr(pe.el(w), 'Joints', rawJoints(pe, d, [src, ...rest]));
    }
  }
  if (win && wout && prev && next) {
    pe.ed.setAttr(pe.el(win), 'Joints', rawJoints(pe, d, [prev, next]));
    pe.ed.remove(pe.el(wout));
    safeWire(pe, d, next, win.id);
  } else {
    if (win) {
      pe.ed.remove(pe.el(win));
      if (prev) safeWire(pe, d, prev, null);
    }
    if (wout) {
      pe.ed.remove(pe.el(wout));
      if (next) safeWire(pe, d, next, null);
    }
  }
  pe.ed.remove(pe.el(node));
  if (paired) pe.ed.remove(pe.el(paired));
  // 빈자리 메우기 — 뒤를 지운 폭만큼 당김
  const width = node.rect.w + (paired ? paired.rect.w : 0);
  const moved = new Set<string>();
  if (next) shiftChain(pe, d, next.node, -width, moved);
  straighten(pe, d, moved);
  pe.commit();
}

export function safeWire(pe: ProgramEdit, d: Diagram, e: { node: string; term: string }, wire: string | null) {
  if (wire === null && tunnelSide(pe, e.node, e.term)) return;
  try {
    pe.setWireAttr(e.node, e.term, d, wire);
  } catch {
    /* 터널 등 — 와이어 속성이 없는 끝 */
  }
}

/**
 * 터널 한쪽의 와이어가 없어짐 — 그 자리를 비우고, 이어진 쪽이 하나 이하로 남으면 터널째 지우며 남은 와이어 끝도 끊음.
 * 터널이 아니면 false.
 */
function tunnelSide(pe: ProgramEdit, tid: string, side: string): boolean {
  let s: LoopNode | SwitchNode | undefined;
  let t: TunnelNode | undefined;
  for (const n of pe.map.places.keys()) {
    if (n.kind !== 'loop' && n.kind !== 'switch') continue;
    const f = n.tunnels.find((x) => x.id === tid);
    if (f) {
      s = n;
      t = f;
      break;
    }
  }
  if (!s || !t) return false;
  const el = pe.el(t);
  if (!el.getAttribute('Id')) return true; // 이미 지움
  const parts = (el.getAttribute('Terminals') || '').split(',').map((x) => x.trim()).filter(Boolean);
  const out = parts.map((x) => (x.split('=')[0].trim() === side ? side : x));
  const wired = out.filter((x) => x.includes('='));
  if (wired.length > 1) {
    pe.ed.setAttr(el, 'Terminals', out.join(', '));
    return true;
  }
  pe.ed.remove(el);
  el.removeAttribute('Id');
  for (const x of wired) {
    const [sd, w] = x.split('=').map((y) => y.trim());
    const d = sd === s.id ? pe.map.places.get(s)?.diagram : s.kind === 'loop' ? s.body : s.cases.find((c) => c.id === sd);
    const wire = d?.wires.find((y) => y.id === w);
    if (d && wire && pe.el(wire).getAttribute('Id')) dropEnd(pe, d, wire, { node: tid, term: sd });
  }
  return true;
}

/** 터널째 끊기 — 터널을 지나는 바깥 · 안쪽 와이어를 모두 끊고 터널을 지움(EV3 Lab 처럼 터널을 아래로 끌어 놓으면) */
export function cutTunnel(proj: Ev3Project, entry: ProgramEntry, owner: LoopNode | SwitchNode, tunnelId: string): void {
  const pe = new ProgramEdit(proj, entry);
  const s = [...pe.map.places.keys()].find((n) => n.id === owner.id) as LoopNode | SwitchNode | undefined;
  const t = s && (s.kind === 'loop' || s.kind === 'switch') ? s.tunnels.find((x) => x.id === tunnelId) : undefined;
  if (!s || !t) throw new EditError(L('터널을 찾지 못했어요', "Couldn't find the tunnel"));
  const el = pe.el(t);
  pe.ed.remove(el);
  el.removeAttribute('Id');
  for (const l of t.links) {
    if (!l.wire) continue;
    const d = l.side === s.id ? pe.map.places.get(s)?.diagram : s.kind === 'loop' ? s.body : s.cases.find((c) => c.id === l.side);
    const wire = d?.wires.find((y) => y.id === l.wire);
    if (d && wire && pe.el(wire).getAttribute('Id')) dropEnd(pe, d, wire, { node: tunnelId, term: l.side });
  }
  pe.commit();
}

/** 노드 옮기기(dx, dy) */
export function moveNode(proj: Ev3Project, entry: ProgramEntry, n: Node, dx: number, dy: number): void {
  const pe = new ProgramEdit(proj, entry);
  const place = pe.map.places.get(n);
  if (!place) throw new EditError(L('옮길 수 없어요', "Can't move this"));
  const d = place.diagram;
  const moved = new Set<string>([n.id]);
  pe.setBounds(n, { ...n.rect, x: n.rect.x + dx, y: n.rect.y + dy });
  // 스위치와 짝 블록은 같이
  if (n.kind === 'switch' && n.pairedId) {
    const p = d.nodes.find((x) => x.id === n.pairedId);
    if (p) {
      pe.setBounds(p, { ...p.rect, x: p.rect.x + dx, y: p.rect.y + dy });
      moved.add(p.id);
    }
  } else if (n.kind === 'block' && n.tag === 'PairedConfigurableMethodCall') {
    const s = d.nodes.find((x) => x.kind === 'switch' && x.pairedId === n.id);
    if (s) {
      pe.setBounds(s, { ...s.rect, x: s.rect.x + dx, y: s.rect.y + dy });
      moved.add(s.id);
    }
  }
  straighten(pe, d, moved);
  pe.commit();
}

const NUM = /^(Single|Int32|Double|Int16|Int8|UInt8|UInt16|UInt32)$/;
export function typesFit(from: string, to: string): boolean {
  if (from === to) return true;
  if (NUM.test(from) && NUM.test(to)) return true;
  // EV3 Lab 규칙 — 논리(삼각형)는 숫자(0 · 1) · 글자 칸에, 숫자(반원)는 글자 칸에 넣을 수 있음,
  // 글자(네모)는 다른 칸에 못 넣음
  if (from === 'Boolean' && NUM.test(to)) return true;
  if (to === 'String' && (NUM.test(from) || from === 'Boolean')) return true;
  return false;
}

export interface OutChoice {
  node: BlockNode;
  term: Term;
}

/** 같은 다이어그램에서 이 입력에 이을 수 있는 출력들 */
export function outputsFor(p: Program, n: Node, input: Term): OutChoice[] {
  const map = new ProgramMap(p);
  const home = n.kind === 'block' ? srcDiagram(map, n) : map.places.get(n)?.diagram;
  if (!home) return [];
  const out: OutChoice[] = [];
  const list: BlockNode[] = [];
  // 같은 칸 + 바깥 칸들(루프 · 스위치 밖에서 안으로 — 터널로 이음)
  for (let d: Diagram | undefined = home; d; d = map.parentDiagram.get(d)) {
    for (const x of d.nodes) if (x.kind === 'block') list.push(x);
    const owner = map.diagramOwner.get(d);
    if (owner?.kind === 'loop' && owner.index) list.push(owner.index);
  }
  for (const b of list) {
    if (b === n) continue;
    for (const t of b.terms) if (t.param && t.dir === 'out' && t.type !== 'seq' && t.rect.w > 0 && typesFit(t.type, input.type)) out.push({ node: b, term: t });
  }
  return out;
}

/** 출력 → 입력 와이어 잇기(입력에 있던 와이어는 끊음) */
export function connect(proj: Ev3Project, entry: ProgramEntry, src: BlockNode, srcTerm: Term, dst: Node, dstTerm: Term): void {
  if (!typesFit(srcTerm.type, dstTerm.type)) throw new EditError(L('값의 꼴이 맞지 않아 이을 수 없어요', "Can't connect: the value types don't match"));
  const pe = new ProgramEdit(proj, entry);
  const d = dst.kind === 'block' ? srcDiagram(pe.map, dst) : pe.map.places.get(dst)?.diagram;
  if (!d) throw new EditError(L('이을 자리를 찾지 못했어요', "Couldn't find where to connect"));
  const sd = srcDiagram(pe.map, src);
  if (!sd) throw new EditError(L('값을 내는 블록을 찾지 못했어요', "Couldn't find the block that outputs the value"));
  const lk = new Linker(pe);
  if (sd === d) {
    lk.link(d, { node: src.id, term: srcTerm.id }, { node: dst.id, term: dstTerm.id });
    lk.finish();
    pe.commit();
    return;
  }
  // 루프 · 스위치 경계를 넘음 — EV3 Lab 처럼 테두리 아래에 터널을 두고 안팎 와이어를 이음
  const up = chainTo(pe.map, sd);
  const down = chainTo(pe.map, d);
  const common = up.find((x) => down.includes(x));
  if (!common) throw new EditError(L('이을 길을 찾지 못했어요', "Couldn't find a way to connect"));
  const ups = up.slice(0, up.indexOf(common));
  const downs = down.slice(0, down.indexOf(common)).reverse();
  const srcX = src.rect.x + srcTerm.rect.x + srcTerm.rect.w / 2;
  const dstX = dst.rect.x + dstTerm.rect.x + dstTerm.rect.w / 2;
  const upX = xInStructs(pe.map, sd, srcX, common);
  const downX = xInStructs(pe.map, d, dstX, common).reverse();
  noFlat([...upX, ...downX].map((x) => x.s));
  let end = { node: src.id, term: srcTerm.id };
  // 안 → 밖
  for (let i = 0; i < ups.length; i++) {
    const inner = ups[i];
    const { s, x } = upX[i];
    const tid = lk.tunnel(s, x);
    lk.link(inner, end, { node: tid, term: inner.id });
    end = { node: tid, term: s.id };
  }
  // 밖 → 안
  for (let i = 0; i < downs.length; i++) {
    const inner = downs[i];
    const { s, x } = downX[i];
    const outer = pe.map.parentDiagram.get(inner)!;
    // 같은 값이 이미 이 구조로 들어가는 터널이 있으면 그것을 씀
    const old = lk.findTunnel(outer, end, s);
    if (old) {
      end = { node: old, term: inner.id };
      continue;
    }
    const tid = lk.tunnel(s, x);
    lk.link(outer, end, { node: tid, term: s.id });
    end = { node: tid, term: inner.id };
  }
  lk.link(d, end, { node: dst.id, term: dstTerm.id });
  lk.finish();
  pe.commit();
}

/**
 * 터널에서 다시 끌어 안쪽 블록 입력에 — EV3 Lab 처럼 이미 들어온 값을 루프 · 스위치 안 다른 블록(다른 칸 포함)에도.
 * 더 안쪽 구조면 거기에도 터널을 둠.
 */
export function connectTunnel(proj: Ev3Project, entry: ProgramEntry, owner: LoopNode | SwitchNode, tunnelId: string, dst: Node, dstTerm: Term): void {
  const pe = new ProgramEdit(proj, entry);
  const d = dst.kind === 'block' ? srcDiagram(pe.map, dst) : pe.map.places.get(dst)?.diagram;
  if (!d) throw new EditError(L('이을 자리를 찾지 못했어요', "Couldn't find where to connect"));
  const s = [...pe.map.places.keys()].find((n) => n.id === owner.id) as LoopNode | SwitchNode | undefined;
  if (!s || (s.kind !== 'loop' && s.kind !== 'switch') || !s.tunnels.some((t) => t.id === tunnelId)) throw new EditError(L('터널을 찾지 못했어요', "Couldn't find the tunnel"));
  const down = chainTo(pe.map, d);
  const top = down.findIndex((x) => pe.map.diagramOwner.get(x) === s);
  if (top < 0) throw new EditError(L('터널의 루프 · 스위치 안 블록에만 이을 수 있어요', "Can only connect to blocks inside the tunnel's loop or switch"));
  const inner0 = down[top];
  const downs = down.slice(0, top).reverse();
  const dstX = dst.rect.x + dstTerm.rect.x + dstTerm.rect.w / 2;
  const downX = xInStructs(pe.map, d, dstX, inner0).reverse();
  noFlat([s, ...downX.map((x) => x.s)]);
  const lk = new Linker(pe);
  let end = { node: tunnelId, term: inner0.id };
  for (let i = 0; i < downs.length; i++) {
    const inner = downs[i];
    const { s: si, x } = downX[i];
    const outer = pe.map.parentDiagram.get(inner)!;
    const old = lk.findTunnel(outer, end, si);
    if (old) {
      end = { node: old, term: inner.id };
      continue;
    }
    const tid = lk.tunnel(si, x);
    lk.link(outer, end, { node: tid, term: si.id });
    end = { node: tid, term: inner.id };
  }
  lk.link(d, end, { node: dst.id, term: dstTerm.id });
  lk.finish();
  pe.commit();
}

/** 값을 내는 블록이 놓인 다이어그램(루프 횟수 블록은 루프 몸통) */
function srcDiagram(map: ProgramMap, src: BlockNode): Diagram | undefined {
  const pl = map.places.get(src);
  if (pl) return pl.diagram;
  for (const n of map.places.keys()) if (n.kind === 'loop' && (n.index === src || n.stop === src)) return n.body;
  return undefined;
}
/** 다이어그램에서 맨 위까지 */
function chainTo(map: ProgramMap, d: Diagram): Diagram[] {
  const out: Diagram[] = [];
  for (let c: Diagram | undefined = d; c; c = map.parentDiagram.get(c)) out.push(c);
  return out;
}
/** 안쪽 다이어그램의 가로 자리 x 를, 바깥으로 나가며 각 구조 안 좌표로 */
function xInStructs(map: ProgramMap, dd: Diagram, x: number, until: Diagram): { s: LoopNode | SwitchNode; x: number }[] {
  const out: { s: LoopNode | SwitchNode; x: number }[] = [];
  let cur = dd;
  let cx = x;
  while (cur !== until) {
    const s = map.diagramOwner.get(cur)!;
    const inS = (s.kind === 'switch' ? (s.cases.find((c) => c === cur)?.rect.x ?? 0) : 0) + cx;
    out.push({ s, x: inS });
    cx = s.rect.x + inS;
    cur = map.parentDiagram.get(cur)!;
  }
  return out;
}

/** 와이어 · 터널 잇기(한 번의 고치기 안에서 새로 만든 터널은 끝에 한꺼번에 씀) */
class Linker {
  private made = new Map<string, { s: LoopNode | SwitchNode; sides: [string, string][]; bounds: string }>();
  constructor(private pe: ProgramEdit) {}

  /** 구조 테두리 아래에 터널 하나 — 바깥(구조 Id)과 안쪽 칸마다 자리 */
  tunnel(s: LoopNode | SwitchNode, x: number): string {
    const pe = this.pe;
    const id = pe.map.newId('n');
    pe.map.ids.add(id);
    const r = pe.cur(s);
    const bounds = `${Math.round(Math.max(4, Math.min(r.w - 34, x - 15)))} ${Math.round(r.h - 32)} 30 63`;
    const sides = (s.kind === 'loop' ? [s.id, s.body.id] : [s.id, ...s.cases.map((c) => c.id)]).map((x) => [x, ''] as [string, string]);
    this.made.set(id, { s, sides, bounds });
    return id;
  }

  /** 새 터널을 XML 에 씀 */
  finish(): void {
    for (const [id, t] of this.made) {
      const el = this.pe.el(t.s);
      const terms = t.sides.map(([a, w]) => (w ? `${a}=${w}` : a)).join(', ');
      const tag = t.s.kind === 'loop' ? `${el.localName}.ConfigurableLoopTunnel AutoIndex="False"` : `${el.localName}.ConfigurableCaseTunnel`;
      this.pe.ed.append(el, [`<${tag} Id="${id}" Terminals="${terms}" Bounds="${t.bounds}" />`]);
    }
  }

  /** end 의 와이어가 이미 구조 s 의 바깥 자리에 이어진 터널 */
  findTunnel(outer: Diagram, end: { node: string; term: string }, s: LoopNode | SwitchNode): string | undefined {
    const w = this.made.has(end.node) ? this.made.get(end.node)!.sides.find((x) => x[0] === end.term)?.[1] : wireAt(outer, end.node, end.term)?.id;
    if (!w) return undefined;
    for (const [id, t] of this.made) if (t.s === s && t.sides.some((x) => x[0] === s.id && x[1] === w)) return id;
    for (const t of s.tunnels) if (t.links.some((l) => l.side === s.id && l.wire === w)) return t.id;
    return undefined;
  }

  private isTunnel(node: string): LoopNode | SwitchNode | undefined {
    if (this.made.has(node)) return this.made.get(node)!.s;
    for (const n of this.pe.map.places.keys()) if ((n.kind === 'loop' || n.kind === 'switch') && n.tunnels.some((t) => t.id === node)) return n;
    return undefined;
  }

  /** 터널의 한쪽(side)에 와이어 Id 적기 */
  private setTunnel(s: LoopNode | SwitchNode, tid: string, side: string, wire: string) {
    const m = this.made.get(tid);
    if (m) {
      for (const x of m.sides) if (x[0] === side) x[1] = wire;
      return;
    }
    const t = s.tunnels.find((x) => x.id === tid)!;
    const el = this.pe.el(t);
    const parts = (el.getAttribute('Terminals') || '').split(',').map((x) => x.trim()).filter(Boolean);
    const has = parts.some((x) => x.split('=')[0].trim() === side);
    const out = parts.map((x) => (x.split('=')[0].trim() === side ? `${side}=${wire}` : x));
    if (!has) out.push(`${side}=${wire}`);
    this.pe.ed.setAttr(el, 'Terminals', out.join(', '));
  }
  private setEnd(d: Diagram, e: { node: string; term: string }, wire: string) {
    const t = this.isTunnel(e.node);
    if (t) this.setTunnel(t, e.node, e.term, wire);
    else this.pe.setWireAttr(e.node, e.term, d, wire);
  }

  /** 한 다이어그램 안에서 a(값 내는 쪽) → b */
  link(d: Diagram, a: { node: string; term: string }, b: { node: string; term: string }): void {
    const pe = this.pe;
    if (!this.isTunnel(b.node)) {
      const had = wireAt(d, b.node, b.term);
      if (had) dropEnd(pe, d, had, b);
    }
    const madeA = this.made.get(a.node);
    const wA = madeA ? madeA.sides.find((x) => x[0] === a.term)?.[1] : undefined;
    const exist = madeA ? (wA ? d.wires.find((w) => w.id === wA) : undefined) : wireAt(d, a.node, a.term);
    if (exist) {
      pe.ed.setAttr(pe.el(exist), 'Joints', rawJoints(pe, d, [...endpoints(exist), b]));
      this.setEnd(d, b, exist.id);
      return;
    }
    const id = pe.map.newId('w');
    pe.map.wireIds.add(id);
    pe.ed.append(pe.container(d), [`<Wire Id="${id}" Joints="${escAttr(rawJoints(pe, d, [a, b]))}" />`]);
    this.setEnd(d, a, id);
    this.setEnd(d, b, id);
  }
}

function dropEnd(pe: ProgramEdit, d: Diagram, w: Wire, end: { node: string; term: string }) {
  const eps = endpoints(w);
  const rest = eps.filter((e) => !(e.node === end.node && e.term === end.term));
  safeWire(pe, d, end, null);
  // 값을 내는 끝(첫 끝)이 빠지면 와이어째 없어짐
  const isSrc = eps.length > 0 && eps[0].node === end.node && eps[0].term === end.term;
  if (rest.length <= 1 || isSrc) {
    const we = pe.el(w);
    pe.ed.remove(we);
    we.removeAttribute('Id');
    for (const e of rest) safeWire(pe, d, e, null);
  } else pe.ed.setAttr(pe.el(w), 'Joints', rawJoints(pe, d, rest));
}


export function disconnect(proj: Ev3Project, entry: ProgramEntry, dst: Node, dstTerm: Term): void {
  const pe = new ProgramEdit(proj, entry);
  const place = pe.map.places.get(dst);
  const d = place?.diagram ?? (pe.map.p.root);
  const w = wireAt(d, dst.id, dstTerm.id);
  if (!w) throw new EditError(L('이어진 와이어가 없어요', 'No wire is connected'));
  dropEnd(pe, d, w, { node: dst.id, term: dstTerm.id });
  pe.commit();
}

/** 프로그램 안 실행 순서의 마지막 노드(맨 위 다이어그램, 시작 블록부터) */
export function lastInChain(p: Program): Node | undefined {
  const d = p.root;
  let n: Node | undefined = d.nodes.find((x) => x.kind === 'block' && x.tag === 'StartBlock');
  const seen = new Set<Node>();
  while (n && !seen.has(n)) {
    seen.add(n);
    let cur: Node = n;
    if (cur.kind === 'block' && cur.tag === 'PairedConfigurableMethodCall') {
      const s = d.nodes.find((x) => x.kind === 'switch' && x.pairedId === cur.id);
      if (s) cur = s;
    }
    const o = seqOutOf(cur);
    const w = o && wireAt(d, o.node, o.term);
    const nx = w && endpoints(w).find((e) => !(e.node === o!.node && e.term === o!.term));
    if (!nx) return cur;
    const nn = d.nodes.find((x) => x.id === nx.node);
    if (!nn) return cur;
    n = nn;
  }
  return n;
}

// ───────────────────────── 모드 바꾸기 ─────────────────────────

/** 블록이 어떤 자리에 있나 — 모드 고르기 목록이 달라짐 */
export type ModeSlot = 'block' | 'wait' | 'loop' | 'switch' | 'fixed';

export function modeSlot(p: Program, b: BlockNode): ModeSlot {
  if (/^(StartBlock|LoopIndex)/.test(b.target.replace(/\.vix$/, '')) || b.tag === 'StartBlock') return 'fixed';
  if (b.tag === 'ConfigurableWaitFor') return 'wait';
  if (b.tag === 'PairedConfigurableMethodCall') return 'switch';
  const m = new ProgramMap(p);
  if (!m.places.get(b)) return [...m.places.keys()].some((x) => x.kind === 'loop' && x.stop === b) ? 'loop' : 'fixed';
  return 'block';
}

function switchType(def: StdBlockDef): string {
  const sel = def.interface === 'Selector' || /Numeric/.test(def.vix);
  return /String/.test(def.vix) ? 'String' : sel ? 'Int32' : 'Boolean';
}

/** 이 블록 자리에서 고를 수 있는 다른 모드(같은 무리 · 같은 꼴) */
export function modeChoices(p: Program, b: BlockNode): StdBlockDef[] {
  const slot = modeSlot(p, b);
  if (slot === 'fixed') return [];
  const cur = lookupBlock(b.target).def;
  const all = allStdBlocks().filter((d) => !/^neverUsed/.test(d.vix));
  if (slot === 'block') {
    if (!cur) return [];
    return all.filter((d) => d.group === cur.group && d.interface !== 'Change' && !/^(LoopCondition|CaseSelector|Wait)$/.test(d.group));
  }
  if (slot === 'wait') return all.filter((d) => d.group === 'Wait' || d.interface === 'Compare' || d.interface === 'Change');
  if (slot === 'loop') return all.filter((d) => d.group === 'LoopCondition' || d.interface === 'Compare');
  const sw = new ProgramMap(p);
  const place = sw.places.get(b);
  const s = place?.diagram.nodes.find((x) => x.kind === 'switch' && x.pairedId === b.id) as SwitchNode | undefined;
  const dt = s?.dataType ?? 'Boolean';
  void dt; // 꼴이 달라도 됨 — 바꾸면 칸 이름을 새 꼴로 바꿔 줌(convertSwitch)
  return all.filter((d) => d.group === 'CaseSelector' || d.interface === 'Compare' || d.interface === 'Selector');
}

/** 블록을 같은 자리의 다른 모드로 — 이름이 같은 값 · 와이어는 이어받고, 폭이 바뀌면 뒤를 밀거나 당김 */
export function changeMode(proj: Ev3Project, entry: ProgramEntry, b: BlockNode, vix: string): void {
  const p = entry.program;
  if (!p) throw new EditError(L('읽지 못한 프로그램은 고칠 수 없어요', "A program that couldn't be read can't be edited"));
  if (!modeChoices(p, b).some((d) => d.vix === vix)) throw new EditError(L('이 자리에서는 그 모드로 바꿀 수 없어요', "Can't switch to that mode here"));
  const def = defOf(vix);
  const pe = new ProgramEdit(proj, entry);
  const place = pe.map.places.get(b);
  const loop = place ? undefined : ([...pe.map.places.keys()].find((x) => x.kind === 'loop' && x.stop === b) as LoopNode | undefined);
  const d = place?.diagram ?? loop?.body;
  if (!d) throw new EditError(L('바꿀 블록을 찾지 못했어요', "Couldn't find the block to change"));
  const values: Record<string, string> = {};
  const wires: Record<string, string> = {};
  const dropped: { w: Wire; term: string }[] = [];
  for (const t of b.terms) {
    if (!t.param) continue;
    const pd = def.params.find((x) => x.name === t.id || x.name === t.canon);
    const fits = pd && (pd.dir === 'Input') === (t.dir === 'in') && (t.dir === 'in' ? typesFit(t.type, pd.type || 'Single') || typesFit(pd.type || 'Single', t.type) : typesFit(pd.type || 'Single', t.type));
    if (pd && t.value !== undefined && t.dir === 'in') values[pd.name] = t.value;
    if (t.wire) {
      const w = wireAt(d, b.id, t.id);
      if (pd && fits && w) wires[pd.name] = t.wire;
      else if (w) dropped.push({ w, term: t.id });
    }
  }
  const vn = varDefault(proj, vix, values.name);
  if (vn) values.name = vn;
  const sIn = b.terms.find((t) => t.id === 'SequenceIn');
  const sOut = b.terms.find((t) => t.id === 'SequenceOut');
  const r = blockXml(def, {
    id: b.id,
    x: b.rect.x,
    y: b.rect.y,
    tag: b.tag,
    seqIn: sIn?.wire,
    seqOut: sOut?.wire,
    noSeqOut: !!sOut && sOut.rect.w === 0,
    extra: b.tag === 'PairedConfigurableMethodCall' ? ` PairedStructure="${escAttr(b.paired ?? '')}"` : '',
    values,
    wires,
  });
  // 끊기는 와이어 — 다른 끝만 고침(이 블록 쪽은 새 XML 로 바뀜)
  for (const { w, term } of dropped) {
    const rest = endpoints(w).filter((e) => !(e.node === b.id && e.term === term));
    if (rest.length <= 1) {
      pe.ed.remove(pe.el(w));
      for (const e of rest) safeWire(pe, d, e, null);
    } else pe.ed.setAttr(pe.el(w), 'Joints', rawJoints(pe, d, rest));
  }
  pe.ed.replace(pe.el(b), r.lines);
  // 스위치 조건의 꼴(참/거짓 · 숫자 · 글자)이 바뀌면 칸 이름들도 새 꼴로
  if (b.tag === 'PairedConfigurableMethodCall') {
    const sw = d.nodes.find((x) => x.kind === 'switch' && x.pairedId === b.id) as SwitchNode | undefined;
    const old = lookupBlock(b.target).def;
    if (sw && (switchType(def) !== sw.dataType || selKind(def.vix) !== (old ? selKind(old.vix) : ''))) convertSwitch(pe, sw, def.vix);
  }
  const dw = r.w - b.rect.w;
  const moved = new Set<string>([b.id]);
  if (dw) {
    if (loop) growStructure(pe, loop, dw, moved);
    else if (b.tag === 'PairedConfigurableMethodCall') {
      const s = d.nodes.find((x) => x.kind === 'switch' && x.pairedId === b.id);
      if (s) shiftChain(pe, d, s.id, dw, moved);
    } else {
      const o = seqOutOf(b);
      const w = o && wireAt(d, o.node, o.term);
      const nx = w && endpoints(w).find((e) => !(e.node === o!.node && e.term === o!.term));
      if (nx) shiftChain(pe, d, nx.node, dw, moved);
    }
  }
  straighten(pe, d, moved);
  pe.commit();
}

/**
 * 내 블록 칸이 바뀐 뒤 — 이 프로그램에서 그 내 블록을 부르는 블록들을 새 칸으로 다시 만듦.
 * 남은 칸의 값 · 와이어는 그대로, 없어진 칸의 와이어는 끊음. 바꾼 블록 수를 돌려줌.
 */
export function syncMyBlockCalls(proj: Ev3Project, entry: ProgramEntry, file: string): number {
  if (!entry.program) return 0;
  const params = myBlockParams(proj, file);
  const def: StdBlockDef = {
    vix: file, group: 'MyBlock', family: 'MyBlock' as StdBlockDef['family'], mode: 'MyBlock',
    params: [{ name: INTR, type: 'Int32', dir: 'Input', default: '0' }, ...params],
  };
  let n = 0;
  const done = new Set<string>();
  for (;;) {
    const pe = new ProgramEdit(proj, entry);
    // 아직 칸이 맞지 않는 첫 블록
    const want = def.params.map((q) => `${q.dir}:${q.name}:${q.type}`).join('|');
    const b = [...pe.map.places.keys()].find((x): x is BlockNode => x.kind === 'block' && x.target === file && !done.has(x.id)
      && x.terms.filter((t) => t.param).map((t) => `${t.dir === 'in' ? 'Input' : 'Output'}:${t.canon}:${t.type}`).join('|') !== want);
    if (!b) return n;
    done.add(b.id);
    const d = pe.map.places.get(b)!.diagram;
    const values: Record<string, string> = {};
    const wires: Record<string, string> = {};
    const dropped: { w: Wire; term: string }[] = [];
    for (const t of b.terms) {
      if (!t.param) continue;
      const pd = def.params.find((x) => x.name === t.canon && (x.dir === 'Input') === (t.dir === 'in') && (x.type || 'Single') === t.type);
      if (pd && t.value !== undefined && t.dir === 'in') values[pd.name] = t.value;
      if (t.wire) {
        const w = wireAt(d, b.id, t.id);
        if (pd && w) wires[pd.name] = t.wire;
        else if (w) dropped.push({ w, term: t.id });
      }
    }
    const sIn = b.terms.find((t) => t.id === 'SequenceIn');
    const sOut = b.terms.find((t) => t.id === 'SequenceOut');
    const r = blockXml(def, { id: b.id, x: b.rect.x, y: b.rect.y, tag: b.tag, seqIn: sIn?.wire, seqOut: sOut?.wire, values, wires });
    for (const { w, term } of dropped) {
      const rest = endpoints(w).filter((e) => !(e.node === b.id && e.term === term));
      if (rest.length <= 1) {
        pe.ed.remove(pe.el(w));
        for (const e of rest) safeWire(pe, d, e, null);
      } else pe.ed.setAttr(pe.el(w), 'Joints', rawJoints(pe, d, rest));
    }
    pe.ed.replace(pe.el(b), r.lines);
    const dw = r.w - b.rect.w;
    const moved = new Set<string>([b.id]);
    if (dw) {
      const o = seqOutOf(b);
      const w = o && wireAt(d, o.node, o.term);
      const nx = w && endpoints(w).find((e) => !(e.node === o!.node && e.term === o!.term));
      if (nx) shiftChain(pe, d, nx.node, dw, moved);
    }
    straighten(pe, d, moved);
    pe.commit();
    n++;
  }
}

// ───────────────────────── 실행 순서 바꾸기(블록을 다른 자리로) ─────────────────────────

function resolveWhere(pe: ProgramEdit, where: Where): { d: Diagram; src: Node } {
  let d: Diagram;
  let after: Node;
  if ('after' in where) {
    after = where.after;
    const place = pe.map.places.get(after);
    if (place) d = place.diagram;
    else {
      const lp = [...pe.map.places.keys()].find((x) => x.kind === 'loop' && x.index === after) as LoopNode | undefined;
      if (!lp) throw new EditError(L('옮길 자리를 찾지 못했어요', "Couldn't find where to move it"));
      d = lp.body;
    }
  } else if ('loopStart' in where) {
    if (!where.loopStart.index) throw new EditError(L('이 루프에는 넣을 자리가 없어요', "There's no place to insert in this loop"));
    after = where.loopStart.index;
    d = where.loopStart.body;
  } else {
    const c = where.caseStart.cases.find((x) => x.id === where.caseId);
    const o = c?.nodes.find((x) => x.kind === 'seq' && x.id === 'Output');
    if (!c || !o) throw new EditError(L('옮길 자리를 찾지 못했어요', "Couldn't find where to move it"));
    after = o;
    d = c;
  }
  let src: Node = after;
  if (after.kind === 'block' && after.tag === 'PairedConfigurableMethodCall') {
    const s = d.nodes.find((x) => x.kind === 'switch' && x.pairedId === after.id);
    if (s) src = s;
  }
  return { d, src };
}

/** 요소 첫 태그의 속성 하나를 글에서 바꿈 */
function tagAttr(tag: string, name: string, value: string | null): string {
  const re = new RegExp(`\\s${name}="[^"]*"`);
  const without = tag.replace(re, '');
  if (value === null) return without;
  return without.replace(/^<([\w.:]+)/, `<$1 ${name}="${escAttr(value)}"`);
}

/**
 * 블록(또는 반복 · 스위치)을 실행 순서의 다른 자리로 — where 뒤에 들어감.
 * 앞뒤는 다시 잇고, 빈자리는 당기고, 들어간 자리 뒤는 밂. 다른 칸(루프 · 스위치 안팎)으로 옮기면 데이터 와이어는 끊음.
 * 반복 · 스위치 통째는 같은 칸 안에서만. 바뀐 게 없으면 false.
 */
export function relocate(proj: Ev3Project, entry: ProgramEntry, n: Node, where: Spot): boolean {
  if (n.kind === 'block' && n.tag === 'StartBlock' && !('before' in where)) throw new EditError(L('시작 블록은 다른 블록 앞에만 붙일 수 있어요', 'A Start block can only be attached in front of another block'));
  if (n.kind === 'seq' || n.kind === 'comment' || n.kind === 'other') throw new EditError(L('이것은 옮길 수 없어요', "This can't be moved"));
  const pe = new ProgramEdit(proj, entry);
  const place = pe.map.places.get(n);
  if (!place) throw new EditError(L('반복 조건 · 횟수 블록은 옮길 수 없어요', "Loop condition / count blocks can't be moved"));
  const d0 = place.diagram;
  let node: Node = n;
  let paired: BlockNode | undefined;
  if (n.kind === 'block' && n.tag === 'PairedConfigurableMethodCall') {
    node = d0.nodes.find((x) => x.kind === 'switch' && x.pairedId === n.id) ?? n;
  }
  if (node.kind === 'switch' && node.pairedId) paired = d0.nodes.find((x) => x.id === (node as SwitchNode).pairedId) as BlockNode | undefined;
  const gone = new Set<string>([node.id]);
  if (paired) gone.add(paired.id);
  const head: Node = paired ?? node; // 실행 순서가 들어오는 쪽

  const bef = 'before' in where ? where.before : undefined;
  let d1: Diagram;
  let src: Node | undefined;
  let tHead: Node | undefined; // before: 실행 순서가 들어오는 쪽(스위치면 조건 블록)
  if (bef) {
    const bp = pe.map.places.get(bef);
    if (!bp) throw new EditError(L('그 블록 앞에는 붙일 수 없어요', "Can't attach before that block"));
    d1 = bp.diagram;
    tHead = bef;
    if (bef.kind === 'switch' && bef.pairedId) tHead = d1.nodes.find((x) => x.id === (bef as SwitchNode).pairedId) ?? bef;
    if (gone.has(bef.id) || gone.has(tHead.id)) return false;
    const ti = seqInOf(tHead, d1);
    if (!ti) throw new EditError(L('그 블록 앞에는 붙일 수 없어요', "Can't attach before that block"));
    const tw = wireAt(d1, ti.node, ti.term);
    const from = tw && endpoints(tw)[0];
    if (from && !gone.has(from.node)) throw new EditError(L('그 블록 앞은 이미 이어져 있어요', 'Something is already connected before that block'));
  } else {
    const r = resolveWhere(pe, where as Where);
    d1 = r.d;
    src = r.src;
    if (gone.has(src.id)) return false;
  }
  // 자기 안으로는 못 옮김
  for (let dd: Diagram | undefined = d1; dd; dd = pe.map.parentDiagram.get(dd)) {
    if (pe.map.diagramOwner.get(dd) === node) throw new EditError(L('반복 · 스위치를 자기 안으로 옮길 수는 없어요', "A loop or switch can't be moved inside itself"));
  }
  const cross = d1 !== d0;
  if (cross && (node.kind === 'loop' || node.kind === 'switch')) throw new EditError(L('반복 · 스위치는 같은 칸 안에서만 옮길 수 있어요 — 안의 블록은 따로 옮겨 주세요', 'Loops and switches can only be moved within the same area — move the blocks inside them separately'));

  const sin = seqInOf(head, d0);
  const sout = seqOutOf(node);
  const win = sin ? wireAt(d0, sin.node, sin.term) : undefined;
  const wout = sout ? wireAt(d0, sout.node, sout.term) : undefined;
  const prev = win && endpoints(win).find((e) => !gone.has(e.node));
  const next = wout && endpoints(wout).find((e) => !gone.has(e.node));
  if (bef && tHead) return putBefore(pe, { node, head, paired, d0, d1, cross, win, wout, prev, next, tHead, gone });
  if (!src) return false;
  const out = seqOutOf(src);
  if (!out) throw new EditError(L('이 블록 뒤로는 옮길 수 없어요', "Can't move after this block"));
  // 이미 그 뒤 — 떨어져 있으면 앞 블록에 딱 붙임(뒤에 붙어 있던 블록도 같이)
  if (prev && prev.node === out.node && prev.term === out.term && !cross) {
    const sr0 = pe.cur(src);
    const st = 'terms' in src ? src.terms.find((t) => t.id === out.term) : undefined;
    const sy = sr0.y + (st ? st.rect.y + st.rect.h / 2 : 42);
    const hin = head.kind === 'block' || head.kind === 'loop' || head.kind === 'switch' ? head.terms.find((t) => t.id === 'SequenceIn') : undefined;
    const h0 = pe.cur(head);
    const ddx = sr0.x + sr0.w - h0.x;
    const ddy = sy - (hin ? hin.rect.y + hin.rect.h / 2 : 42) - h0.y;
    if (!ddx && !ddy) return false;
    const n0 = pe.cur(node);
    // 뒤 블록이 붙어 있었으면 같이 밂
    const nx = next && d0.nodes.find((x) => x.id === next.node);
    const glued = nx && nx.kind !== 'seq' && Math.abs(nx.rect.x - (n0.x + n0.w)) <= 2;
    pe.setBounds(head, { ...h0, x: h0.x + ddx, y: h0.y + ddy });
    if (paired) pe.setBounds(node, { ...n0, x: n0.x + ddx, y: n0.y + ddy });
    const mv = new Set<string>([head.id, node.id]);
    if (glued && next) shiftChain(pe, d0, next.node, ddx, mv);
    straighten(pe, d0, mv);
    pe.commit();
    return true;
  }

  const width = pe.cur(node).w + (paired ? pe.cur(paired).w : 0);
  const moved = new Set<string>();
  SKIP = gone;
  try {

  // ① 빼내기 — 앞뒤를 바로 이음
  if (win && wout && prev && next) {
    pe.ed.setAttr(pe.el(win), 'Joints', rawJoints(pe, d0, [prev, next]));
    pe.ed.remove(pe.el(wout));
    safeWire(pe, d0, next, win.id);
  } else {
    if (win) {
      pe.ed.remove(pe.el(win));
      if (prev) safeWire(pe, d0, prev, null);
    }
    if (wout) {
      pe.ed.remove(pe.el(wout));
      if (next) safeWire(pe, d0, next, null);
    }
  }
  if (next) shiftChain(pe, d0, next.node, -width, moved);
  // 다른 칸으로 가면 데이터 와이어 끊음
  if (cross) {
    for (const w of d0.wires) {
      if (w === win || w === wout) continue;
      const eps = endpoints(w);
      if (!eps.some((e) => gone.has(e.node))) continue;
      const s0 = eps[0];
      if (gone.has(s0.node)) {
        pe.ed.remove(pe.el(w));
        for (const e of eps.slice(1)) if (!gone.has(e.node)) safeWire(pe, d0, e, null);
      } else {
        const rest = eps.slice(1).filter((e) => !gone.has(e.node));
        if (!rest.length) {
          pe.ed.remove(pe.el(w));
          safeWire(pe, d0, s0, null);
        } else pe.ed.setAttr(pe.el(w), 'Joints', rawJoints(pe, d0, [s0, ...rest]));
      }
    }
  }

  // ② 넣을 자리 — src 오른쪽(빼낸 뒤 당겨진 자리 기준)
  const sr = pe.cur(src);
  const srcTerm = 'terms' in src ? src.terms.find((t) => t.id === out.term) : undefined;
  const seqY = sr.y + (srcTerm ? pe.cur(srcTerm).y + pe.cur(srcTerm).h / 2 : 42);
  const x = sr.x + sr.w;
  // 들어갈 자리의 원래 와이어(빼내며 다시 쓴 win 이면 그 결과 기준)
  let ow = wireAt(d1, out.node, out.term);
  let dst: { node: string; term: string } | undefined;
  if (ow === win && prev && next) dst = next; // src = prev 이면 위에서 끝났음 — 여기는 다른 칸에서 온 경우 없음
  else if (ow === wout) {
    ow = undefined; // src = n 은 없음
  } else dst = ow && endpoints(ow).find((e) => !(e.node === out.node && e.term === out.term));
  if (dst && gone.has(dst.node)) dst = next;

  const headIn = head.kind === 'block' || head.kind === 'loop' || head.kind === 'switch' ? head.terms.find((t) => t.id === 'SequenceIn') : undefined;
  const hr = pe.cur(head);
  const hy = seqY - (headIn ? headIn.rect.y + headIn.rect.h / 2 : 42);
  const dx = x - hr.x;
  const dy = hy - hr.y;
  const inWire = ow?.id ?? pe.map.newId('w');
  const outWire = dst ? pe.map.newId('w') : undefined;
  const srcRaw = rawTermId(pe, d1, out.node, out.term);
  const inNode = head.id;
  const outNode = node.id;

  if (!cross) {
    // 같은 칸 — 자리 · 와이어 속성만 고침
    pe.setBounds(head, { ...hr, x: hr.x + dx, y: hr.y + dy });
    if (paired) {
      const nr = pe.cur(node);
      pe.setBounds(node, { ...nr, x: nr.x + dx, y: nr.y + dy });
    }
    moved.add(head.id).add(node.id);
    pe.setWireAttr(inNode, 'SequenceIn', d1, inWire);
    pe.setWireAttr(outNode, 'SequenceOut', d1, outWire ?? null);
  } else {
    // 다른 칸 — 요소 글을 옮겨 붙임(블록 하나: 자식은 터미널뿐)
    const el = pe.el(node);
    const at = pe.ed.start(el);
    let raw = pe.ed.xml.slice(at, elemEnd(pe.ed.xml, at));
    const firstEnd = tagEnd(raw, 0);
    raw = tagAttr(raw.slice(0, firstEnd), 'Bounds', `${Math.round(hr.x + dx)} ${Math.round(hr.y + dy)} ${hr.w} ${hr.h}`) + raw.slice(firstEnd);
    raw = raw.replace(/<Terminal\b[^>]*>/g, (t) => {
      const id = unescapeName((t.match(/\sId="([^"]*)"/) || [])[1] || '');
      if (id === 'SequenceIn') return tagAttr(t, 'Wire', inWire);
      if (id === 'SequenceOut') return tagAttr(t, 'Wire', outWire ?? null);
      return tagAttr(t, 'Wire', null);
    });
    pe.ed.remove(el);
    pe.ed.append(pe.container(d1), raw.split(/\r?\n/).map((l) => l.replace(/^\s+/, '')));
  }
  // 앞 — src → 옮긴 것
  if (ow && ow !== win) pe.ed.setAttr(pe.el(ow), 'Joints', `N(${escapeName(out.node)}:${srcRaw}) N(${inNode}:SequenceIn)`);
  else if (ow === win && win) pe.ed.setAttr(pe.el(win), 'Joints', `N(${escapeName(out.node)}:${srcRaw}) N(${inNode}:SequenceIn)`);
  else {
    pe.setWireAttr(out.node, out.term, d1, inWire);
    pe.ed.append(pe.container(d1), [wireLine(inWire, `${escapeName(out.node)}:${srcRaw}`, `${inNode}:SequenceIn`)]);
  }
  // 뒤 — 옮긴 것 → 원래 뒤
  if (dst && outWire) {
    pe.setWireAttr(dst.node, dst.term, d1, outWire);
    pe.ed.append(pe.container(d1), [wireLine(outWire, `${outNode}:SequenceOut`, `${escapeName(dst.node)}:${rawTermId(pe, d1, dst.node, dst.term)}`)]);
    shiftChain(pe, d1, dst.node, width, moved);
  }
  straighten(pe, d0, moved);
  if (cross) straighten(pe, d1, moved);
  } finally {
    SKIP = null;
  }
  pe.commit();
  return true;
}

type EP = { node: string; term: string };

/** 블록 x 의 실행 순서 들어오는 곳 가운데 높이(블록 위 기준) */
export function seqInY(x: Node): number {
  const t = x.kind === 'block' || x.kind === 'loop' || x.kind === 'switch' ? x.terms.find((q) => q.id === 'SequenceIn') : undefined;
  return t ? t.rect.y + t.rect.h / 2 : 42;
}

/**
 * relocate 의 before — 앞이 빈 블록(tHead) 바로 왼쪽에 옮긴 것을 붙이고 이음.
 * 뒤 블록(과 그 뒤)은 그대로 두고, 옮긴 것이 와서 붙음.
 */
function putBefore(pe: ProgramEdit, a: {
  node: Node; head: Node; paired?: BlockNode; d0: Diagram; d1: Diagram; cross: boolean;
  win?: Wire; wout?: Wire; prev?: EP; next?: EP; tHead: Node; gone: Set<string>;
}): boolean {
  const { node, head, paired, d0, d1, cross, win, wout, prev, next, tHead } = a;
  const place = (): { dx: number; dy: number } => {
    const tr = pe.cur(tHead);
    const hr = pe.cur(head);
    const nr = pe.cur(node);
    const right = Math.max(hr.x + hr.w, nr.x + nr.w);
    return { dx: tr.x - right, dy: tr.y + seqInY(tHead) - seqInY(head) - hr.y };
  };
  const move = (dx: number, dy: number) => {
    const hr = pe.cur(head);
    pe.setBounds(head, { ...hr, x: hr.x + dx, y: hr.y + dy });
    if (paired) {
      const nr = pe.cur(node);
      pe.setBounds(node, { ...nr, x: nr.x + dx, y: nr.y + dy });
    }
  };
  // 이미 그 앞에 이어져 있음 — 자리만 붙임
  if (!cross && next && next.node === tHead.id) {
    const { dx, dy } = place();
    if (!dx && !dy) return false;
    move(dx, dy);
    straighten(pe, d0, new Set([head.id, node.id]));
    pe.commit();
    return true;
  }
  const width = pe.cur(node).w + (paired ? pe.cur(paired).w : 0);
  const moved = new Set<string>();
  SKIP = a.gone;
  try {
    // ① 빼내기 — 앞뒤를 바로 이음
    if (win && wout && prev && next) {
      pe.ed.setAttr(pe.el(win), 'Joints', rawJoints(pe, d0, [prev, next]));
      pe.ed.remove(pe.el(wout));
      safeWire(pe, d0, next, win.id);
    } else {
      if (win) {
        pe.ed.remove(pe.el(win));
        if (prev) safeWire(pe, d0, prev, null);
      }
      if (wout) {
        pe.ed.remove(pe.el(wout));
        if (next) safeWire(pe, d0, next, null);
      }
    }
    if (next) shiftChain(pe, d0, next.node, -width, moved);
    if (cross) {
      for (const w of d0.wires) {
        if (w === win || w === wout) continue;
        const eps = endpoints(w);
        if (!eps.some((e) => a.gone.has(e.node))) continue;
        const s0 = eps[0];
        if (a.gone.has(s0.node)) {
          pe.ed.remove(pe.el(w));
          for (const e of eps.slice(1)) if (!a.gone.has(e.node)) safeWire(pe, d0, e, null);
        } else {
          const rest = eps.slice(1).filter((e) => !a.gone.has(e.node));
          if (!rest.length) {
            pe.ed.remove(pe.el(w));
            safeWire(pe, d0, s0, null);
          } else pe.ed.setAttr(pe.el(w), 'Joints', rawJoints(pe, d0, [s0, ...rest]));
        }
      }
    }
    // ② 뒤 블록 왼쪽에 붙임 — 뒤 블록은 그대로
    const { dx, dy } = place();
    const outWire = pe.map.newId('w');
    if (!cross) {
      move(dx, dy);
      moved.add(head.id).add(node.id);
      if (seqInOf(head, d0)) pe.setWireAttr(head.id, 'SequenceIn', d1, null);
      pe.setWireAttr(node.id, 'SequenceOut', d1, outWire);
    } else {
      const hr = pe.cur(head);
      const el = pe.el(node);
      const at = pe.ed.start(el);
      let raw = pe.ed.xml.slice(at, elemEnd(pe.ed.xml, at));
      const firstEnd = tagEnd(raw, 0);
      raw = tagAttr(raw.slice(0, firstEnd), 'Bounds', `${Math.round(hr.x + dx)} ${Math.round(hr.y + dy)} ${hr.w} ${hr.h}`) + raw.slice(firstEnd);
      raw = raw.replace(/<Terminal\b[^>]*>/g, (t) => {
        const id = unescapeName((t.match(/\sId="([^"]*)"/) || [])[1] || '');
        if (id === 'SequenceOut') return tagAttr(t, 'Wire', outWire);
        return tagAttr(t, 'Wire', null);
      });
      pe.ed.remove(el);
      pe.ed.append(pe.container(d1), raw.split(/\r?\n/).map((l) => l.replace(/^\s+/, '')));
    }
    const ti = seqInOf(tHead, d1)!;
    pe.setWireAttr(ti.node, ti.term, d1, outWire);
    pe.ed.append(pe.container(d1), [wireLine(outWire, `${node.id}:SequenceOut`, `${escapeName(ti.node)}:${rawTermId(pe, d1, ti.node, ti.term)}`)]);
    straighten(pe, d0, moved);
    if (cross) straighten(pe, d1, moved);
  } finally {
    SKIP = null;
  }
  pe.commit();
  return true;
}

/**
 * 뒤 블록 n 은 그대로 두고, 실행 순서로 이어진 앞 블록(과 그 앞에 이어진 블록들 모두)을 n 왼쪽에 딱 붙임.
 * 앞이 반복 횟수 블록 · 스위치 칸 입구면 n 을 그쪽에 붙임. 바뀐 게 없으면 false
 */
export function snapPrev(proj: Ev3Project, entry: ProgramEntry, n: Node): boolean {
  const pe = new ProgramEdit(proj, entry);
  const place = pe.map.places.get(n);
  if (!place) return false;
  const d = place.diagram;
  let head: Node = n;
  if (n.kind === 'switch' && n.pairedId) head = d.nodes.find((x) => x.id === n.pairedId) ?? n;
  const sin = seqInOf(head, d);
  const w = sin && wireAt(d, sin.node, sin.term);
  const src = w && endpoints(w)[0];
  if (!sin || !src || (src.node === sin.node && src.term === sin.term)) return false;
  const prev = d.nodes.find((x) => x.id === src.node);
  if (!prev || prev.kind === 'seq' || prev.kind === 'comment' || prev.kind === 'other') {
    // 반복 · 칸 맨 앞 — 그 자리는 못 움직이니 n 을 붙임
    const pw = prevOf(pe.map.p, n);
    return pw ? relocate(proj, entry, n, pw) : false;
  }
  const pr = pe.cur(prev);
  const ot = 'terms' in prev ? prev.terms.find((t) => t.id === src.term) : undefined;
  const py = pr.y + (ot ? ot.rect.y + ot.rect.h / 2 : 42);
  const hr = pe.cur(head);
  const dx = hr.x - (pr.x + pr.w);
  const dy = hr.y + seqInY(head) - py;
  if (!dx && !dy) return false;
  // 앞으로 이어진 블록들 모두
  const moved = new Set<string>();
  let cur: Node | undefined = prev;
  while (cur && !moved.has(cur.id)) {
    const grp: Node[] = [cur];
    let ch: Node = cur;
    if (cur.kind === 'switch' && cur.pairedId) {
      const pb = d.nodes.find((x) => x.id === (cur as SwitchNode).pairedId);
      if (pb) {
        grp.push(pb);
        ch = pb;
      }
    }
    for (const g of grp) {
      const r = pe.cur(g);
      pe.setBounds(g, { ...r, x: r.x + dx, y: r.y + dy });
      moved.add(g.id);
    }
    const i = seqInOf(ch, d);
    const iw = i && wireAt(d, i.node, i.term);
    const from = iw && endpoints(iw)[0];
    const nx: Node | undefined = from ? d.nodes.find((x) => x.id === from.node) : undefined;
    cur = nx && nx.kind !== 'seq' && nx.kind !== 'comment' && nx.kind !== 'other' ? nx : undefined;
  }
  straighten(pe, d, moved);
  pe.commit();
  return true;
}

/** 앞 블록 n 은 그대로 두고, 실행 순서로 이어진 뒤 블록(과 그 뒤에 이어진 블록들 모두)을 n 오른쪽에 딱 붙임. 바뀐 게 없으면 false */
/** 붙은 두 블록을 두 번 눌러 벌릴 때 간격 */
export const SPREAD = 60;

/** 이어진 다음 블록을 오른쪽 홈에 딱 붙임 — 이미 붙어 있으면 벌림 */
export function snapNext(proj: Ev3Project, entry: ProgramEntry, n: Node): boolean {
  const pe = new ProgramEdit(proj, entry);
  const d = seqPlace(pe.map, n);
  if (!d) return false;
  const out = seqOutOf(n);
  const w = out && wireAt(d, out.node, out.term);
  const to = w && endpoints(w).find((e) => !(e.node === out!.node && e.term === out!.term));
  const first = to && d.nodes.find((x) => x.id === to.node);
  if (!out || !first || first.kind === 'seq' || first.kind === 'comment' || first.kind === 'other') return false;
  const nr = pe.cur(n);
  const ot = 'terms' in n ? n.terms.find((t) => t.id === out.term) : undefined;
  const ny = nr.y + (ot ? ot.rect.y + ot.rect.h / 2 : 42);
  const fr = pe.cur(first);
  const dx = nr.x + nr.w - fr.x;
  const dy = ny - (fr.y + seqInY(first));
  if (Math.hypot(dx, dy) <= 4) {
    // 이미 딱 붙어 있음(그림에서 선이 안 보이는 만큼) — 벌려서 사이에 실행 순서 선이 보이게(뒤 블록들을 밀고, 둘러싼 틀도 넓힘)
    shiftChain(pe, d, first.id, SPREAD + dx, new Set([n.id]));
    pe.commit();
    return true;
  }
  // 뒤로 이어진 블록들 모두(스위치는 짝 조건 블록과 함께)
  const moved = new Set<string>();
  let cur: Node | undefined = first;
  while (cur && !moved.has(cur.id)) {
    let tail: Node = cur;
    const grp: Node[] = [cur];
    if (cur.kind === 'block' && cur.tag === 'PairedConfigurableMethodCall') {
      const sw = d.nodes.find((x) => x.kind === 'switch' && x.pairedId === cur!.id);
      if (sw) {
        grp.push(sw);
        tail = sw;
      }
    }
    for (const g of grp) {
      const r = pe.cur(g);
      pe.setBounds(g, { ...r, x: r.x + dx, y: r.y + dy });
      moved.add(g.id);
    }
    const o = seqOutOf(tail);
    const ow = o && wireAt(d, o.node, o.term);
    const t2 = ow && endpoints(ow).find((e) => !(e.node === o!.node && e.term === o!.term));
    const nx: Node | undefined = t2 ? d.nodes.find((x) => x.id === t2.node) : undefined;
    cur = nx && nx.kind !== 'seq' && nx.kind !== 'comment' && nx.kind !== 'other' ? nx : undefined;
  }
  straighten(pe, d, moved);
  pe.commit();
  return true;
}

// ───────────────────────── 끊긴 블록 · 와이어 끊기 ─────────────────────────

/** 시작 블록에서 실행 순서로 닿는 노드 Id — 닿지 않는 블록은 실행되지 않음(EV3 Lab 과 같음) */
export function reachable(p: Program): Set<string> {
  const got = new Set<string>();
  const seen = new Map<Diagram, Set<string>>();
  const walk = (d: Diagram, from: string | undefined) => {
    let vis = seen.get(d);
    if (!vis) seen.set(d, (vis = new Set()));
    const todo: string[] = from ? [from] : [];
    while (todo.length) {
      const id = todo.pop()!;
      if (vis.has(id)) continue;
      vis.add(id);
      let n = d.nodes.find((x) => x.id === id);
      if (n && n.kind !== 'seq') got.add(n.id);
      if (n && n.kind === 'block' && n.tag === 'PairedConfigurableMethodCall') {
        const sw = d.nodes.find((x) => x.kind === 'switch' && x.pairedId === n!.id);
        if (sw) {
          got.add(sw.id);
          n = sw;
        }
      }
      if (n?.kind === 'loop') {
        if (n.index) got.add(n.index.id);
        if (n.stop) got.add(n.stop.id);
        walk(n.body, n.index?.id);
        // 반복 횟수 블록 없이 시작하는 칸 — 들어오는 순서 선이 없는 블록부터
        if (!n.index) for (const x of n.body.nodes) if (x.kind !== 'seq' && !seqInWired(n.body, x)) walk(n.body, x.id);
      } else if (n?.kind === 'switch') {
        // 칸의 들어오는 곳(이름이 Output · 예전 꼴은 다른 번호) — 칸 안 순서 노드 모두에서 시작
        for (const c of n.cases) for (const q of c.nodes) if (q.kind === 'seq') walk(c, q.id);
      }
      // 나가는 선의 모든 끝(갈라져 함께 도는 순서 포함) — 칸 입구(순서 노드)는 그 노드에서 나가는 선 모두
      const o = !n || n.kind === 'seq' ? null : seqOutOf(n);
      for (const w of d.wires) {
        const eps = endpoints(w);
        const src = eps[0];
        if (!src) continue;
        if (o ? !(src.node === o.node && src.term === o.term) : src.node !== id || /SequenceIn|^Input$/.test(src.term)) continue;
        for (const e of eps.slice(1)) todo.push(e.node);
      }
    }
  };
  for (const st of p.root.nodes.filter((x) => x.kind === 'block' && x.tag === 'StartBlock')) walk(p.root, st.id);
  return got;
}

function seqInWired(d: Diagram, n: Node): boolean {
  const i = seqInOf(n, d);
  return !!i && !!wireAt(d, i.node, i.term);
}

/**
 * 실행 순서 잇기 — a 의 나가는 곳(오른쪽 홈)에서 b 의 들어오는 곳으로.
 * a 에서 이미 나가는 선이 있으면 갈라져(병렬) 함께 실행, b 에 들어오던 선은 바꿈(EV3 Lab 과 같음).
 */
export function connectSeq(proj: Ev3Project, entry: ProgramEntry, a: Node, b: Node): void {
  if (a.id === b.id) throw new EditError(L('자기 자신에게는 이을 수 없어요', "Can't connect a block to itself"));
  const pe = new ProgramEdit(proj, entry);
  const da = seqPlace(pe.map, a), db = seqPlace(pe.map, b);
  if (!da || !db) throw new EditError(L('이을 블록을 찾지 못했어요', "Couldn't find the block to connect"));
  if (da !== db) throw new EditError(L('실행 순서는 같은 칸(루프 · 스위치 안팎이 같은 곳) 블록끼리만 이을 수 있어요', 'Sequence wires can only connect blocks in the same area (same side of a loop or switch)'));
  const d = da;
  const o = seqOutOf(a), i = seqInOf(b, d);
  if (!o) throw new EditError(L('이 블록에서는 실행 순서가 나가지 않아요', 'This block has no sequence output'));
  if (!i) throw new EditError(b.kind === 'block' && b.tag === 'StartBlock' ? L('시작 블록으로는 이을 수 없어요', "Can't connect into a Start block") : L('이 블록으로는 실행 순서가 들어갈 수 없어요', 'This block has no sequence input'));
  // 돌고 도는 순서 막기 — b 에서 따라가 a 에 닿으면 안 됨
  const outs = (n: Node): Node[] => {
    const oo = seqOutOf(n);
    if (!oo) return [];
    const res: Node[] = [];
    for (const w of d.wires) {
      const eps = endpoints(w);
      if (!eps[0] || eps[0].node !== oo.node || eps[0].term !== oo.term) continue;
      for (const e of eps.slice(1)) {
        const m = d.nodes.find((x) => x.id === e.node || (x.kind === 'switch' && x.pairedId === e.node));
        if (m) res.push(m);
      }
    }
    return res;
  };
  const seen = new Set<Node>();
  const todo = [b];
  while (todo.length) {
    const n = todo.pop()!;
    if (n.id === a.id) throw new EditError(L('뒤에 있는 블록에서 앞 블록으로는 이을 수 없어요(실행 순서가 돌게 돼요)', "Can't connect from a later block back to an earlier one (it would create a cycle)"));
    if (seen.has(n)) continue;
    seen.add(n);
    todo.push(...outs(n));
  }
  const had = wireAt(d, o.node, o.term);
  if (had && endpoints(had).some((e) => e.node === i.node && e.term === i.term)) throw new EditError(L('이미 이어져 있어요', 'Already connected'));
  const lk = new Linker(pe);
  lk.link(d, o, i);
  lk.finish();
  pe.commit();
}

/** 와이어 하나를 끊음(실행 순서 선이면 그 뒤 블록들이 떨어져 실행되지 않음) */
export function cutWire(proj: Ev3Project, entry: ProgramEntry, wireId: string, rear?: Node): void {
  const pe = new ProgramEdit(proj, entry);
  const ds: Diagram[] = [pe.map.p.root, ...pe.map.parentDiagram.keys()];
  for (const d of ds) {
    const w = d.wires.find((x) => x.id === wireId);
    if (!w) continue;
    // 갈라진 실행 순서(끝이 셋 이상) — 누른 가지(뒤 블록)만 떼고 나머지는 그대로
    if (rear && endpoints(w).length > 2) {
      const ids = new Set([rear.id, ...(rear.kind === 'switch' && rear.pairedId ? [rear.pairedId] : [])]);
      const end = endpoints(w).slice(1).find((e) => ids.has(e.node));
      if (end) {
        dropEnd(pe, d, w, end);
        pe.commit();
        return;
      }
    }
    for (const e of endpoints(w)) safeWire(pe, d, e, null);
    pe.ed.remove(pe.el(w));
    pe.commit();
    return;
  }
  throw new EditError(L('그 선을 찾지 못했어요', "Couldn't find that wire"));
}

/** 이 노드 바로 앞 자리(앞에 끼워 넣을 곳) — 실행 순서로 들어오는 선이 없으면 null */
export function prevOf(p: Program, n: Node): Where | null {
  const find = (d: Diagram): { d: Diagram; loop?: LoopNode; sw?: SwitchNode } | null => {
    if (d.nodes.includes(n)) return { d };
    for (const x of d.nodes) {
      if (x.kind === 'loop') {
        const r = find(x.body);
        if (r) return r.loop || r.sw ? r : { ...r, loop: x };
      } else if (x.kind === 'switch') {
        for (const c of x.cases) {
          const r = find(c);
          if (r) return r.loop || r.sw ? r : { ...r, sw: x };
        }
      }
    }
    return null;
  };
  const at = find(p.root);
  if (!at) return null;
  const sin = seqInOf(n, at.d);
  const w = sin && wireAt(at.d, sin.node, sin.term);
  const src = w && endpoints(w)[0];
  if (!src || (src.node === sin!.node && src.term === sin!.term)) return null;
  if (at.loop && at.loop.index?.id === src.node) return { loopStart: at.loop };
  const sn = at.d.nodes.find((x) => x.id === src.node);
  if (!sn) return null;
  if (sn.kind === 'seq') return at.sw ? { caseStart: at.sw, caseId: (at.d as CaseDiagram).id } : null;
  return { after: sn };
}


// ───────────────────────── 스위치 칸(케이스) ─────────────────────────

/** 조건 블록이 내는 값의 종류 — 칸 이름 고르기가 달라짐 */
export type SelKind = 'bool' | 'color' | 'button' | 'ir' | 'num' | 'text';

export function selKind(vix: string): SelKind {
  if (/^ColorValue/.test(vix)) return 'color';
  if (/^ButtonValue/.test(vix)) return 'button';
  if (/^IRRemote/.test(vix)) return 'ir';
  if (/CaseSelector_Numeric/.test(vix)) return 'num';
  if (/CaseSelector_String/.test(vix)) return 'text';
  const d = allStdBlocks().find((x) => x.vix === vix);
  if (d && d.interface === 'Selector') return 'num';
  return 'bool';
}

const COLOR_NAMES = (): string[] => [L('색 없음', 'No color'), L('검정', 'Black'), L('파랑', 'Blue'), L('초록', 'Green'), L('노랑', 'Yellow'), L('빨강', 'Red'), L('흰색', 'White'), L('갈색', 'Brown')];
const BUTTON_NAMES = (): string[] => [L('안 누름', 'None'), L('왼쪽', 'Left'), L('가운데', 'Center'), L('오른쪽', 'Right'), L('위', 'Up'), L('아래', 'Down')];

/** 고를 수 있는 칸 값(정해진 것만 되는 조건), 숫자 · 글자는 null(직접 넣음) */
export function caseValues(kind: SelKind): { v: string; label: string }[] | null {
  if (kind === 'bool') return [{ v: 'True', label: L('✓ 참', '✓ True') }, { v: 'False', label: L('✗ 거짓', '✗ False') }];
  if (kind === 'color') return [1, 2, 3, 4, 5, 6, 7, 0].map((i) => ({ v: String(i), label: COLOR_NAMES()[i] }));
  if (kind === 'button') return [1, 2, 3, 4, 5, 0].map((i) => ({ v: String(i), label: BUTTON_NAMES()[i] }));
  if (kind === 'ir') return Array.from({ length: 12 }, (_, i) => ({ v: String(i), label: i ? L(`버튼 ${i}`, `Button ${i}`) : L('안 누름', 'None') }));
  return null;
}

/** 스위치의 조건 블록 종류 */
export function switchKind(p: Program, sw: SwitchNode): SelKind {
  const m = new ProgramMap(p);
  const d = m.places.get(sw)?.diagram;
  const sel = d?.nodes.find((x) => x.id === sw.pairedId && x.kind === 'block') as BlockNode | undefined;
  if (sel) return selKind(sel.target);
  return sw.dataType === 'Boolean' ? 'bool' : sw.dataType === 'String' ? 'text' : 'num';
}

/** 칸 이름(화면에 보이는 말) */
export function casePatternLabel(kind: SelKind, pattern: string): string {
  const vs = caseValues(kind);
  const hit = vs?.find((x) => x.v === pattern);
  if (hit) return hit.label;
  if (kind === 'text') return `"${pattern}"`;
  return pattern;
}

/** 새 칸에 줄 값 — 아직 안 쓴 것 */
function nextPattern(kind: SelKind, used: string[]): string {
  const vs = caseValues(kind);
  if (vs) {
    const v = vs.find((x) => !used.includes(x.v));
    if (!v) throw new EditError(L('더 만들 수 있는 칸이 없어요 — 고를 수 있는 값을 다 썼어요', 'No more cases can be added — all available values are used'));
    return v.v;
  }
  if (kind === 'text') {
    for (let i = 0; ; i++) {
      const t = String.fromCharCode(97 + (i % 26)) + (i >= 26 ? String(Math.floor(i / 26)) : '');
      if (!used.includes(t)) return t;
    }
  }
  let n = 0;
  while (used.includes(String(n))) n++;
  return String(n);
}

function switchCtx(proj: Ev3Project, entry: ProgramEntry, sw: SwitchNode) {
  const pe = new ProgramEdit(proj, entry);
  const kind = entry.program ? switchKind(entry.program, sw) : 'bool';
  return { pe, kind, swEl: pe.el(sw) };
}

/** 칸 값 바꾸기 */
export function setCasePattern(proj: Ev3Project, entry: ProgramEntry, sw: SwitchNode, caseId: string, pattern: string): void {
  const { pe, kind } = switchCtx(proj, entry, sw);
  const v = pattern.trim();
  if (!v && kind !== 'text') throw new EditError(L('칸 값을 넣어 주세요', 'Please enter a case value'));
  if (kind === 'num' && !/^-?\d+$/.test(v)) throw new EditError(L('숫자 칸은 정수만 돼요', 'Numeric cases must be whole numbers'));
  const c = sw.cases.find((x) => x.id === caseId);
  if (!c) throw new EditError(L('칸을 찾지 못했어요', "Couldn't find the case"));
  if (sw.cases.some((x) => x !== c && x.pattern === v)) throw new EditError(L('같은 값의 칸이 이미 있어요', 'A case with that value already exists'));
  pe.ed.setAttr(pe.el(c), 'Pattern', v);
  pe.commit();
}

/**
 * 루프 이름 바꾸기 — EV3 Lab 의 '반복 01' 같은 이름(InterruptName).
 * 같은 프로그램 안에서 옛 이름을 끝내던 '루프 끝내기' 블록(값으로 넣은 것)도 새 이름으로.
 * 다른 루프와 같은 이름은 안 됨(어느 루프를 끝낼지 헷갈려서).
 */
export function renameLoop(proj: Ev3Project, entry: ProgramEntry, n: LoopNode, name: string): number {
  const v = name.trim();
  if (!v) throw new EditError(L('루프 이름을 넣어 주세요', 'Please enter a loop name'));
  if (v.length > 30) throw new EditError(L('루프 이름은 30자까지예요', 'Loop names can be up to 30 characters'));
  if (/[\u0000-\u001f]/.test(v)) throw new EditError(L('이름에 쓸 수 없는 글자가 있어요', "The name contains characters that aren't allowed"));
  const old = n.interrupt ?? '';
  if (v === old) return 0;
  const pe = new ProgramEdit(proj, entry);
  if (pe.map.interrupts.has(v)) throw new EditError(L(`'${v}' 이름의 루프가 이미 있어요`, `A loop named '${v}' already exists`));
  pe.ed.setAttr(pe.el(n), 'InterruptName', v);
  // 옛 이름의 다른 루프가 없을 때만 '루프 끝내기' 블록을 따라 바꿈
  let moved = 0;
  const others = [...pe.map.places.keys()].some((x) => x !== n && x.kind === 'loop' && x.interrupt === old);
  if (old && !others && entry.program) {
    for (const b of walkBlocks(entry.program.root)) {
      if (!/ToggleInterrupt\.vix$/.test(b.target)) continue;
      const t = b.terms.find((x) => x.canon === 'InterruptName');
      if (!t || t.wire || t.value !== old) continue;
      const cmt = xmlOf(t);
      if (!cmt) continue;
      pe.ed.setAttr(cmt, 'ConfiguredValue', v);
      moved++;
    }
  }
  pe.commit();
  return moved;
}

/** 기본 칸(어느 칸에도 안 맞을 때 가는 칸) 정하기 */
export function setDefaultCase(proj: Ev3Project, entry: ProgramEntry, sw: SwitchNode, caseId: string): void {
  const { pe, swEl } = switchCtx(proj, entry, sw);
  if (!sw.cases.some((x) => x.id === caseId)) throw new EditError(L('칸을 찾지 못했어요', "Couldn't find the case"));
  pe.ed.setAttr(swEl, 'Default', caseId);
  pe.commit();
}

/**
 * 스위치 보기 바꾸기 — 펼친 보기(칸을 위아래로) ↔ 탭 보기(칸 하나씩).
 * EV3 Lab 처럼 와이어가 스위치를 드나드는 것(터널)은 탭 보기에서만 — 터널이 있으면 펼칠 수 없음.
 */
export function setSwitchView(proj: Ev3Project, entry: ProgramEntry, sw: SwitchNode, flat: boolean): void {
  if (sw.flat === flat) return;
  if (flat && sw.tunnels.length) throw new EditError(L('스위치 안팎으로 이어진 와이어가 있어서 펼칠 수 없어요 — 와이어가 드나드는 스위치는 탭 보기로만 돼요 (EV3 Lab 과 같음)', "Can't switch to flat view because wires go in or out of this switch — such switches only work in tabbed view (same as EV3 Lab)"));
  const pe = new ProgramEdit(proj, entry);
  const place = pe.map.places.get(sw);
  if (!place || !sw.cases.length) throw new EditError(L('스위치를 찾지 못했어요', "Couldn't find the switch"));
  const swEl = pe.el(sw);
  const r = pe.cur(sw);
  const so = sw.terms.find((t) => t.id === 'SequenceOut');
  const row = r.y + (so ? so.rect.y : Math.round(r.h / 2) - 9);
  const cw = Math.max(...sw.cases.map((c) => c.rect.w));
  const W = cw + 20;
  let H: number;
  let outY: number;
  if (flat) {
    let y = 4;
    for (const c of sw.cases) {
      pe.setBounds(c, { x: 10, y, w: cw, h: c.rect.h });
      y += c.rect.h + 10;
    }
    H = y + 6;
    outY = Math.round(H / 2) - 9;
  } else {
    const ch = Math.max(...sw.cases.map((c) => c.rect.h));
    for (const c of sw.cases) pe.setBounds(c, { x: 10, y: 30, w: cw, h: ch });
    H = ch + 40;
    outY = 30 + Math.round(ch / 2) - 9;
  }
  // 칸이 넓어졌으면 칸 끝 실행 순서 점도 오른쪽 끝으로
  for (const c of sw.cases) {
    const inp = c.nodes.find((n) => n.kind === 'seq' && n.id === 'Input');
    if (inp && inp.rect.x !== cw - 19) pe.setBounds(inp, { ...inp.rect, x: cw - 19 });
  }
  pe.setBounds(sw, { x: r.x, y: row - outY, w: W, h: H });
  if (so) pe.setTermBounds(pe.termEl(sw.id, 'SequenceOut', place.diagram), so, { x: W - 18, y: outY, w: 18, h: 18 });
  const from = sw.flat ? 'ConfigurableFlatCaseStructure' : 'ConfigurableCaseStructure';
  const to = flat ? 'ConfigurableFlatCaseStructure' : 'ConfigurableCaseStructure';
  pe.ed.renameTag(swEl, to);
  for (const c of sw.cases) {
    const el = pe.el(c);
    if (el.localName.startsWith(from + '.')) pe.ed.renameTag(el, to + el.localName.slice(from.length));
  }
  pe.ed.setAttr(swEl, 'Selected', flat ? null : sw.defaultCase && sw.cases.some((c) => c.id === sw.defaultCase) ? sw.defaultCase : sw.cases[0].id);
  fitDown(pe, place.diagram, row - outY + H);
  pe.commit();
}

/** 칸 안 노드들의 오른쪽 · 아래 끝(칸 좌표) */
function contentEnd(d: Diagram): { r: number; b: number } {
  let r = 0, bt = 0;
  for (const n of d.nodes) {
    if (n.kind === 'seq' || n.kind === 'comment') continue;
    r = Math.max(r, n.rect.x + n.rect.w);
    bt = Math.max(bt, n.rect.y + n.rect.h);
  }
  return { r, b: bt };
}

/**
 * 반복 · 스위치 크기 바꾸기(EV3 Lab 처럼 오른쪽 아래 모서리를 끌어서) — 안의 블록보다 작아지지는 않음.
 * 오른쪽 끝(나가는 실행 순서 · 반복 끝 조건)과 아래 테두리(터널)는 따라감. 실제로 정한 크기를 돌려줌.
 */
export function resizeStruct(proj: Ev3Project, entry: ProgramEntry, n: LoopNode | SwitchNode, w: number, h: number): { w: number; h: number } {
  const pe = new ProgramEdit(proj, entry);
  const place = pe.map.places.get(n);
  if (!place) throw new EditError(L('크기를 바꿀 수 없어요', "Can't resize this"));
  const r = pe.cur(n);
  let W = Math.round(w), H = Math.round(h);
  if (n.kind === 'loop') {
    const c = contentEnd(n.body);
    const sw = n.stop ? n.stop.rect.w : 60;
    W = Math.max(W, c.r + sw + 30, 140);
    H = Math.max(H, c.b + 14, 110);
  } else {
    const ce = n.cases.map(contentEnd);
    W = Math.max(W, Math.max(...ce.map((x) => x.r)) + 40, 120);
    if (n.flat) {
      const last = n.cases[n.cases.length - 1];
      const above = last.rect.y;
      H = Math.max(H, above + ce[ce.length - 1].b + 14, above + 60);
      pe.setBounds(last, { ...last.rect, h: H - above - 6 });
    } else {
      H = Math.max(H, Math.max(...ce.map((x) => x.b)) + 48, 100);
      for (const c of n.cases) pe.setBounds(c, { ...c.rect, y: 30, h: H - 40 });
    }
  }
  pe.setBounds(n, { ...pe.cur(n), h: H });
  for (const t of n.tunnels) pe.setBounds(t, { ...t.rect, x: Math.min(t.rect.x, W - 34), y: H - 32 });
  // 넓이 — 오른쪽 끝(나가는 점 · 칸 끝)을 옮기고 뒤 블록들을 밈
  const dw = W - r.w;
  if (dw) {
    if (n.kind === 'loop' && n.stop) {
      try {
        pe.setBounds(n.stop, { ...n.stop.rect, x: n.stop.rect.x + dw });
      } catch { /* 그림에서 맞춤 */ }
    }
    growStructure(pe, n, dw, new Set([n.id]));
  }
  fitDown(pe, place.diagram, r.y + H);
  pe.commit();
  return { w: W, h: H };
}

/** 와이어가 지나갈 구조 중 펼친 스위치가 있으면 막음(EV3 Lab 은 탭 보기에서만 터널) */
function noFlat(ss: (LoopNode | SwitchNode)[]) {
  if (ss.some((x) => x.kind === 'switch' && x.flat)) throw new EditError(L('펼친 스위치는 와이어가 드나들 수 없어요 — 스위치를 고른 뒤 오른쪽 칸에서 "탭 보기"로 바꾸고 이어 주세요', 'Wires cannot go in or out of a flat-view switch — select the switch, change it to "Tabbed view" in the right panel, then connect'));
}

/** 칸 하나 더 — 펼친형은 아래에 줄을 더하고 스위치가 그만큼 길어짐. 새 칸 Id 를 돌려줌 */
export function addCase(proj: Ev3Project, entry: ProgramEntry, sw: SwitchNode): string {
  const { pe, kind, swEl } = switchCtx(proj, entry, sw);
  if (kind === 'bool') throw new EditError(L('참/거짓 스위치는 칸이 두 개로 정해져 있어요 — 조건을 숫자 · 색 같은 측정으로 바꾸면 칸을 더할 수 있어요', 'A True/False switch always has two cases — change the condition to a measurement like a number or color to add more'));
  if (!sw.cases.length) throw new EditError(L('칸을 찾지 못했어요', "Couldn't find the case"));
  const pat = nextPattern(kind, sw.cases.map((c) => c.pattern));
  const tag = swEl.localName;
  const id = pe.map.newId('d');
  const w = pe.map.newId('w');
  const first = sw.cases[0];
  const last = sw.cases[sw.cases.length - 1];
  const ch = sw.flat ? 150 : first.rect.h;
  const r = sw.flat ? { x: first.rect.x, y: last.rect.y + last.rect.h + 7, w: first.rect.w, h: ch } : { ...first.rect };
  const lines = [
    `<${tag}.Case Id="${id}" Bounds="${r.x} ${r.y} ${r.w} ${r.h}" Pattern="${escAttr(pat)}">`,
    `    <SequenceNode Id="Output" Bounds="0 ${Math.round(ch / 2) - 9} 18 18">`,
    '        ' + termLine('SequenceTerminal', 'Output', SEQ_T, '0 0 18 18', w, '1 0.5'),
    '    </SequenceNode>',
    `    <SequenceNode Id="Input" Bounds="${r.w - 19} ${Math.round(ch / 2) - 9} 18 18">`,
    '        ' + termLine('SequenceTerminal', 'Input', SEQ_T, '0 0 18 18', w, '0 0.5'),
    '    </SequenceNode>',
    '    ' + wireLine(w, 'Output:SequenceTerminal', 'Input:SequenceTerminal'),
    `</${tag}.Case>`,
  ];
  pe.ed.after(pe.el(last), lines);
  // 안쪽을 지나는 터널에도 새 칸 자리를 하나 더함
  for (const t of sw.tunnels) {
    const te = pe.el(t);
    const v = te.getAttribute('Terminals');
    if (v !== null) pe.ed.setAttr(te, 'Terminals', v + ', ' + id);
  }
  if (sw.flat) growDown(pe, sw, ch + 7);
  else pe.ed.setAttr(swEl, 'Selected', id);
  pe.commit();
  return id;
}

/** 칸 지우기 — 안의 블록도 함께. 칸은 두 개 아래로는 안 줄어듦 */
export function removeCase(proj: Ev3Project, entry: ProgramEntry, sw: SwitchNode, caseId: string): void {
  const { pe, kind, swEl } = switchCtx(proj, entry, sw);
  if (kind === 'bool') throw new EditError(L('참/거짓 스위치는 칸을 지울 수 없어요', "Cases can't be removed from a True/False switch"));
  if (sw.cases.length <= 2) throw new EditError(L('칸은 두 개보다 줄일 수 없어요', 'A switch needs at least two cases'));
  const c = sw.cases.find((x) => x.id === caseId);
  if (!c) throw new EditError(L('칸을 찾지 못했어요', "Couldn't find the case"));
  const rest = sw.cases.filter((x) => x !== c);
  pe.ed.remove(pe.el(c));
  for (const t of sw.tunnels) {
    const te = pe.el(t);
    const v = te.getAttribute('Terminals');
    if (v === null) continue;
    const parts = v.split(',').map((x) => x.trim()).filter((x) => x && x.split('=')[0] !== caseId);
    pe.ed.setAttr(te, 'Terminals', parts.join(', '));
  }
  if (sw.defaultCase === caseId) pe.ed.setAttr(swEl, 'Default', rest[0].id);
  if (!sw.flat && (swEl.getAttribute('Selected') === caseId)) pe.ed.setAttr(swEl, 'Selected', sw.defaultCase && sw.defaultCase !== caseId ? sw.defaultCase : rest[0].id);
  if (sw.flat) {
    // 아래 칸들을 올리고 스위치를 줄임
    const gap = c.rect.h + 7;
    for (const x of rest) if (x.rect.y > c.rect.y) { const xr = pe.cur(x); pe.setBounds(x, { ...xr, y: xr.y - gap }); }
    const sr = pe.cur(sw);
    pe.setBounds(sw, { ...sr, h: Math.max(60, sr.h - gap) });
  }
  pe.commit();
}

/** 구조를 dy 만큼 아래로 길게 — 감싼 반복 · 칸이 모자라면 그것도 */
function growDown(pe: ProgramEdit, s: LoopNode | SwitchNode, dy: number) {
  const r = pe.cur(s);
  pe.setBounds(s, { ...r, h: r.h + dy });
  const place = pe.map.places.get(s);
  if (!place) return;
  fitDown(pe, place.diagram, r.y + r.h + dy);
}

/** 다이어그램 d 를 담은 반복 · 스위치 칸이 bottom(d 좌표)까지 담도록 늘림 */
function fitDown(pe: ProgramEdit, d: Diagram, bottom: number) {
  const owner = pe.map.diagramOwner.get(d);
  if (!owner) return;
  if (owner.kind === 'loop') {
    const lr = pe.cur(owner);
    const need = bottom + 12 - lr.h;
    if (need > 0) growDown(pe, owner, need);
    return;
  }
  const c = owner.cases.find((x) => x === d);
  if (!c) return;
  const cr = pe.cur(c);
  const need = bottom + 8 - cr.h;
  if (need <= 0) return;
  if (owner.flat) {
    pe.setBounds(c, { ...cr, h: cr.h + need });
    for (const x of owner.cases) if (x !== c && x.rect.y > c.rect.y) { const xr = pe.cur(x); pe.setBounds(x, { ...xr, y: xr.y + need }); }
  } else for (const x of owner.cases) { const xr = pe.cur(x); pe.setBounds(x, { ...xr, h: xr.h + need }); }
  growDown(pe, owner, need);
}

/** 조건 블록 꼴이 바뀐 스위치 — DataType 과 칸 이름들을 새 꼴로(참/거짓이면 칸 두 개) */
function convertSwitch(pe: ProgramEdit, sw: SwitchNode, vix: string) {
  const kind = selKind(vix);
  const def = allStdBlocks().find((x) => x.vix === vix);
  const dt = def ? switchType(def) : 'Boolean';
  const swEl = pe.el(sw);
  pe.ed.setAttr(swEl, 'DataType', dt);
  let cases = sw.cases;
  if (kind === 'bool' && cases.length > 2) {
    const extra = cases.slice(2);
    if (extra.some((c) => c.nodes.some((n) => n.kind !== 'seq'))) throw new EditError(L('참/거짓으로 바꾸면 칸이 두 개만 남아요 — 셋째 칸부터 안의 블록을 먼저 지워 주세요', 'Changing to True/False leaves only two cases — first delete the blocks in the third case onward'));
    for (const c of extra) pe.ed.remove(pe.el(c));
    for (const t of sw.tunnels) {
      const te = pe.el(t);
      const v = te.getAttribute('Terminals');
      if (v !== null) pe.ed.setAttr(te, 'Terminals', v.split(',').map((x) => x.trim()).filter((x) => x && !extra.some((c) => c.id === x.split('=')[0])).join(', '));
    }
    if (sw.flat) {
      const gone = extra.reduce((a, c) => a + c.rect.h + 7, 0);
      const sr = pe.cur(sw);
      pe.setBounds(sw, { ...sr, h: Math.max(60, sr.h - gone) });
    }
    cases = cases.slice(0, 2);
    if (sw.defaultCase && !cases.some((c) => c.id === sw.defaultCase)) pe.ed.setAttr(swEl, 'Default', cases[0].id);
  }
  const used: string[] = [];
  for (const c of cases) {
    const p = nextPattern(kind, used);
    used.push(p);
    pe.ed.setAttr(pe.el(c), 'Pattern', p);
  }
}
