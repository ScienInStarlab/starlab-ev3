// 프로젝트 화면 — 왼쪽 목록(프로그램 · 내 블록 · 변수 · 소리 · 그림) / 가운데 프로그램 그림 / 오른쪽 블록 설명
import { familyKo, lookupBlock } from '../blocks/registry';
import { paramViews, summary } from '../blocks/format';
import { buildProject, myBlockNames, supportStats, type Ev3Project, type ProgramEntry, type SupportStats } from '../ev3file/project';
import type { Problem } from '../compiler/compile';
import type { BlockNode, LoopNode, Node, SwitchNode, Term } from '../model/types';
import { addStart, connectSeq, renameLoop, connectTunnel, cutTunnel, resizeStruct, setSwitchView, newShape, addCase, caseValues, removeCase, setCasePattern, setDefaultCase, switchKind, changeMode, modeChoices, connect as wireConnect, cutWire, deleteNode, disconnect, EditError, insertAfter, insertAt, insertLoose, lastInChain, moveNode, myBlockParams, myBlockThing, relocate, snapNext, snapPrev, outputsFor, restore, type NewThing, type Where } from '../ev3file/edit';
import { addMediaFile, addProgram, addVariable, ev3NameOk, renameProgram, renameProject, varNamesOf, varTypeOfVix } from '../ev3file/template';
import { openPalette, paletteBar, paletteDrag } from './palette';
import { caseLabel } from './diagram';
import type { Support } from '../support';
import { diagramView, showCase, type DiagramView, FAMILY_COLOR, type SlotHit } from './diagram';
import { add, h, put } from './dom';
import { runPanel } from './run-panel';
import { paramEditor } from './param-edit';
import { modePopover, popover, portPopover, valuePopover, varPopover } from './popover';
import { importButton, importGuide, mediaKindFor, mediaPicker } from './media-picker';
import { mediaFind, mediaList, type MediaKind } from '../media/library';
import { rgfCanvas } from '../media/preview';
import { filesForSave } from '../ev3file/prune';
import { mediaFromHelper } from '../media/from-helper';
import { myBlockDialog } from './myblock-dialog';
import { PARAM_TYPES, addMyBlockParam, makeMyBlock, moveMyBlockParam, planMyBlock, removeMyBlockParam } from '../ev3file/myblock';
import { paramTypeLabel } from './myblock-dialog';
import { portPanel } from './port-panel';
import { saveProject, setParam } from '../ev3file/save';
import { L } from '../i18n';

const VAR_TYPE: Record<string, string> = {
  X3Numeric: L('숫자', 'Number'),
  X3Boolean: L('참/거짓', 'Logic'),
  X3String: L('글자', 'Text'),
  X3NumericArray: L('숫자 배열', 'Number array'),
  X3BooleanArray: L('참/거짓 배열', 'Logic array'),
};

function pct(st: SupportStats): number {
  return st.total ? Math.floor((st.supported / st.total) * 1000) / 10 : 100;
}

function statBox(st: SupportStats, label: string): HTMLElement {
  const p = pct(st);
  const missing = [...st.missing.entries()].sort((a, b) => b[1] - a[1]);
  return h('div', { class: 'stat' },
    h('div', { class: 'stat-top' }, h('span', {}, label), h('b', {}, `${p}%`)),
    h('div', { class: 'bar' }, h('i', { style: `width:${p}%` })),
    h('div', { class: 'stat-sub' }, L(`블록 ${st.total.toLocaleString()}개 중 ${st.supported.toLocaleString()}개 지원`, `${st.supported.toLocaleString()} of ${st.total.toLocaleString()} blocks supported`)),
    missing.length ? h('ul', { class: 'missing' }, ...missing.map(([n, c]) => h('li', {}, L(`미지원 · ${n} ${c}개`, `Unsupported · ${n} ×${c}`)))) : null,
  );
}

export interface ProjectViewOptions {
  support?: Support;
  toast?(msg: string): void;
  /** 처음 열 프로그램 파일 */
  start?: string;
  /** 같은 프로젝트로 화면을 다시 만듦(프로그램 목록이 바뀌었을 때) */
  reopen?(start: string): void;
  /** 이 프로그램을 파이썬 글로 바꿔 파이썬 편집기에서 엶 */
  toPython?(file: string): void;
}

/**
 * 되돌리기 — 고치기 전 프로젝트 파일 전체(이름 → 바이트, 바이트는 고칠 때마다 새로 만들어지므로 목록만 복사)
 * 프로젝트마다 하나 — 마이 블록 칸 넣기처럼 화면을 새로 여는 고치기 뒤에도 이어짐
 */
interface UndoItem { files: Map<string, Uint8Array>; at: string }
const UNDO = new WeakMap<Ev3Project, UndoItem[]>();
export function undoStackOf(proj: Ev3Project): UndoItem[] {
  let u = UNDO.get(proj);
  if (!u) UNDO.set(proj, (u = []));
  return u;
}

export function projectView(proj: Ev3Project, onClose: () => void, opts: ProjectViewOptions = {}): HTMLElement {
  const mine = myBlockNames(proj);
  const root = h('section', { class: 'proj' });
  const side = h('aside', { class: 'side' });
  const stage = h('div', { class: 'stage' });
  const detailCol = h('aside', { class: 'detail-col' });
  const detail = h('div', { class: 'detail' });
  const titleText = h('div', { class: 'stage-name' });
  const title = h('div', { class: 'stage-title' }, titleText);
  const holder = h('div', { class: 'stage-canvas' });
  const carryHint = h('div', { class: 'carry-hint', hidden: true }, L('캔버스를 누르면 그 자리에 놓여요 · 블록 끝 가까이 가면 붙어요 · Esc 로 그만', 'Click the canvas to place it · move near a block end to attach · Esc to cancel'));
  stage.append(title, holder, carryHint);
  // 끌어 놓기 — 팔레트 블록을 그림 위에 놓으면 그 자리에
  // 끄는 동안 — 앞 · 뒤 끝 가까이 오면 회색 그림자, 놓으면 그 자리에 붙음
  let dragShape: { thing: NewThing; shape: { w: number; h: number; seq: number } | null } | null = null;
  const shapeOf = (t: NewThing) => {
    if (dragShape?.thing !== t) {
      let shape: { w: number; h: number; seq: number } | null = null;
      try {
        shape = newShape(t);
      } catch {
        shape = null;
      }
      dragShape = { thing: t, shape };
    }
    return dragShape.shape;
  };
  holder.addEventListener('dragover', (e) => {
    if (!e.dataTransfer?.types.includes('application/x-ev3-thing')) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    if (dv && paletteDrag && paletteDrag.kind !== 'start') dv.snapNew(e.clientX, e.clientY, shapeOf(paletteDrag));
  });
  holder.addEventListener('dragleave', (e) => {
    if (!holder.contains(e.relatedTarget as globalThis.Node | null)) dv?.clearGhost();
  });
  holder.addEventListener('drop', (e) => {
    const raw = e.dataTransfer?.getData('application/x-ev3-thing');
    if (!raw || !dv || !current?.program) return;
    e.preventDefault();
    e.stopPropagation();
    const thing = JSON.parse(raw) as NewThing;
    if (thing.kind === 'start') {
      // 시작 블록은 아무 데나 — 놓은 자리에 새 실행 줄(다른 시작 블록과 동시에 실행)
      dv.clearGhost();
      const pt = dv.pointAt(e.clientX, e.clientY);
      return edit(() => addStart(proj, current!, { x: pt.x - 20, y: pt.y - 42 }), (id) => {
        if (typeof id === 'string') redraw(id);
      });
    }
    placeAt(thing, e.clientX, e.clientY);
  });

  /** 팔레트 블록을 그 자리에 — 앞 · 뒤 끝 가까이면 붙이고, 아니면 잇지 않고 꺼내 둠(EV3 Lab 처럼) */
  function placeAt(thing: NewThing, cx: number, cy: number) {
    if (!dv || !current?.program) return;
    const shape = shapeOf(thing);
    const where = thing.kind === 'start' ? null : dv.snapNew(cx, cy, shape);
    dv.clearGhost();
    const pt = dv.pointAt(cx, cy);
    // 마우스가 블록 왼쪽 위에서 조금 안쪽을 쥔 것처럼
    const at = { x: pt.x - 20, y: pt.y - (shape ? Math.min(shape.seq, 42) : 42) };
    edit(() => (where ? insertAt(proj, current!, where, thing) : insertLoose(proj, current!, at, thing)), (id) => {
      if (typeof id === 'string') redraw(id);
      if (!where && thing.kind !== 'start') say(L('잇지 않고 놓았어요 — 끌어 붙여야 실행돼요', 'Placed unlinked — drag it onto the sequence so it runs'));
    });
  }

  // ── 들고 다니기: 팔레트 블록을 누르면 마우스를 따라오고, 캔버스를 누르면 그 자리에 놓임(Esc · 오른쪽 단추 = 그만)
  let carry: { thing: NewThing; float: HTMLElement; tile: HTMLElement } | null = null;
  const endCarry = () => {
    if (!carry) return;
    carry.float.remove();
    carry.tile.classList.remove('carrying');
    carry = null;
    holder.classList.remove('carry-on');
    carryHint.hidden = true;
    dv?.clearGhost();
  };
  const startCarry = (thing: NewThing, tile: HTMLElement, cx?: number, cy?: number) => {
    const same = carry?.tile === tile;
    endCarry();
    if (same) return; // 같은 블록을 다시 누르면 내려놓기 그만
    const float = tile.cloneNode(true) as HTMLElement;
    float.className = 'pb-tile carry-float';
    float.removeAttribute('title');
    document.body.append(float);
    if (cx !== undefined && cy !== undefined) moveFloat(float, cx, cy);
    tile.classList.add('carrying');
    holder.classList.add('carry-on');
    carry = { thing, float, tile };
    carryHint.hidden = false;
  };
  const moveFloat = (f: HTMLElement, cx: number, cy: number) => {
    f.style.left = `${cx + 12}px`;
    f.style.top = `${cy + 12}px`;
  };
  window.addEventListener('pointermove', (e) => {
    if (!carry) return;
    if (!root.isConnected) return endCarry();
    moveFloat(carry.float, e.clientX, e.clientY);
    const over = holder.contains(e.target as globalThis.Node);
    if (over && dv && carry.thing.kind !== 'start') dv.snapNew(e.clientX, e.clientY, shapeOf(carry.thing));
    else dv?.clearGhost();
  });
  // 캔버스를 누름 = 놓기 (블록 고르기 · 끌기보다 먼저 가로챔)
  holder.addEventListener('pointerdown', (e) => {
    if (!carry || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  holder.addEventListener('click', (e) => {
    if (!carry) return;
    e.preventDefault();
    e.stopPropagation();
    const thing = carry.thing;
    endCarry();
    placeAt(thing, e.clientX, e.clientY);
  }, true);
  holder.addEventListener('contextmenu', (e) => {
    if (!carry) return;
    e.preventDefault();
    endCarry();
  });
  window.addEventListener('keydown', (e) => {
    if (carry && e.key === 'Escape') {
      endCarry();
    }
  });
  // 캔버스 · 팔레트 밖을 누르면 그만
  window.addEventListener('pointerdown', (e) => {
    if (!carry) return;
    const t = e.target as globalThis.Node;
    if (holder.contains(t) || carry.tile.parentElement?.parentElement?.contains(t)) return;
    endCarry();
  }, true);
  detailCol.append(detail, portPanel({ toast: (m) => (opts.toast ?? alert)(m) }));
  root.append(side, stage, detailCol);

  let current: ProgramEntry | undefined;
  let dv: DiagramView | null = null;
  const fileLabel = h('div', { class: 'proj-file' }, proj.fileName + (proj.dirty ? L(' · 저장 안 함', ' · unsaved') : ''));
  const saveBtn = h('button', { type: 'button', class: 'btn btn-sm btn-save', title: L('.ev3 파일로 저장 (⌘/Ctrl + S)', 'Save as .ev3 file (⌘/Ctrl + S)') }, L('💾 저장', '💾 Save')) as HTMLButtonElement;
  const guard = (e: BeforeUnloadEvent) => {
    if (!proj.dirty) return;
    e.preventDefault();
    e.returnValue = '';
  };
  window.addEventListener('beforeunload', guard);
  const showDirty = () => {
    saveBtn.classList.toggle('on', !!proj.dirty);
    fileLabel.textContent = proj.fileName + (proj.dirty ? L(' · 저장 안 함', ' · unsaved') : '');
  };
  const doSave = async () => {
    try {
      const drop = filesForSave(proj).dropped;
      const n = await saveProject(proj);
      const more = drop.length ? L(` — 안 쓰는 그림 · 소리 ${drop.length}개는 뺐어요`, ` — left out ${drop.length} unused image/sound file(s)`) : '';
      if (n) (opts.toast ?? alert)(L(`저장했어요: ${n}`, `Saved: ${n}`) + more);
    } catch (e) {
      (opts.toast ?? alert)((e as Error).message || L('저장하지 못했어요.', 'Could not save.'));
    }
    showDirty();
  };
  saveBtn.addEventListener('click', doSave);
  const keys = (e: KeyboardEvent) => {
    if (!root.isConnected) return document.removeEventListener('keydown', keys);
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      doSave();
    }
  };
  document.addEventListener('keydown', keys);
  /** 마지막 컴파일 오류(프로그램을 바꿔 열어도 빨간 표시) */
  let problems: Problem[] = [];
  const markProblems = () => {
    if (!dv || !current) return;
    dv.mark(new Set(problems.filter((p) => p.program === current!.file && p.ref).map((p) => p.ref!)));
  };
  /** 값을 바꾸면 지난 컴파일 오류 표시는 지움 */
  const problemsStale = () => {
    if (!problems.length) return;
    problems = [];
    markProblems();
  };
  const run = runPanel({
    checkNames: () => {
      const e = current;
      if (!e) return true;
      /** 영어 이름 물어보기 — 취소면 null */
      const ask = (what: 'project' | 'program', now: string): string | null => {
        let v = now.replace(/[^A-Za-z0-9 _\-.()]/g, '').trim() || (what === 'project' ? 'My Project' : 'Program');
        for (;;) {
          const msg = what === 'project'
            ? L(`프로젝트 이름 '${now}' 은 EV3 브릭에서 실행되지 않아요. 영어 이름을 넣어 주세요 (영문 · 숫자 · 띄어쓰기 · _ - . ( ), 32자까지)`, `The project name '${now}' can't run on the EV3 brick. Please enter an English name (letters, numbers, spaces, _ - . ( ), up to 32 characters)`)
            : L(`프로그램 이름 '${now}' 은 EV3 브릭에서 실행되지 않아요. 영어 이름을 넣어 주세요 (영문 · 숫자 · 띄어쓰기 · _ - . ( ), 32자까지)`, `The program name '${now}' can't run on the EV3 brick. Please enter an English name (letters, numbers, spaces, _ - . ( ), up to 32 characters)`);
          const r = prompt(msg, v);
          if (r === null) return null;
          if (ev3NameOk(r)) return r.trim();
          v = r;
        }
      };
      let go = e.file;
      let changed = false;
      try {
        if (!ev3NameOk(proj.title)) {
          const n = ask('project', proj.title);
          if (n === null) return false;
          renameProject(proj, n);
          changed = true;
        }
        if (!e.myBlock && !ev3NameOk(e.name)) {
          const n = ask('program', e.name);
          if (n === null) return false;
          go = renameProgram(proj, e, n).file;
          changed = true;
        }
      } catch (err) {
        say((err as Error).message);
        return false;
      }
      if (changed) {
        // 이름이 바뀌면 화면을 새로 그림 — 한 번 더 누르면 실행
        window.removeEventListener('beforeunload', guard);
        if (opts.reopen) opts.reopen(go);
        say(L('영어 이름으로 바꿨어요 — 다시 눌러 실행해 주세요', 'Renamed to English — click again to run'));
        return false;
      }
      return true;
    },
    proj,
    support: opts.support,
    toast: opts.toast ?? ((m) => alert(m)),
    current: () => current,
    showDetail: (...kids) => put(detail, ...kids),
    onProblems: (ps) => {
      problems = ps;
      markProblems();
    },
    goTo: (p) => {
      const e = proj.programs.find((x) => x.file === p.program);
      if (e && e !== current) open(e, true);
      if (p.ref) dv?.reveal(p.ref);
    },
  });
  title.append(run.el);
  const items = new Map<ProgramEntry, HTMLElement>();

  // ── 고치기(블록 넣기 · 삭제 · 되돌리기)
  /** 고른 것 — 블록 · 루프 · 스위치 */
  let picked: Node | null = null;
  const undo = undoStackOf(proj);
  const say = opts.toast ?? ((m: string) => alert(m));
  const addBtn = h('button', { type: 'button', class: 'btn btn-sm', title: L('고른 블록 뒤에 넣어요 (안 고르면 맨 끝)', 'Insert after the selected block (or at the end if none)') }, L('🔍 찾아 넣기', '🔍 Add block')) as HTMLButtonElement;
  const delBtn = h('button', { type: 'button', class: 'btn btn-sm btn-ghost', title: L('고른 블록 삭제 (Delete)', 'Delete selected blocks (Delete)'), disabled: true }, L('🗑 삭제', '🗑 Delete')) as HTMLButtonElement;
  const undoBtn = h('button', { type: 'button', class: 'btn btn-sm btn-ghost', title: L('되돌리기 (⌘/Ctrl + Z)', 'Undo (⌘/Ctrl + Z)'), disabled: !undo.length }, L('↶ 되돌리기', '↶ Undo')) as HTMLButtonElement;
  const pyBtn = opts.toPython
    ? h('button', {
        type: 'button',
        class: 'btn btn-sm btn-ghost btn-topy',
        title: L('이 프로그램을 파이썬 글로 바꿔 파이썬 편집기에서 열어요 — 블록 프로젝트는 그대로 남아요', 'Convert this program to Python and open it in the Python editor — the block project stays as it is'),
        onclick: () => {
          if (!current?.program) return;
          if (current.myBlock) return say(L('마이 블록은 그 블록을 쓰는 프로그램을 바꾸면 함수로 함께 바뀌어요.', 'A My Block is converted as a function together with the program that uses it.'));
          opts.toPython!(current.file);
        },
      }, L('🐍 파이썬으로 바꾸기', '🐍 Convert to Python'))
    : null;
  title.append(h('div', { class: 'editbar' }, addBtn, delBtn, undoBtn, pyBtn));
  const setPicked = (n: Node | null) => {
    picked = n;
    delBtn.disabled = !n || (n.kind === 'block' && ((n.tag === 'StartBlock' && (current?.program?.root.nodes.filter((x) => x.kind === 'block' && x.tag === 'StartBlock').length ?? 0) < 2) || !current || !findNode(current, n.id)));
  };
  /** 고치기 하나 — 실패하면 아무것도 바뀌지 않음 */
  function edit(f: () => string | void, after?: (id: string | void) => void) {
    if (!current?.program) return;
    const snap = new Map(proj.files);
    try {
      const r = f();
      remember(snap, current.file);
      undoBtn.disabled = false;
      problemsStale();
      showDirty();
      redraw();
      after?.(r);
    } catch (e) {
      if (!(e instanceof EditError && !e.message)) say(e instanceof EditError ? e.message : L(`고치지 못했어요: ${(e as Error).message}`, `Could not edit: ${(e as Error).message}`));
      if (!(e instanceof EditError)) console.error(e);
    }
  }
  /** 되돌리기에 넣기 — 고치기 전 파일 목록 */
  function remember(snap: Map<string, Uint8Array>, at: string) {
    undo.push({ files: snap, at });
    if (undo.length > 100) undo.shift();
    undoBtn.disabled = false;
  }
  /** 화면을 새로 여는 고치기(마이 블록 만들기 · 칸 넣기 · 빼기 · 순서) — 되돌릴 수 있게 */
  function wholeEdit(at: string, f: () => void) {
    const snap = new Map(proj.files);
    f();
    remember(snap, at);
  }
  /** 여러 개에 같은 일을 — 하나라도 안 되면 처음으로 되돌림(되돌리기 한 번) */
  function many(ids: string[], f: (n: Node) => void) {
    if (!current || !ids.length) return;
    const entry = current;
    const before = proj.files.get(entry.file)!;
    edit(() => {
      try {
        for (const id of ids) {
          const n = findNode(entry, id);
          if (n) f(n); // 앞에서 지운 반복 안에 들었던 것은 이미 없음
        }
      } catch (e) {
        restore(proj, entry, before);
        throw e;
      }
    });
  }
  function redraw(selectId?: string) {
    if (!current) return;
    const view = dv?.view();
    open(current, false, view);
    if (selectId) {
      const n = findNode(current, selectId);
      if (n && n.kind === 'block') {
        dv?.select(n);
        showBlock(n);
        setPicked(n);
      } else if (n && (n.kind === 'loop' || n.kind === 'switch')) {
        dv?.selectStruct(n);
        showStruct(n);
        setPicked(n);
      }
    }
  }
  function findNode(e: ProgramEntry, id: string): Node | undefined {
    const walk = (nodes: Node[]): Node | undefined => {
      for (const n of nodes) {
        if (n.id === id && n.kind !== 'seq') return n;
        if (n.kind === 'loop') {
          const r = walk(n.body.nodes);
          if (r) return r;
        } else if (n.kind === 'switch') for (const c of n.cases) {
          const r = walk(c.nodes);
          if (r) return r;
        }
      }
      return undefined;
    };
    return e.program ? walk(e.program.root.nodes) : undefined;
  }
  function insert(where: Where | null, title = L('넣을 블록 고르기', 'Choose a block to add')) {
    if (!current?.program) return;
    openPalette(title, (thing: NewThing) =>
      edit(() => {
        const e = current!;
        if (where) return insertAt(proj, e, where, thing);
        const after = picked && picked.kind !== 'seq' ? picked : lastInChain(e.program!);
        if (!after) throw new EditError(L('넣을 자리가 없어요 — 시작 블록이 없는 프로그램이에요', 'Nowhere to insert — this program has no start block'));
        return insertAfter(proj, e, after, thing);
      }, (id) => {
        if (typeof id === 'string') redraw(id);
      }),
    );
  }
  addBtn.addEventListener('click', () => insert(null));
  const pickThing = (thing: NewThing, tile: HTMLElement) => {
    if (!current?.program) return say(L('프로그램을 먼저 열어 주세요', 'Open a program first'));
    const r = tile.getBoundingClientRect();
    startCarry(thing, tile, r.x + r.width / 2, r.y + r.height / 2);
  };
  stage.append(paletteBar({
    onPick: pickThing,
    myBlocks: [...mine],
    myThing: (name) => myBlockThing(proj, proj.programs.find((p) => p.myBlock && p.name === name)!.file),
  }));
  const doDelete = () => {
    const n = picked;
    if (!n || delBtn.disabled) return;
    edit(() => deleteNode(proj, current!, n), () => setPicked(null));
  };
  delBtn.addEventListener('click', doDelete);
  const doUndo = () => {
    const u = undo.pop();
    if (!u) return;
    undoBtn.disabled = !undo.length;
    // 바뀐 파일 — 프로그램 파일 하나면 그것만 되돌리고, 여럿(마이 블록 · 그림 · 소리 · 변수 …)이면 프로젝트를 다시 짬
    const keys = new Set([...u.files.keys(), ...proj.files.keys()]);
    const changed = [...keys].filter((k) => u.files.get(k) !== proj.files.get(k));
    const one = changed.length === 1 ? proj.programs.find((e) => e.file === changed[0] && e.program) : undefined;
    if (one && u.files.has(one.file)) {
      restore(proj, one, u.files.get(one.file)!);
      problemsStale();
      showDirty();
      setPicked(null);
      if (one === current) redraw();
      else open(one);
      return;
    }
    if (!changed.length) return;
    const re = buildProject(new Map(u.files), proj.fileName);
    proj.files = re.files;
    proj.programs = re.programs;
    proj.variables = re.variables;
    proj.sounds = re.sounds;
    proj.images = re.images;
    proj.others = re.others;
    proj.dirty = true;
    if (opts.reopen) {
      window.removeEventListener('beforeunload', guard);
      opts.reopen(proj.programs.some((e) => e.file === u.at) ? u.at : current?.file ?? u.at);
    }
  };
  undoBtn.addEventListener('click', doUndo);
  const editKeys = (e: KeyboardEvent) => {
    if (!root.isConnected) return document.removeEventListener('keydown', editKeys);
    const t = e.target as HTMLElement;
    if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      doUndo();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && picked) {
      e.preventDefault();
      doDelete();
    }
  };
  document.addEventListener('keydown', editKeys);

  // ── 왼쪽 목록
  const all = supportStats(proj);
  const programs = proj.programs.filter((e) => !e.myBlock);
  const blocks = proj.programs.filter((e) => e.myBlock);
  const listOf = (es: ProgramEntry[]) =>
    h('ul', { class: 'list' }, ...es.map((e) => {
      const st = e.program ? supportStats(proj, e) : null;
      const li = h('li', {},
        h('button', { type: 'button', class: 'item', onclick: () => open(e) },
          h('span', { class: 'item-name' }, e.name),
          e.error ? h('span', { class: 'tag tag-err' }, L('열 수 없음', 'Cannot open')) : st && st.supported < st.total ? h('span', { class: 'tag tag-warn' }, L(`미지원 ${st.total - st.supported}`, `Unsupported ${st.total - st.supported}`)) : null,
        ),
        e.myBlock ? null : h('button', { type: 'button', class: 'rename-btn', title: L('이름 바꾸기', 'Rename'), 'aria-label': L(`${e.name} 이름 바꾸기`, `Rename ${e.name}`), onclick: () => {
          const name = prompt(L('프로그램 이름', 'Program name'), e.name);
          if (!name || name.trim() === e.name) return;
          try {
            const wasCurrent = current === e;
            const ne = renameProgram(proj, e, name);
            window.removeEventListener('beforeunload', guard);
            const go = wasCurrent || !current ? ne.file : current.file;
            if (opts.reopen) opts.reopen(go);
          } catch (err) {
            say((err as Error).message);
          }
        } }, '✎'),
      );
      items.set(e, li);
      return li;
    }));
  const section = (name: string, n: number, body: HTMLElement | null, open = true) =>
    n ? h('details', { class: 'sec', open }, h('summary', {}, `${name} `, h('span', { class: 'count' }, String(n))), body) : null;
  /** 변수 목록 — 블록에서 새 변수를 추가하면 다시 그림 */
  const varsBox = h('div', { class: 'vars-box' });
  function refreshVars() {
    put(varsBox, section(L('변수', 'Variables'), proj.variables.length,
      h('ul', { class: 'list plain' }, ...proj.variables.map((v) => h('li', {}, h('span', {}, v.name), h('span', { class: 'muted' }, VAR_TYPE[v.type] ?? v.type))))));
  }
  refreshVars();
  // 그림 · 소리 — 이 프로젝트 파일 + 보관함(EV3 Lab 에서 가져온 것) 수
  const mediaBox = h('div', { class: 'media-box' });
  function refreshMedia() {
    void mediaList().then((lib) => {
      // 맥: 보관함이 비었으면 연결 도우미가 이 맥의 EV3 Lab 에서 읽어 줌(한 번)
      if (!lib.length) void mediaFromHelper().then((n) => { if (n) refreshMedia(); });
      const nI = lib.filter((x) => x.kind === 'rgf').length;
      const nS = lib.filter((x) => x.kind === 'rsf').length;
      put(mediaBox,
        section(L('소리 파일', 'Sound files'), proj.sounds.length, h('ul', { class: 'list plain' }, ...proj.sounds.map((n) => h('li', {}, n))), false),
        section(L('그림 파일', 'Image files'), proj.images.length, h('ul', { class: 'list plain' }, ...proj.images.map((n) => h('li', {}, n))), false),
        h('div', { class: 'media-lib' },
          h('p', { class: 'muted small' }, lib.length
            ? L(`EV3 Lab 보관함: 그림 ${nI} · 소리 ${nS} — 화면 표시 · 소리 블록의 파일 칸을 누르면 골라요`, `EV3 Lab library: ${nI} images · ${nS} sounds — click the file slot of a Display or Sound block to pick`)
            : L('EV3 Lab 그림 · 소리를 가져오면 화면 표시 · 소리 블록에서 골라 쓸 수 있어요', 'Import EV3 Lab images and sounds to pick them in Display and Sound blocks')),
          importButton(refreshMedia, 'btn btn-sm btn-ghost'),
          lib.length ? null : importGuide()),
      );
    });
  }
  refreshMedia();
  add(side, 
    h('div', { class: 'proj-head' },
      h('div', { class: 'proj-btns' },
        h('button', { type: 'button', class: 'btn btn-sm btn-ghost back', onclick: () => { if (!proj.dirty || confirm(L('저장하지 않은 수정이 있어요. 그래도 나갈까요?', 'You have unsaved changes. Leave anyway?'))) { window.removeEventListener('beforeunload', guard); onClose(); } } }, L('← 처음으로', '← Home')),
        saveBtn,
      ),
      h('div', { class: 'proj-title-row' },
        h('h1', { class: 'proj-title', title: proj.fileName }, proj.title),
        h('button', { type: 'button', class: 'rename-btn', title: L('프로젝트 이름 바꾸기', 'Rename project'), 'aria-label': L('프로젝트 이름 바꾸기', 'Rename project'), onclick: () => {
          const name = prompt(L('프로젝트 이름 (저장할 파일 이름도 바뀌어요)', 'Project name (the saved file name changes too)'), proj.title);
          if (!name || name.trim() === proj.title) return;
          try {
            renameProject(proj, name);
            window.removeEventListener('beforeunload', guard);
            if (opts.reopen) opts.reopen(current?.file ?? '');
          } catch (err) {
            say((err as Error).message);
          }
        } }, '✎'),
      ),
      fileLabel,
    ),
    statBox(all, L('이 프로젝트 지원률', 'Project support')),
    section(L('프로그램', 'Programs'), programs.length, listOf(programs)),
    h('button', { type: 'button', class: 'btn btn-sm btn-ghost add-prog', onclick: () => {
      const name = prompt(L('새 프로그램 이름', 'New program name'), `Program ${proj.programs.filter((x) => !x.myBlock).length + 1}`);
      if (!name) return;
      try {
        const e = addProgram(proj, name);
        window.removeEventListener('beforeunload', guard);
        if (opts.reopen) opts.reopen(e.file);
        else open(e);
      } catch (err) {
        say((err as Error).message);
      }
    } }, L('＋ 새 프로그램', '＋ New program')),
    section(L('내 블록', 'My Blocks'), blocks.length, listOf(blocks)),
    varsBox,
    mediaBox,
    section(L('그 밖의 파일 (그대로 둠)', 'Other files (kept as is)'), proj.others.length, h('ul', { class: 'list plain' }, ...proj.others.map((n) => h('li', { class: 'muted' }, n))), false),
  );

  // ── 오른쪽 설명
  function showProgramInfo(e: ProgramEntry) {
    const st = supportStats(proj, e);
    put(detail, 
      h('h2', {}, e.myBlock ? L('내 블록', 'My Block') : L('프로그램', 'Program')),
      h('p', { class: 'muted' }, L('블록을 누르면 설정 값이 여기에 나와요. 내 블록은 두 번 누르면 열려요.', 'Click a block to see its settings here. Double-click a My Block to open it.')),
      e.myBlock ? mbParamsBox(e) : null,
      statBox(st, L('이 프로그램 지원률', 'Program support')),
      h('p', { class: 'hint' }, L('블록 옮기기: 위쪽 진한 색 띠를 끌기(반복은 왼쪽 횟수 블록의 띠나 위 테두리) · 여러 개 고르기: 빈 곳을 끌기(Delete 로 지우기) · 화면 움직이기: Ctrl + 끌기 또는 스크롤 · 확대: ⌘/Ctrl + 스크롤 · 한눈에: 맞춤', 'Move a block: drag its dark top strip (for loops, the strip of the left count block or the top border) · Select several: drag on empty space (Delete removes them) · Pan: Ctrl + drag or scroll · Zoom: ⌘/Ctrl + scroll · Fit: Fit')),
    );
  }

  /** 그림 · 소리 고르기 창 — 보관함에서 고르면 그 파일을 프로젝트에 넣고 칸에 이름 */
  function openMedia(at: DOMRect, t: Term, kind: MediaKind, done: () => void) {
    let close = () => {};
    const body = mediaPicker(kind, t.value ?? '', {
      projectFiles: (k) => (k === 'rgf' ? proj.images : proj.sounds).map((f) => ({ file: f, bytes: proj.files.get(f)! })).filter((x) => !!x.bytes),
      pick: (name, item) => {
        close();
        edit(() => {
          if (item) addMediaFile(proj, item.file, item.bytes);
          setParam(proj, current!, t, name);
        }, () => {
          done();
          refreshMedia();
        });
      },
    });
    close = popover(at, body, 'pop-media');
  }
  /** 오른쪽 칸의 그림 · 소리 칸 — 지금 것(그림 미리보기) + 고르기 */
  function mediaField(b: BlockNode, t: Term, kind: MediaKind): HTMLElement {
    const name = t.value ?? '';
    const f = (kind === 'rgf' ? proj.images : proj.sounds).find((x) => x.replace(/\.(rgf|rsf)$/i, '').toLowerCase() === name.toLowerCase());
    const bytes = f ? proj.files.get(f) : mediaFind(kind, name)?.bytes;
    const btn = h('button', { type: 'button', class: 'btn btn-sm media-field', title: kind === 'rgf' ? L('그림 고르기', 'Pick an image') : L('소리 고르기', 'Pick a sound') },
      kind === 'rgf' && bytes ? rgfCanvas(bytes, 0.35) : null, h('span', {}, name || '—'), h('span', { class: 'muted' }, ' ▾'));
    btn.addEventListener('click', () => openMedia(btn.getBoundingClientRect(), t, kind, () => { redraw(b.id); }));
    const warn = !f && name ? h('div', { class: 'hint' }, bytes ? L('고르면 프로젝트에 넣어요', 'Picking it adds it to the project') : L('이 프로젝트에 없는 파일이에요 — 브릭에서 나오지 않아요', 'This file is not in the project — it will not play on the brick')) : null;
    return h('div', {}, btn, warn);
  }

  /** 내 블록 칸(입력 · 출력) 목록 · 넣기 · 빼기 */
  function mbParamsBox(e: ProgramEntry): HTMLElement {
    let ps: ReturnType<typeof myBlockParams> = [];
    try { ps = myBlockParams(proj, e.file); } catch { /* 정의 없음 */ }
    const after = (msg: string) => {
      window.removeEventListener('beforeunload', guard);
      say(msg);
      if (opts.reopen) opts.reopen(e.file);
    };
    const nameInp = h('input', { type: 'text', class: 'input input-sm', placeholder: L('칸 이름', 'Name'), maxlength: '30', 'aria-label': L('새 칸 이름', 'New parameter name') }) as HTMLInputElement;
    const dirSel = h('select', { class: 'input input-sm', 'aria-label': L('입력 · 출력', 'Input or output') },
      h('option', { value: 'in' }, L('입력', 'Input')), h('option', { value: 'out' }, L('출력', 'Output'))) as HTMLSelectElement;
    const typeSel = h('select', { class: 'input input-sm', 'aria-label': L('종류', 'Type') },
      ...PARAM_TYPES.map((t) => h('option', { value: t }, paramTypeLabel(t)))) as HTMLSelectElement;
    const add = () => {
      try {
        wholeEdit(e.file, () => addMyBlockParam(proj, e.file, { name: nameInp.value, dir: dirSel.value as 'in' | 'out', type: typeSel.value }));
        after(L(`'${nameInp.value.trim()}' 칸을 넣었어요 — 안에 생긴 칸 블록을 와이어로 이어 쓰세요`, `Added '${nameInp.value.trim()}' — wire up the new parameter block inside`));
      } catch (err) {
        say((err as Error).message);
      }
    };
    nameInp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') add(); ev.stopPropagation(); });
    return h('div', { class: 'mb-pbox' },
      h('h3', {}, L('칸 (입력 · 출력)', 'Parameters (inputs · outputs)')),
      ps.length
        ? h('table', { class: 'ptable' }, ...ps.map((q) => h('tr', {},
            h('th', {}, q.dir === 'Input' ? L('입력', 'Input') : L('출력', 'Output')),
            h('td', {}, q.name),
            h('td', { class: 'muted' }, paramTypeLabel(q.type || 'Single')),
            h('td', { class: 'mb-ord' }, ...([-1, 1] as const).map((dl) => {
              const same = ps.filter((x) => x.dir === q.dir);
              const k = same.indexOf(q);
              return h('button', {
                type: 'button', class: 'btn btn-sm btn-ghost', disabled: dl < 0 ? k === 0 : k === same.length - 1,
                title: dl < 0 ? L('앞으로', 'Move up') : L('뒤로', 'Move down'),
                onclick: () => {
                  try {
                    wholeEdit(e.file, () => moveMyBlockParam(proj, e.file, q.name, dl));
                    after(L(`'${q.name}' 칸 순서를 바꿨어요`, `Moved '${q.name}'`));
                  } catch (err) {
                    say((err as Error).message);
                  }
                },
              }, dl < 0 ? '▲' : '▼');
            })),
            h('td', {}, h('button', { type: 'button', class: 'btn btn-sm btn-ghost', title: L('이 칸 삭제', 'Delete this parameter'), onclick: () => {
              if (!confirm(L(`'${q.name}' 칸을 삭제할까요? 이 마이 블록을 쓰는 블록에서도 그 칸과 이어진 와이어가 끊겨요.`, `Delete the parameter '${q.name}'? Wires connected to it in blocks that use this My Block will be cut.`))) return;
              try {
                wholeEdit(e.file, () => removeMyBlockParam(proj, e.file, q.name));
                after(L(`'${q.name}' 칸을 삭제했어요`, `Deleted '${q.name}'`));
              } catch (err) {
                say((err as Error).message);
              }
            } }, '✕')),
          )))
        : h('p', { class: 'muted small' }, L('아직 칸이 없어요.', 'No parameters yet.')),
      h('div', { class: 'mb-padd' }, dirSel, typeSel, nameInp,
        h('button', { type: 'button', class: 'btn btn-sm', onclick: add }, L('＋ 칸 추가', '＋ Add'))),
      h('p', { class: 'hint' }, L('▲▼ 로 칸 순서를 바꿔요(입력끼리 · 출력끼리). ', 'Use ▲▼ to reorder (inputs among inputs, outputs among outputs). ') + L('칸을 넣으면 마이 블록 안에 칸 블록이 생겨요 — 입력 칸은 값을 내보내고, 출력 칸은 값을 받아요. 이 마이 블록을 쓰는 블록에도 칸이 생겨요.', 'Adding a parameter creates a parameter block inside the My Block — an input sends its value out, an output takes a value in. Blocks that use this My Block get the new parameter too.')),
    );
  }

  function showBlock(b: BlockNode) {
    const info = lookupBlock(b.target, mine);
    const pvs = paramViews(b);
    const ins = pvs.filter((p) => p.dir === 'in');
    const outs = pvs.filter((p) => p.dir === 'out');
    const fam = info.supported ? info.family : 'Unknown';
    put(detail, 
      h('div', { class: 'd-head' },
        h('span', { class: 'chip', style: `background:${FAMILY_COLOR[fam]}` }, familyKo(fam)),
        info.supported ? null : h('span', { class: 'chip chip-no' }, L('미지원', 'Unsupported')),
      ),
      h('h2', {}, info.name),
      info.mode ? h('div', { class: 'd-mode' }, info.mode) : null,
      info.why ? h('p', { class: 'warn' }, info.why) : null,
      h('p', { class: 'd-sum' }, summary(b, mine)),
      b.tag !== 'StartBlock' && info.supported ? mbBtn([b]) : null,
      ins.length ? h('h3', {}, L('설정 값', 'Settings')) : null,
      ins.length ? h('table', { class: 'ptable' }, ...ins.map((p) => {
        const t = b.terms.find((x) => x.param && x.id === p.id);
        const vty = info.def?.group === 'Variable' && t && t.id === 'name' ? varTypeOfVix(b.target) : null;
        const mk = t && current ? mediaKindFor(b, t) : null;
        const ed = mk && t ? mediaField(b, t, mk) : vty && t && current && !p.wired ? varSelect(b, t, vty) : t && current ? paramEditor(p, t, (v) => {
          setParam(proj, current!, t, v);
          dv?.refresh();
          showDirty();
          problemsStale();
        }) : null;
        const wp = t ? wirePick(b, t) : null;
        // 색 모음(체크 여러 개)은 넓게 — 이름 아래 한 줄 전체
        if (ed?.classList.contains('cset')) return h('tr', {}, h('td', { colspan: '2', class: 'cset-row' }, h('div', { class: 'cset-lab' }, p.label, h('span', { class: 'muted small' }, L(' (여러 개 체크)', ' (check several)'))), ed, wp));
        return h('tr', {}, h('th', {}, p.label), h('td', { class: p.wired ? 'wired' : '' }, ed ?? (p.text || '—'), wp));
      })) : null,
      outs.length ? h('h3', {}, L('내보내는 값', 'Outputs')) : null,
      outs.length ? h('table', { class: 'ptable' }, ...outs.map((p) => h('tr', {}, h('th', {}, p.label), h('td', { class: 'muted' }, p.text || L('쓰지 않음', 'unused'))))) : null,
      info.myBlock && info.supported
        ? h('button', { type: 'button', class: 'btn btn-sm', onclick: () => {
            const e = proj.programs.find((x) => x.myBlock && x.name === info.myBlock);
            if (e) open(e);
          } }, L(`‘${info.myBlock}’ 열기`, `Open ‘${info.myBlock}’`))
        : null,
      b.note ? h('p', { class: 'note-t' }, L(`메모: ${b.note}`, `Note: ${b.note}`)) : null,
      h('p', { class: 'raw' }, b.target),
    );
  }

  /** keepDetail: 오류 목록에서 왔으면 오른쪽 칸(오류 목록)을 그대로 둠 */
  function open(e: ProgramEntry, keepDetail = false, view?: { vx: number; vy: number; k: number }) {
    if (e !== current) setPicked(null);
    if (current) items.get(current)?.classList.remove('on');
    current = e;
    items.get(e)?.classList.add('on');
    put(titleText, h('span', { class: 'kind' }, e.myBlock ? L('내 블록', 'My Block') : L('프로그램', 'Program')), h('b', {}, e.name));
    run.refresh();
    dv = null;
    put(holder);
    if (!e.program) {
      holder.append(h('div', { class: 'empty' }, h('p', {}, L('이 프로그램을 읽지 못했어요.', 'Could not read this program.')), h('p', { class: 'muted' }, e.error ?? '')));
      put(detail, );
      return;
    }
    dv = diagramView(e.program, {
      myBlocks: mine,
      view,
      onSelect: (b) => {
        setPicked(b);
        if (b) showBlock(b);
        else showProgramInfo(e);
      },
      onSelectStruct: (n) => {
        setPicked(n);
        showStruct(n);
      },
      onRunStart: (b) => run.runStart(b.id),
      onRenameLoop: (n) => {
        setPicked(n);
        showStruct(n);
        const inp = detail.querySelector<HTMLInputElement>('.loop-rename');
        if (inp) {
          inp.focus();
          inp.select();
        }
      },
      onDefaultCase: (sw, caseId) => {
        const keep = sw.id;
        edit(() => setDefaultCase(proj, current!, sw, caseId), () => redraw(keep));
      },
      onMove: (n, dx, dy) => edit(() => moveNode(proj, current!, n, dx, dy)),
      onMoveMany: (ns, dx, dy) => many(ns.map((n) => n.id), (n) => moveNode(proj, current!, n, dx, dy)),
      onMulti: (ns) => { if (ns.length) showMulti(ns); },
      onDeleteMany: (ns) => many(ns.filter((n) => !(n.kind === 'block' && n.tag === 'StartBlock')).map((n) => n.id), (n) => deleteNode(proj, current!, n)),
      onCutWire: (id, rear) => edit(() => cutWire(proj, current!, id, rear)),
      onSnapPrev: (n) => {
        let same = false;
        edit(() => {
          if (!snapPrev(proj, current!, n)) {
            same = true;
            throw new EditError('');
          }
        });
        if (same) redraw();
      },
      onSeqConnect: (a, b) => edit(() => connectSeq(proj, current!, a, b), () => redraw(b.id)),
      onSnapNext: (n) => {
        let same = false;
        edit(() => {
          if (!snapNext(proj, current!, n)) {
            same = true;
            throw new EditError('');
          }
        });
        if (same) redraw();
      },
      onRelocate: (n, where) => {
        // 이미 그 자리면 바꾼 것 없이 다시 그림(끌던 그림을 제자리로)
        let same = false;
        edit(() => {
          if (!relocate(proj, current!, n, where)) {
            same = true;
            throw new EditError('');
          }
        });
        if (same) redraw();
      },
      onSlot: (b, what, at) => slot(b, what, at),
      onConnect: (src, st, dst, dt) => edit(() => wireConnect(proj, current!, src, st, dst, dt), () => redraw(dst.id)),
      onResize: (n, w, h) => edit(() => { resizeStruct(proj, current!, n, w, h); }, () => redraw(n.id)),
      onUnwire: (b, t) => edit(() => disconnect(proj, current!, b, t), () => redraw(b.id)),
      onCutTunnel: (owner, tid) => edit(() => cutTunnel(proj, current!, owner, tid), () => redraw(owner.id)),
      onTunnelConnect: (owner, tid, dst, dt) => edit(() => connectTunnel(proj, current!, owner, tid, dst, dt), () => redraw(dst.id)),
      onOpenMyBlock: (name) => {
        const t = proj.programs.find((x) => x.myBlock && x.name === name);
        if (t) open(t);
      },
    });
    holder.append(dv.el);
    markProblems();
    if (!keepDetail) showProgramInfo(e);
    setPicked(null);
  }

  /** 오른쪽 칸의 변수 고르기 — 그 꼴의 변수 + 맨 아래 '새 변수 추가' */
  function varSelect(b: BlockNode, t: Term, ty: string): HTMLElement {
    const keep = b.id;
    const names = varNamesOf(proj, ty);
    const cur = t.value ?? '';
    const NEW = '\u0000new';
    const opts: [string, string][] = names.map((n) => [n, n]);
    if (cur && !names.includes(cur)) opts.unshift([cur, cur]);
    if (!cur) opts.unshift(['', L('— 변수 고르기 —', '— Pick a variable —')]);
    opts.push([NEW, L('＋ 새 변수 추가…', '＋ Add a new variable…')]);
    const sel = h('select', { class: 'input input-sm pe' }, ...opts.map(([v, l]) => h('option', { value: v, selected: v === cur }, l))) as HTMLSelectElement;
    sel.addEventListener('change', () => {
      const v = sel.value;
      if (v === cur) return;
      if (v === NEW) {
        const name = prompt(L('새 변수 이름', 'New variable name'), '');
        if (!name || !name.trim()) {
          sel.value = cur;
          return;
        }
        edit(() => {
          const n = addVariable(proj, name, ty);
          setParam(proj, current!, t, n);
        }, () => { redraw(keep); refreshVars(); });
        return;
      }
      if (!v) return;
      edit(() => setParam(proj, current!, t, v), () => redraw(keep));
    });
    return sel;
  }

  /** 고른 블록들을 마이 블록으로 — 이름 · 칸 이름 창 */
  function makeMb(ns: Node[]) {
    const e = current;
    if (!e?.program) return;
    let plan;
    try {
      plan = planMyBlock(e, ns);
    } catch (err) {
      say((err as Error).message);
      return;
    }
    const count = plan.chain.length;
    myBlockDialog(count, plan.params, proj.programs.map((x) => x.name), (name, names, extra) => {
      let file = '';
      wholeEdit(e.file, () => { file = makeMyBlock(proj, e, ns, name, names, extra); });
      window.removeEventListener('beforeunload', guard);
      say(L(`마이 블록 '${file.replace(/\.ev3p$/, '')}' 을 만들었어요 — 팔레트 '내 블록' 탭에도 있어요`, `Created My Block '${file.replace(/\.ev3p$/, '')}' — it's also in the My Blocks palette tab`));
      if (opts.reopen) opts.reopen(e.file);
    });
  }
  const mbBtn = (ns: Node[]) => h('button', { type: 'button', class: 'btn btn-sm mb-make', title: L('고른 블록을 새 마이 블록 하나로 묶어요', 'Group the selected blocks into a new My Block'), onclick: () => makeMb(ns) }, L('🧩 마이 블록 만들기', '🧩 Create My Block'));

  /** 여러 개 골랐을 때 오른쪽 칸 */
  function showMulti(ns: Node[]) {
    const n = ns.filter((x) => !(x.kind === 'block' && x.tag === 'PairedConfigurableMethodCall')).length;
    put(detail,
      h('h2', {}, L(`${n}개 골랐어요`, `${n} selected`)),
      ns.some((x) => x.kind === 'loop' || x.kind === 'switch') ? h('p', { class: 'hint' }, L('반복 · 스위치는 안의 블록까지 함께예요.', 'Loops and switches include the blocks inside them.')) : null,
      h('p', { class: 'muted' }, L('실행 순서로 한 줄로 이어진 블록을 마이 블록 하나로 묶을 수 있어요. 끌면 함께 옮겨지고, Delete 키로 함께 지워요.', 'Blocks linked in one line of run order can be grouped into a My Block. Drag to move them together, or press Delete to delete them.')),
      mbBtn(ns),
    );
  }

  /** 블록 위 칸을 눌렀을 때 — 그 자리에 작은 창 */
  function slot(b: BlockNode, what: SlotHit, at: DOMRect) {
    if (!current?.program) return;
    const keep = b.id;
    if (what.kind === 'mode') {
      const ch = modeChoices(current.program, b);
      if (!modePopover(at, ch, b.target, (vix) => edit(() => changeMode(proj, current!, b, vix), () => redraw(keep))))
        say(L('이 블록은 모드를 바꿀 수 없어요', 'This block\'s mode cannot be changed'));
      return;
    }
    const t = what.term;
    const pv = paramViews(b).find((x) => x.id === t.id);
    if (!pv) return;
    const set = (v: string) => edit(() => setParam(proj, current!, t, v), () => redraw(keep));
    if (what.kind === 'var') {
      const ty = varTypeOfVix(b.target);
      if (!ty) return;
      varPopover(at, varNamesOf(proj, ty), t.value ?? '', set, (name) => edit(() => {
        const n = addVariable(proj, name, ty);
        setParam(proj, current!, t, n);
      }, () => { redraw(keep); refreshVars(); }));
      return;
    }
    if (what.kind === 'port') {
      if (!portPopover(at, t.value ?? '', set)) say(pv.wired ? L('와이어로 정하는 포트예요', 'This port is set by a wire') : L('이 포트는 바꿀 수 없어요', 'This port cannot be changed'));
      return;
    }
    const mk = mediaKindFor(b, t);
    if (mk) {
      openMedia(at, t, mk, () => redraw(keep));
      return;
    }
    if (!valuePopover(at, pv, t, set)) say(pv.wired ? L('와이어로 받는 값이에요 — 오른쪽 칸에서 끊을 수 있어요', 'This value comes from a wire — you can cut it in the right panel') : L('이 값은 바꿀 수 없어요', 'This value cannot be changed'));
  }

  function showStruct(n: LoopNode | SwitchNode) {
    if (n.kind === 'switch') return showSwitch(n);
    put(detail,
      h('div', { class: 'd-head' }, h('span', { class: 'chip', style: `background:${FAMILY_COLOR.FlowControl}` }, L('흐름', 'Flow'))),
      h('h2', {}, L(`반복${n.interrupt ? ' ' + n.interrupt : ''}`, `Loop${n.interrupt ? ' ' + n.interrupt : ''}`)),
      loopNameRow(n),
      mbBtn([n]),
      h('p', { class: 'muted' }, L('끝 조건은 루프 오른쪽 끝 블록을 눌러 바꿔요.', 'Change the exit condition by clicking the block at the right end of the loop.')),
      h('h3', {}, L('안에 블록 넣기', 'Add blocks inside')),
      h('button', { type: 'button', class: 'btn btn-sm', onclick: () => insert({ loopStart: n }, L('루프 안 맨 앞에 넣을 블록', 'Block to add at the start of the loop')) }, L('＋ 루프 안 맨 앞에', '＋ At start of loop')),
      h('p', { class: 'hint' }, L('위 테두리나 왼쪽 횟수 블록의 띠를 끌면 옮겨져요 · 🗑 삭제는 안의 블록까지 지워요', 'Drag the top border or the strip of the left count block to move it · 🗑 Delete also removes the blocks inside')),
    );
  }

  /** 루프 이름 칸 — Enter 나 '바꾸기'로 저장, Esc 는 되돌림 */
  function loopNameRow(n: LoopNode): HTMLElement {
    const keep = n.id;
    const inp = h('input', { type: 'text', class: 'input input-sm loop-rename', maxlength: '30', value: n.interrupt ?? '', 'aria-label': L('루프 이름', 'Loop name') }) as HTMLInputElement;
    const save = () => {
      const v = inp.value.trim();
      if (v === (n.interrupt ?? '')) return;
      let moved = 0;
      edit(() => { moved = renameLoop(proj, current!, n, v); }, () => {
        redraw(keep);
        say(moved ? L(`루프 이름을 '${v}'(으)로 바꿨어요 · 루프 끝내기 블록 ${moved}개도 함께`, `Renamed the loop to '${v}' · also updated ${moved} Loop Interrupt block(s)`) : L(`루프 이름을 '${v}'(으)로 바꿨어요`, `Renamed the loop to '${v}'`));
      });
    };
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') save();
      else if (e.key === 'Escape') inp.value = n.interrupt ?? '';
    });
    return h('div', { class: 'name-row' },
      h('label', { class: 'muted' }, L('이름', 'Name')),
      inp,
      h('button', { type: 'button', class: 'btn btn-sm', onclick: save }, L('바꾸기', 'Rename')),
    );
  }

  /** 스위치 — 칸마다 기본(동그라미) · 값 · 블록 넣기 · 지우기, 칸 더하기 */
  function showSwitch(sw: SwitchNode) {
    if (!current?.program) return;
    const kind = switchKind(current.program, sw);
    const vals = caseValues(kind);
    const keep = sw.id;
    const canEdit = kind !== 'bool';
    const rows = sw.cases.map((c) => {
      const radio = h('input', { type: 'radio', name: 'sw-def', title: L('기본 칸 — 어느 칸에도 맞지 않으면 여기로 가요', 'Default case — used when no other case matches') }) as HTMLInputElement;
      radio.checked = c.id === sw.defaultCase;
      radio.addEventListener('change', () => edit(() => setDefaultCase(proj, current!, sw, c.id), () => redraw(keep)));
      let val: HTMLElement;
      if (vals) {
        const sel = h('select', { class: 'input input-sm' }) as HTMLSelectElement;
        sel.disabled = kind === 'bool';
        const known = vals.some((v) => v.v === c.pattern);
        for (const v of known ? vals : [{ v: c.pattern, label: c.pattern }, ...vals]) {
          const usedElse = sw.cases.some((x) => x !== c && x.pattern === v.v);
          const o = h('option', { value: v.v }, v.label + (usedElse ? L(' (다른 칸)', ' (other case)') : '')) as HTMLOptionElement;
          if (usedElse) o.disabled = true;
          sel.append(o);
        }
        sel.value = c.pattern;
        sel.addEventListener('change', () => edit(() => setCasePattern(proj, current!, sw, c.id, sel.value), () => redraw(keep)));
        val = sel;
      } else {
        const inp = h('input', { class: 'input input-sm', value: c.pattern, inputmode: kind === 'num' ? 'numeric' : 'text', title: kind === 'num' ? L('이 숫자가 나오면 이 칸으로', 'Run this case for this number') : L('이 글자가 나오면 이 칸으로', 'Run this case for this text') }) as HTMLInputElement;
        inp.addEventListener('change', () => edit(() => setCasePattern(proj, current!, sw, c.id, inp.value), () => redraw(keep)));
        val = inp;
      }
      const label = caseLabel(sw, c.pattern, current!.program!);
      const filled = c.nodes.some((x) => x.kind !== 'seq');
      const del = canEdit && sw.cases.length > 2
        ? h('button', { type: 'button', class: 'btn btn-sm', title: L('이 칸 지우기', 'Delete this case'), onclick: () => {
            if (filled && !confirm(L(`'${label}' 칸 안의 블록도 함께 지워져요. 지울까요?`, `The blocks inside case '${label}' will be deleted too. Delete?`))) return;
            edit(() => removeCase(proj, current!, sw, c.id), () => redraw(keep));
          } }, '🗑')
        : null;
      return h('div', { class: 'case-row' },
        canEdit ? h('label', { class: 'case-def' }, radio) : null,
        val,
        h('button', { type: 'button', class: 'btn btn-sm', title: L('이 칸 맨 앞에 블록 넣기', 'Add a block at the start of this case'), onclick: () => { showCase(current!.program!.name, sw.id, c.id); insert({ caseStart: sw, caseId: c.id }, L(`'${label}' 칸 맨 앞에 넣을 블록`, `Block to add at the start of case '${label}'`)); } }, L('＋ 블록', '＋ Block')),
        ...(del ? [del] : []),
      );
    });
    put(detail,
      h('div', { class: 'd-head' }, h('span', { class: 'chip', style: `background:${FAMILY_COLOR.FlowControl}` }, L('흐름', 'Flow'))),
      h('h2', {}, L('조건 분기 (스위치)', 'Switch')),
      h('p', { class: 'muted' }, canEdit
        ? L('측정 모드 — switch-case 처럼 잰 값마다 칸으로 나뉘어요. 칸을 더할 수 있고, 어느 칸에도 맞지 않으면 기본 칸으로 가요.', 'Measure mode — like switch-case, each measured value has its own case. You can add cases; if none matches, the default case runs.')
        : L('비교 모드 — if 처럼 조건이 맞으면 ✓ 참 칸, 아니면 ✗ 거짓 칸을 실행해요.', 'Compare mode — like if: runs the ✓ true case when the condition holds, otherwise the ✗ false case.')),
      h('p', { class: 'hint' }, L('모드는 스위치 왼쪽 블록의 모드 칸을 눌러 바꿔요 — 예: 컬러 센서 › 측정 › 색을 고르면 색마다 칸이 생겨요.', 'Change the mode with the mode button on the switch\'s left block — e.g. Color Sensor › Measure › Color gives one case per color.')),
      h('h3', {}, L('보기', 'View')),
      h('div', { class: 'seg' },
        h('button', { type: 'button', class: 'btn btn-sm' + (sw.flat ? ' on' : ''), disabled: sw.flat, onclick: () => edit(() => setSwitchView(proj, current!, sw, true), () => redraw(keep)) }, L('펼친 보기', 'Flat view')),
        h('button', { type: 'button', class: 'btn btn-sm' + (!sw.flat ? ' on' : ''), disabled: !sw.flat, onclick: () => edit(() => setSwitchView(proj, current!, sw, false), () => redraw(keep)) }, L('탭 보기', 'Tabbed view')),
      ),
      h('p', { class: 'hint' }, sw.flat
        ? L('펼친 보기는 칸이 모두 보이지만, 스위치 밖 값을 안으로(또는 안 값을 밖으로) 와이어로 이을 수 없어요. 이으려면 탭 보기로 바꿔 주세요 (EV3 Lab 과 같음).', 'Flat view shows every case, but you cannot wire values into or out of the switch. Switch to tabbed view to do that (same as EV3 Lab).')
        : L('탭 보기 — 위 탭을 눌러 칸을 바꿔 봐요. 스위치 안팎으로 와이어를 이을 수 있어요(테두리 아래 터널).', 'Tabbed view — click the tabs above to switch cases. You can wire values in and out of the switch (tunnels below the border).')),
      h('h3', {}, L('칸', 'Cases')),
      canEdit ? h('p', { class: 'hint' }, L('● 동그라미를 찍은 칸이 기본 칸(default) — 어느 칸에도 맞지 않으면 그 칸을 실행해요.', '● The case with the filled circle is the default — it runs when no other case matches.')) : null,
      h('div', { class: 'case-list' }, ...rows),
      canEdit
        ? h('button', { type: 'button', class: 'btn btn-sm', onclick: () => edit(() => addCase(proj, current!, sw), (id) => { if (typeof id === 'string') showCase(current!.program!.name, sw.id, id); redraw(keep); }) }, L('＋ 칸 더하기', '＋ Add case'))
        : h('p', { class: 'hint' }, L('참/거짓 스위치는 칸이 두 개예요. 칸을 더하려면 조건을 색 · 숫자 같은 측정으로 바꿔 주세요.', 'A true/false switch has two cases. To add more, change the condition to a measurement such as color or number.')),
      h('p', { class: 'hint' }, L('위 테두리를 끌면 옮겨져요 · 🗑 삭제는 안의 블록까지 지워요', 'Drag the top border to move it · 🗑 Delete also removes the blocks inside')),
    );
  }

  /** 입력 칸에 이을 와이어 고르기 */
  function wirePick(b: BlockNode, t: Term): HTMLElement | null {
    if (!current?.program || t.type === 'seq') return null;
    const outs = outputsFor(current.program, b, t);
    if (!outs.length && !t.wire) return null;
    const sel = h('select', { class: 'input input-sm wire-pick', title: L('다른 블록의 값을 이 칸에 이어요', 'Connect another block\'s value to this input') }) as HTMLSelectElement;
    sel.append(h('option', { value: '' }, t.wire ? L('🔌 이어짐 — 바꾸기', '🔌 Connected — change') : L('🔌 와이어 잇기…', '🔌 Connect wire…')));
    if (t.wire) sel.append(h('option', { value: '-' }, L('✂ 와이어 끊기', '✂ Cut wire')));
    outs.forEach((o, i) => {
      const info = lookupBlock(o.node.target, mine);
      const pv = paramViews(o.node).find((x) => x.id === o.term.id);
      sel.append(h('option', { value: String(i) }, `${info.name}${info.mode ? ' · ' + info.mode : ''} → ${pv?.label ?? o.term.id}`));
    });
    sel.addEventListener('change', () => {
      const v = sel.value;
      if (!v) return;
      const keep = b.id;
      if (v === '-') edit(() => disconnect(proj, current!, b, t), () => redraw(keep));
      else {
        const o = outs[Number(v)];
        edit(() => wireConnect(proj, current!, o.node, o.term, b, t), () => redraw(keep));
      }
    });
    return sel;
  }

  const first = proj.programs.find((x) => x.file === opts.start) ?? programs[0] ?? proj.programs[0];
  if (first) open(first);
  else holder.append(h('div', { class: 'empty' }, L('이 프로젝트에는 프로그램이 없어요.', 'This project has no programs.')));
  return root;
}
