// 파이썬 화면 — 편집기 · 실행 막대 · 고칠 곳 목록, 오른쪽은 API 안내서 / 실행(가상 브릭).
// 쓰던 글은 이 브라우저에 저절로 남겨 두고, 파일은 .py 로 열고 저장한다.
import { autocompletion, type Completion, type CompletionContext, type CompletionResult, snippetCompletion } from '@codemirror/autocomplete';
import { indentWithTab } from '@codemirror/commands';
import { python } from '@codemirror/lang-python';
import { indentUnit } from '@codemirror/language';
import { type Diagnostic, linter, lintGutter } from '@codemirror/lint';
import { EditorState, Prec } from '@codemirror/state';
import { EditorView, hoverTooltip, keymap } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { L } from '../i18n';
import type { Brick } from '../protocol/brick';
import { mediaCached, mediaList } from '../media/library';
import { brickSafe, sendAndRun } from '../protocol/upload';
import { VirtualBrick, openWorldNext, matFromText } from '../sim/virtual-brick';
import type { Support } from '../support';
import { isMac } from '../transport/helper';
import type { TransportKind } from '../transport/types';
import { connFailBox, NOT_PICKED_RE } from '../ui/conn-fail';
import { brick, connect, onBrick } from '../ui/connection';
import { portPanel } from '../ui/port-panel';
import { h, put } from '../ui/dom';
import { importButton, importGuide, mediaPicker } from '../ui/media-picker';
import { API, BUILTINS, ENUMS, MEDIA, MODULES } from './api';
import { askAiDialog, type AskMode } from './ask-ai';
import { compilePython, type PyProblem, type PyResult } from './compile';
import { explain } from './explain';
import { CAMERA_HELP, GUIDE, type GuideItem, insertItem, itemFor, searchGuide } from './guide';
import { findMedia, resolveMedia, type Resolved } from './media';
import { type Sample, SAMPLES } from './samples';
import './python.css';

const KEY = 'ev3-python';
export const STARTER = `from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor
from pybricks.parameters import Port
from pybricks.tools import wait

ev3 = EV3Brick()

ev3.speaker.beep()
print("Hello, EV3!")
wait(1000)
`;

export interface PythonViewOptions {
  support?: Support;
  toast(msg: string): void;
  onBack(): void;
  /** 뒤로 단추 글 · 설명 (블록 프로젝트에서 바꿔 왔으면 '← 블록으로') */
  back?: { label: string; title: string };
  /** 연 파일 — 없으면 지난번에 쓰던 글 */
  file?: { name: string; src: string };
}
interface Saved {
  name: string;
  src: string;
  /** 파일로 저장하지 않은 고침 */
  dirty: boolean;
}

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    if (s && typeof s.src === 'string') return { name: s.name || 'main', src: s.src, dirty: !!s.dirty };
  } catch {
    /* 저장소를 못 쓰는 브라우저 */
  }
  return { name: 'main', src: STARTER, dirty: false };
}

/** 글에서 변수마다 무엇인지(Motor · ColorSensor …) — 자동 완성용 */
export function kindsIn(src: string): Map<string, string> {
  const m = new Map<string, string>();
  const mine = classesIn(src);
  // self.arm = Motor(…) 도 — 이름은 마지막 낱말로
  for (const x of src.matchAll(/^[ \t]*(?:[A-Za-z_]\w*\.)*([A-Za-z_]\w*)\s*=\s*([A-Za-z_]\w*)\(/gm)) {
    if (/^[A-Z]/.test(x[2]) && API[x[2]]) m.set(x[1], x[2]);
    else if (mine.has(x[2])) m.set(x[1], 'class ' + x[2]);
    else if (x[2] === 'dict' || x[2] === 'set') m.set(x[1], x[2]);
  }
  for (const x of src.matchAll(/^[ \t]*(?:[A-Za-z_]\w*\.)*([A-Za-z_]\w*)\s*=\s*([[{])(.*)/gm)) m.set(x[1], x[2] === '[' ? 'list' : /^\s*(\}|$)|:/.test(x[3].replace(/'[^']*'|"[^"]*"/g, '')) ? 'dict' : 'set');
  for (const x of src.matchAll(/^[ \t]*(?:[A-Za-z_]\w*\.)*([A-Za-z_]\w*)\s*=\s*(?:f?['"]|str\()/gm)) m.set(x[1], 'str');
  return m;
}
/** 내가 만든 class → 그 안의 메서드 · 칸(물려받은 것까지) */
export function classesIn(src: string): Map<string, { label: string; type: string; line: number }[]> {
  const out = new Map<string, { label: string; type: string; line: number }[]>();
  let cur: { label: string; type: string; line: number }[] | null = null;
  src.split('\n').forEach((l, line) => {
    const c = /^class\s+([A-Za-z_]\w*)\s*(?:\(\s*(\w*)\s*\))?\s*:/.exec(l);
    if (c) out.set(c[1], (cur = [...(out.get(c[2] ?? '') ?? [])]));
    else if (/^[^\s#]/.test(l)) cur = null;
    if (!cur || c) return;
    const add = (label: string, type: string) => {
      if (!label.startsWith('__') && !cur!.some((x) => x.label === label)) cur!.push({ label, type, line });
    };
    const d = /^\s+def\s+([A-Za-z_]\w*)/.exec(l);
    if (d) add(d[1], 'function');
    for (const f of l.matchAll(/\bself\.([A-Za-z_]\w*)\s*[-+*/%]?=(?!=)/g)) add(f[1], 'property');
  });
  return out;
}
const PARTS: Record<string, string> = { screen: 'Screen', speaker: 'Speaker', light: 'Light', buttons: 'Buttons', battery: 'Battery' };

/** key 의 부르는 꼴 → 자동 완성 하나 */
function callOption(key: string, label: string): Completion {
  const item = itemFor(key);
  const ps = API[key][0].split(',').filter((p) => p && p !== '*' && !p.endsWith('='));
  return snippetCompletion(`${label}(${ps.length ? ps.map((p) => `\${${p}}`).join(', ') : API[key][0] ? '${}' : ''})`, {
    label,
    type: /^[A-Z]/.test(label) ? 'class' : 'function',
    detail: '(' + API[key][0].replace(/=/g, '').replace('*', '…') + ')',
    info: item?.text,
  });
}
export function complete(c: CompletionContext): CompletionResult | null {
  const src = c.state.doc.toString();
  const line = c.state.doc.lineAt(c.pos);
  const before = line.text.slice(0, c.pos - line.from);
  if (/^[^'"]*#/.test(before)) return null;
  const im = /^from\s+([\w.]+)\s+import\s+(?:[\w\s,]*,\s*)?(\w*)$/.exec(before);
  if (im) return MODULES[im[1]] ? { from: c.pos - im[2].length, options: Object.keys(MODULES[im[1]]).map((label) => ({ label, type: 'class' })) } : null;
  const mod = /^(?:from|import)\s+([\w.]*)$/.exec(before);
  if (mod) return { from: c.pos - mod[1].length, options: Object.keys(MODULES).map((label) => ({ label, type: 'namespace' })) };
  const dot = /([A-Za-z_]\w*)(?:\.(screen|speaker|light|buttons|battery))?\.(\w*)$/.exec(before);
  if (dot) {
    let kind = kindsIn(src).get(dot[1]);
    if (dot[1] === 'self') {
      const up = src.slice(0, line.from).match(/^class\s+[A-Za-z_]\w*/gm);
      if (up) kind = 'class ' + up[up.length - 1].split(/\s+/)[1];
    }
    if (kind?.startsWith('class ') && !dot[2]) {
      const here = c.state.doc.lineAt(c.pos).number - 1;
      const options = (classesIn(src).get(kind.slice(6)) ?? [])
        .filter((x) => x.line !== here || x.label !== dot[3])
        .map(({ label, type }) => (type === 'function' ? snippetCompletion(label + '(${})', { label, type }) : { label, type }));
      return { from: c.pos - dot[3].length, options };
    }
    const from = c.pos - dot[3].length;
    const cls = dot[2] ? PARTS[dot[2]] : (kind ?? (MODULES[dot[1]] && !dot[1].includes('.') ? dot[1] : ''));
    if (MEDIA[dot[1]])
      return { from, options: mediaCached().filter((x) => x.kind === MEDIA[dot[1]]).map((x) => x.file.replace(/\.\w+$/, '').replace(/ /g, '_').toUpperCase()).filter((n) => /^[A-Z]\w*$/.test(n)).map((label) => ({ label, type: 'constant' })) };
    if (ENUMS[dot[1]] && !API[dot[1]]) return { from, options: Object.keys(ENUMS[dot[1]]).map((label) => ({ label, type: 'constant' })) };
    if (cls === 'EV3Brick') return { from, options: Object.keys(PARTS).map((label) => ({ label, type: 'property' })) };
    const ks = Object.keys(API).filter((k) => k.startsWith(cls + '.'));
    return cls && ks.length ? { from, options: ks.map((k) => callOption(k, k.slice(cls.length + 1))) } : null;
  }
  const w = c.matchBefore(/[A-Za-z_]\w*/);
  if (!w && !c.explicit) return null;
  const names = new Set([...src.matchAll(/(?<![\w.'"])[A-Za-z_]\w*/g)].filter((m) => m.index !== w?.from).map((m) => m[0]));
  const options: Completion[] = [];
  for (const m of Object.keys(MODULES))
    if (m.startsWith('pybricks') || m === 'threading')
      for (const [n, k] of Object.entries(MODULES[m])) {
        names.delete(n);
        options.push(API[k] ? callOption(k, n) : { label: n, type: 'enum' });
      }
  for (const b of BUILTINS) {
    names.delete(b);
    options.push(callOption('builtin.' + b, b));
  }
  for (const k of ['if', 'elif', 'else', 'while', 'for', 'in', 'def', 'return', 'break', 'continue', 'and', 'or', 'not', 'True', 'False', 'None', 'import', 'from', 'global', 'nonlocal', 'pass', 'lambda', 'class', 'self', 'super', 'del', 'match', 'case']) {
    names.delete(k);
    options.push({ label: k, type: 'keyword' });
  }
  for (const n of names) options.push({ label: n, type: 'variable' });
  return { from: w ? w.from : c.pos, options, validFor: /^\w*$/ };
}

/** 그 자리의 낱말 — motor.run 처럼 점 앞까지 */
function wordAt(s: EditorState, pos: number): { from: number; to: number; text: string } | null {
  const l = s.doc.lineAt(pos);
  for (const m of l.text.matchAll(/[A-Za-z_][\w.]*/g)) {
    const from = l.from + m.index!;
    if (pos >= from && pos <= from + m[0].length) {
      // 누른 자리까지의 이름만(ev3.screen.print 에서 screen 위면 ev3.screen)
      const rest = /^\w*/.exec(m[0].slice(pos - from))![0].length;
      return { from, to: pos + rest, text: m[0].slice(0, pos - from + rest) };
    }
  }
  return null;
}

export function pythonView(o: PythonViewOptions): HTMLElement {
  const first: Saved = o.file ? { ...o.file, dirty: false } : load();
  let dirty = first.dirty;
  let problems: PyProblem[] = [];
  let vb: VirtualBrick | null = null;
  let busy = false;
  let gen = 0;
  let poll: number | undefined;

  // ── 위 줄 ──
  const btn = (text: string, title: string, cls: string, f: () => void) => h('button', { type: 'button', class: 'btn btn-sm ' + cls, title, onclick: f }, text);
  const name = h('input', { class: 'input input-sm py-name', value: first.name, 'aria-label': L('프로그램 이름', 'Program name'), title: L('프로그램 이름 — 브릭에는 영어 · 숫자로 보여요', 'Program name — use English letters and numbers for the brick'), maxlength: '32', spellcheck: 'false' });
  const runBtn = btn(L('▶ 다운로드 후 실행', '▶ Download and run'), L('컴파일해서 브릭에 보내고 바로 실행해요 — 브릭이 없으면 가상 브릭에서 (Ctrl/⌘ + Enter)', 'Compile, send to the brick and run — on a virtual brick if none is connected (Ctrl/⌘ + Enter)'), 'btn-run', () => void go(true));
  const dlBtn = btn(L('⬇ 다운로드', '⬇ Download'), L('컴파일해서 브릭에 보내기만 해요', 'Compile and send to the brick only'), 'btn-ghost btn-dl', () => void go(false));
  const matBtn = btn(L('🤖 매트에서 실행', '🤖 Run on the mat'), L('가상 브릭에서 돌리고 3D 로봇 · 매트를 바로 열어요', 'Run on the virtual brick and open the 3D robot and mat'), 'btn-ghost btn-sim', () => {
    openWorldNext(matFromText(text()));
    void go(true, true);
  });
  const simBtn = btn(L('🖥 가상 브릭에서 실행', '🖥 Run on virtual brick'), L('브릭 연결은 그대로 두고 이 화면의 가상 브릭에서 돌려요', 'Keep the brick connected and run on the virtual brick on this screen'), 'btn-ghost btn-sim', () => void go(true, true));
  const stopBtn = btn(L('■ 멈춤', '■ Stop'), L('프로그램 멈춤', 'Stop the program'), 'btn-ghost btn-stop', () => void stop());
  const status = h('span', { class: 'run-status', role: 'status' });
  const say = (t: string, kind = '') => {
    status.textContent = t;
    status.className = 'run-status ' + kind;
  };
  const bar = h('div', { class: 'py-bar' },
    h('div', { class: 'py-file' },
      btn(o.back?.label ?? L('← 처음', '← Home'), o.back?.title ?? L('첫 화면으로 — 쓰던 글은 남아 있어요', 'Back to the home screen — your code is kept'), 'btn-ghost', () => o.onBack()),
      name,
      h('span', { class: 'py-ext' }, '.py'),
      btn(L('새로', 'New'), L('처음 글로 새로 시작', 'Start over with a new program'), 'btn-ghost', () => replace({ name: 'main', src: STARTER })),
      btn(L('열기', 'Open'), L('.py 파일 열기', 'Open a .py file'), 'btn-ghost', pick),
      btn(L('저장', 'Save'), L('.py 파일로 저장 (Ctrl/⌘ + S)', 'Save as a .py file (Ctrl/⌘ + S)'), 'btn-ghost', () => void saveFile()),
      btn(L('🤖 AI 에게 물어보기', '🤖 Ask an AI'), L('코드 · 오류를 정리해 내가 쓰는 AI 에 붙여 넣을 글을 만들어요', 'Make a message with your code and errors to paste into the AI you use'), 'btn-ghost', () => ask(problems.length ? 'hint' : 'explain')),
    ),
    h('div', { class: 'runbar' }, dlBtn, runBtn, matBtn, simBtn, stopBtn, status),
  );

  // ── 오른쪽: 안내서 / 실행 ──
  const q = h('input', { class: 'input input-sm py-q', type: 'search', placeholder: L('찾기 — 예: 초음파, 멈추기, run', 'Search, e.g. ultrasonic, stop, run'), 'aria-label': L('안내서 찾기', 'Search the guide') });
  const chips = h('div', { class: 'py-chips' });
  const list = h('div', { class: 'py-list' });
  const guideBox = h('div', { class: 'py-guide' }, q, chips, list);
  const runBox = h('div', { class: 'py-run' }, h('p', { class: 'muted' }, L('▶ 다운로드 후 실행을 누르면 여기에 나와요. EV3 가 연결되지 않았으면 가상 브릭에서 돌아요.', 'Click ▶ Download and run to see it here. Without an EV3 it runs on a virtual brick.')), connectRow());
  const tabG = h('button', { type: 'button', class: 'py-tab', onclick: () => tab('guide') }, L('📖 API 안내서', '📖 API guide'));
  const tabS = h('button', { type: 'button', class: 'py-tab', onclick: () => tab('sample') }, L('💡 샘플', '💡 Samples'));
  const sampleBox = h('div', { class: 'py-samples' }, h('p', { class: 'muted' }, L('쉬운 것부터 차례로 있어요. 쓰던 코드를 지우지 않고 보려면 코드 보기, 실행해 보려면 편집기로 열기를 누르세요.', 'Easiest first. Use View code to look without replacing your code, or Open in editor to run it.')), ...SAMPLES.map(sampleCard));
  const tabR = h('button', { type: 'button', class: 'py-tab', onclick: () => tab('run') }, L('▶ 실행', '▶ Run'));
  const fold = h('button', { type: 'button', class: 'py-tab py-fold', title: L('오른쪽 칸 접기 · 펴기', 'Hide or show this panel'), 'aria-label': L('오른쪽 칸 접기 · 펴기', 'Hide or show this panel'), onclick: () => side.classList.toggle('folded') }, '⇥');
  // 포트 뷰 — 블록 화면처럼 오른쪽 아래에 늘(브릭이 연결돼 있으면 포트마다 장치 · 값)
  const side = h('aside', { class: 'py-side' }, h('div', { class: 'py-tabs' }, tabG, tabS, tabR, fold), guideBox, sampleBox, runBox, portPanel({ toast: (m) => o.toast(m) }));
  let group = '';
  function tab(t: 'guide' | 'sample' | 'run') {
    side.classList.remove('folded');
    side.dataset.tab = t;
    tabG.setAttribute('aria-pressed', String(t === 'guide'));
    tabS.setAttribute('aria-pressed', String(t === 'sample'));
    tabR.setAttribute('aria-pressed', String(t === 'run'));
  }
  function sampleCard(s: Sample): HTMLElement {
    return h('article', { class: 'py-item' },
      h('h4', {}, s.name, h('span', { class: 'py-level l' + s.level }, [L('쉬움', 'Easy'), L('보통', 'Medium'), L('어려움', 'Hard')][s.level - 1])),
      h('p', {}, s.text),
      s.steps.length ? h('ul', {}, ...s.steps.map((t) => h('li', {}, t))) : null,
      h('p', { class: 'hint' }, L('쓰인 기능: ', 'Uses: ') + s.uses.join(' · ')),
      h('button', { type: 'button', class: 'btn btn-sm', title: L('편집기에 열기 — 지금 글 대신 들어가요', 'Open in the editor, replacing the current code'), onclick: () => replace({ name: s.file, src: s.src }) }, L('편집기로 열기', 'Open in editor')),
      h('details', {}, h('summary', {}, L('코드 보기', 'View code')), h('pre', { tabindex: '0', 'aria-label': L('샘플 코드', 'Sample code') }, s.src)),
    );
  }
  function card(i: GuideItem): HTMLElement {
    const pickBox = h('div', { class: 'py-pick', hidden: true });
    const kind = i.media;
    const choose = kind && h('button', { type: 'button', class: 'btn btn-sm btn-ghost', 'aria-expanded': 'false', title: L('이 컴퓨터의 EV3 Lab 에 있는 것에서 골라 넣기', 'Choose from the files in EV3 Lab on this computer'), onclick: () => {
      pickBox.hidden = !pickBox.hidden;
      choose!.setAttribute('aria-expanded', String(!pickBox.hidden));
      if (pickBox.hidden) return put(pickBox);
      put(pickBox, mediaPicker(kind, '', { projectFiles: () => [], pick: (n) => insert({ ...i, code: i.code.replace(/"[^"]*"/, JSON.stringify(n)) }) }));
    } }, kind === 'rsf' ? L('🔊 소리 고르기', '🔊 Pick a sound') : L('🖼 그림 고르기', '🖼 Pick an image'));
    return h('article', { class: 'py-item' },
      h('h4', {}, i.sig),
      h('p', {}, i.text),
      h('pre', {}, i.code),
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', title: L('커서 자리에 넣기 — 필요한 준비 줄도 함께 들어가요', 'Insert at the cursor, with any setup lines it needs'), onclick: () => insert(i) }, L('＋ 코드 넣기', '＋ Insert code')),
      choose ?? null, pickBox,
    );
  }
  function drawGuide() {
    const found = searchGuide(q.value);
    put(chips, ...[{ id: '', name: L('모두', 'All') }, ...GUIDE].map((g) =>
      h('button', { type: 'button', class: 'py-chip', 'aria-pressed': String(group === g.id), onclick: () => {
        group = g.id;
        drawGuide();
        list.scrollTop = 0;
      } }, g.name)));
    const gs = found.filter((g) => !group || g.id === group);
    put(list, ...gs.flatMap((g) => [
      h('h3', {}, g.name),
      g.id === 'camera' ? h('p', {}, h('a', { href: import.meta.env.BASE_URL + CAMERA_HELP + (L('', 'en') ? '?lang=en' : ''), target: '_blank', rel: 'noopener' }, L('📷 카메라 연결 안내 — 선 잇기 · OpenMV 프로그램 받기', '📷 Camera setup — wiring and the OpenMV program'))) : null,
      ...g.items.map(card),
    ]));
    if (!gs.length)
      put(list, h('p', { class: 'muted' }, L('찾는 말이 없어요. 짧은 말로 다시 찾아보세요.', 'Nothing found. Try a shorter word.')),
        found.length ? btn(L('모든 묶음에서 찾기', 'Search all groups'), '', 'btn-ghost', () => {
          group = '';
          drawGuide();
        }) : null);
  }
  q.addEventListener('input', drawGuide);
  drawGuide();
  tab('guide');
  // 좁은 화면은 편집기를 넓게 — 안내서는 눌러서 엶
  if (window.matchMedia?.('(max-width: 800px)').matches) side.classList.add('folded');

  // ── 편집기 ──
  const errBox = h('div', { class: 'py-errs' });
  let last: { src: string; res: PyResult } | null = null;
  const check = (src: string): PyResult => {
    if (last?.src !== src) last = { src, res: compilePython(src, { media: findMedia }) };
    return last.res;
  };
  const diag = linter((v): Diagnostic[] => {
    const r = check(v.state.doc.toString());
    problems = r.errors;
    drawErrs();
    const at = (p: PyProblem, severity: 'error' | 'warning'): Diagnostic => {
      const l = v.state.doc.line(Math.min(p.line, v.state.doc.lines));
      const from = Math.min(l.to, l.from + p.col);
      return { from, to: Math.max(from, Math.min(l.to, l.from + p.end)), severity, message: p.text };
    };
    return [...r.errors.map((p) => at(p, 'error')), ...r.warnings.map((p) => at(p, 'warning'))];
  }, { delay: 500 });
  const hover = hoverTooltip((v, pos) => {
    const w = wordAt(v.state, pos);
    const i = w && itemFor(w.text);
    if (!w || !i) return null;
    return { pos: w.from, end: w.to, above: true, create: () => ({ dom: h('div', { class: 'py-tip' }, h('b', {}, i.sig), h('p', {}, i.text), h('span', { class: 'hint' }, L('F1 — 안내서에서 보기', 'F1 — open in the guide'))) }) };
  });
  const keys = Prec.highest(keymap.of([
    { key: 'Mod-Enter', run: () => (void go(true), true) },
    { key: 'Mod-s', run: () => (void saveFile(), true) },
    { key: 'F1', run: (v) => {
      const w = wordAt(v.state, v.state.selection.main.head);
      const i = w && itemFor(w.text);
      group = '';
      q.value = i ? i.sig.split(/[(\s]/)[0] : '';
      drawGuide();
      tab('guide');
      if (!i) q.focus();
      return true;
    } },
  ]));
  const edit = new EditorView({
    parent: undefined,
    state: EditorState.create({
      doc: first.src,
      extensions: [keys, basicSetup, keymap.of([indentWithTab]), indentUnit.of('    '), python(), autocompletion({ override: [complete] }), diag, lintGutter(), hover,
        EditorView.updateListener.of((u) => {
          if (!u.docChanged) return;
          dirty = true;
          keep();
        })],
    }),
  });
  const text = () => edit.state.doc.toString();
  const title = () => name.value.trim() || 'main';

  let keepT: number | undefined;
  // 보관함을 읽어 두면 그림 크기를 알 수 있음(가운데 놓기)
  void mediaList().then(() => (last = null));
  function keep(now = false) {
    clearTimeout(keepT);
    const f = () => {
      try {
        localStorage.setItem(KEY, JSON.stringify({ name: title(), src: text(), dirty } satisfies Saved));
      } catch {
        /* 저장소를 못 쓰는 브라우저 */
      }
    };
    if (now) f();
    else keepT = window.setTimeout(f, 400);
  }
  name.addEventListener('input', () => keep());
  if (o.file) keep(true);

  function ask(mode: AskMode) {
    const r = check(text());
    askAiDialog(() => {
      const res = check(text());
      return { name: title(), src: text(), errors: res.errors, warnings: res.warnings };
    }, r.errors.length ? mode : mode === 'hint' ? 'explain' : mode);
  }
  /** 고칠 곳 한 줄 — 쉬운 설명이 있으면 '왜?' 로 펼침 */
  function errRow(p: PyProblem): HTMLElement {
    const ex = explain(p.text);
    const item = h('button', { type: 'button', class: 'err-item', onclick: () => jump(p) }, h('b', {}, L(`${p.line}줄 `, `Line ${p.line} `)), p.text);
    if (!ex) return h('li', {}, item);
    const more = h('div', { class: 'err-why', hidden: true },
      h('p', {}, h('b', {}, L('왜 그럴까요? ', 'Why? ')), ex.why),
      h('p', {}, h('b', {}, L('이렇게 고쳐요 ', 'How to fix ')), ex.fix),
      ex.bad && ex.good ? h('div', { class: 'err-eg' },
        h('div', {}, h('span', { class: 'eg-bad' }, L('✗ 틀린 예', '✗ Wrong')), h('pre', {}, ex.bad)),
        h('div', {}, h('span', { class: 'eg-good' }, L('✓ 맞는 예', '✓ Right')), h('pre', {}, ex.good))) : null);
    const why = h('button', { type: 'button', class: 'btn btn-sm btn-ghost err-whybtn', 'aria-expanded': 'false' }, L('왜?', 'Why?'));
    why.addEventListener('click', () => {
      more.hidden = !more.hidden;
      why.setAttribute('aria-expanded', String(!more.hidden));
      why.textContent = more.hidden ? L('왜?', 'Why?') : L('접기', 'Hide');
    });
    return h('li', {}, h('div', { class: 'err-line' }, item, why), more);
  }
  function drawErrs() {
    put(errBox, ...(problems.length ? [
      h('h3', {}, L(`고칠 곳 ${problems.length}개`, `${problems.length} problem(s) to fix`)),
      h('ul', { class: 'errs' }, ...problems.slice(0, 20).map(errRow)),
      h('div', { class: 'err-ai' },
        h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => ask('hint') }, L('🤖 AI 에게 힌트 받기', '🤖 Get hints from an AI')),
        h('span', { class: 'hint' }, L('코드와 오류를 복사해 내가 쓰는 AI 에 물어봐요', 'Copies your code and errors to ask the AI you use'))),
    ] : []));
    errBox.hidden = !problems.length;
  }
  drawErrs();
  function jump(p: PyProblem) {
    const l = edit.state.doc.line(Math.min(p.line, edit.state.doc.lines));
    edit.dispatch({ selection: { anchor: Math.min(l.to, l.from + p.col) }, scrollIntoView: true });
    edit.focus();
  }
  /** 바뀐 부분만 바꿈(되돌리기 한 번에 돌아감) */
  function setText(next: string, pos: number) {
    const cur = text();
    let a = 0;
    while (a < cur.length && a < next.length && cur[a] === next[a]) a++;
    let b = 0;
    while (b < cur.length - a && b < next.length - a && cur[cur.length - 1 - b] === next[next.length - 1 - b]) b++;
    edit.dispatch({ changes: { from: a, to: cur.length - b, insert: next.slice(a, next.length - b) }, selection: { anchor: pos }, scrollIntoView: true });
  }
  function insert(i: GuideItem) {
    const r = insertItem(text(), edit.state.selection.main.head, i);
    setText(r.src, r.pos);
    edit.focus();
  }
  function replace(f: { name: string; src: string }) {
    if (dirty && !confirm(L('저장하지 않은 글이 있어요. 지금 글을 버리고 바꿀까요?', 'You have unsaved changes. Discard them?'))) return;
    setText(f.src, 0);
    name.value = f.name;
    dirty = false;
    keep(true);
  }
  function pick() {
    const i = h('input', { type: 'file', accept: '.py,.txt' });
    i.addEventListener('change', async () => {
      const f = i.files?.[0];
      if (f) replace({ name: f.name.replace(/\.(py|txt)$/i, ''), src: (await f.text()).replace(/\r\n?/g, '\n') });
    });
    i.click();
  }
  async function saveFile() {
    const blob = new Blob([text()], { type: 'text/x-python' });
    const file = title() + '.py';
    type Picker = (o: unknown) => Promise<{ name: string; createWritable(): Promise<{ write(b: Blob): Promise<void>; close(): Promise<void> }> }>;
    const ask = (window as unknown as { showSaveFilePicker?: Picker }).showSaveFilePicker;
    try {
      if (ask) {
        const f = await ask({ suggestedName: file, types: [{ description: 'Python', accept: { 'text/x-python': ['.py'] } }] });
        const w = await f.createWritable();
        await w.write(blob);
        await w.close();
        name.value = f.name.replace(/\.py$/i, '');
      } else {
        const a = h('a', { href: URL.createObjectURL(blob), download: file });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') o.toast((e as Error).message || L('저장하지 못했어요.', 'Could not save.'));
      return;
    }
    dirty = false;
    keep(true);
    say(L('저장했어요', 'Saved'), 'ok');
  }

  // ── 실행 ──
  function refresh() {
    runBtn.disabled = dlBtn.disabled = simBtn.disabled = matBtn.disabled = busy;
    simBtn.hidden = !brick(); // 브릭이 없으면 ▶ 다운로드 후 실행이 곧 가상 브릭
    stopBtn.disabled = !brick() && !vb?.isRunning;
  }
  function stopPoll() {
    clearInterval(poll);
    poll = undefined;
  }
  function watch(b: Brick) {
    stopPoll();
    const my = ++gen;
    poll = window.setInterval(async () => {
      if (!el.isConnected) return dispose();
      if (my !== gen || brick() !== b) return stopPoll();
      try {
        if (!(await b.programRunning()) && my === gen) {
          stopPoll();
          say(L('프로그램이 끝났어요', 'Program finished'), 'ok');
        }
      } catch {
        stopPoll();
      }
    }, 1000);
  }
  function connectRow(): HTMLElement {
    const real = async (kind: TransportKind) => {
      try {
        await connect(kind);
        put(runBox, h('p', { class: 'muted' }, L('브릭을 연결했어요. ⬇ 다운로드 또는 ▶ 다운로드 후 실행을 누르세요.', 'Brick connected. Click ⬇ Download or ▶ Download and run.')));
      } catch (err) {
        const m = (err as Error).message || L('연결하지 못했어요.', 'Could not connect.');
        if ((err as Error).name !== 'NotFoundError' && !NOT_PICKED_RE.test(m)) put(runBox, connFailBox(m), connectRow());
      }
    };
    return h('div', { class: 'conn-row' },
      o.support?.hid !== false ? btn(L('USB 로 연결', 'Connect via USB'), '', 'btn-ghost', () => void real('usb')) : null,
      o.support?.serial !== false || isMac() ? btn(L('블루투스로 연결', 'Connect via Bluetooth'), '', 'btn-ghost', () => void real('bt')) : null,
    );
  }
  async function go(run: boolean, sim = false) {
    if (busy) return;
    let res = check(text());
    let md: Resolved = { files: new Map(), missing: [] };
    if (res.rbf && res.media.length) {
      busy = true;
      refresh();
      try {
        md = await resolveMedia(res.media);
      } finally {
        busy = false;
        refresh();
      }
      if (!el.isConnected) return;
      last = null; // 새로 들어온 그림의 크기로 다시
      res = check(text());
    }
    problems = res.errors;
    drawErrs();
    if (!res.rbf) {
      say(L(`고칠 곳 ${res.errors.length}개`, `${res.errors.length} problem(s) to fix`), 'err');
      if (res.errors[0]) jump(res.errors[0]);
      return;
    }
    const notes = [
      ...res.warnings,
      ...md.missing.map((m) => ({ line: m.line, text: m.kind === 'rsf' ? L(`소리 '${m.name}' 을(를) 찾지 못했어요 — 그 소리는 나오지 않아요.`, `Sound '${m.name}' was not found, so it will not play.`) : L(`그림 '${m.name}' 을(를) 찾지 못했어요 — 그 그림은 나오지 않아요.`, `Image '${m.name}' was not found, so it will not show.`) })),
    ].sort((a, b) => a.line - b.line);
    const warns = notes.length ? h('div', {},
      h('ul', { class: 'errs warn-list' }, ...notes.map((w) => h('li', {}, L(`${w.line}줄 `, `Line ${w.line} `) + w.text))),
      md.missing.length ? h('div', { class: 'py-import' }, importButton(() => void go(run, sim), 'btn btn-sm btn-ghost'), importGuide()) : null) : null;
    vb?.stop();
    vb = null;
    tab('run');
    const b = sim ? null : brick();
    if (!b) {
      if (run) virtual(res, warns, md.files);
      else {
        say(L('브릭이 연결되지 않았어요', 'No brick connected'), 'err');
        put(runBox, h('h3', {}, L('브릭을 연결하세요', 'Connect a brick')), h('p', { class: 'muted' }, L('다운로드는 EV3 브릭에 프로그램을 보내 두는 일이라 브릭이 있어야 해요.', 'Download stores the program on the EV3 brick, so a brick must be connected.')), connectRow());
      }
      refresh();
      return;
    }
    busy = true;
    refresh();
    try {
      const n = brickSafe(title());
      const folder = `../prjs/${n}/`;
      await sendAndRun(b, { folder, rbfPath: `${folder}${n}.rbf`, rbf: res.rbf, files: [...md.files].map(([n, bytes]) => ({ path: folder + n, bytes })), missing: [] }, (s) => say(s.k === 'send' ? L('보내는 중…', 'Sending…') : s.k === 'stop' ? L('브릭 준비 중…', 'Preparing the brick…') : L('실행 시작…', 'Starting…'), 'busy'), run);
      say(run ? L('브릭에서 실행 중', 'Running on the brick') : L('다운로드 완료', 'Downloaded'), 'ok');
      put(runBox,
        h('h3', {}, run ? L('브릭에서 실행 중이에요', 'Running on the brick') : L('다운로드했어요', 'Downloaded')),
        h('p', { class: 'muted' }, L(`브릭의 ${n}/${n}.rbf 에 저장했어요. 다음엔 브릭 화면의 파일 메뉴(두 번째 탭)에서 ${n} 폴더를 열어 실행할 수 있어요.`, `Saved to ${n}/${n}.rbf on the brick. You can also run it from the file menu (second tab) on the brick, in the ${n} folder.`)),
        h('p', { class: 'hint' }, L('멈추려면 ■ 멈춤, 또는 브릭의 뒤로 버튼.', 'To stop, click ■ Stop or press the Back button on the brick.')), warns);
      if (run) watch(b);
    } catch (err) {
      const m = run ? L('실행하지 못했어요', 'Could not run') : L('다운로드하지 못했어요', 'Could not download');
      say(m, 'err');
      o.toast((err as Error).message || m);
    } finally {
      busy = false;
      refresh();
    }
  }
  function virtual(res: PyResult, warns: HTMLElement | null, files: Map<string, Uint8Array>) {
    const v = new VirtualBrick({
      rbf: res.rbf!,
      files,
      sensors: res.sensors,
      onEnd: (why, msg) => {
        if (vb !== v) return;
        say(why === 'done' ? L('프로그램이 끝났어요 (가상 브릭)', 'Program finished (virtual brick)') : why === 'stop' ? L('멈췄어요', 'Stopped') : L('오류로 멈췄어요', 'Stopped with an error'), why === 'error' ? 'err' : 'ok');
        if (why === 'error' && msg) o.toast(msg);
        refresh();
      },
    });
    vb = v;
    const on = !!brick();
    put(runBox, h('h3', {}, L('가상 브릭', 'Virtual brick')),
      h('p', { class: 'muted' }, on
        ? L('브릭은 연결된 채로 두고 가상 브릭에서 돌려요. 센서 값은 아래에서 바꿔요.', 'The brick stays connected; this runs on the virtual brick. Change sensor values below.')
        : L('EV3 가 연결되지 않아 가상 브릭에서 돌려요. 센서 값은 아래에서 바꿔요.', 'No EV3 is connected, so it runs on a virtual brick. Change sensor values below.')),
      warns, v.el, on ? null : connectRow());
    v.start();
    say(L('가상 브릭에서 실행 중', 'Running on the virtual brick'), 'ok');
  }
  async function stop() {
    if (vb?.isRunning) return vb.stop();
    const b = brick();
    if (!b) return;
    gen++;
    stopPoll();
    try {
      await b.stopProgram();
      say(L('멈췄어요', 'Stopped'));
    } catch (err) {
      o.toast((err as Error).message || L('멈추지 못했어요.', 'Could not stop.'));
    }
  }
  const off = onBrick((b) => {
    if (!el.isConnected) return dispose();
    if (!b) {
      stopPoll();
      if (!vb?.isRunning && /ok|busy/.test(status.className)) say(L('브릭 연결이 끊겼어요', 'Brick disconnected'), 'err');
    }
    refresh();
  });
  function dispose() {
    vb?.stop();
    off();
    stopPoll();
    keep(true);
    window.removeEventListener('pagehide', leave);
  }
  const leave = () => keep(true);
  window.addEventListener('pagehide', leave);

  const el = h('section', { class: 'py' }, bar, h('div', { class: 'py-body' }, h('div', { class: 'py-left' }, h('div', { class: 'py-edit' }, edit.dom), errBox), side));
  el.addEventListener('py-close', dispose);
  refresh();
  if (import.meta.env.DEV) (window as unknown as { __py: unknown }).__py = { edit, go, vb: () => vb };
  return el;
}
