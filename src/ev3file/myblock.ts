// 마이 블록 만들기 — EV3 Lab 의 '마이 블록 빌더'처럼, 프로그램에서 고른 블록(실행 순서로 이어진 것)을
// 새 마이 블록(<이름>.ev3p + <이름>.ev3p.mbxml)으로 옮기고, 그 자리에는 그 마이 블록 하나를 둠.
// 고른 것 밖에서 들어오는 와이어 = 입력 칸, 밖으로 나가는 와이어 = 출력 칸.
import { L } from '../i18n';
import type { Diagram, Node } from '../model/types';
import type { StdBlockDef, StdParamDef } from '../blocks/registry';
import {
  EditError, INTR, ProgramEdit, ProgramMap, SEQ_T, TextEdit, blockXml, elemEnd, endpoints, escapeName, isStart,
  myBlockParams, rawJoints, safeWire, seqInOf, seqInY, seqOutOf, shiftChain, straighten, syncMyBlockCalls, wireAt,
} from './edit';
import { buildProject, type Ev3Project, type ProgramEntry } from './project';
import { escAttr } from './save';
import { ev3NameCheck, registerMyBlock } from './template';
import { parseXml } from './xml';

type EP = { node: string; term: string };

export interface MbParam {
  /** 칸 이름(바꿀 수 있음) */
  name: string;
  dir: 'in' | 'out';
  /** DataType — Single · Boolean · String · Single[] · Boolean[] */
  type: string;
  /** 이 칸이 될 와이어 */
  wire: string;
}

export interface MbPlan {
  d: Diagram;
  /** 실행 순서대로(스위치는 스위치 노드) */
  chain: Node[];
  /** 옮길 노드 Id(짝 블록 · 터널 포함) */
  gone: Set<string>;
  params: MbParam[];
}

const isSeqTerm = (t: string) => t === 'SequenceIn' || t === 'SequenceOut' || t === 'SequenceTerminal';

function termType(d: Diagram, ep: EP): string | undefined {
  const n = d.nodes.find((x) => x.id === ep.node);
  if (n && (n.kind === 'block' || n.kind === 'loop' || n.kind === 'switch')) return n.terms.find((t) => t.id === ep.term)?.type;
  return undefined;
}

/** 고른 것을 살펴 — 묶을 수 있는지, 입력 · 출력 칸은 무엇인지 */
export function planMyBlock(entry: ProgramEntry, picked: Node[]): MbPlan {
  const p = entry.program;
  if (!p) throw new EditError(L('읽지 못한 프로그램은 고칠 수 없어요', "A program that couldn't be read can't be edited"));
  const map = new ProgramMap(p);
  const set = new Set<Node>();
  let d: Diagram | undefined;
  for (const n0 of picked) {
    if (n0.kind === 'comment' || n0.kind === 'seq') continue;
    if (isStart(n0)) throw new EditError(L('시작 블록은 마이 블록에 넣을 수 없어요', "The Start block can't go into a My Block"));
    const pl = map.places.get(n0);
    if (!pl) throw new EditError(L('루프 조건 블록만 따로 넣을 수는 없어요', "A loop's condition block can't be moved on its own"));
    if (d && pl.diagram !== d) throw new EditError(L('같은 자리(같은 루프 · 스위치 칸 안)의 블록만 묶을 수 있어요', 'Only blocks in the same place (the same loop or switch case) can be grouped'));
    d = pl.diagram;
    let n: Node = n0;
    if (n.kind === 'block' && n.tag === 'PairedConfigurableMethodCall') n = d.nodes.find((x) => x.kind === 'switch' && x.pairedId === n0.id) ?? n;
    set.add(n);
  }
  if (!d || !set.size) throw new EditError(L('마이 블록으로 묶을 블록을 골라 주세요', 'Select the blocks to group into a My Block'));
  const gone = new Set<string>();
  for (const n of set) {
    gone.add(n.id);
    if (n.kind === 'switch' && n.pairedId) gone.add(n.pairedId);
    if (n.kind === 'loop' || n.kind === 'switch') for (const t of n.tunnels) gone.add(t.id);
  }
  // 실행 순서 — 앞이 고른 것 밖인 노드가 하나(머리)
  const srcOfIn = (n: Node): EP | undefined => {
    const si = seqInOf(n, d!);
    const w = si && wireAt(d!, si.node, si.term);
    return w ? endpoints(w)[0] : undefined;
  };
  const heads = [...set].filter((n) => {
    const s = srcOfIn(n);
    return !s || !gone.has(s.node);
  });
  const broken = L('실행 순서로 한 줄로 이어진 블록만 묶을 수 있어요', 'Only blocks linked in a single line of run order can be grouped');
  if (heads.length !== 1) throw new EditError(broken);
  const chain: Node[] = [];
  let cur: Node | undefined = heads[0];
  while (cur) {
    chain.push(cur);
    const so = seqOutOf(cur);
    const w = so && wireAt(d, so.node, so.term);
    const next = w ? endpoints(w).slice(1) : [];
    const inside = next.filter((e) => gone.has(e.node));
    if (!inside.length) break;
    if (inside.length > 1 || next.length > inside.length) throw new EditError(L('실행 순서가 갈라지는 곳은 묶을 수 없어요', "Blocks where the run order branches can't be grouped"));
    cur = d.nodes.find((x) => {
      const si = seqInOf(x, d!);
      return !!si && si.node === inside[0].node && si.term === inside[0].term;
    });
    if (cur && chain.includes(cur)) break;
  }
  if (chain.length !== set.size) throw new EditError(broken);
  // 입력 · 출력 칸
  const params: MbParam[] = [];
  const used = new Set<string>();
  const uniq = (s: string) => {
    let b = s.replace(/[\\]/g, '').trim() || 'Value';
    if (/^(SequenceIn|SequenceOut)$/.test(b) || b.startsWith('InterruptsToListenFor')) b = 'Value';
    let n = b;
    for (let i = 2; used.has(n.toLowerCase()); i++) n = `${b} ${i}`;
    used.add(n.toLowerCase());
    return n;
  };
  for (const w of d.wires) {
    const eps = endpoints(w);
    if (eps.length < 2 || eps.some((e) => isSeqTerm(e.term))) continue;
    const [src, ...sinks] = eps;
    const srcIn = gone.has(src.node);
    const sIn = sinks.filter((e) => gone.has(e.node));
    const sOut = sinks.filter((e) => !gone.has(e.node));
    if (!srcIn && sIn.length) {
      const t = termType(d, sIn[0]) ?? termType(d, src) ?? 'Single';
      params.push({ name: uniq(sIn[0].term), dir: 'in', type: t, wire: w.id });
    } else if (srcIn && sOut.length) {
      const t = termType(d, src) ?? termType(d, sOut[0]) ?? 'Single';
      params.push({ name: uniq(src.term), dir: 'out', type: t, wire: w.id });
    }
  }
  return { d, chain, gone, params };
}

const ICON: Record<string, string> = {
  Single: 'Identification_008_Numeric.png',
  Boolean: 'Identification_009_OutputBoolean.png',
  String: 'Identification_0010_Text.png',
  'Single[]': 'Identification_042_ArrayInNumeric.png',
  'Boolean[]': 'Identification_042_ArrayInNumeric.png',
};
const DEF: Record<string, string | undefined> = { Single: '0', Boolean: 'False', String: '' };

function mbxml(params: MbParam[]): string {
  const rows = params.map((q) => `        <ParamInfo Name="${escAttr(q.name)}" DisplayName="${escAttr(q.name)}" Direction="${q.dir === 'in' ? 'Input' : 'Output'}" Identification="${ICON[q.type] ?? ICON.Single}" DataType="${escAttr(q.type)}"${q.dir === 'in' && DEF[q.type] !== undefined ? ` DefaultValue="${escAttr(DEF[q.type]!)}"` : ''} />`);
  return `﻿<?xml version="1.0" encoding="utf-8"?>
<EditorDefinitions>
  <PolyGroups>
    <PolyGroup BlockFamily="My" IconBaseName="PolyGroup_000_MyBlockRed">
      <Block>
        <Mode>MyBlock</Mode>
        <Description />
        <Reference Type="VILib" />
        <PaletteInfo Weight="0.5" />
${rows.join('\n')}
      </Block>
    </PolyGroup>
  </PolyGroups>
</EditorDefinitions>`;
}

/** 마이 블록 이름 · 칸 이름 확인 */
function checkNames(proj: Ev3Project, name: string, params: MbParam[]): string {
  const clean = name.trim();
  ev3NameCheck(clean, 'program');
  const file = clean + '.ev3p';
  if ([...proj.files.keys()].some((k) => k.toLowerCase() === file.toLowerCase())) throw new EditError(L('같은 이름의 프로그램 · 마이 블록이 있어요', 'A program or My Block with that name already exists'));
  const seen = new Set<string>();
  for (const q of params) {
    const n = q.name.trim();
    if (!n) throw new EditError(L('칸 이름을 넣어 주세요', 'Please enter a name for every parameter'));
    if (/["<>&\\]/.test(n) || n.length > 30) throw new EditError(L(`칸 이름 '${n}' 에 쓸 수 없는 글자가 있어요 (" < > & \\ 빼고, 30자까지)`, `The parameter name '${n}' has characters that are not allowed (no " < > & \\, up to 30 characters)`));
    if (/^(SequenceIn|SequenceOut)$/i.test(n) || n.startsWith('InterruptsToListenFor')) throw new EditError(L(`'${n}' 은 칸 이름으로 쓸 수 없어요`, `'${n}' can't be used as a parameter name`));
    if (seen.has(n.toLowerCase())) throw new EditError(L(`칸 이름 '${n}' 이 겹쳐요`, `The parameter name '${n}' is used twice`));
    seen.add(n.toLowerCase());
    q.name = n;
  }
  return file;
}

/**
 * 고른 블록을 새 마이 블록으로 — names = 칸 이름(planMyBlock 의 params 차례, 비우면 처음 이름).
 * 새 마이 블록의 파일 이름을 돌려줌.
 */
export function makeMyBlock(proj: Ev3Project, entry: ProgramEntry, picked: Node[], name: string, names?: string[], extra: NewParam[] = []): string {
  const plan = planMyBlock(entry, picked);
  const params = plan.params.map((q, i) => ({ ...q, name: names?.[i] ?? q.name }));
  const file = checkNames(proj, name, params);
  {
    const taken = params.map((q) => q.name);
    for (const q of extra) taken.push(checkParamName(q.name, taken));
  }
  const pe = new ProgramEdit(proj, entry);
  const d = pe.map.places.get(plan.chain[0])?.diagram;
  if (!d) throw new EditError(L('고칠 자리를 찾지 못했어요', "Couldn't find the place to edit"));
  // ProgramEdit 가 새로 읽은 노드로 다시 찾음
  const byId = (id: string) => d.nodes.find((x) => x.id === id)!;
  const chain = plan.chain.map((n) => byId(n.id));
  const gone = plan.gone;
  const first = chain[0];
  const last = chain[chain.length - 1];
  const headNode = first.kind === 'switch' && first.pairedId ? byId(first.pairedId) : first;
  const moved: Node[] = [];
  for (const n of chain) {
    moved.push(n);
    if (n.kind === 'switch' && n.pairedId) moved.push(byId(n.pairedId));
  }
  const fx = Math.min(...moved.map((n) => n.rect.x));
  const right = Math.max(...moved.map((n) => n.rect.x + n.rect.w));
  const bottom = Math.max(...moved.map((n) => n.rect.y + n.rect.h));
  const seqY = headNode.rect.y + seqInY(headNode);

  const si = seqInOf(first, d)!;
  const so = seqOutOf(last);
  const win = si ? wireAt(d, si.node, si.term) : undefined;
  const wout = so ? wireAt(d, so.node, so.term) : undefined;
  const xml = pe.ed.xml;
  const text = (o: object) => {
    const at = pe.ed.start(pe.el(o));
    return xml.slice(at, elemEnd(xml, at));
  };

  // ── 새 마이 블록 파일 ──
  const sId = pe.map.newId('n');
  const aIn = pe.map.newId('n');
  const aOut = pe.map.newId('n');
  const mbId = pe.map.newId('n');
  const seqW = win?.id ?? pe.map.newId('w');
  const ins = params.filter((q) => q.dir === 'in');
  const outs = params.filter((q) => q.dir === 'out');
  const accW = (n: number) => 31 * n + 18;
  const inner: string[] = [];
  inner.push(`<StartBlock Id="${sId}" Bounds="${Math.round(fx - 110)} ${Math.round(seqY - 42)} 70 91" Target="X3\\.Lib:StartBlockTest">`);
  inner.push('    <ConfigurableMethodTerminal>');
  inner.push('        <Terminal Id="Result" Direction="Output" DataType="Boolean" Hotspot="0.5 1" Bounds="0 0 0 0" />');
  inner.push('    </ConfigurableMethodTerminal>');
  inner.push(`    <Terminal Id="SequenceOut" Direction="Output" Wire="${seqW}" DataType="${SEQ_T}" Hotspot="1 0.5" Bounds="52 33 18 18" />`);
  inner.push('</StartBlock>');
  const accY = Math.round(bottom + 40);
  if (ins.length) {
    inner.push(`<ConfigurableMegaAccessor Id="${aIn}" Bounds="${Math.round(fx)} ${accY} ${accW(ins.length)} 91" Target="X3\\.Lib:ConfigurableMegaAccessor" AccessorType="Input">`);
    ins.forEach((q, i) => {
      inner.push('    <ConfigurableMethodTerminal>');
      inner.push(`        <Terminal Id="${escAttr(escapeName(q.name))}" Direction="Output" Wire="${q.wire}" DataType="${escAttr(q.type)}" Hotspot="0.5 1" Bounds="${10 + 31 * i} 56 30 27" />`);
      inner.push('    </ConfigurableMethodTerminal>');
    });
    inner.push('</ConfigurableMegaAccessor>');
  }
  if (outs.length) {
    const ox = Math.round(fx + (ins.length ? accW(ins.length) + 30 : 0));
    inner.push(`<ConfigurableMegaAccessor Id="${aOut}" Bounds="${ox} ${accY} ${accW(outs.length)} 91" Target="X3\\.Lib:ConfigurableMegaAccessor" AccessorType="Output">`);
    outs.forEach((q, i) => {
      inner.push(`    <ConfigurableMethodTerminal ConfiguredValue="${escAttr(DEF[q.type] ?? '0')}">`);
      inner.push(`        <Terminal Id="${escAttr(escapeName(q.name))}" Direction="Input" Wire="${q.wire}" DataType="${escAttr(q.type)}" Hotspot="0.5 1" Bounds="${10 + 31 * i} 56 30 27" />`);
      inner.push('    </ConfigurableMethodTerminal>');
    });
    inner.push('</ConfigurableMegaAccessor>');
  }
  // 옮기는 노드 — 파일 차례 그대로
  const order = (o: object) => pe.ed.start(pe.el(o));
  for (const n of [...moved].sort((a, b) => order(a) - order(b))) inner.push(...text(n).split(/\r?\n/));
  // 와이어 — 안에서만 쓰는 것은 그대로, 칸이 되는 것은 새 끝으로
  const paramOf = new Map(params.map((q) => [q.wire, q]));
  const wireXml = (id: string, j: string) => `<Wire Id="${id}" Joints="${escAttr(j)}" />`;
  for (const w of d.wires) {
    const eps = endpoints(w);
    if (!eps.length) continue;
    const [src, ...sinks] = eps;
    const q = paramOf.get(w.id);
    if (q?.dir === 'in') {
      inner.push(wireXml(w.id, rawJoints(pe, d, [{ node: aIn, term: q.name }, ...sinks.filter((e) => gone.has(e.node))])));
    } else if (q?.dir === 'out') {
      inner.push(wireXml(w.id, rawJoints(pe, d, [src, ...sinks.filter((e) => gone.has(e.node)), { node: aOut, term: q.name }])));
    } else if (eps.every((e) => gone.has(e.node))) {
      inner.push(...text(w).split(/\r?\n/));
    }
  }
  inner.push(wireXml(seqW, rawJoints(pe, d, [{ node: sId, term: 'SequenceOut' }, si])));
  const items: string[] = [];
  items.push(`<DataItem Name="SequenceIn" DataType="${SEQ_T}" DefaultTerminalDirection="Output" CallUsage="None" CallDirection="Input" CallIndex="0" IsSelfSustaining="true" />`);
  items.push(`<DataItem Name="SequenceOut" DataType="${SEQ_T}" DefaultTerminalDirection="Input" CallUsage="None" CallDirection="Output" CallIndex="0" IsSelfSustaining="true" />`);
  items.push(`<InterruptsToListenForDataItem Name="${INTR}" DataType="Int32" DefaultTerminalDirection="Output" CallUsage="None" CallDirection="Input" CallIndex="1" IsSelfSustaining="true" DefaultValue="0" />`);
  ins.forEach((q, i) => items.push(`<DataItem Name="${escAttr(escapeName(q.name))}" DataType="${escAttr(q.type)}" DefaultTerminalDirection="Output" CallUsage="None" CallDirection="Input" CallIndex="${i + 2}" IsSelfSustaining="true"${DEF[q.type] !== undefined ? ` DefaultValue="${escAttr(DEF[q.type]!)}"` : ''} />`));
  outs.forEach((q, i) => items.push(`<DataItem Name="${escAttr(escapeName(q.name))}" DataType="${escAttr(q.type)}" DefaultTerminalDirection="Input" CallUsage="None" CallDirection="Output" CallIndex="${i + 1}" IsSelfSustaining="true"${DEF[q.type] !== undefined ? ` DefaultValue="${escAttr(DEF[q.type]!)}"` : ''} />`));
  let body = `<?xml version="1.0" encoding="utf-8"?>
<SourceFile Version="1.0.2.10" xmlns="http://www.ni.com/SourceModel.xsd">
    <Namespace Name="Project">
        <VirtualInstrument IsTopLevel="false" IsReentrant="false" Version="1.0.2.0" OverridingModelDefinitionType="X3VIDocument" xmlns="http://www.ni.com/VirtualInstrument.xsd">
${items.map((l) => '            ' + l).join('\n')}
            <FrontPanel>
                <fpruntime:FrontPanelCanvas xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" xmlns:fpruntime="clr-namespace:NationalInstruments.LabVIEW.FrontPanelRuntime;assembly=NationalInstruments.LabVIEW.FrontPanelRuntime" xmlns:Model="clr-namespace:NationalInstruments.SourceModel.Designer;assembly=NationalInstruments.SourceModel" x:Name="FrontPanel" Model:DesignerSurfaceProperties.CanSnapToObjects="True" Model:DesignerSurfaceProperties.SnapToObjects="True" Model:DesignerSurfaceProperties.ShowSnaplines="True" Model:DesignerSurfaceProperties.ShowControlAdorners="True" Width="640" Height="480" />
            </FrontPanel>
            <BlockDiagram Name="__RootDiagram__">
${inner.map((l) => '                ' + l).join('\n')}
            </BlockDiagram>
        </VirtualInstrument>
    </Namespace>
</SourceFile>`;
  // 첫 블록의 들어오는 곳 · 마지막 블록의 나가는 곳 와이어 고치기
  {
    const doc = parseXml(body);
    const te = new TextEdit(body, doc);
    const diag = doc.getElementsByTagName('BlockDiagram')[0];
    const termIn = (nodeId: string, term: string): Element | undefined => {
      for (let c = diag.firstElementChild; c; c = c.nextElementSibling) {
        if (c.getAttribute('Id') !== escapeName(nodeId)) continue;
        for (let t = c.firstElementChild; t; t = t.nextElementSibling) {
          if (t.localName === 'Terminal' && t.getAttribute('Id') === escapeName(term)) return t;
        }
      }
      return undefined;
    };
    const a = termIn(si.node, si.term);
    if (a && a.getAttribute('Wire') !== seqW) te.setAttr(a, 'Wire', seqW);
    if (so && wout) {
      const b = termIn(so.node, so.term);
      if (b) te.setAttr(b, 'Wire', null);
    }
    body = te.result();
  }

  // ── 원래 프로그램: 옮긴 것을 지우고 마이 블록 하나 ──
  const mbParams: StdParamDef[] = [
    { name: INTR, type: 'Int32', dir: 'Input', default: '0' },
    ...ins.map((q) => ({ name: q.name, type: q.type, dir: 'Input' as const, default: DEF[q.type] ?? '0' })),
    ...outs.map((q) => ({ name: q.name, type: q.type, dir: 'Output' as const })),
  ];
  const def: StdBlockDef = { vix: file, group: 'MyBlock', family: 'MyBlock' as StdBlockDef['family'], mode: 'MyBlock', params: mbParams };
  const wires: Record<string, string> = {};
  for (const q of params) wires[q.name] = q.wire;
  const r = blockXml(def, { id: mbId, x: Math.round(fx), y: Math.round(seqY - 42), seqIn: win?.id, seqOut: wout?.id, wires });
  for (const w of d.wires) {
    const eps = endpoints(w);
    if (!eps.length) continue;
    const [src, ...sinks] = eps;
    const q = paramOf.get(w.id);
    if (w === win) {
      const rest = eps.map((e) => (e.node === si.node && e.term === si.term ? { node: mbId, term: 'SequenceIn' } : e));
      pe.ed.setAttr(pe.el(w), 'Joints', rawJoints(pe, d, rest));
    } else if (w === wout) {
      pe.ed.setAttr(pe.el(w), 'Joints', rawJoints(pe, d, [{ node: mbId, term: 'SequenceOut' }, ...sinks]));
    } else if (q?.dir === 'in') {
      pe.ed.setAttr(pe.el(w), 'Joints', rawJoints(pe, d, [src, ...sinks.filter((e) => !gone.has(e.node)), { node: mbId, term: q.name }]));
    } else if (q?.dir === 'out') {
      pe.ed.setAttr(pe.el(w), 'Joints', rawJoints(pe, d, [{ node: mbId, term: q.name }, ...sinks.filter((e) => !gone.has(e.node))]));
    } else if (eps.some((e) => gone.has(e.node))) {
      pe.ed.remove(pe.el(w));
    }
  }
  for (const n of moved) pe.ed.remove(pe.el(n));
  pe.ed.append(pe.container(d), r.lines);
  // 뒤를 당기거나 밀기
  const next = wout ? endpoints(wout).slice(1)[0] : undefined;
  const dx = r.w - (right - fx);
  const mv = new Set<string>();
  if (next && dx) shiftChain(pe, d, next.node, dx, mv);
  straighten(pe, d, mv);

  // 파일 넣기 — 마이 블록을 먼저 등록하고 원래 프로그램을 저장
  const outer = pe.ed.result();
  registerMyBlock(proj, file, '\ufeff' + body, mbxml(params), entry.file, outer);
  for (const q of extra) addMyBlockParam(proj, file, q);
  return file;
}

// ───────────────────────── 칸 넣기 · 빼기(이미 있는 마이 블록) ─────────────────────────

export interface NewParam {
  name: string;
  dir: 'in' | 'out';
  /** Single · Boolean · String · Single[] · Boolean[] */
  type: string;
}

export const PARAM_TYPES = ['Single', 'Boolean', 'String', 'Single[]', 'Boolean[]'];

const txt = (proj: Ev3Project, f: string) => new TextDecoder().decode(proj.files.get(f)!).replace(/^\ufeff/, '');
const put = (proj: Ev3Project, f: string, s: string) => proj.files.set(f, new TextEncoder().encode('\ufeff' + s));

function checkParamName(n: string, taken: string[]): string {
  const name = n.trim();
  if (!name) throw new EditError(L('칸 이름을 넣어 주세요', 'Please enter a name for the parameter'));
  if (/["<>&\\]/.test(name) || name.length > 30) throw new EditError(L(`칸 이름 '${name}' 에 쓸 수 없는 글자가 있어요 (" < > & \\ 빼고, 30자까지)`, `The parameter name '${name}' has characters that are not allowed (no " < > & \\, up to 30 characters)`));
  if (/^(SequenceIn|SequenceOut)$/i.test(name) || name.startsWith('InterruptsToListenFor')) throw new EditError(L(`'${name}' 은 칸 이름으로 쓸 수 없어요`, `'${name}' can't be used as a parameter name`));
  if (taken.some((t) => t.toLowerCase() === name.toLowerCase())) throw new EditError(L(`'${name}' 칸이 이미 있어요`, `There is already a parameter named '${name}'`));
  return name;
}

/** 다시 읽고, 이 마이 블록을 부르는 모든 프로그램 · 마이 블록의 블록을 새 칸으로 */
function afterParamChange(proj: Ev3Project, file: string): void {
  const re = buildProject(proj.files, proj.fileName);
  proj.programs = re.programs;
  for (const e of proj.programs) {
    if (e.file === file || !e.program) continue;
    if (!txt(proj, e.file).includes(`Target="${escapeName(file)}"`)) continue;
    syncMyBlockCalls(proj, e, file);
  }
  proj.dirty = true;
}

/** 마이 블록에 입력 · 출력 칸 하나 더 — 안에는 칸 블록(입력이면 값을 내놓는 칸, 출력이면 값을 받는 칸)이 생김 */
export function addMyBlockParam(proj: Ev3Project, file: string, p: NewParam): void {
  const entry = proj.programs.find((e) => e.file === file);
  if (!entry?.program || !proj.files.has(file + '.mbxml')) throw new EditError(L('마이 블록을 찾지 못했어요', "Couldn't find the My Block"));
  if (!PARAM_TYPES.includes(p.type)) throw new EditError(L('모르는 칸 종류예요', 'Unknown parameter type'));
  const name = checkParamName(p.name, myBlockParams(proj, file).map((x) => x.name));
  const isIn = p.dir === 'in';
  const dv = DEF[p.type];
  // .mbxml — 입력은 출력 칸들 앞에
  let mb = txt(proj, file + '.mbxml');
  const line = `<ParamInfo Name="${escAttr(name)}" DisplayName="${escAttr(name)}" Direction="${isIn ? 'Input' : 'Output'}" Identification="${ICON[p.type] ?? ICON.Single}" DataType="${escAttr(p.type)}"${isIn && dv !== undefined ? ` DefaultValue="${escAttr(dv)}"` : ''} />`;
  const firstOut = isIn ? mb.search(/[ \t]*<ParamInfo\b[^>]*Direction="Output"/) : -1;
  const at = firstOut >= 0 ? firstOut : mb.search(/[ \t]*<\/Block>/);
  if (at < 0) throw new EditError(L('마이 블록 정의를 고칠 수 없어요', "Can't update the My Block definition"));
  mb = mb.slice(0, at) + '        ' + line + '\n' + mb.slice(at);
  put(proj, file + '.mbxml', mb);
  // .ev3p — DataItem + 칸 블록
  let x = txt(proj, file);
  const dir = isIn ? 'Input' : 'Output';
  let idx = isIn ? 1 : 0;
  for (const m of x.matchAll(/<(?:\w*DataItem)\b[^>]*\bCallDirection="(\w+)"[^>]*\bCallIndex="(\d+)"/g)) if (m[1] === dir) idx = Math.max(idx, +m[2]);
  const item = `<DataItem Name="${escAttr(escapeName(name))}" DataType="${escAttr(p.type)}" DefaultTerminalDirection="${isIn ? 'Output' : 'Input'}" CallUsage="None" CallDirection="${dir}" CallIndex="${idx + 1}" IsSelfSustaining="true"${dv !== undefined ? ` DefaultValue="${escAttr(dv)}"` : ''} />`;
  const fp = x.search(/[ \t]*<FrontPanel\b/);
  if (fp < 0) throw new EditError(L('마이 블록 파일을 고칠 수 없어요', "Can't update the My Block file"));
  x = x.slice(0, fp) + '            ' + item + '\n' + x.slice(fp);
  let nid = 0;
  for (const m of x.matchAll(/\bId="n(\d+)"/g)) nid = Math.max(nid, +m[1]);
  const rs = entry.program.root.nodes.filter((n) => n.kind !== 'comment').map((n) => n.rect);
  const ax = rs.length ? Math.min(...rs.map((r) => r.x)) : 0;
  const ay = rs.length ? Math.max(...rs.map((r) => r.y + r.h)) + 30 : 0;
  const acc = [
    `<ConfigurableMegaAccessor Id="n${nid + 1}" Bounds="${Math.round(ax)} ${Math.round(ay)} 49 91" Target="X3\\.Lib:ConfigurableMegaAccessor" AccessorType="${dir}">`,
    `    <ConfigurableMethodTerminal${isIn ? '' : ` ConfiguredValue="${escAttr(dv ?? '0')}"`}>`,
    `        <Terminal Id="${escAttr(escapeName(name))}" Direction="${isIn ? 'Output' : 'Input'}" DataType="${escAttr(p.type)}" Hotspot="0.5 1" Bounds="10 56 30 27" />`,
    '    </ConfigurableMethodTerminal>',
    '</ConfigurableMegaAccessor>',
  ];
  const root = x.search(/<BlockDiagram\b[^>]*Name="__RootDiagram__"/);
  if (root < 0) throw new EditError(L('마이 블록 파일을 고칠 수 없어요', "Can't update the My Block file"));
  const end = elemEnd(x, root);
  let close = x.lastIndexOf('</BlockDiagram>', end);
  while (close > 0 && /[ \t]/.test(x[close - 1])) close--;
  x = x.slice(0, close) + acc.map((l) => '                ' + l).join('\n') + '\n' + x.slice(close);
  put(proj, file, x);
  afterParamChange(proj, file);
}

/** 마이 블록 칸 빼기 — 안의 칸 블록과 이어진 와이어, 부르는 블록의 그 칸도 */
export function removeMyBlockParam(proj: Ev3Project, file: string, name: string): void {
  const entry = proj.programs.find((e) => e.file === file);
  if (!entry?.program || !proj.files.has(file + '.mbxml')) throw new EditError(L('마이 블록을 찾지 못했어요', "Couldn't find the My Block"));
  const q = myBlockParams(proj, file).find((x) => x.name === name);
  if (!q) throw new EditError(L(`'${name}' 칸이 없어요`, `There is no parameter named '${name}'`));
  // 안: 칸 블록의 그 칸(와이어째)
  const pe = new ProgramEdit(proj, entry);
  for (const [n, pl] of pe.map.places) {
    if (n.kind !== 'block' || !n.accessor) continue;
    const t = n.terms.find((x) => x.param && x.canon === name);
    if (!t) continue;
    const d = pl.diagram;
    const w = wireAt(d, n.id, t.id);
    if (w) {
      const rest = endpoints(w).filter((e) => !(e.node === n.id && e.term === t.id));
      pe.ed.remove(pe.el(w));
      for (const e of rest) safeWire(pe, d, e, null);
    }
    const left = n.terms.filter((x) => x.param && x !== t);
    if (!left.length) pe.ed.remove(pe.el(n));
    else {
      const te = pe.termEl(n.id, t.id, d);
      pe.ed.remove(te.parentElement!);
    }
  }
  pe.commit();
  // DataItem 지우고 같은 방향 번호 당김
  let x = txt(proj, file);
  const dm = [...x.matchAll(/[ \t]*<DataItem\b[^>]*\/>\r?\n?/g)].find((m) => /\bName="([^"]*)"/.exec(m[0])?.[1] === escAttr(escapeName(name)));
  if (dm) {
    const dir = /CallDirection="(\w+)"/.exec(dm[0])?.[1];
    const gone = +(/CallIndex="(\d+)"/.exec(dm[0])?.[1] ?? 0);
    x = x.slice(0, dm.index!) + x.slice(dm.index! + dm[0].length);
    x = x.replace(/(<\w*DataItem\b[^>]*\bCallDirection="(\w+)"[^>]*\bCallIndex=")(\d+)"/g, (all, a, d2, i) => (d2 === dir && +i > gone ? `${a}${+i - 1}"` : all));
  }
  put(proj, file, x);
  let mb = txt(proj, file + '.mbxml');
  mb = mb.replace(new RegExp(`[ \\t]*<ParamInfo\\b[^>]*\\bName="${escAttr(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*/>\\r?\\n?`), '');
  put(proj, file + '.mbxml', mb);
  afterParamChange(proj, file);
}

/**
 * 마이 블록 칸 순서 바꾸기 — 같은 쪽(입력끼리 · 출력끼리) 안에서 앞(-1) · 뒤(+1)로.
 * 부르는 블록의 칸 순서도 따라 바뀜(값 · 와이어 그대로).
 */
export function moveMyBlockParam(proj: Ev3Project, file: string, name: string, delta: -1 | 1): void {
  if (!proj.files.has(file + '.mbxml')) throw new EditError(L('마이 블록을 찾지 못했어요', "Couldn't find the My Block"));
  let mb = txt(proj, file + '.mbxml');
  const rows = [...mb.matchAll(/[ \t]*<ParamInfo\b[^>]*\/>/g)].map((m) => ({
    at: m.index!, text: m[0],
    name: /\bName="([^"]*)"/.exec(m[0])?.[1] ?? '',
    dir: /\bDirection="Output"/.test(m[0]) ? 'Output' : 'Input',
  }));
  const i = rows.findIndex((r) => r.name === escAttr(name));
  if (i < 0) throw new EditError(L(`'${name}' 칸이 없어요`, `There is no parameter named '${name}'`));
  const same = rows.filter((r) => r.dir === rows[i].dir);
  const k = same.indexOf(rows[i]);
  const other = same[k + delta];
  if (!other) return;
  // 두 줄 바꾸기(뒤쪽부터)
  const [a, b] = rows[i].at < other.at ? [rows[i], other] : [other, rows[i]];
  mb = mb.slice(0, a.at) + b.text + mb.slice(a.at + a.text.length, b.at) + a.text + mb.slice(b.at + b.text.length);
  put(proj, file + '.mbxml', mb);
  // DataItem CallIndex — 새 순서대로(입력 2.., 출력 1..)
  const order = same.map((r) => r.name);
  [order[k], order[k + delta]] = [order[k + delta], order[k]];
  const base = rows[i].dir === 'Input' ? 2 : 1;
  let x = txt(proj, file);
  x = x.replace(/<DataItem\b[^>]*\/>/g, (item) => {
    const nm = /\bName="([^"]*)"/.exec(item)?.[1] ?? '';
    const j = order.findIndex((o) => escAttr(escapeName(unesc(o))) === nm);
    if (j < 0 || !new RegExp(`CallDirection="${rows[i].dir}"`).test(item)) return item;
    return item.replace(/\bCallIndex="\d+"/, `CallIndex="${base + j}"`);
  });
  put(proj, file, x);
  afterParamChange(proj, file);
}

const unesc = (v: string) => v.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
