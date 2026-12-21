// 프로그램 그림 — EV3 Lab 처럼 가로로 흐르는 블록 화면(원본 Bounds 그대로), 끌어서 옮기기 · 확대 · 축소
import { lookupBlock, type Family } from '../blocks/registry';
import { paramViews } from '../blocks/format';
import { indexSlotX, layoutProgram, type Layout, type PlacedBlock, type PlacedSwitch } from '../model/layout';
import type { BlockNode, LoopNode, Node, Program, SwitchNode, Term } from '../model/types';
import type { ParamView } from '../blocks/format';
import { casePatternLabel, prevOf, reachable, switchKind, typesFit, type Spot, type Where } from '../ev3file/edit';

/** 놓을 자리 — before: 앞이 비어 있는 블록 바로 앞에 붙임 */
type DropAt = (Where | { before: Node }) & { front?: Node };
import { h } from './dom';
import { iconPaths } from './icons';
import { isPortName } from './param-edit';
import { SWATCH } from './popover';
import { COLOR_CSS, parseColorSet } from './param-edit';
import { s } from './svg';
import { L as tr } from '../i18n';

export const FAMILY_COLOR: Record<Family, string> = {
  Action: '#3fae49',
  FlowControl: '#f39a1e',
  Sensor: '#e8c20c',
  DataOperations: '#e5413a',
  Advanced: '#2a6fbb',
  Camera: '#8b5cf6',
  MyBlock: '#39b5e0',
  Unknown: '#9ca3af',
};

/** 테두리(몸통보다 진한 색) */
const DARK: Record<Family, string> = {
  Action: '#2b7d33',
  FlowControl: '#c2730c',
  Sensor: '#b99800',
  DataOperations: '#b32b25',
  Advanced: '#1d4f87',
  Camera: '#6d28d9',
  MyBlock: '#1f8bb0',
  Unknown: '#6b7280',
};

export type SlotHit = { kind: 'value' | 'port' | 'var'; term: Term } | { kind: 'mode' };

/** 값 칸 위 짧은 이름 — 우리 말(LEGO 그림 대신) */
const SHORT: Record<string, string> = {
  Speed: tr('파워', 'Power'), Power: tr('파워', 'Power'), 'Speed Left': tr('왼쪽', 'Left'), 'Speed Right': tr('오른쪽', 'Right'), Steering: tr('조향', 'Steer'), Degrees: tr('각도', 'Deg'), Rotations: tr('회전', 'Rot'), Seconds: tr('초', 'Sec'),
  'Brake At End': tr('끝', 'End'), Comparison: tr('비교', 'Cmp'), Comparison2: tr('비교', 'Cmp'), Threshold: tr('기준', 'Thr'), 'Threshold Value': tr('기준', 'Thr'), ThresholdDegrees: tr('기준', 'Thr'), ThresholdRotations: tr('기준', 'Thr'), ThresholdSpeed: tr('기준', 'Thr'),
  Distance: tr('거리', 'Dist'), DistanceInches: tr('거리', 'Dist'), Color: tr('색', 'Color'), 'Set of colors': tr('색', 'Color'), Duration: tr('시간', 'Time'), Volume: tr('음량', 'Vol'), Frequency: 'Hz', Note: tr('음', 'Note'), 'Play Type': tr('재생', 'Play'),
  FileName: tr('파일', 'File'), Filename: tr('파일', 'File'), Text: tr('글', 'Text'), X: 'x', Y: 'y', X1: 'x1', Y1: 'y1', X2: 'x2', Y2: 'y2', Row: tr('줄', 'Row'), Column: tr('칸', 'Col'), Radius: tr('반지름', 'Radius'), Fill: tr('채움', 'Fill'), 'Clear Screen': tr('지움', 'Clear'),
  Size: tr('크기', 'Size'), 'Invert Color': tr('반전', 'Invert'), Width: tr('폭', 'Width'), Height: tr('높이', 'Height'), Value: tr('값', 'Value'), Result: tr('결과', 'Result'), Amount: tr('양', 'Amount'), Angle: tr('각도', 'Deg'), Rate: tr('속도', 'Rate'), Proximity: tr('근접', 'Prox'), Heading: tr('방향', 'Dir'),
  Number: tr('수', 'Num'), Boolean: tr('참', 'Bool'), String: tr('글', 'Text'), 'Message Title': tr('제목', 'Title'), 'Receiving Brick Name': tr('받는', 'To'), Iterations: tr('횟수', 'Count'), 'Iterations To Run': tr('횟수', 'Count'), 'Loop Index': tr('횟수', 'Count'),
  'Pressed, Released or Bumped': tr('상태', 'State'), Buttons: tr('버튼', 'Button'), Button: tr('버튼', 'Button'), Channel: tr('채널', 'Ch'), Timer: tr('번호', 'No.'), 'Timer Value': tr('시간', 'Time'), Lower: tr('아래', 'Low'), Upper: tr('위', 'High'), 'Lower Bound': tr('아래', 'Low'), 'Upper Bound': tr('위', 'High'),
  'Test Value': tr('값', 'Value'), Equation: tr('식', 'Eq'), a: 'a', b: 'b', Index: tr('번째', 'Index'), Valid: tr('유효', 'Valid'), Direction: tr('방향', 'Dir'), Change: tr('바뀜', 'Change'), State: tr('상태', 'State'), 'Number of Decimals': tr('자리', 'Decimals'), 'Output Result': tr('결과', 'Result'),
  Celsius: '°C', Fahrenheit: '°F', Invert: tr('반대', 'Invert'),
};

function shortLabel(pv: ParamView): string {
  const n = pv.def?.name ?? pv.id;
  return SHORT[n] ?? SHORT[pv.label] ?? pv.label;
}

/** 칸 안 짧은 값 */
function shortValue(pv: ParamView): string {
  const n = pv.def?.name ?? pv.id;
  if (n === 'Brake At End') return pv.text === '브레이크' || pv.text === 'Brake' ? tr('정지', 'Brake') : pv.text === '멈추지 않고 풀기' || pv.text === 'Coast' ? tr('풀림', 'Coast') : pv.text;
  if (n === 'Play Type') return pv.text === '끝까지 기다리기' || pv.text === 'Wait to Finish' ? tr('기다림', 'Wait') : pv.text;
  if (pv.type === 'String') return pv.text.replace(/^"|"$/g, '');
  return pv.text;
}

function swatchOf(pv: ParamView, t: Term): string | null {
  const n = pv.def?.name ?? pv.id;
  if (n === 'Color' && t.type !== 'Int32' && SWATCH[pv.text]) return SWATCH[pv.text];
  return null;
}

/** 모드 글을 두 줄로(한 줄 max 자) */
function splitTwo(t: string, max: number): string[] {
  if (t.length <= max) return [t];
  const sp = t.lastIndexOf(' ', max + 1);
  if (sp > 0) return [t.slice(0, sp), clip(t.slice(sp + 1), max)];
  return [t.slice(0, max), clip(t.slice(max), max)];
}

const WIRE_COLOR: Record<string, string> = {
  Single: '#d9a400',
  Int32: '#d9a400',
  SByte: '#d9a400',
  UInt16: '#d9a400',
  Boolean: '#2f9c3a',
  String: '#e07b00',
};

/** 값 꼴마다 플러그 꼭지 모양 — 논리 = 삼각형, 숫자 = 반원, 글자 = 네모, 배열 = 두 개(직접 그린 단순한 도형)
 *  cx · y 에서 아래로(down) 또는 위로 튀어나옴 */
export function plugPath(type: string, cx: number, y: number, down = true, open = false, size = 6): string {
  const arr = /\[\]$/.test(type);
  const base = type.replace('[]', '');
  const kind = base === 'Boolean' ? 'tri' : base === 'String' ? 'sq' : 'round';
  const one = (x: number, r: number) => {
    const d = down ? 1 : -1;
    const z = open ? '' : 'Z';
    if (kind === 'tri') return `M${x - r} ${y}L${x} ${y + d * r * 1.15}L${x + r} ${y}${z}`;
    if (kind === 'sq') return `M${x - r * 0.75} ${y}v${d * r * 1.05}h${r * 1.5}v${-d * r * 1.05}${z}`;
    return `M${x - r} ${y}A${r} ${r} 0 0 ${down ? 0 : 1} ${x + r} ${y}${z}`;
  };
  const r2 = size * 0.75;
  return arr ? one(cx - r2 - 0.5, r2) + one(cx + r2 + 0.5, r2) : one(cx, size);
}

export interface DiagramView {
  el: HTMLElement;
  select(b: BlockNode | null): void;
  fit(): void;
  /** 문제 있는 블록 표시(빨간 테두리) */
  mark(blocks: ReadonlySet<BlockNode>): void;
  /** 블록이 화면 가운데 오게 */
  reveal(b: BlockNode): void;
  /** 모델이 바뀐 뒤 다시 그림(보는 자리 · 고른 블록 그대로) */
  refresh(): void;
  view(): ViewState;
  /** 루프 · 스위치 고름 표시 */
  selectStruct(n: LoopNode | SwitchNode | null): void;
  /** 화면 점(clientX, clientY)에 놓으면 넣을 자리 */
  whereAt(cx: number, cy: number, skip?: Node): Where | null;
  /** 팔레트에서 끄는 동안 — 붙을 자리(그림자 그림) */
  snapNew(cx: number, cy: number, shape: { w: number; h: number; seq: number } | null): Spot | null;
  clearGhost(): void;
  /** 화면 자리 → 맨 위 그림 좌표 */
  pointAt(cx: number, cy: number): { x: number; y: number };
}

export interface DiagramOptions {
  myBlocks: ReadonlySet<string>;
  onSelect(b: BlockNode | null): void;
  onOpenMyBlock(name: string): void;
  /** 루프 · 스위치 틀을 눌렀을 때 */
  onSelectStruct?(n: LoopNode | SwitchNode): void;
  /** 시작 블록을 눌렀을 때 — 그 시작 블록 줄만 다운로드 후 실행 */
  onRunStart?(b: BlockNode): void;
  /** 루프 이름(반복 01)을 눌렀을 때 — 이름 바꾸기 */
  onRenameLoop?(n: LoopNode): void;
  /** 스위치 칸 앞 동그라미를 눌러 기본 칸으로 */
  onDefaultCase?(sw: SwitchNode, caseId: string): void;
  /** 고치기 — 블록 · 틀을 끌어 옮기면(그림 단위) */
  onMove?(n: Node, dx: number, dy: number): void;
  /** 여러 개 함께 옮기기 · 지우기(빈 곳을 끌어 고른 것) */
  onMoveMany?(ns: Node[], dx: number, dy: number): void;
  onDeleteMany?(ns: Node[]): void;
  /** 여러 개 고름이 바뀜(빈 곳을 끌어 네모) — 비면 [] */
  onMulti?(ns: Node[]): void;
  /** 끌어서 다른 블록 위에 놓음 — 그 블록 뒤로 실행 순서를 옮김 */
  onRelocate?(n: Node, where: Spot): void;
  /** 나가는 반원을 두 번 누름 — 이어진 다음 블록을 붙임 */
  onSnapNext?(n: Node): void;
  /** 오른쪽 홈에서 끌어 다른 블록에 놓음 — 실행 순서 잇기(이미 나가는 선이 있으면 갈라져 병렬) */
  onSeqConnect?(a: Node, b: Node): void;
  /** 실행 순서 선 끊기 */
  /** rear = 갈라진 선에서 끊을 가지의 뒤 블록(없으면 선 전체) */
  onCutWire?(wireId: string, rear?: Node): void;
  /** 뒤 블록 n 은 그대로, 앞 블록들을 그 왼쪽에 붙임 */
  onSnapPrev?(n: Node): void;
  /** 출력 칸에서 끌어 입력 칸에 놓음 — 데이터 와이어 잇기 */
  onConnect?(src: BlockNode, srcTerm: Term, dst: BlockNode, dstTerm: Term): void;
  /** 반복 · 스위치 오른쪽 아래 모서리를 끌어 크기 바꾸기 */
  onResize?(n: LoopNode | SwitchNode, w: number, h: number): void;
  /** 이어진 입력 칸의 플러그를 잡아 아래로 끌어 놓음 — 와이어 끊기 */
  onUnwire?(b: BlockNode, t: Term): void;
  /** 터널을 아래로 끌어 놓음 — 터널째 끊기 */
  onCutTunnel?(owner: LoopNode | SwitchNode, tunnelId: string): void;
  /** 터널에서 끌어 루프 · 스위치 안 블록 입력에 놓음 */
  onTunnelConnect?(owner: LoopNode | SwitchNode, tunnelId: string, dst: BlockNode, dstTerm: Term): void;
  /** 블록 안 칸(값 · 포트 · 모드)을 눌렀을 때 — at 은 그 칸의 화면 자리 */
  onSlot?(b: BlockNode, what: SlotHit, at: DOMRect): void;
  /** 처음 보기 자리(다시 그릴 때 그대로) */
  view?: { vx: number; vy: number; k: number };
}

export interface ViewState {
  vx: number;
  vy: number;
  k: number;
}

export function caseLabel(sw: SwitchNode, pattern: string, p?: Program): string {
  const kind = p ? switchKind(p, sw) : sw.dataType === 'Boolean' ? 'bool' : sw.dataType === 'String' ? 'text' : 'num';
  return casePatternLabel(kind, pattern);
}

function clip(text: string, max: number): string {
  // 대략 글자 폭(한글 ≈ 1, 영문 ≈ 0.55)으로 자름
  let w = 0;
  for (let i = 0; i < text.length; i++) {
    w += /[ㄱ-힝]/.test(text[i]) ? 1 : 0.58;
    if (w > max) return text.slice(0, Math.max(1, i - 1)) + '…';
  }
  return text;
}

/** 탭 스위치마다 지금 보는 칸 — 프로그램 이름 · 스위치 Id 로(고친 뒤 다시 그려도 그 칸 그대로) */
const SHOWN = new Map<string, Map<string, string>>();

/** 탭 스위치에서 보여 줄 칸 정하기(칸을 더했거나 그 칸에 블록을 넣었을 때) */
export function showCase(prog: string, swId: string, caseId: string): void {
  let m = SHOWN.get(prog);
  if (!m) SHOWN.set(prog, (m = new Map()));
  m.set(swId, caseId);
}

export function diagramView(p: Program, opt: DiagramOptions): DiagramView {
  let shownCase = SHOWN.get(p.name);
  if (!shownCase) SHOWN.set(p.name, (shownCase = new Map<string, string>()));
  const wrap = h('div', { class: 'canvas', tabindex: '0' });
  const tools = h('div', { class: 'canvas-tools' });
  const svg = s('svg', { class: 'dg', role: 'img', 'aria-label': tr(`${p.name} 프로그램 그림`, `${p.name} program diagram`) });
  wrap.append(svg, tools);

  let L: Layout;
  let selected: BlockNode | null = null;
  const blockEls = new Map<BlockNode, SVGGElement>();
  /** 시작 블록에서 닿는 노드 — 닿지 않으면 흐리게(실행되지 않음) */
  let reach = new Set<string>();
  // 실행 순서 선 고르기 · 끊기
  let wirePicked: { id: string; el: SVGElement; rear?: Node } | null = null;
  const cutBtn = document.createElement('button');
  cutBtn.type = 'button';
  cutBtn.className = 'btn btn-sm cut-btn';
  cutBtn.textContent = tr('✂ 연결 끊기', '✂ Cut link');
  cutBtn.title = tr('이 선을 끊어요 — 뒤 블록들은 떨어져 실행되지 않아요 (Delete 키)', 'Cut this link — the blocks after it are detached and will not run (Delete key)');
  cutBtn.style.display = 'none';
  cutBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  cutBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const id = wirePicked?.id;
    const rear = wirePicked?.rear;
    unpickWire();
    if (id) opt.onCutWire?.(id, rear);
  });
  function unpickWire() {
    wirePicked?.el.classList.remove('sel');
    wirePicked = null;
    cutBtn.style.display = 'none';
  }
  function pickWire(id: string, el: SVGElement, e: MouseEvent, rear?: Node) {
    unpickWire();
    select(null);
    selectStruct(null);
    opt.onSelect(null);
    wirePicked = { id, el, rear };
    el.classList.add('sel');
    const r = wrap.getBoundingClientRect();
    cutBtn.style.left = `${e.clientX - r.left + 8}px`;
    cutBtn.style.top = `${e.clientY - r.top + 8}px`;
    cutBtn.style.display = '';
    wrap.focus();
  }
  const hintEl = document.createElement('div');
  hintEl.className = 'drop-hint';
  hintEl.style.display = 'none';
  wrap.append(hintEl, cutBtn);
  // 보기: 화면 왼쪽 위 = 그림 좌표 (vx, vy), 배율 k
  let vx = 0, vy = 0, k = 1;

  function apply() {
    const w = wrap.clientWidth || 800;
    const hgt = wrap.clientHeight || 500;
    svg.setAttribute('viewBox', `${vx} ${vy} ${w / k} ${hgt / k}`);
  }

  function fit() {
    const w = wrap.clientWidth || 800;
    const hgt = wrap.clientHeight || 500;
    const b = L.bbox;
    const pad = 30;
    k = Math.min(1.2, Math.max(0.15, Math.min((w - pad * 2) / b.w, (hgt - pad * 2) / b.h)));
    vx = b.x - (w / k - b.w) / 2;
    vy = b.y - (hgt / k - b.h) / 2;
    apply();
  }

  function zoom(f: number, cx?: number, cy?: number) {
    const w = wrap.clientWidth || 800;
    const hgt = wrap.clientHeight || 500;
    const px = cx ?? w / 2;
    const py = cy ?? hgt / 2;
    const gx = vx + px / k;
    const gy = vy + py / k;
    k = Math.min(3, Math.max(0.1, k * f));
    vx = gx - px / k;
    vy = gy - py / k;
    apply();
  }

  // ── 여러 개 고르기(빈 곳을 끌어 네모) ──
  const multi = new Set<Node>();
  const elOf = (n: Node): Element | undefined => (n.kind === 'block' ? blockEls.get(n) : frameEls.get(n as LoopNode));
  function setMulti(ns: Node[]) {
    for (const n of multi) elOf(n)?.classList.remove('msel');
    multi.clear();
    for (const n of ns) multi.add(n);
    for (const n of multi) elOf(n)?.classList.add('msel');
    opt.onMulti?.(multi.size ? multiTop() : []);
  }
  /** 고른 것 중 다른 고른 반복 · 스위치 안에 든 것은 빼고(같이 움직임) */
  function multiTop(): Node[] {
    const absOf = (n: Node) => (n.kind === 'block' ? L.blocks.find((b) => b.node === n)?.abs : n.kind === 'loop' ? L.loops.find((l) => l.node === n)?.abs : L.switches.find((x) => x.node === n)?.abs);
    const structs = [...multi].filter((n) => n.kind === 'loop' || n.kind === 'switch');
    return [...multi].filter((n) => {
      if (n.kind === 'block' && n.tag === 'PairedConfigurableMethodCall' && structs.some((x) => x.kind === 'switch' && x.pairedId === n.id)) return false;
      const a = absOf(n);
      return !a || !structs.some((st) => {
        if (st === n) return false;
        const b = absOf(st);
        return !!b && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
      });
    });
  }
  /** 반복 · 스위치를 끌 때 함께 움직일 것 — 틀, 안의 블록 · 틀, 짝 조건 블록, 안의 와이어 · 이음쇠 */
  function followers(n: Node): Element[] {
    const el = elOf(n);
    if (n.kind !== 'loop' && n.kind !== 'switch') return el ? [el] : [];
    const a = n.kind === 'loop' ? L.loops.find((l) => l.node === n)?.abs : L.switches.find((x) => x.node === n)?.abs;
    if (!a) return el ? [el] : [];
    let x0 = a.x, y0 = a.y;
    const x1 = a.x + a.w, y1 = a.y + a.h;
    const out = new Set<Element>();
    if (el) out.add(el);
    if (n.kind === 'switch') {
      const pb = L.blocks.find((b) => b.node.id === n.pairedId && b.node.tag === 'PairedConfigurableMethodCall');
      if (pb) {
        const pe = blockEls.get(pb.node);
        if (pe) out.add(pe);
        x0 = Math.min(x0, pb.abs.x);
        y0 = Math.min(y0, pb.abs.y);
      }
    }
    // 위쪽 이름표 · 칸 탭(틀 위로 20 쯤)도 같이
    const inside = (r: { x: number; y: number; w: number; h: number }) => r.x >= x0 - 1 && r.y >= y0 - 22 && r.x + r.w <= x1 + 1 && r.y + r.h <= y1 + 1;
    for (const b of L.blocks) if (inside(b.abs)) { const e2 = blockEls.get(b.node); if (e2) out.add(e2); }
    for (const l of L.loops) if (inside(l.abs)) { const e2 = frameEls.get(l.node); if (e2) out.add(e2); }
    for (const x of L.switches) if (inside(x.abs)) { const e2 = frameEls.get(x.node); if (e2) out.add(e2); }
    for (const w of svg.querySelectorAll('.wires > *, .joints > *, .frames > *')) {
      if (out.has(w)) continue;
      try {
        const bb = (w as SVGGraphicsElement).getBBox();
        // getBBox 는 자기 transform 을 빼고 잼 — translate 만큼 더함
        const m = /translate\(\s*([-\d.e]+)[\s,]+([-\d.e]+)\s*\)/.exec(w.getAttribute('transform') ?? '');
        const ox = m ? Number(m[1]) : 0, oy = m ? Number(m[2]) : 0;
        if (inside({ x: bb.x + ox, y: bb.y + oy, w: bb.width, h: bb.height })) out.add(w);
      } catch { /* 안 그려진 것 */ }
    }
    return [...out];
  }
  function dragMany(e: PointerEvent) {
    const sx = e.clientX, sy = e.clientY;
    const els = [...new Set(multiTop().flatMap((n) => followers(n)).concat([...multi].map((n) => elOf(n)).filter(Boolean) as Element[]))];
    const base = els.map((el) => el.getAttribute('transform') ?? '');
    let moved = false;
    const mv = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 5) return;
      moved = true;
      const dx = (ev.clientX - sx) / k, dy = (ev.clientY - sy) / k;
      els.forEach((el, i) => el.setAttribute('transform', `${base[i]} translate(${dx} ${dy})`));
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      if (!moved) return;
      const stop = (x: Event) => x.stopPropagation();
      wrap.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => wrap.removeEventListener('click', stop, { capture: true }), 0);
      opt.onMoveMany?.(multiTop(), Math.round((ev.clientX - sx) / k), Math.round((ev.clientY - sy) / k));
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  }

  /** 끌어 옮기기 — 화면에서는 바로 따라오고, 놓으면 onMove */
  /** grabY: 잡는 띠의 위쪽(없으면 base 의 y), moveEl: 끄는 동안 따라 움직일 것(없으면 g) */
  function draggable(g: SVGGElement, node: Node, base: [number, number], grabH = 16, grabY?: number, moveEl?: () => SVGGElement | undefined) {
    if (!opt.onMove) return;
    g.classList.add('movable');
    g.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey) return; // Ctrl + 끌기 = 화면 움직이기
      // 블록 · 반복 · 스위치는 위쪽 띠를 잡아야 옮겨짐(다른 곳은 고르기 · 여러 개 고르기)
      const r0 = wrap.getBoundingClientRect();
      const ly = vy + (e.clientY - r0.top) / k - (grabY ?? base[1]);
      // 작게 볼 때도 잡기 쉽게 — 화면에서 적어도 10px
      if (ly < -Math.max(12, 6 / k) || ly > Math.max(grabH, 10 / k)) return;
      e.stopPropagation();
      // 여러 개 고른 것 중 하나면 함께 옮김
      if (multi.size > 1 && multi.has(node)) return dragMany(e);
      const sx = e.clientX, sy = e.clientY;
      let moved = false;
      let target: DropAt | null = null;
      let mark: Element | null = null;
      const setMark = (w: DropAt | null, gh?: { x: number; y: number }) => {
        mark?.classList.remove('drop-after', 'drop-before');
        mark = null;
        target = w;
        showGhost(gh && grp ? { x: gh.x, y: gh.y, w: grp.w, h: grp.h } : null);
        if (!w) {
          hintEl.style.display = 'none';
          return;
        }
        if (!gh) {
          // 반복 · 스위치 칸 안 빈 곳 — 테두리로 표시
          if ('loopStart' in w) mark = frameEls.get(w.loopStart) ?? null;
          else if ('caseStart' in w) mark = frameEls.get(w.caseStart) ?? null;
          mark?.classList.add('drop-after');
        }
        hintEl.textContent = 'before' in w || w.front ? tr('놓으면 이 블록 앞에 붙어요', 'Drop to attach before this block') : 'after' in w ? tr('놓으면 이 블록 뒤에 붙어요', 'Drop to attach after this block') : tr('놓으면 이 안의 맨 앞에 들어가요', 'Drop to insert at the start inside');
        hintEl.style.display = '';
      };
      const grp = opt.onRelocate ? dragGroup(node) : null;
      // 반복 · 스위치는 안의 것까지 한 덩어리로 따라옴
      const crowd = node.kind === 'loop' || node.kind === 'switch' ? followers(node) : [];
      const crowdBase = crowd.map((el) => el.getAttribute('transform') ?? '');
      const mv = (ev: PointerEvent) => {
        const dx = (ev.clientX - sx) / k, dy = (ev.clientY - sy) / k;
        if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 5) return;
        moved = true;
        if (crowd.length) {
          crowd.forEach((el, i) => {
            el.setAttribute('transform', `translate(${dx} ${dy}) ${crowdBase[i]}`);
            el.classList.add('dragging-blk');
          });
        } else {
          const mg = moveEl?.() ?? g;
          mg.setAttribute('transform', `translate(${base[0] + dx} ${base[1] + dy})`);
          mg.classList.add('dragging-blk');
        }
        if (opt.onRelocate && grp) {
          const sn = snapAt(node, grp, dx, dy);
          if (sn) setMark(sn.w, sn.ghost);
          else {
            // 가까운 블록이 없으면 — 반복 · 스위치 칸 안 빈 곳만
            const w = dropAt(ev.clientX, ev.clientY, node);
            setMark(w && ('loopStart' in w || 'caseStart' in w) ? w : null);
          }
        }
      };
      const up = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', mv);
        window.removeEventListener('pointerup', up);
        const w = target;
        setMark(null);
        if (!moved) return;
        const stop = (x: Event) => x.stopPropagation();
        g.addEventListener('click', stop, { capture: true, once: true });
        setTimeout(() => g.removeEventListener('click', stop, { capture: true }), 0);
        if (w && opt.onRelocate) opt.onRelocate(node, w);
        else opt.onMove!(node, Math.round((ev.clientX - sx) / k), Math.round((ev.clientY - sy) / k));
      };
      window.addEventListener('pointermove', mv);
      window.addEventListener('pointerup', up);
    });
  }

  function drawBlock(pb: PlacedBlock): SVGGElement {
    const b = pb.node;
    const info = lookupBlock(b.target, opt.myBlocks);
    const { x, y, w, h: hh } = pb.abs;
    const fam: Family = info.supported ? info.family : 'Unknown';
    const color = FAMILY_COLOR[fam];
    const ink = DARK[fam];
    const group = info.myBlock ? 'MyBlock' : info.def?.group ?? (b.tag === 'StartBlock' ? 'StartBlock' : 'Unknown');
    const owner = pb.role === 'index' || pb.role === 'stop' ? L.loops.find((l) => l.node.index === b || l.node.stop === b)?.node : undefined;
    const loose = !reach.has(owner ? owner.id : b.id);
    const g = s('g', { class: 'blk' + (info.supported ? '' : ' blk-no') + (loose ? ' blk-loose' : ''), transform: `translate(${x} ${y})` });
    // 실행 순서 들어오는 곳 — 왼쪽 회색 반원 돌기(앞 블록의 홈에 끼움)
    let leftZone: SVGElement | null = null;
    let plug: SVGElement | null = null;
    if (b.terms.some((t) => t.id === 'SequenceIn' && t.rect.w > 0)) {
      const on = !!b.terms.find((t) => t.id === 'SequenceIn')?.wire;
      plug = s('path', { class: 'seq-plug' + (on ? ' on' : ''), d: 'M0 34 A8 8 0 0 1 0 50 Z' });
    }
    // 몸통(밝은 회색) + 위 색 띠(무리 색) — EV3 Lab 모양, 그림은 직접 그린 것
    const top = 15;
    g.append(
      s('rect', { class: 'blk-body', width: w, height: hh, rx: 4, fill: 'url(#blkbg)' }),
      s('path', { class: 'blk-band', d: `M0 ${top}V4a4 4 0 0 1 4-4H${w - 4}a4 4 0 0 1 4 4V${top}Z`, fill: color }),
    );
    // 들어오는 곳 — 왼쪽 반원 홈(오른쪽으로 둥근, 앞 블록의 돌기가 끼는 곳)
    if (plug) g.append(plug);
    // 나가는 곳 — 오른쪽 반원 홈, 두 번 누르면 이어진 다음 블록을 딱 붙임
    const seqOut = b.terms.find((t) => t.id === 'SequenceOut');
    if (seqOut && seqOut.rect.w > 0) {
      g.append(s('path', { class: 'seq-tab' + (seqOut.wire ? ' on' : ''), d: `M${w} 34 A8 8 0 0 1 ${w} 50 Z` }));
      if (opt.onSnapNext || opt.onSeqConnect) {
        // 작게 보여도 누르기 쉽게 — 둘레의 보이지 않는 넓은 칸
        const zone = s('rect', { class: 'seq-zone', x: w - 12, y: 26, width: 24, height: 32, fill: 'transparent' });
        zone.append(s('title', {}, tr('끌어서 다른 블록에 놓으면 실행 순서가 이어져요(이미 이어져 있으면 갈라져 함께 실행) · 두 번 누르면 다음 블록을 붙여요', 'Drag onto another block to link the run order (if already linked, it branches and runs in parallel) · Double-click to add the next block')));
        seqDragFrom(zone, b, [x + w, y + 42]);
        zone.addEventListener('dblclick', (e) => {
          e.stopPropagation();
          opt.onSnapNext?.(b);
        });
        g.append(zone);
      }
    }
    const pvs = paramViews(b);
    // 띠 왼쪽 — 작은 블록 그림
    const band = s('g', { class: 'blk-icon', transform: `translate(4 1.5) scale(${12 / 32})` });
    for (const p0 of iconPaths(group)) band.append(p0.fill ? s('path', { d: p0.d, fill: '#fff' }) : s('path', { d: p0.d, fill: 'none', stroke: '#fff', 'stroke-width': 3.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    if (w >= 40 && pb.role !== 'index') g.append(band);
    // 포트(띠 오른쪽)
    const portPv = pvs.find((pv) => pv.dir === 'in' && isPortName(pv.def?.name ?? pv.id, pv.def?.directive));
    const portTerm = portPv && b.terms.find((t) => t.param && t.id === portPv.id);
    if (portPv && portTerm && pb.role !== 'index') {
      const txt = portPv.wired ? '🔌' : portPv.text;
      const portW = Math.max(18, txt.length * 6.5 + 8);
      const pg = s('g', { class: 'hit hit-port', transform: `translate(${w - portW - 3} 2)` },
        s('rect', { width: portW, height: 11, rx: 2 }),
        s('text', { x: portW / 2, y: 9 }, txt),
      );
      hit(pg, b, { kind: 'port', term: portTerm });
      g.append(pg);
    }
    // 변수 블록 — 띠 오른쪽에 변수 이름(EV3 Lab 처럼), 누르면 변수 고르기 · 추가
    const varTerm = group === 'Variable' ? b.terms.find((t) => t.param && t.id === 'name' && t.dir === 'in') : undefined;
    if (varTerm && w >= 40) {
      const nm = varTerm.value ?? '';
      const txt = nm ? clip(nm, (w - 26) / 5.6) : tr('변수 고르기', 'Pick variable');
      const vw = Math.min(w - 22, Math.max(30, txt.length * 5.6 + 8));
      const vg = s('g', { class: 'hit hit-var' + (nm ? '' : ' empty'), transform: `translate(${w - vw - 3} 2)` },
        s('rect', { width: vw, height: 11, rx: 2 }),
        s('text', { x: 4, y: 9 }, txt),
      );
      vg.append(s('title', {}, nm ? tr(`변수 '${nm}' — 누르면 다른 변수를 고르거나 새로 추가해요`, `Variable '${nm}' — click to pick another or add a new one`) : tr('누르면 변수를 고르거나 새로 추가해요', 'Click to pick or add a variable')));
      hit(vg, b, { kind: 'var', term: varTerm });
      g.append(vg);
    }
    // 내 블록 — 띠에 블록 이름(흰 글자, 자리만큼 자르고 전체 이름은 말풍선)
    if (info.myBlock && w >= 40) {
      const portW = portPv && portTerm && pb.role !== 'index' ? Math.max(18, (portPv.wired ? 2 : portPv.text.length) * 6.5 + 8) + 6 : 0;
      const room = w - 20 - portW - 4;
      if (room >= 14) g.append(s('text', { class: 'blk-band-name', x: 20, y: 11.5 }, clip(info.myBlock, room / 10.5)));
    }
    // 모드 단추(왼쪽) — 큰 그림 + 모드 이름 작게
    const drawIcon = (gx: number, gy: number, sz: number) => {
      const ig = s('g', { class: 'blk-icon', transform: `translate(${gx} ${gy}) scale(${sz / 32})` });
      for (const p0 of iconPaths(group)) ig.append(p0.fill ? s('path', { d: p0.d, fill: ink }) : s('path', { d: p0.d, fill: 'none', stroke: ink, 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      return ig;
    };
    if (info.mode && pb.role !== 'index' && w >= 54 && hh >= 84) {
      const mg = s('g', { class: 'hit hit-mode', transform: `translate(5 ${top + 6})` },
        s('rect', { width: 44, height: 62, rx: 3 }),
      );
      mg.append(drawIcon(8, 5, 28));
      const words = splitTwo(info.mode, 5);
      words.forEach((t, i) => mg.append(s('text', { x: 20, y: words.length === 1 ? 50 : 45 + i * 10 }, t)));
      mg.append(s('path', { d: 'M36 56h5l-2.5 3z', class: 'caret' }));
      mg.append(s('title', {}, tr(`${info.name} · ${info.mode} — 누르면 모드를 바꿔요`, `${info.name} · ${info.mode} — click to change mode`)));
      hit(mg, b, { kind: 'mode' });
      g.append(mg);
    } else {
      // 모드가 없는 블록(시작 등) — 그림만 가운데. 반복 횟수 블록은 그림 없이 출력 칸만
      if (pb.role !== 'index') {
        const sz = Math.min(40, w - 14, hh - top - 14);
        g.append(drawIcon((w - sz) / 2, top + (hh - top - sz) / 2, sz));
      }
    }
    // 값 칸(파일의 터미널 자리 그대로)
    for (const t of b.terms) {
      if (!t.param || t.rect.w <= 0 || t.dir === 'in' && /^InterruptsToListenFor/.test(t.id)) continue;
      const pv = pvs.find((x) => x.id === t.id);
      if (!pv) continue;
      const r = pb.role === 'index' && t.dir === 'out' ? { ...t.rect, x: indexSlotX(w, t.rect.w) } : t.rect;
      const cx = r.x + r.w / 2;
      // 입력 칸은 위에 자료형 볼록이 있어 이름을 조금 위로
      const bumpOn = t.dir === 'in' && t.type !== 'seq';
      g.append(s('text', { class: 'slot-lab', x: cx, y: r.y - (bumpOn ? 8 : 4) }, clip(shortLabel(pv), 3.2)));
      if (t.dir === 'out') {
        const col = WIRE_COLOR[t.type.replace('[]', '')] ?? '#6b7280';
        const og = s('g', { class: 'slot-out' + (opt.onConnect ? ' can-drag' : ''), transform: `translate(${r.x} ${r.y})` },
          s('rect', { width: r.w, height: r.h - 6, rx: 2 }),
          s('path', { d: plugPath(t.type, r.w / 2, r.h - 6, true, true, 5), class: 'out-plug', fill: t.wire ? col : undefined }),
          s('text', { x: r.w / 2, y: 14 }, t.wire ? '→' : ''),
        );
        og.append(s('title', {}, tr(`${pv.label} — 끌어서 다른 블록의 입력 칸에 놓으면 와이어로 이어져요`, `${pv.label} — drag onto another block's input to connect a wire`)));
        if (opt.onConnect) {
          const sx0 = x + r.x + r.w / 2, sy0 = y + r.y + r.h;
          og.addEventListener('pointerdown', (e) => {
            e.stopPropagation();
            if (e.button !== 0) return;
            dragWire(e, b, t, [sx0, sy0], col);
          });
          og.addEventListener('click', (e) => e.stopPropagation());
        }
        g.append(og);
        continue;
      }
      const vg = s('g', { class: 'hit hit-val' + (pv.wired ? ' wired' : ''), transform: `translate(${r.x} ${r.y})` },
        s('rect', { width: r.w, height: r.h, rx: 2 }),
        // 위쪽 볼록 — 자료형 모양(논리 삼각형 · 숫자 반원 · 글자 네모 · 배열 두 개)
        s('path', { d: plugPath(t.type, r.w / 2, 0.5, false, true, 5), class: 'in-bump' }),
      );
      const sw = swatchOf(pv, t);
      if (pv.wired) vg.append(s('path', { d: `M${r.w / 2} ${r.h}V${r.h / 2}`, class: 'plug-in', stroke: WIRE_COLOR[t.type.replace('[]', '')] ?? '#6b7280', 'stroke-width': /\[\]$/.test(t.type) ? 5 : 2.5 }));
      else if (sw) vg.append(s('circle', { cx: r.w / 2, cy: r.h / 2, r: 8, fill: sw, stroke: '#9ca3af' }));
      else if ((pv.def?.name ?? pv.id) === 'Set of colors' && t.value && /^\[[\d,; ]*\]$/.test(t.value)) {
        // 색 모음 — 고른 색마다 작은 점(한 줄에 4개)
        const xs = parseColorSet(t.value);
        if (!xs.length) vg.append(s('text', { x: r.w / 2, y: r.h / 2 + 4 }, '—'));
        const per = Math.min(4, Math.max(1, xs.length));
        const rows = Math.ceil(xs.length / 4);
        xs.forEach((c, i) => {
          const row = Math.floor(i / 4);
          const inRow = row === rows - 1 ? xs.length - row * 4 : per;
          const col = i % 4;
          const cx = r.w / 2 + (col - (inRow - 1) / 2) * 7;
          const cy = r.h / 2 + (row - (rows - 1) / 2) * 7;
          vg.append(s('circle', { cx, cy, r: 3.2, fill: COLOR_CSS[c] ?? '#ccc', stroke: c === 0 ? '#9ca3af' : '#6b7280', 'stroke-width': 0.8, 'stroke-dasharray': c === 0 ? '1.5 1' : '' }));
        });
      }
      else vg.append(s('text', { x: r.w / 2, y: r.h / 2 + 4 }, clip(shortValue(pv), 4.6)));
      vg.append(s('title', {}, `${pv.label}: ${pv.text}`));
      hit(vg, b, { kind: 'value', term: t });
      if (pv.wired && opt.onUnwire) {
        vg.append(s('title', {}, tr('아래로 끌어 놓으면 와이어가 끊어져요', 'Drag down and drop to cut the wire')));
        pullPlug(vg, b, t, x + r.x + r.w / 2, y + r.y + r.h, WIRE_COLOR[t.type.replace('[]', '')] ?? '#6b7280');
      }
      if (t.type !== 'seq') inSlots.push({ b, t, el: vg, x: x + r.x, y: y + r.y, w: r.w, h: r.h });
      g.append(vg);
    }
    if (!info.supported) {
      const bw = Number(tr('34', '58'));
      g.append(s('rect', { x: w - bw - 3, y: -9, width: bw, height: 15, rx: 7, class: 'badge-no' }), s('text', { x: w - bw / 2 - 3, y: 2, class: 'badge-no-t' }, tr('미지원', 'No support')));
    }
    const runStart = b.tag === 'StartBlock' && !!opt.onRunStart;
    if (runStart) g.classList.add('blk-start');
    g.append(s('title', {}, `${info.name}${info.mode ? ' · ' + info.mode : ''}${info.why ? '\n' + info.why : ''}${info.myBlock ? tr('\n두 번 누르면 열려요', '\nDouble-click to open') : ''}${runStart ? tr('\n누르면 이 시작 블록 줄만 다운로드 후 실행해요', '\nClick to download and run only this start block\'s sequence') : ''}${loose ? tr('\n실행 순서에 이어지지 않아 실행되지 않아요', '\nNot linked into the run order, so it will not run') : ''}`));
    g.addEventListener('click', (e) => {
      e.stopPropagation();
      setMulti([]);
      select(b);
      opt.onSelect(b);
      if (runStart && !e.shiftKey && !e.metaKey && !e.ctrlKey) opt.onRunStart!(b);
    });
    if (info.myBlock && info.supported) g.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      opt.onOpenMyBlock(info.myBlock!);
    });
    blockEls.set(b, g);
    // 루프 조건 · 반복 횟수 블록은 루프에 붙어 있어 옮기지 않음
    if (pb.role !== 'index' && pb.role !== 'stop') draggable(g, b, [x, y], 15);
    else {
      // 반복 횟수 · 끝 조건 블록의 위쪽 띠 = 반복을 잡는 곳(EV3 Lab 처럼)
      const lp = L.loops.find((l) => l.node.index === b || l.node.stop === b);
      if (lp) draggable(g, lp.node, [lp.abs.x, lp.abs.y], 15, y, () => frameEls.get(lp.node));
    }
    if (leftZone) g.append(leftZone); // 몸통 위에 두어야 눌림
    return g;
  }

  /** 블록 안 누르는 칸 — 블록도 고르고 작은 창을 엶 */
  function hit(el: SVGGElement, b: BlockNode, what: SlotHit) {
    if (!opt.onSlot) return;
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      select(b);
      opt.onSelect(b);
      // 시작 블록은 고를 것이 없음 — 어디를 눌러도 그 줄을 실행
      if (b.tag === 'StartBlock' && opt.onRunStart) {
        if (!e.shiftKey && !e.metaKey && !e.ctrlKey) opt.onRunStart(b);
        return;
      }
      opt.onSlot!(b, what, (el.firstChild as SVGGraphicsElement).getBoundingClientRect());
    });
  }

  /** 크기 조절 손잡이 — 오른쪽 아래 모서리 */
  function grip(g: SVGGElement, n: LoopNode | SwitchNode, w: number, hh: number) {
    if (!opt.onResize) return;
    // 잡는 곳은 모서리 둘레로 넉넉히(작게 보일 때도 잡히게), 보이는 것은 작은 세모
    const gz = Math.max(14, 10 / k);
    const gr = s('g', { class: 'frame-grip' },
      s('rect', { x: w - gz, y: hh - gz, width: gz + 8, height: gz + 8, fill: 'transparent' }),
      s('path', { d: `M${w - 3} ${hh - 15} L${w - 3} ${hh - 3} L${w - 15} ${hh - 3} Z` }));
    gr.append(s('title', {}, tr('끌어서 크기 바꾸기', 'Drag to resize')));
    g.append(gr);
    gr.addEventListener('pointerdown', (e) => {
      if ((e as PointerEvent).button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      const sx = (e as PointerEvent).clientX, sy = (e as PointerEvent).clientY;
      const box = s('rect', { class: 'frame-resize', x: 0, y: 0, width: w, height: hh, rx: 8 });
      g.append(box);
      let nw = w, nh = hh;
      const mv = (ev: PointerEvent) => {
        nw = Math.max(60, w + (ev.clientX - sx) / k);
        nh = Math.max(60, hh + (ev.clientY - sy) / k);
        box.setAttribute('width', String(nw));
        box.setAttribute('height', String(nh));
      };
      const up = () => {
        window.removeEventListener('pointermove', mv);
        window.removeEventListener('pointerup', up);
        box.remove();
        const stop = (x: Event) => x.stopPropagation();
        g.addEventListener('click', stop, { capture: true, once: true });
        setTimeout(() => g.removeEventListener('click', stop, { capture: true }), 0);
        if (Math.abs(nw - w) > 2 || Math.abs(nh - hh) > 2) opt.onResize!(n, nw, nh);
      };
      window.addEventListener('pointermove', mv);
      window.addEventListener('pointerup', up);
    });
  }

  function frameClick(g: SVGGElement, n: LoopNode | SwitchNode) {
    frameEls.set(n, g);
    g.addEventListener('click', (e) => {
      if (e.target !== g.firstChild && !(e.target as Element).classList.contains('frame-grab')) return;
      e.stopPropagation();
      select(null);
      selectStruct(n);
      opt.onSelectStruct?.(n);
    });
  }

  /** 그린 입력 칸들(데이터 와이어를 놓을 곳) */
  let inSlots: { b: BlockNode; t: Term; el: SVGGElement; x: number; y: number; w: number; h: number }[] = [];

  /** 출력 칸에서 끌기 — 선이 마우스를 따라오고, 맞는 입력 칸에 놓으면 이음 */
  function dragWire(e: PointerEvent, src: BlockNode | null, st: { type: string }, from: number[], col: string, tun?: { within: { x: number; y: number; w: number; h: number }; done(b: BlockNode, t: Term): void }) {
    const sx = e.clientX, sy = e.clientY;
    let cord: SVGElement | null = null;
    const inside = (x: { x: number; y: number }) => !tun || (x.x >= tun.within.x && x.x <= tun.within.x + tun.within.w && x.y >= tun.within.y && x.y <= tun.within.y + tun.within.h);
    const fits = inSlots.filter((x) => x.b !== src && typesFit(st.type, x.t.type) && inside(x));
    let target: (typeof fits)[number] | null = null;
    const toWorld = (ev: PointerEvent) => {
      const r = wrap.getBoundingClientRect();
      return [vx + (ev.clientX - r.left) / k, vy + (ev.clientY - r.top) / k];
    };
    const mv = (ev: PointerEvent) => {
      if (!cord && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 4) return;
      let [px, py] = toWorld(ev);
      if (!cord) {
        cord = s('path', { class: 'wire wire-drag', stroke: col, 'stroke-width': /\[\]$/.test(st.type) ? 5 : 2.5 });
        svg.append(cord);
        for (const f of fits) f.el.classList.add('wire-fit');
        hintEl.textContent = fits.length ? tr('이을 입력 칸(파란 테두리)에 놓으세요', 'Drop on an input to connect (blue outline)') : tr('이 값을 받을 수 있는 입력 칸이 없어요', 'No input can accept this value');
        hintEl.style.display = '';
      }
      const pad = 8 / Math.min(1, k);
      const hitS = fits.find((f) => px >= f.x - pad && px <= f.x + f.w + pad && py >= f.y - pad && py <= f.y + f.h + pad) ?? null;
      if (hitS !== target) {
        target?.el.classList.remove('wire-hot');
        target = hitS;
        target?.el.classList.add('wire-hot');
      }
      if (target) {
        px = target.x + target.w / 2;
        py = target.y + target.h;
      }
      const my = Math.max(from[1], py) + 18;
      cord.setAttribute('d', `M${from[0]} ${from[1]} C${from[0]} ${my} ${px} ${my} ${px} ${py}`);
    };
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      hintEl.style.display = 'none';
      (cord as SVGElement | null)?.remove();
      for (const f of fits) f.el.classList.remove('wire-fit', 'wire-hot');
      if (cord && target) {
        if (tun) tun.done(target.b, target.t);
        else opt.onConnect!(src!, st as Term, target.b, target.t);
      }
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  }

  /** 실행 순서를 이을 수 있는 곳 — 들어오는 곳이 있는 블록 · 반복 · 스위치(시작 블록 · 자기 자신 빼고) */
  function seqTargets(a: Node, skip?: Node): { n: Node; x: number; y: number; w: number; h: number }[] {
    const tg: { n: Node; x: number; y: number; w: number; h: number }[] = [];
    for (const pb of L.blocks) {
      const n = pb.node;
      if (pb.role || n === a || n === skip || n.tag === 'StartBlock') continue;
      if (n.tag === 'PairedConfigurableMethodCall') {
        const sw = L.switches.find((x) => x.node.pairedId === n.id);
        if (sw && sw.node !== a && sw.node !== skip) tg.push({ n: sw.node, ...pb.abs });
        continue;
      }
      if (!n.terms.some((t) => t.id === 'SequenceIn')) continue;
      tg.push({ n, ...pb.abs });
    }
    for (const l of L.loops) if (l.node !== a && l.node !== skip) tg.push({ n: l.node, ...l.abs, h: Math.min(l.abs.h, 90) });
    for (const x of L.switches) if (x.node !== a && x.node !== skip && !tg.some((t) => t.n === x.node)) tg.push({ n: x.node, ...x.abs, h: Math.min(x.abs.h, 90) });
    return tg;
  }
  /** 끄는 끝 아래의 이을 곳(루프 · 스위치 안 블록이 그 틀보다 먼저) */
  function seqHit<T extends { x: number; y: number; w: number; h: number }>(tg: T[], px: number, py: number): T | null {
    return [...tg].reverse().find((t) => px >= t.x - 6 && px <= t.x + t.w && py >= t.y - 6 && py <= t.y + t.h + 6) ?? null;
  }
  /** 이 실행 순서 선이 나가는 앞 블록 */
  function wireFront(wireId: string, pt?: number[]): Node | undefined {
    // 와이어 Id 는 칸마다 따로라 같은 Id 가 여럿 — 선이 나가는 점 가까이 있는 것
    const near = (a: { x: number; y: number; w: number; h: number }) => !pt || (Math.abs(a.x + a.w - pt[0]) < 30 && pt[1] >= a.y - 4 && pt[1] <= a.y + a.h + 4);
    for (const pb of L.blocks) if (pb.role !== 'stop' && pb.node.terms.some((t) => t.id === 'SequenceOut' && t.wire === wireId) && near(pb.abs)) return pb.node;
    for (const l of L.loops) if (l.node.terms.some((t) => t.id === 'SequenceOut' && t.wire === wireId) && near(l.abs)) return l.node;
    for (const x of L.switches) if (x.node.terms.some((t) => t.id === 'SequenceOut' && t.wire === wireId) && near(x.abs)) return x.node;
    return undefined;
  }

  /** 오른쪽 홈에서 실행 순서 선 끌기 */
  function seqDragFrom(zone: SVGElement, a: Node, from: number[]) {
    if (!opt.onSeqConnect) return;
    zone.addEventListener('pointerdown', (e0) => {
      const e = e0 as PointerEvent;
      if (e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      const sx = e.clientX, sy = e.clientY;
      const tg = seqTargets(a);
      let cord: SVGElement | null = null;
      let hot: SVGElement | null = null;
      let target: (typeof tg)[number] | null = null;
      const toWorld = (ev: PointerEvent) => {
        const r = wrap.getBoundingClientRect();
        return [vx + (ev.clientX - r.left) / k, vy + (ev.clientY - r.top) / k];
      };
      const mv = (ev: PointerEvent) => {
        if (!cord && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 5) return;
        let [px, py] = toWorld(ev);
        if (!cord) {
          cord = s('path', { class: 'wire-seq seq-drag' });
          hot = s('rect', { class: 'seq-hot', rx: 5 });
          hot.style.display = 'none';
          svg.append(cord, hot);
          hintEl.textContent = tr('이을 블록 위에 놓으세요 — 이미 이어진 곳에서 끌면 갈라져 함께 실행돼요', 'Drop on the block to link — dragging from an existing link creates a parallel branch');
          hintEl.style.display = '';
        }
        target = seqHit(tg, px, py);
        if (target && hot) {
          hot.style.display = '';
          hot.setAttribute('x', String(target.x - 3));
          hot.setAttribute('y', String(target.y - 3));
          hot.setAttribute('width', String(target.w + 6));
          hot.setAttribute('height', String(target.h + 6));
          px = target.x;
          py = target.y + 42;
        } else if (hot) hot.style.display = 'none';
        const mx = (from[0] + px) / 2;
        cord.setAttribute('d', `M${from[0]} ${from[1]} C${Math.max(mx, from[0] + 20)} ${from[1]} ${Math.min(mx, px - 20)} ${py} ${px} ${py}`);
      };
      const up = () => {
        window.removeEventListener('pointermove', mv);
        window.removeEventListener('pointerup', up);
        hintEl.style.display = 'none';
        const done = !!cord && target;
        cord?.remove();
        hot?.remove();
        if (done) opt.onSeqConnect!(a, target!.n);
      };
      window.addEventListener('pointermove', mv);
      window.addEventListener('pointerup', up);
    });
  }

  /** 터널 뽑기 — 아래로 끄는 동안 터널이 따라오고, 충분히 내려 놓으면 터널째 끊음 */
  function pullTunnel(e: PointerEvent, g: SVGGElement, cx: number, cy: number, col: string, done: () => void) {
    const sy = e.clientY, sx = e.clientX;
    const cord = s('path', { class: 'wire wire-drag', stroke: col, 'stroke-width': 2.5, 'stroke-dasharray': '5 4' });
    svg.append(cord);
    hintEl.style.display = '';
    let far = false;
    const mv = (ev: PointerEvent) => {
      const dy = Math.max(0, (ev.clientY - sy) / k), dx = (ev.clientX - sx) / k;
      far = dy > 28;
      hintEl.textContent = far ? tr('놓으면 이 터널의 와이어가 모두 끊어져요', 'Drop to cut all wires of this tunnel') : tr('더 아래로 끌어 놓으면 터널째 끊어져요', 'Drag further down to cut the whole tunnel');
      g.setAttribute('transform', `translate(${dx} ${dy})`);
      g.style.opacity = far ? '0.45' : '1';
      cord.setAttribute('d', `M${cx} ${cy} L${cx + dx} ${cy + dy}`);
    };
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      hintEl.style.display = 'none';
      cord.remove();
      g.removeAttribute('transform');
      g.style.opacity = '';
      if (far) done();
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  }

  /** 데이터 와이어 플러그 뽑기 — 이어진 입력 칸을 잡아 아래로 끌면 선이 따라오고, 충분히 내려 놓으면 끊음 */
  function pullPlug(el: SVGGElement, b: BlockNode, t: Term, px: number, py: number, col: string) {
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const sx = e.clientX, sy = e.clientY;
      let cord: SVGElement | null = null;
      let far = false;
      const mv = (ev: PointerEvent) => {
        const dy = (ev.clientY - sy) / k;
        if (!cord && (dy < 6 || Math.abs(ev.clientX - sx) > Math.abs(ev.clientY - sy))) return;
        if (!cord) {
          cord = s('path', { class: 'wire wire-drag', stroke: col, 'stroke-width': /\[\]$/.test(t.type) ? 5 : 2.5, 'stroke-dasharray': '5 4' });
          svg.append(cord);
          hintEl.style.display = '';
        }
        far = dy > 28;
        hintEl.textContent = far ? tr('놓으면 와이어가 끊어져요', 'Drop to cut the wire') : tr('더 아래로 끌어 놓으면 끊어져요', 'Drag further down to cut');
        cord.style.opacity = far ? '0.4' : '1';
        cord.setAttribute('d', `M${px} ${py - 4} L${px + (ev.clientX - sx) / k} ${py + Math.max(0, dy)}`);
      };
      const up = () => {
        window.removeEventListener('pointermove', mv);
        window.removeEventListener('pointerup', up);
        hintEl.style.display = 'none';
        if (!cord) return;
        (cord as SVGElement).remove();
        // 끌었으면 뒤따르는 click(블록 고르기)은 막음
        const stop = (ce: Event) => {
          ce.stopPropagation();
          ce.preventDefault();
        };
        el.addEventListener('click', stop, { capture: true, once: true });
        setTimeout(() => el.removeEventListener('click', stop, true), 0);
        if (far) opt.onUnwire!(b, t);
      };
      window.addEventListener('pointermove', mv);
      window.addEventListener('pointerup', up);
    });
  }

  /** 플러그 뽑기 — 뒤 블록 쪽 점을 잡아 끄는 동안 선 끝이 따라오고, 놓으면 끊음 */
  function unplug(e: PointerEvent, wireId: string, from: number[], at: number[], rear?: Node) {
    const sx = e.clientX, sy = e.clientY;
    let cord: SVGElement | null = null;
    let plugEl: SVGElement | null = null;
    // 다른 블록 위에 놓으면 끊지 않고 갈라짐(병렬)
    const front = opt.onSeqConnect ? wireFront(wireId, from) : undefined;
    const tg = front ? seqTargets(front, rear) : [];
    let target: (typeof tg)[number] | null = null;
    let hot: SVGElement | null = null;
    const orig = [...svg.querySelectorAll('.wire-seq')].filter((el) => el.getAttribute('data-w') === wireId) as SVGElement[];
    const toWorld = (ev: PointerEvent) => {
      const r = wrap.getBoundingClientRect();
      return [vx + (ev.clientX - r.left) / k, vy + (ev.clientY - r.top) / k];
    };
    const mv = (ev: PointerEvent) => {
      if (!cord && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 5) return;
      const [x, y] = toWorld(ev);
      if (!cord) {
        cord = s('path', { class: 'wire-seq unplugging' });
        plugEl = s('circle', { class: 'seq-joint unplug-end', r: 6.5 });
        svg.append(cord, plugEl);
        for (const el of orig) el.style.opacity = '0.15';
        hintEl.style.display = '';
        if (tg.length) {
          hot = s('rect', { class: 'seq-hot', rx: 5 });
          svg.append(hot);
        }
      }
      target = seqHit(tg, x, y);
      if (hot) {
        hot.style.display = target ? '' : 'none';
        if (target) for (const [kk, v] of [['x', target.x - 3], ['y', target.y - 3], ['width', target.w + 6], ['height', target.h + 6]] as const) hot.setAttribute(kk, String(v));
      }
      for (const el of orig) el.style.opacity = target ? '' : '0.15';
      hintEl.textContent = target ? tr('놓으면 이 블록으로 갈라져 함께 실행돼요(원래 연결은 그대로)', 'Drop to branch to this block and run in parallel (the original link stays)') : tr('놓으면 연결이 끊어져요 · 다른 블록 위에 놓으면 갈라져 함께 실행돼요', 'Drop to cut the link · drop on another block to branch and run in parallel');
      const mx = (from[0] + x) / 2;
      cord.setAttribute('d', `M${from[0]} ${from[1]} C${mx} ${from[1]} ${mx} ${y} ${x} ${y}`);
      plugEl!.setAttribute('cx', String(x));
      plugEl!.setAttribute('cy', String(y));
    };
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      hintEl.style.display = 'none';
      const pulled = !!cord;
      cord?.remove();
      plugEl?.remove();
      for (const el of orig) el.style.opacity = '';
      hot?.remove();
      void at;
      if (pulled && target && front) opt.onSeqConnect!(front, target.n);
      else if (pulled) opt.onCutWire!(wireId, rear);
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  }

  /** 이 실행 순서 선이 들어가는 뒤 블록(스위치면 스위치) — 선 끝 가까이 있는 것 */
  function rearOf(wireId: string, pt: number[]): Node | undefined {
    const near = (a: { x: number; y: number; h: number }) => Math.abs(a.x - pt[0]) < 30 && pt[1] >= a.y - 4 && pt[1] <= a.y + a.h + 4;
    for (const pb of L.blocks) {
      if (pb.role || !pb.node.terms.some((t) => t.id === 'SequenceIn' && t.wire === wireId) || !near(pb.abs)) continue;
      if (pb.node.tag === 'PairedConfigurableMethodCall') return L.switches.find((x) => x.node.pairedId === pb.node.id)?.node ?? pb.node;
      return pb.node;
    }
    for (const l of L.loops) if (l.node.terms.some((t) => t.id === 'SequenceIn' && t.wire === wireId) && near(l.abs)) return l.node;
    return undefined;
  }

  /** 반복 · 스위치 오른쪽 끝 반원 홈 — 두 번 누르면 이어진 다음 블록을 딱 붙임 */
  function structTab(g: SVGGElement, n: LoopNode | SwitchNode, w: number) {
    const t = n.terms.find((x) => x.id === 'SequenceOut');
    if (!t) return;
    const cy = t.rect.y + t.rect.h / 2;
    g.append(s('path', { class: 'seq-tab' + (t.wire ? ' on' : ''), d: `M${w} ${cy - 8} A8 8 0 0 1 ${w} ${cy + 8} Z` }));
    if (!opt.onSnapNext && !opt.onSeqConnect) return;
    const zone = s('rect', { class: 'seq-zone', x: w - 12, y: cy - 16, width: 24, height: 32, fill: 'transparent' });
    zone.append(s('title', {}, tr('끌어서 다른 블록에 놓으면 실행 순서가 이어져요(이미 이어져 있으면 갈라져 함께 실행) · 두 번 누르면 다음 블록을 붙여요', 'Drag onto another block to link the run order (if already linked, it branches and runs in parallel) · Double-click to add the next block')));
    zone.addEventListener('click', (e) => e.stopPropagation());
    zone.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      opt.onSnapNext?.(n);
    });
    const ab = L.loops.find((l) => l.node === n)?.abs ?? L.switches.find((x) => x.node === n)?.abs;
    if (ab) seqDragFrom(zone, n, [ab.x + w, ab.y + cy]);
    g.append(zone);
  }

  /** 반복 · 스위치 양옆 주황 괄호(EV3 Lab 모양) */
  function brackets(w: number, hh: number): SVGElement[] {
    const t = 7, r = 8;
    return [
      s('path', { class: 'bracket', d: `M${r + 4} 0H${r}a${r} ${r} 0 0 0-${r} ${r}V${hh - r}a${r} ${r} 0 0 0 ${r} ${r}H${r + 4}V${hh - t}H${t + 2}V${t}H${r + 4}Z` }),
      s('path', { class: 'bracket', d: `M${w - r - 4} 0H${w - r}a${r} ${r} 0 0 1 ${r} ${r}V${hh - r}a${r} ${r} 0 0 1-${r} ${r}H${w - r - 4}V${hh - t}H${w - t - 2}V${t}H${w - r - 4}Z` }),
    ];
  }

  function drawSwitch(ps: PlacedSwitch, layer: SVGGElement) {
    const { x, y, w, h: hh } = ps.abs;
    const sw = ps.node;
    const fg = s('g', { class: 'frame' + (reach.has(sw.id) ? '' : ' blk-loose'), transform: `translate(${x} ${y})` }, s('rect', { class: 'sw', x: 0, y: 0, width: w, height: hh, rx: 8 }), ...brackets(w, hh));
    structTab(fg, sw, w);
    fg.append(s('rect', { class: 'frame-grab', x: 10, y: -8, width: Math.max(0, w - 20), height: 20 }));
    frameClick(fg, sw);
    draggable(fg, sw, [x, y], 12);
    grip(fg, sw, w, hh);
    layer.append(fg);
    const kind = switchKind(p, sw);
    /** 기본 칸 동그라미(EV3 Lab 처럼 점 찍힌 칸이 기본) */
    const radio = (cx: number, cy: number, caseId: string) => {
      const on = caseId === sw.defaultCase;
      const g = s('g', { class: 'sw-radio' + (on ? ' on' : '') },
        s('circle', { cx, cy, r: 5.5 }),
        ...(on ? [s('circle', { class: 'dot', cx, cy, r: 2.6 })] : []),
        s('title', {}, on ? tr('기본 칸 — 어느 칸에도 맞지 않으면 여기로 가요', 'Default case — used when no other case matches') : tr('눌러서 기본 칸으로', 'Click to make this the default case')),
      );
      g.addEventListener('pointerdown', (e) => e.stopPropagation());
      g.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!on) opt.onDefaultCase?.(sw, caseId);
      });
      return g;
    };
    for (const c of ps.cases) {
      layer.append(s('rect', { class: 'sw-case', x: c.abs.x, y: c.abs.y, width: c.abs.w, height: c.abs.h, rx: 4 }));
      if (sw.flat) {
        // 비교(참/거짓) = if 처럼 두 칸, 기본 칸 없음 · 측정 = switch-case 처럼 여러 칸 + 기본 칸
        if (kind !== 'bool') layer.append(radio(c.abs.x + 9, c.abs.y + 9, c.c.id));
        layer.append(s('text', { class: 'sw-pat', x: c.abs.x + (kind !== 'bool' ? 18 : 8), y: c.abs.y + 13 }, casePatternLabel(kind, c.c.pattern)));
      }
    }
    if (!sw.flat && sw.cases.length) {
      // 탭: 누르면 그 칸을 보여 줌
      let tx = x + 8;
      for (const c of sw.cases) {
        const label = casePatternLabel(kind, c.pattern);
        const dflt = kind !== 'bool';
        const tw = Math.max(dflt ? 44 : 34, label.length * 8 + (dflt ? 26 : 14));
        const on = c.id === ps.shown;
        const tab = s('g', { class: 'sw-tab' + (on ? ' on' : ''), transform: `translate(${tx} ${y - 16})` },
          s('rect', { width: tw, height: 18, rx: 5 }),
          s('text', { x: dflt ? tw / 2 + 6 : tw / 2, y: 13 }, label),
          s('title', {}, tr('이 칸 보기', 'Show this case')),
        );
        if (dflt) tab.append(radio(9, 9, c.id));
        tab.addEventListener('click', (e) => {
          e.stopPropagation();
          shownCase!.set(sw.id, c.id);
          render();
        });
        layer.append(tab);
        tx += tw + 4;
      }
    }
  }

  function render() {
    L = layoutProgram(p, { shownCase });
    reach = reachable(p);
    unpickWire();
    multi.clear();
    blockEls.clear();
    frameEls.clear();
    svg.textContent = '';
    // 블록 몸통 — 위가 밝은 회색 그러데이션
    svg.append(s('defs', {}, s('linearGradient', { id: 'blkbg', x1: 0, y1: 0, x2: 0, y2: 1 }, s('stop', { offset: 0, 'stop-color': '#f7f7f7' }), s('stop', { offset: 1, 'stop-color': '#d9d9d9' }))));
    const frames = s('g', { class: 'frames' });
    const wiresG = s('g', { class: 'wires' });
    const nodes = s('g');
    // 바깥 구조부터(깊이 순) — 안쪽이 위에 그려지게
    const structs = [
      ...L.loops.map((l) => ({ d: l.depth, f: () => {
        const { x, y, w, h: hh } = l.abs;
        const g = s('g', { class: 'frame' + (reach.has(l.node.id) ? '' : ' blk-loose'), transform: `translate(${x} ${y})` }, s('rect', { class: 'loop', x: 0, y: 0, width: w, height: hh, rx: 10 }), ...brackets(w, hh));
        structTab(g, l.node, w);
        g.append(s('rect', { class: 'frame-grab', x: 10, y: -8, width: Math.max(0, w - 20), height: 20 }));
        if (l.node.interrupt) {
          const lbl = tr(`반복 ${l.node.interrupt}`, `Loop ${l.node.interrupt}`);
          const t = s('text', { class: 'loop-name' + (opt.onRenameLoop ? ' loop-name-edit' : ''), x: 10, y: -4 }, lbl);
          if (opt.onRenameLoop) {
            t.append(s('title', {}, tr('눌러서 루프 이름 바꾸기', 'Click to rename the loop')));
            // 끌기(테두리 옮기기)로 넘어가지 않게
            t.addEventListener('pointerdown', (e) => e.stopPropagation());
            t.addEventListener('click', (e) => {
              e.stopPropagation();
              select(null);
              selectStruct(l.node);
              opt.onRenameLoop!(l.node);
            });
          }
          g.append(t);
        }
        frameClick(g, l.node);
        draggable(g, l.node, [x, y], 12);
        grip(g, l.node, w, hh);
        frames.append(g);
      } })),
      ...L.switches.map((sw) => ({ d: sw.depth, f: () => drawSwitch(sw, frames) })),
    ].sort((a, b) => a.d - b.d);
    for (const st of structs) st.f();
    for (const c of L.comments) {
      const { x, y, w, h: hh } = c.abs;
      const g = s('g', { class: 'note', transform: `translate(${x} ${y})` }, s('rect', { width: Math.max(w, 30), height: Math.max(hh, 18), rx: 3 }));
      c.node.text.split('\n').slice(0, Math.max(1, Math.floor(hh / 13))).forEach((line, i) => g.append(s('text', { x: 5, y: 13 + i * 13 }, clip(line, w / 7))));
      nodes.append(g);
    }
    for (const o of L.others) nodes.append(s('rect', { class: 'other', x: o.abs.x, y: o.abs.y, width: o.abs.w, height: o.abs.h }));
    // 이어진 실행 순서 — 양 끝에 진한 둥근 이음쇠(붙어 있으면 하나로 겹쳐 보임)
    const joints = s('g', { class: 'joints' });
    for (const w of L.wires) {
      const d = w.lines.map((l) => 'M' + l.map((p) => `${p[0]} ${p[1]}`).join(' L')).join(' ');
      if (!d) continue;
      if (w.seq && !w.unresolved) {
        // 갈라진 실행 순서는 가지(line)마다 뒤 블록이 따로 — 가지마다 끝 점 · 플러그
        const first = w.lines[0]?.[0];
        if (first) joints.append(s('circle', { class: 'seq-joint', cx: first[0], cy: first[1], r: 6.5 }));
        for (const ln of w.lines) {
          const last = ln[ln.length - 1];
          if (!last) continue;
          joints.append(s('circle', { class: 'seq-joint', cx: last[0], cy: last[1], r: 6.5 }));
          // 뒤 블록 쪽 점 — 플러그처럼 잡아 끌었다 놓으면 연결이 끊어짐,
          // 연결선이 보이면(떨어져 있으면) 두 번 누르면 앞 블록들이 와서 붙음
          const len = ln.slice(1).reduce((m, q, i) => m + Math.hypot(q[0] - ln[i][0], q[1] - ln[i][1]), 0);
          const rear = rearOf(w.id, last);
          if (!(rear && first && (opt.onCutWire || opt.onSnapPrev))) continue;
          const lfirst = ln[0];
          const hit = s('circle', { class: 'seq-joint-hit', cx: last[0], cy: last[1], r: 11 });
          hit.append(s('title', {}, (len > 4 ? tr('두 번 누르면 앞 블록들이 와서 붙어요', 'Double-click to pull the following blocks closer') : tr('두 번 누르면 두 블록 사이가 벌어져요', 'Double-click to add space between the two blocks')) + tr(' · 빈 곳에 끌어 놓으면 연결이 끊어지고, 다른 블록 위에 놓으면 갈라져 함께 실행돼요', ' · Drag to empty space to cut the link, or onto another block to branch and run in parallel')));
          hit.addEventListener('click', (e) => e.stopPropagation());
          hit.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            if (len > 4) opt.onSnapPrev?.(rear);
            else {
              const f = wireFront(w.id, first);
              if (f) opt.onSnapNext?.(f);
            }
          });
          hit.addEventListener('pointerdown', (e) => {
            e.stopPropagation();
            if (e.button !== 0 || !opt.onCutWire) return;
            unplug(e, w.id, lfirst, last, rear);
          });
          joints.append(hit);
        }
      }
      if (w.seq) {
        // 갈라진 선은 가지마다 따로 그려 누른 가지만 끊음
        const parts = w.lines.length > 1 && !w.unresolved ? w.lines.map((ln) => ({ d: 'M' + ln.map((p) => `${p[0]} ${p[1]}`).join(' L'), rear: rearOf(w.id, ln[ln.length - 1]) })) : [{ d, rear: undefined as Node | undefined }];
        for (const part of parts) {
          const vis = s('path', { class: 'wire-seq', d: part.d, 'data-w': w.id });
          wiresG.append(vis);
          if (opt.onCutWire) {
            const hp = s('path', { class: 'wire-hit', d: part.d });
            hp.append(s('title', {}, tr('누르면 이 선을 끊을 수 있어요', 'Click to cut this link')));
            hp.addEventListener('pointerdown', (e) => e.stopPropagation());
            hp.addEventListener('click', (e) => {
              e.stopPropagation();
              pickWire(w.id, vis, e as MouseEvent, part.rear);
            });
            wiresG.append(hp);
          }
        }
      }
      else {
        const arr = /\[\]$/.test(w.type);
        const color = WIRE_COLOR[w.type.replace('[]', '')] ?? '#6b7280';
        wiresG.append(s('path', { class: 'wire', d, stroke: color, 'stroke-width': arr ? 5 : 2.5 }));
        if (arr) wiresG.append(s('path', { class: 'wire', d, stroke: '#fff', 'stroke-width': 1.5 }));
      }
    }
    inSlots = [];
    for (const b of L.blocks) nodes.append(drawBlock(b));
    // 터널 — 루프 · 스위치 테두리 아래 작은 네모(EV3 Lab 처럼), 끌면 안쪽 블록 입력에 다시 이음
    const tunG = s('g', { class: 'tunnels' });
    for (const t of L.tunnels) {
      const cx = t.abs.x + t.abs.w / 2, cy = t.abs.y + t.abs.h / 2;
      const col = WIRE_COLOR[t.type.replace('[]', '')] ?? '#6b7280';
      const g = s('g', { class: 'tunnel' + (opt.onTunnelConnect ? ' tunnel-drag' : '') });
      g.append(s('rect', { x: cx - 7, y: cy - 7, width: 14, height: 14, rx: 2, fill: '#fff', stroke: '#555', 'stroke-width': 1.5 }));
      g.append(s('rect', { x: cx - 3.5, y: cy - 3.5, width: 7, height: 7, fill: col }));
      g.append(s('title', {}, opt.onTunnelConnect ? tr('터널 — 안쪽 블록 입력으로 끌면 같은 값이 이어지고, 아래로 끌어 놓으면 터널의 와이어가 모두 끊어져요', 'Tunnel — drag to an inner block input to pass the same value, or drag down to cut all of its wires') : tr('터널', 'Tunnel')));
      if (opt.onTunnelConnect && t.type) {
        g.addEventListener('pointerdown', (e0) => {
          const e = e0 as PointerEvent;
          if (e.button !== 0) return;
          e.stopPropagation();
          e.preventDefault();
          // 처음 움직이는 방향으로 정함 — 아래로 = 끊기, 그 밖 = 안쪽 입력에 잇기
          const sx = e.clientX, sy = e.clientY;
          const decide = (ev: PointerEvent) => {
            const dx = ev.clientX - sx, dy = ev.clientY - sy;
            if (Math.abs(dx) + Math.abs(dy) < 5) return;
            window.removeEventListener('pointermove', decide);
            window.removeEventListener('pointerup', quit);
            if (dy > Math.abs(dx) && opt.onCutTunnel) pullTunnel(e, g, cx, cy, col, () => opt.onCutTunnel!(t.owner, t.node.id));
            else
              dragWire(e, null, { type: t.type }, [cx, cy], col, {
                within: frameRect(t.owner),
                done: (b, tm) => opt.onTunnelConnect!(t.owner, t.node.id, b, tm),
              });
            ev.target?.dispatchEvent(new PointerEvent('pointermove', ev));
          };
          const quit = () => {
            window.removeEventListener('pointermove', decide);
            window.removeEventListener('pointerup', quit);
          };
          window.addEventListener('pointermove', decide);
          window.addEventListener('pointerup', quit);
        });
      }
      tunG.append(g);
    }
    svg.append(frames, wiresG, nodes, tunG, joints);
    if (selected) select(selected);
    for (const b of marked) blockEls.get(b)?.classList.add('blk-err');
    if (selStruct) frameEls.get(selStruct)?.classList.add('sel');
  }

  /** 루프 · 스위치 그림 자리 */
  function frameRect(n: LoopNode | SwitchNode) {
    const r = (n.kind === 'loop' ? L.loops.find((x) => x.node === n) : L.switches.find((x) => x.node === n))?.abs;
    return r ?? { x: 0, y: 0, w: 0, h: 0 };
  }

  let marked: ReadonlySet<BlockNode> = new Set();
  const frameEls = new Map<LoopNode | SwitchNode, SVGGElement>();
  let selStruct: LoopNode | SwitchNode | null = null;
  function selectStruct(n: LoopNode | SwitchNode | null) {
    if (selStruct) frameEls.get(selStruct)?.classList.remove('sel');
    selStruct = n;
    if (n) frameEls.get(n)?.classList.add('sel');
  }
  function mark(bs: ReadonlySet<BlockNode>) {
    for (const b of marked) blockEls.get(b)?.classList.remove('blk-err');
    marked = bs;
    for (const b of marked) blockEls.get(b)?.classList.add('blk-err');
  }
  function reveal(b: BlockNode) {
    const pb = L.blocks.find((x) => x.node === b);
    if (!pb) return;
    const w = wrap.clientWidth || 800;
    const hgt = wrap.clientHeight || 500;
    k = Math.max(k, 0.8);
    vx = pb.abs.x + pb.abs.w / 2 - w / k / 2;
    vy = pb.abs.y + pb.abs.h / 2 - hgt / k / 2;
    apply();
    select(b);
  }

  /** 밖에서 부르는 자리(팔레트) — 앞이 빈 블록 앞에 붙이기는 없음 */
  function whereAt(cx: number, cy: number, skip?: Node): Where | null {
    const w = dropAt(cx, cy, skip);
    return !w || 'before' in w ? null : w;
  }

  /** 팔레트에서 끄는 새 블록 — 마우스 자리에 놓일 블록의 앞 · 뒤 끝이 가까우면 그 자리(그림자도 그림), 아니면 칸 안 빈 곳 */
  function snapNew(cx: number, cy: number, shape: { w: number; h: number; seq: number } | null): Spot | null {
    const r = wrap.getBoundingClientRect();
    const gx = vx + (cx - r.left) / k;
    const gy = vy + (cy - r.top) / k;
    if (shape) {
      // 마우스는 새 블록 왼쪽, 실행 순서 줄 조금 위를 잡은 것으로 봄 — 반복 · 스위치처럼 키가 큰 것도
      // 블록과 같게 마우스 바로 아래에 연결점이 옴
      const top = gy + 22 - shape.seq;
      const g: Grp = { x: gx - 20, y: top, w: shape.w, h: shape.h, inY: gy + 22, outY: gy + 22, parts: [] };
      const sn = snapAt(null, g, 0, 0);
      if (sn) {
        showGhost({ x: sn.ghost.x, y: sn.ghost.y, w: shape.w, h: shape.h });
        return 'before' in sn.w ? { before: sn.w.before } : stripFront(sn.w);
      }
    }
    showGhost(null);
    const w = dropAt(cx, cy);
    return w && !('before' in w) ? stripFront(w) : null;
  }
  const stripFront = (w: DropAt): Where => {
    const { front: _f, ...rest } = w as Where & { front?: Node };
    void _f;
    return rest as Where;
  };

  function dropAt(cx: number, cy: number, skip?: Node): DropAt | null {
    const r = wrap.getBoundingClientRect();
    const gx = vx + (cx - r.left) / k;
    const gy = vy + (cy - r.top) / k;
    // 끌고 있는 것(과 그 안)은 빼고
    const skipAbs = skip ? (L.blocks.find((b) => b.node === skip)?.abs ?? L.loops.find((l) => l.node === skip)?.abs ?? L.switches.find((x) => x.node === skip)?.abs) : undefined;
    const within = (a: { x: number; y: number; w: number; h: number }) => !!skipAbs && a.x >= skipAbs.x - 1 && a.y >= skipAbs.y - 1 && a.x + a.w <= skipAbs.x + skipAbs.w + 1 && a.y + a.h <= skipAbs.y + skipAbs.h + 1;
    const inside = (a: { x: number; y: number; w: number; h: number }) => !within(a) && gx >= a.x && gx <= a.x + a.w && gy >= a.y && gy <= a.y + a.h;
    // 반복 왼쪽 괄호(횟수 블록 왼쪽 끝 포함) = 반복 앞에 붙임 — 깊은 반복 먼저
    const lf = L.loops.filter((l) => l.node !== skip && inside(l.abs) && gx <= l.abs.x + 12).sort((a, b) => b.depth - a.depth)[0];
    if (lf) {
      const f = frontOf(lf.node, skip);
      if (f) return f;
    }
    // 블록 위 — 깊은 것 먼저
    const bs = L.blocks.filter((b) => b.node !== skip && inside(b.abs)).sort((a, b) => b.depth - a.depth);
    if (bs.length) {
      const pb = bs[0];
      if (pb.role === 'index') {
        const lp = L.loops.find((l) => l.node.index === pb.node);
        return lp ? { loopStart: lp.node } : null;
      }
      // 반복 오른쪽 끝(끝 조건 블록) = 반복이 끝나는 곳 → 반복 뒤에 붙임
      if (pb.role === 'stop') {
        const lp = L.loops.find((l) => l.node.stop === pb.node);
        return lp && lp.node !== skip ? { after: lp.node } : null;
      }
      // 왼쪽 끝 = 이 블록 앞에 붙임
      if (gx < pb.abs.x + Math.min(30, pb.abs.w * 0.35)) {
        const f = frontOf(pb.node, skip);
        if (f) return f;
      }
      return { after: pb.node };
    }
    // 반복 · 스위치 오른쪽 괄호 = 끝나는 곳 → 그 뒤에 붙임
    const cs: { d: number; w: DropAt }[] = [];
    const rightEdge = (a: { x: number; w: number }) => gx >= a.x + a.w - 16;
    for (const l of L.loops) if (l.node !== skip && inside(l.abs) && rightEdge(l.abs)) cs.push({ d: l.depth + 0.9, w: { after: l.node } });

    for (const sw of L.switches) if (sw.node !== skip && inside(sw.abs) && rightEdge(sw.abs)) cs.push({ d: sw.depth + 0.9, w: { after: sw.node } });
    // 스위치 칸 · 루프 안 빈 곳 — 깊은 구조 먼저
    for (const sw of L.switches) for (const c of sw.cases) if (inside(c.abs)) cs.push({ d: sw.depth + 0.5, w: { caseStart: sw.node, caseId: c.c.id } });
    for (const l of L.loops) if (inside(l.abs)) cs.push({ d: l.depth, w: { loopStart: l.node } });
    cs.sort((a, b) => b.d - a.d);
    return cs[0]?.w ?? null;
  }

  // ── 자석처럼 붙이기: 끄는 블록의 앞 · 뒤 끝이 다른 블록의 뒤 · 앞 끝 가까이 오면 그 자리에 회색 그림자 ──
  let ghostEl: SVGRectElement | null = null;
  function showGhost(r: { x: number; y: number; w: number; h: number } | null) {
    if (!r) {
      ghostEl?.remove();
      ghostEl = null;
      return;
    }
    if (!ghostEl) ghostEl = s('rect', { class: 'drop-ghost', rx: 5 }) as SVGRectElement;
    if (ghostEl.parentNode !== svg) svg.append(ghostEl);
    ghostEl.setAttribute('x', String(r.x));
    ghostEl.setAttribute('y', String(r.y));
    ghostEl.setAttribute('width', String(r.w));
    ghostEl.setAttribute('height', String(r.h));
  }
  /** 노드 위에서 실행 순서 들어오는 · 나가는 곳의 높이 */
  function seqY(n: Node, id: 'SequenceIn' | 'SequenceOut'): number | null {
    if (n.kind !== 'block' && n.kind !== 'loop' && n.kind !== 'switch') return null;
    const t = n.terms.find((x) => x.id === id);
    if (!t) return null;
    return n.kind === 'block' ? 42 : t.rect.y + t.rect.h / 2;
  }
  const absOf = (n: Node) => L.blocks.find((b) => b.node === n)?.abs ?? L.loops.find((l) => l.node === n)?.abs ?? L.switches.find((x) => x.node === n)?.abs;
  type Grp = { x: number; y: number; w: number; h: number; inY: number; outY: number; parts: { x: number; y: number; w: number; h: number }[] };
  /** 끄는 것 한 덩어리(스위치는 왼쪽 조건 블록까지) — 그림 좌표 */
  function dragGroup(n: Node): Grp | null {
    const a = absOf(n);
    if (!a) return null;
    let head: Node = n;
    let ha = a;
    if (n.kind === 'switch' && n.pairedId) {
      const pb = L.blocks.find((b) => b.node.id === n.pairedId);
      if (pb) {
        head = pb.node;
        ha = pb.abs;
      }
    }
    const x = Math.min(a.x, ha.x), y = Math.min(a.y, ha.y);
    const r = Math.max(a.x + a.w, ha.x + ha.w), b = Math.max(a.y + a.h, ha.y + ha.h);
    const iy = seqY(head, 'SequenceIn'), oy = seqY(n, 'SequenceOut');
    return { x, y, w: r - x, h: b - y, inY: ha.y + (iy ?? 42), outY: a.y + (oy ?? 42), parts: [a, ha] };
  }
  /** 끄는 것이 (dx, dy) 만큼 왔을 때 가장 가까운 붙일 자리와 그림자 자리 */
  function snapAt(n: Node | null, g: Grp, dx: number, dy: number): { w: DropAt; ghost: { x: number; y: number } } | null {
    // 들어오는 곳이 없는 것(시작 블록)은 앞이 빈 블록 앞에만
    const noIn = !!n && n.kind === 'block' && n.tag === 'StartBlock';
    const inside = (a: { x: number; y: number; w: number; h: number }) => g.parts.some((q) => a.x >= q.x - 1 && a.y >= q.y - 1 && a.x + a.w <= q.x + q.w + 1 && a.y + a.h <= q.y + q.h + 1);
    const R = Math.max(40, 20 / k);
    const inX = g.x + dx, inY = g.inY + dy; // 끄는 것의 들어오는 곳
    const outX = g.x + g.w + dx, outY = g.outY + dy; // 나가는 곳
    const toIn = g.inY - g.y, toOut = g.outY - g.y;
    let best: { d: number; w: DropAt; ghost: { x: number; y: number } } | null = null;
    const offer = (d: number, w: DropAt | null, gx: number, gy: number) => {
      if (w && d < R && (!best || d < best.d)) best = { d, w, ghost: { x: gx, y: gy } };
    };
    const pairedOf = (b: BlockNode) => (b.tag === 'PairedConfigurableMethodCall' ? L.switches.find((x) => x.node.pairedId === b.id)?.node : undefined);
    // 뒤에 붙이기 — 다른 것의 나가는 곳 ↔ 끄는 것의 들어오는 곳
    const after = (m: Node, a: { x: number; y: number; w: number; h: number }, w: DropAt) => {
      if (noIn) return;
      const oy = seqY(m, 'SequenceOut');
      if (oy === null) return;
      const px = a.x + a.w, py = a.y + oy;
      offer(Math.hypot(inX - px, inY - py), w, px, py - toIn);
    };
    // 앞에 붙이기 — 끄는 것의 나가는 곳 ↔ 다른 것의 들어오는 곳
    const before = (m: Node, a: { x: number; y: number; w: number; h: number }) => {
      const iy = seqY(m, 'SequenceIn');
      if (iy === null) return;
      const px = a.x, py = a.y + iy;
      const w = frontOf(m, n ?? undefined);
      if (!w || (noIn && !('before' in w))) return;
      const d = Math.hypot(outX - px, outY - py);
      if ('before' in w) offer(d, w, px - g.w, py - toOut);
      else {
        // 앞 블록이 있으면 그 사이에 끼움 — 그 블록 자리에
        offer(d, w, px, py - toIn);
      }
    };
    for (const pb of L.blocks) {
      const b = pb.node;
      if (b === n || inside(pb.abs) || (n?.kind === 'switch' && b.id === n.pairedId)) continue;
      if (pb.role === 'stop') continue;
      if (pb.role === 'index') {
        const lp = L.loops.find((l) => l.node.index === b)?.node;
        if (lp && lp !== n) after(b, pb.abs, { loopStart: lp });
        continue;
      }
      const sw = pairedOf(b);
      if (sw) {
        if (sw !== n) before(b, pb.abs);
        continue;
      }
      after(b, pb.abs, { after: b });
      before(b, pb.abs);
    }
    for (const l of L.loops) {
      if (l.node === n || inside(l.abs)) continue;
      after(l.node, l.abs, { after: l.node });
      before(l.node, l.abs);
    }
    for (const x of L.switches) {
      if (x.node === n || inside(x.abs)) continue;
      after(x.node, x.abs, { after: x.node });
    }
    const got = best as { d: number; w: DropAt; ghost: { x: number; y: number } } | null;
    return got ? { w: got.w, ghost: got.ghost } : null;
  }

  /** n 앞에 놓을 자리 — 앞 블록이 있으면 그 뒤, 없으면 n 바로 앞에 붙임 */
  function frontOf(n: Node, skip?: Node): DropAt | null {
    const pw = prevOf(p, n);
    if (pw) {
      if ('after' in pw && pw.after === skip) return null; // 이미 그 앞
      return { ...pw, front: n };
    }
    return skip !== n ? { before: n } : null;
  }

  function select(b: BlockNode | null) {
    if (selected) blockEls.get(selected)?.classList.remove('sel');
    selected = b;
    if (b) blockEls.get(b)?.classList.add('sel');
  }

  // 끌어서 옮기기 · 휠
  let drag: { x: number; y: number; vx: number; vy: number; moved: boolean } | null = null;
  // 빈 곳 끌기 = 여러 개 고르는 네모
  let band: { x: number; y: number; moved: boolean } | null = null;
  const bandEl = document.createElement('div');
  bandEl.className = 'sel-band';
  bandEl.style.display = 'none';
  wrap.append(bandEl);
  wrap.addEventListener('contextmenu', (e) => {
    if (e.ctrlKey) e.preventDefault(); // 맥의 Ctrl + 누르기는 화면 움직이기
  });
  wrap.addEventListener('pointerdown', (e) => {
    // Ctrl(또는 ⌘) + 끌기 · 가운데 단추 = 화면 움직이기
    if ((e.button === 0 && (e.ctrlKey || e.metaKey)) || e.button === 1) {
      e.preventDefault();
      drag = { x: e.clientX, y: e.clientY, vx, vy, moved: false };
      return;
    }
    if (e.button !== 0) return;
    // 블록 몸통 위에서 시작하면 네모를 그리지 않음(누르면 고르기)
    const t = e.target as Element;
    if (t.closest && t.closest('.blk')) return;
    band = { x: e.clientX, y: e.clientY, moved: false };
  });
  window.addEventListener('pointermove', (e) => {
    if (band) {
      const dx = e.clientX - band.x, dy = e.clientY - band.y;
      if (!band.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
      band.moved = true;
      const r = wrap.getBoundingClientRect();
      bandEl.style.display = '';
      bandEl.style.left = `${Math.min(e.clientX, band.x) - r.left}px`;
      bandEl.style.top = `${Math.min(e.clientY, band.y) - r.top}px`;
      bandEl.style.width = `${Math.abs(dx)}px`;
      bandEl.style.height = `${Math.abs(dy)}px`;
      return;
    }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) {
      drag.moved = true;
      wrap.classList.add('dragging');
    }
    vx = drag.vx - dx / k;
    vy = drag.vy - dy / k;
    apply();
  });
  window.addEventListener('pointerup', (e) => {
    if (band) {
      const b = band;
      band = null;
      bandEl.style.display = 'none';
      if (!b.moved) return;
      const stop = (ev: Event) => ev.stopPropagation();
      wrap.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => wrap.removeEventListener('click', stop, { capture: true }), 0);
      const r = wrap.getBoundingClientRect();
      const gx = (cx: number) => vx + (cx - r.left) / k, gy = (cy: number) => vy + (cy - r.top) / k;
      const x0 = gx(Math.min(e.clientX, b.x)), x1 = gx(Math.max(e.clientX, b.x));
      const y0 = gy(Math.min(e.clientY, b.y)), y1 = gy(Math.max(e.clientY, b.y));
      const hit = (a: { x: number; y: number; w: number; h: number }) => a.x < x1 && a.x + a.w > x0 && a.y < y1 && a.y + a.h > y0;
      const all = (a: { x: number; y: number; w: number; h: number }) => a.x >= x0 && a.x + a.w <= x1 && a.y >= y0 && a.y + a.h <= y1;
      // 네모가 그 반복 · 스위치 안쪽에만 있으면(안의 블록만 고르려는 것) 틀은 고르지 않음
      const within = (a: { x: number; y: number; w: number; h: number }) => x0 >= a.x && x1 <= a.x + a.w && y0 >= a.y && y1 <= a.y + a.h;
      void all;
      const set = new Set<Node>();
      for (const pb of L.blocks) {
        if (!hit(pb.abs)) continue; // 시작 블록도 같이 고르고 옮김(지우기에서는 빠짐)
        if (pb.role) {
          // 반복의 횟수 · 끝 조건 블록에 닿으면 그 반복
          const lp = L.loops.find((l) => l.node.index === pb.node || l.node.stop === pb.node);
          if (lp) set.add(lp.node);
          continue;
        }
        if (pb.node.tag === 'PairedConfigurableMethodCall') {
          const sw = L.switches.find((x) => x.node.pairedId === pb.node.id);
          if (sw) { set.add(sw.node); continue; }
        }
        set.add(pb.node);
      }
      // 반복 · 스위치는 조금만 걸쳐도
      for (const l of L.loops) if (hit(l.abs) && !within(l.abs)) set.add(l.node);
      for (const x of L.switches) if (hit(x.abs) && !within(x.abs)) set.add(x.node);
      const ns = [...set];
      select(null);
      selectStruct(null);
      opt.onSelect(null);
      setMulti(ns);
      if (ns.length) wrap.focus();
      return;
    }
    if (drag?.moved) {
      // 끌기가 끝난 직후의 click 은 블록 고르기가 아님
      const stop = (ev: Event) => ev.stopPropagation();
      wrap.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => wrap.removeEventListener('click', stop, { capture: true }), 0);
    }
    drag = null;
    wrap.classList.remove('dragging');
  });
  wrap.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = wrap.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY / 400), e.clientX - r.left, e.clientY - r.top);
    else {
      vx += e.deltaX / k;
      vy += e.deltaY / k;
      apply();
    }
  }, { passive: false });
  wrap.addEventListener('click', () => {
    setMulti([]);
    unpickWire();
    select(null);
    selectStruct(null);
    opt.onSelect(null);
  });
  wrap.addEventListener('keydown', (e) => {
    if (wirePicked && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      e.stopPropagation();
      cutBtn.click();
      return;
    }
    if (multi.size && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      e.stopPropagation();
      const ns = multiTop();
      setMulti([]);
      opt.onDeleteMany?.(ns);
      return;
    }
    if (e.key === 'Escape') {
      unpickWire();
      setMulti([]);
    }
    if (e.key === '+' || e.key === '=') zoom(1.25);
    else if (e.key === '-') zoom(0.8);
    else if (e.key === '0') fit();
  });

  tools.append(
    h('button', { class: 'btn btn-sm btn-ghost', type: 'button', title: tr('크게 (+)', 'Zoom in (+)'), onclick: (e: Event) => { e.stopPropagation(); zoom(1.25); } }, '＋'),
    h('button', { class: 'btn btn-sm btn-ghost', type: 'button', title: tr('작게 (−)', 'Zoom out (−)'), onclick: (e: Event) => { e.stopPropagation(); zoom(0.8); } }, '−'),
    h('button', { class: 'btn btn-sm btn-ghost', type: 'button', title: tr('한눈에 (0)', 'Fit to view (0)'), onclick: (e: Event) => { e.stopPropagation(); fit(); } }, tr('맞춤', 'Fit')),
  );
  tools.addEventListener('pointerdown', (e) => e.stopPropagation());

  render();
  new ResizeObserver(() => apply()).observe(wrap);
  if (opt.view) {
    ({ vx, vy, k } = opt.view);
    requestAnimationFrame(apply);
  } else requestAnimationFrame(fit);
  return { el: wrap, select, fit, mark, reveal, refresh: render, view: () => ({ vx, vy, k }), selectStruct, whereAt, snapNew, clearGhost: () => showGhost(null), pointAt: (cx: number, cy: number) => {
    const r = wrap.getBoundingClientRect();
    return { x: vx + (cx - r.left) / k, y: vy + (cy - r.top) / k };
  } };
}
