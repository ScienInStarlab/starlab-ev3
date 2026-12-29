// 스파이크 프라임 화면 — 허브 두 대를 나란히, 하나씩 USB 또는 블루투스로 연결해 따로 실행
import { indentWithTab } from '@codemirror/commands';
import { python, pythonLanguage } from '@codemirror/lang-python';
import { spikeComplete } from './pyapi';
import { indentUnit } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { L } from '../i18n';
import { readLlsp3, writeLlsp3, writeWordLlsp3, type Sb3Project } from './llsp3';
import type { WordEditor } from './wb/editor';
import { h, put, sideResizer } from '../ui/dom';
import { COMM_SLOT, commModule, commName } from './comm';
import { MAC_SLOT } from './hub';
import { commGuide } from './comm-guide';
import { SpikeHub, spikeSupport } from './hub';
import type { DeviceState, PortState } from './protocol';
import type { VirtualHub } from './sim/vhub';
import type { VirtualPanel } from './sim/panel';
import type { SpikeWorldHost } from './sim/world-host';
import './spike.css';

const SAMPLE = `from hub import light_matrix, sound
import runloop

async def main():
    light_matrix.write('Hi')
    await sound.beep(440, 300)
    print('Hello SPIKE!')

runloop.run(main())
`;

const PORTS = 'ABCDEF';
const COLORS_KO = ['검정', '자홍', '보라', '파랑', '하늘', '청록', '초록', '노랑', '주황', '빨강', '흰색'];
const COLORS_EN = ['black', 'magenta', 'violet', 'blue', 'azure', 'turquoise', 'green', 'yellow', 'orange', 'red', 'white'];
const MOTOR: Record<number, [string, string]> = { 0x30: ['중형 모터', 'Medium motor'], 0x31: ['대형 모터', 'Large motor'], 0x41: ['소형 모터', 'Small motor'] };

function portText(p: PortState | undefined): string {
  if (!p) return '—';
  switch (p.kind) {
    case 'motor': {
      const n = MOTOR[p.type];
      return `${n ? L(n[0], n[1]) : L('모터', 'Motor')} ${p.pos}° · ${p.speed}%`;
    }
    case 'force': return `${L('힘 센서', 'Force')} ${p.value}${p.pressed ? L(' · 눌림', ' · pressed') : ''}`;
    case 'color': return `${L('컬러', 'Color')} ${p.color >= 0 && p.color <= 10 ? L(COLORS_KO[p.color], COLORS_EN[p.color]) : L('없음', 'none')}`;
    case 'distance': return `${L('거리', 'Distance')} ${p.mm < 0 ? '—' : `${(p.mm / 10).toFixed(1)} cm`}`;
    case 'matrix': return L('3×3 라이트', '3×3 light');
  }
}

export type SpikeMode = 'python' | 'words';
export interface SpikeOpen { name: string; code: string; slot?: number; id?: string; created?: string; project?: Sb3Project }

/** 파일 저장 — '다른 이름으로 저장' 창, 없으면 다운로드 */
async function saveBlob(blob: Blob, file: string, desc: string, ext: string): Promise<void> {
  type Picker = (o: unknown) => Promise<{ createWritable(): Promise<{ write(b: Blob): Promise<void>; close(): Promise<void> }> }>;
  const ask = (window as unknown as { showSaveFilePicker?: Picker }).showSaveFilePicker;
  if (ask) {
    try {
      const fh = await ask({ suggestedName: file, types: [{ description: desc, accept: { 'application/octet-stream': [ext] } }] });
      const w = await fh.createWritable();
      await w.write(blob);
      await w.close();
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: file });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

/** 화면에 열린 허브 칸마다 그 허브 — 통신 예제에 옆 칸 허브 주소를 넣으려고 */
const panelHubs = new Map<number, SpikeHub>();

function hubPanel(no: number, toast: (m: string) => void, first?: SpikeOpen, startMode?: SpikeMode, onRemove?: () => void): HTMLElement {
  const key = `spike.code.${no}`;
  const modeKey = `spike.mode.${no}`;
  const wbKey = `spike.words.${no}`;
  const nameKey = `spike.name.${no}`;
  let code = SAMPLE;
  let title = `spike_${no}`;
  try {
    code = localStorage.getItem(key) ?? SAMPLE;
    title = localStorage.getItem(nameKey) ?? title;
  } catch { /* 저장소 없음 */ }
  let meta: { id?: string; created?: string } = {};
  if (first) {
    code = first.code;
    title = first.name || title;
    meta = { id: first.id, created: first.created };
  }
  const sup = spikeSupport();

  const status = h('div', { class: 'sp-status' }, L('연결 안 됨', 'Not connected'));
  // 허브 주소 — 허브끼리 통신(set_peer)에 씀, 누르면 복사
  const macTxt = h('code', {}, '');
  const macBox = h('button', { type: 'button', class: 'sp-mac', hidden: true, title: L('허브 블루투스 주소 — 누르면 복사 (다른 허브의 set_peer(…) 에 넣어요)', "Hub Bluetooth address — click to copy (use it in the other hub's set_peer(…))"),
    onclick: () => { void navigator.clipboard?.writeText(hub.mac).then(() => toast(L(`주소 복사함: ${hub.mac}`, `Copied: ${hub.mac}`)), () => undefined); } },
    L('주소 ', 'Address '), macTxt, ' 📋') as HTMLButtonElement;
  const ports = h('div', { class: 'sp-ports' });
  const imu = h('div', { class: 'sp-imu' });
  const matrix = h('div', { class: 'sp-matrix', 'aria-hidden': 'true' });
  for (let i = 0; i < 25; i++) matrix.append(h('i', {}));
  const out = h('pre', { class: 'sp-console', 'aria-live': 'polite' });
  const vBox = h('div', { class: 'sp-vbox', hidden: true });
  const live = h('div', { class: 'sp-live' }, matrix, h('div', { class: 'sp-live-r' }, imu, ports, vBox));
  const host = h('div', { class: 'sp-code' });
  const keep = () => { try { localStorage.setItem(key, edit.state.doc.toString()); localStorage.setItem(nameKey, nameIn.value); } catch { /* 저장소 없음 */ } };
  const edit = new EditorView({
    parent: host,
    state: EditorState.create({
      doc: code,
      extensions: [basicSetup, python(), pythonLanguage.data.of({ autocomplete: spikeComplete }), indentUnit.of('    '), keymap.of([indentWithTab]), EditorView.updateListener.of((u) => { if (u.docChanged) keep(); })],
    }),
  });
  // ---- 워드 블록 ----
  let mode: SpikeMode = first?.project ? 'words' : first ? 'python' : startMode ?? 'python';
  if (!first && !startMode) try { mode = (localStorage.getItem(modeKey) as SpikeMode) || 'python'; } catch { /* 저장소 없음 */ }
  let words: WordEditor | null = null;
  const wbBox = h('div', { class: 'wb-box' });
  const pyView = h('pre', { class: 'wb-py', hidden: true });
  const pyBtn = h('button', { type: 'button', class: 'btn btn-sm btn-ghost', title: L('블록이 바뀐 파이썬 코드', 'The Python made from the blocks') }, L('🐍 파이썬 보기', '🐍 Show Python')) as HTMLButtonElement;
  let wbTimer = 0;
  const keepWords = () => {
    clearTimeout(wbTimer);
    wbTimer = window.setTimeout(() => {
      if (!words) return;
      try { localStorage.setItem(wbKey, JSON.stringify(words.project())); localStorage.setItem(nameKey, nameIn.value); } catch { /* 저장소 없음 */ }
      if (!pyView.hidden) pyView.textContent = words.python().code;
    }, 400);
  };
  async function ensureWords(p?: Sb3Project): Promise<WordEditor> {
    if (!words) {
      const m = await import('./wb/editor');
      words = m.wordEditor(keepWords);
      wbBox.append(words.el);
      let saved: Sb3Project | undefined;
      try { const j = localStorage.getItem(wbKey); if (j) saved = JSON.parse(j) as Sb3Project; } catch { /* 저장소 없음 */ }
      words.load(p ?? saved ?? m.sampleProject());
    } else if (p) words.load(p);
    return words;
  }
  pyBtn.addEventListener('click', () => {
    pyView.hidden = !pyView.hidden;
    pyBtn.textContent = pyView.hidden ? L('🐍 파이썬 보기', '🐍 Show Python') : L('🐍 파이썬 숨기기', '🐍 Hide Python');
    if (!pyView.hidden && words) pyView.textContent = words.python().code;
  });
  const modeBtns = h('div', { class: 'sp-mode', role: 'group', 'aria-label': L('만드는 방법', 'Editor') });
  const setMode = async (m: SpikeMode, p?: Sb3Project) => {
    mode = m;
    try { localStorage.setItem(modeKey, m); } catch { /* 저장소 없음 */ }
    put(modeBtns,
      h('button', { type: 'button', class: m === 'words' ? 'on' : '', onclick: () => void setMode('words') }, L('🧩 워드 블록', '🧩 Word blocks')),
      h('button', { type: 'button', class: m === 'python' ? 'on' : '', onclick: () => void setMode('python') }, L('🐍 파이썬', '🐍 Python')));
    host.hidden = m !== 'python';
    wbBox.hidden = pyBtn.hidden = m !== 'words';
    if (m !== 'words') pyView.hidden = true;
    savePy.textContent = m === 'words' ? L('파이썬으로 저장', 'Save as .py') : L('.py 로 저장', 'Save .py');
    if (m === 'words') {
      const w = await ensureWords(p);
      requestAnimationFrame(() => w.resize());
    }
  };
  let panel: HTMLElement | null = null;

  const getCode = () => {
    if (mode !== 'words' || !words) return edit.state.doc.toString();
    const g = words.python();
    if (g.unknown.length) toast(L(`아직 못 바꾸는 블록이 있어 빼고 돌려요: ${g.unknown.join(', ')}`, `Some blocks are not supported yet and are skipped: ${g.unknown.join(', ')}`));
    return g.code;
  };
  const setCode = (c: string) => edit.dispatch({ changes: { from: 0, to: edit.state.doc.length, insert: c } });
  const nameIn = h('input', { class: 'sp-name', type: 'text', value: title, 'aria-label': L('프로그램 이름', 'Program name') }) as HTMLInputElement;
  nameIn.addEventListener('input', keep);
  const slot = h('select', { class: 'sp-slot', title: L('허브의 프로그램 칸', 'Program slot on the hub') }) as HTMLSelectElement;
  for (let i = 0; i < 20; i++) slot.append(h('option', { value: String(i) }, `${L('칸', 'Slot')} ${i}`));
  if (first?.slot !== undefined) slot.value = String(first.slot);
  if (first) keep();

  const fileIn = h('input', { type: 'file', accept: '.llsp3,.py', hidden: true }) as HTMLInputElement;
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files?.[0];
    fileIn.value = '';
    if (!f) return;
    try {
      if (/\.py$/i.test(f.name)) {
        setCode((await f.text()).replace(/\r\n?/g, '\n'));
        nameIn.value = f.name.replace(/\.py$/i, '');
        meta = {};
      } else {
        const r = await readLlsp3(await f.arrayBuffer());
        if (r.type === 'word-blocks' && r.project) {
          await setMode('words', r.project);
        } else if (r.type === 'python') {
          setCode(r.code);
          await setMode('python');
        } else return toast(L('이 종류의 스파이크 프로젝트는 아직 열 수 없어요: ', 'This kind of SPIKE project cannot be opened yet: ') + r.type);
        nameIn.value = r.name || f.name.replace(/\.llsp3$/i, '');
        slot.value = String(r.slot);
        meta = { id: r.id, created: r.created };
      }
      keep();
    } catch (e) {
      toast(L('파일을 열 수 없어요: ', 'Could not open the file: ') + ((e as Error).message || ''));
    }
  });
  const fname = () => (nameIn.value.trim() || `spike_${no}`).replace(/[\\/:*?"<>|]/g, '_');
  const saveSpike = h('button', { type: 'button', class: 'btn btn-sm btn-ghost', title: L('스파이크 앱에서 열 수 있는 파일', 'A file the SPIKE app can open') }, L('💾 저장', '💾 Save'));
  saveSpike.addEventListener('click', async () => {
    try {
      const nm = nameIn.value.trim() || fname();
      const blob = mode === 'words' && words ? await writeWordLlsp3(nm, words.project(), Number(slot.value), meta) : await writeLlsp3(nm, edit.state.doc.toString(), Number(slot.value), meta);
      await saveBlob(blob, `${fname()}.llsp3`, L('스파이크 프로젝트', 'SPIKE project'), '.llsp3');
    } catch (e) {
      toast((e as Error).message);
    }
  });
  const savePy = h('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, L('.py 로 저장', 'Save .py'));
  savePy.addEventListener('click', () => void saveBlob(new Blob([getCode()], { type: 'text/x-python' }), `${fname()}.py`, 'Python', '.py'));
  const openBtn = h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => fileIn.click() }, L('📂 열기', '📂 Open'));

  const log = (s: string) => {
    out.textContent += s;
    out.scrollTop = out.scrollHeight;
  };

  const hub: SpikeHub = new SpikeHub({
    onConsole: log,
    onDevices: (st) => drawDevices(st),
    onProgram: (stopped) => {
      if (!quietProgram) log(stopped ? L('■ 프로그램 끝\n', '■ Program ended\n') : L('▶ 프로그램 시작\n', '▶ Program started\n'));
      refresh();
    },
    onClose: () => refresh(),
  });
  panelHubs.set(no, hub);

  // ---- 가상 허브 — 허브를 연결하지 않았을 때 ▶ 가 이것으로 돌림 ----
  let vh: VirtualHub | null = null;
  let vp: VirtualPanel | null = null;
  async function virtual(): Promise<VirtualHub> {
    if (vh) return vh;
    const [{ VirtualHub: VH }, { virtualPanel }] = await Promise.all([import('./sim/vhub'), import('./sim/panel')]);
    const v = new VH({
      onConsole: log,
      onDevices: (st, lt, kinds) => {
        if (hub.connected) return;
        drawDevices(st, true);
        vp?.update(st, lt, kinds);
        wh?.tick(st);
      },
      onProgram: (stopped) => {
        if (!stopped) wh?.started();
        log(stopped ? L('■ 가상 허브 — 프로그램 끝\n', '■ Virtual hub — program ended\n') : L('▶ 가상 허브에서 실행\n', '▶ Running on the virtual hub\n'));
        refresh();
      },
      onLoading: (on) => {
        if (on) log(L('… 가상 허브 준비 중 (처음 한 번 파이썬을 받아요, 약 10MB)\n', '… Getting the virtual hub ready (downloads Python once, about 10 MB)\n'));
      },
    });
    vh = v;
    vp = virtualPanel(v, `spike.vports.${no}`);
    put(vBox, vp.ports, vp.hub);
    v.wake();
    refresh();
    return v;
  }

  // ---- 매트 — 가상 허브의 로봇을 EV3 와 같은 3D 매트 위에서 ----
  let wh: SpikeWorldHost | null = null;
  const worldBox = h('div', { class: 'vb-world' });
  const worldCol = h('aside', { class: 'sp-world', hidden: true }, worldBox);
  worldCol.prepend(sideResizer(worldCol, `spike.worldW.${no}`, 320));
  const runVirtual = async () => {
    const v = await virtual();
    if (v.running) v.stop();
    v.run(getCode());
  };
  async function openMat(): Promise<void> {
    const v = await virtual();
    // 코드 맨 위 '# mat: rescue' · '# robot: rescue-large' 이면 그 매트 · 로봇으로
    if (mode === 'python') {
      const { wantWorld, matFromText, robotFromText } = await import('../sim/virtual-brick');
      const c = getCode();
      const m = matFromText(c), r = robotFromText(c);
      if (m || r) wantWorld(m, r);
    }
    if (!wh) {
      const [{ SpikeWorldHost: WH }, m] = await Promise.all([import('./sim/world-host'), import('../sim/robot-world')]);
      wh = new WH(v, () => void runVirtual());
      worldCol.hidden = false;
      m.mountWorld(worldBox, wh, () => {
        worldBox.textContent = '';
        worldCol.hidden = true;
        wh = null;
        window.dispatchEvent(new Event('rw-close'));
        window.dispatchEvent(new Event('resize'));
      });
      window.dispatchEvent(new Event('rw-open'));
    }
  }

  function drawDevices(st: DeviceState, virt = false) {
    ports.hidden = virt;
    if (!virt) put(ports, ...[0, 1, 2, 3, 4, 5].map((i) =>
      h('div', { class: `sp-port${st.ports[i] ? ' on' : ''}` }, h('b', {}, PORTS[i]), h('span', {}, portText(st.ports[i])))));
    const m = st.imu;
    put(imu,
      st.battery !== undefined ? h('span', {}, `🔋 ${st.battery}%`) : null,
      m ? h('span', {}, `${L('회전', 'Yaw')} ${(m.yaw / 10).toFixed(0)}° · ${L('앞뒤', 'Pitch')} ${(m.pitch / 10).toFixed(0)}° · ${L('좌우', 'Roll')} ${(m.roll / 10).toFixed(0)}°`) : null,
    );
    if (st.display) st.display.forEach((v, i) => ((matrix.children[i] as HTMLElement).style.opacity = String(0.12 + (v / 100) * 0.88)));
  }

  const busy = async (btn: HTMLButtonElement, f: () => Promise<void>) => {
    btn.disabled = true;
    try {
      await f();
    } catch (e) {
      const msg = (e as Error).message || String(e);
      // 사용자가 고르기 창을 닫음
      if (!/cancel|No port selected|User cancelled|chooser/i.test(msg)) toast(`${L('허브', 'Hub')} ${no}: ${msg}`);
    }
    refresh();
  };

  const usbBtn = h('button', { type: 'button', class: 'btn btn-sm', disabled: !sup.usb || !sup.secure }, L('🔌 USB 연결', '🔌 Connect USB')) as HTMLButtonElement;
  const bleBtn = h('button', { type: 'button', class: 'btn btn-sm', disabled: !sup.ble || !sup.secure }, L('📶 블루투스 연결', '📶 Connect Bluetooth')) as HTMLButtonElement;
  const offBtn = h('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, L('끊기', 'Disconnect')) as HTMLButtonElement;
  const runBtn = h('button', { type: 'button', class: 'btn btn-sm btn-run' }, L('▶ 올리고 실행', '▶ Upload & run')) as HTMLButtonElement;
  const stopBtn = h('button', { type: 'button', class: 'btn btn-sm' }, L('■ 멈춤', '■ Stop')) as HTMLButtonElement;
  const upBtn = h('button', { type: 'button', class: 'btn btn-sm btn-ghost', title: L('실행하지 않고 칸에만 넣어요', 'Store in the slot without running') }, L('⬆ 올리기만', '⬆ Upload')) as HTMLButtonElement;
  if (!sup.usb) usbBtn.title = L('이 브라우저는 Web Serial 이 없어요 — 크롬 · 엣지에서 열어 주세요', 'This browser has no Web Serial — use Chrome or Edge');
  if (!sup.ble) bleBtn.title = L('이 브라우저는 Web Bluetooth 가 없어요 — 크롬 · 엣지에서 열어 주세요', 'This browser has no Web Bluetooth — use Chrome or Edge');

  let quietProgram = false;          // 주소 읽기 프로그램은 '▶ 시작 · ■ 끝' 을 콘솔에 안 씀
  const afterConnect = async () => {
    quietProgram = true;
    try {
      await hub.readMac();
    } catch {
      hub.mac = '';
    } finally {
      setTimeout(() => (quietProgram = false), 800);
      refresh();
    }
  };
  usbBtn.addEventListener('click', () => busy(usbBtn, async () => { await hub.connectUsb(); void afterConnect(); }));
  bleBtn.addEventListener('click', () => busy(bleBtn, async () => { await hub.connectBle(); void afterConnect(); }));
  offBtn.addEventListener('click', () => busy(offBtn, () => hub.disconnect()));
  const upload = async () => {
    const n = Number(slot.value);
    const code = getCode();
    const comm = commName(code);
    if (comm && n === COMM_SLOT) throw new Error(L(`허브끼리 통신(cobricks)을 쓰는 프로그램은 칸 ${COMM_SLOT} 에 올릴 수 없어요 — 칸 ${COMM_SLOT} 은 메시지를 받는 자리예요. 다른 칸을 골라 주세요.`, `Programs using hub-to-hub messages (cobricks) cannot go in slot ${COMM_SLOT} — it holds incoming messages. Pick another slot.`));
    if (n === COMM_SLOT || n === MAC_SLOT) log(L(`⚠ 칸 ${n} 은 ${n === COMM_SLOT ? '허브끼리 통신이 메시지를 받는 자리' : '허브 주소를 읽는 자리'}예요. 통신을 쓰거나 허브를 연결할 때 이 칸이 지워질 수 있어요 — 다른 칸을 쓰세요.\n`, `⚠ Slot ${n} is ${n === COMM_SLOT ? 'where hub-to-hub messages arrive' : 'used to read the hub address'}. It can be erased when messages are used or a hub connects — use another slot.\n`));
    log(L(`⬆ 칸 ${n} 에 올리는 중…${comm ? ' (허브끼리 통신 포함)' : ''}\n`, `⬆ Uploading to slot ${n}…${comm ? ' (with hub-to-hub messages)' : ''}\n`));
    await hub.upload(code, n, undefined, comm ? [{ name: `${comm}.mpy`, data: commModule() }] : []);
  };
  upBtn.addEventListener('click', () => busy(upBtn, async () => { await upload(); log(L('✓ 올림\n', '✓ Uploaded\n')); }));
  const matBtn = h('button', { type: 'button', class: 'btn btn-sm btn-ghost', title: L('가상 허브의 로봇을 3D 매트 위에서 돌려요 — 짝 모터 A · B 가 바퀴, 컬러 · 거리 센서는 매트를 읽어요', 'Run the virtual hub robot on the 3D mat — paired motors A and B are the wheels; color and distance sensors read the mat') }, L('🤖 매트', '🤖 Mat')) as HTMLButtonElement;
  matBtn.addEventListener('click', () => busy(matBtn, async () => {
    await openMat();
    await runVirtual();
  }));
  runBtn.addEventListener('click', () => busy(runBtn, async () => {
    if (!hub.connected) return runVirtual();
    vh?.stop();
    await upload();
    await hub.run(Number(slot.value));
  }));
  stopBtn.addEventListener('click', () => busy(stopBtn, async () => {
    if (!hub.connected) return vh?.stop();
    await hub.stop(Number(slot.value));
  }));

  function refresh() {
    const c = hub.connected;
    usbBtn.hidden = bleBtn.hidden = c;
    offBtn.hidden = !c;
    // 연결 안 됐으면 ▶ 는 가상 허브에서
    runBtn.disabled = false;
    runBtn.textContent = c ? L('▶ 올리고 실행', '▶ Upload & run') : L('▶ 가상 허브에서 실행', '▶ Run on virtual hub');
    runBtn.title = c ? '' : L('허브 없이 이 화면의 가상 허브에서 돌려요 — 아래에서 포트마다 장치 · 센서 값을 골라요', 'Run on the virtual hub on this screen — choose devices and sensor values for each port below');
    stopBtn.disabled = c ? false : !vh?.running;
    upBtn.hidden = !c;
    slot.hidden = !c;
    matBtn.hidden = c;
    upBtn.disabled = !c;
    offBtn.disabled = !c;
    vBox.hidden = c || !vh;
    if (c) vh?.stop();
    if (!c) {
      usbBtn.disabled = !sup.usb || !sup.secure;
      bleBtn.disabled = !sup.ble || !sup.secure;
    }
    status.className = `sp-status${c ? ' on' : ''}`;
    status.textContent = c
      ? `${hub.name || L('이름 없음', 'No name')} · ${hub.via === 'usb' ? 'USB' : L('블루투스', 'Bluetooth')} · ${L('펌웨어', 'firmware')} ${hub.info?.firmware ?? '?'}`
      : L('연결 안 됨 — ▶ 는 가상 허브에서 돌아요', 'Not connected — ▶ runs on the virtual hub');
    macBox.hidden = !c || !hub.mac;
    macTxt.textContent = hub.mac;
    if (!c && !vh) drawDevices({ ports: {} });
  }
  refresh();

  // 콘솔 — 얇게 접어 두고, 글이 오면 저절로 펼침
  const conBar = h('button', { type: 'button', class: 'sp-con-bar', 'aria-expanded': 'false' }, L('▸ 콘솔', '▸ Console')) as HTMLButtonElement;
  const conClear = h('button', { type: 'button', class: 'btn btn-sm btn-ghost sp-con-clear', onclick: () => { out.textContent = ''; } }, L('지우기', 'Clear'));
  const conOpen = (on: boolean) => {
    out.hidden = !on;
    conClear.hidden = !on;
    conBar.textContent = on ? L('▾ 콘솔', '▾ Console') : L('▸ 콘솔', '▸ Console');
    conBar.setAttribute('aria-expanded', String(on));
  };
  conBar.addEventListener('click', () => conOpen(!!out.hidden));
  conOpen(false);
  new MutationObserver(() => { if (out.textContent && out.hidden) conOpen(true); }).observe(out, { childList: true, characterData: true, subtree: true });

  panel = h('section', { class: 'sp-hub' },
    h('header', { class: 'sp-head' }, h('h2', {}, `${L('허브', 'Hub')} ${no}`), status, macBox, usbBtn, bleBtn, offBtn,
      h('span', { class: 'sp-run' }, slot, runBtn, matBtn, stopBtn, upBtn),
      onRemove ? h('button', { type: 'button', class: 'btn btn-sm btn-ghost sp-hub-x', title: L('이 허브 칸 닫기 (연결도 끊음)', 'Close this hub (disconnects too)'), onclick: async () => { await hub.disconnect().catch(() => {}); vh?.dispose(); vh = null; panelHubs.delete(no); onRemove(); } }, '✕') : null),
    live,
    h('div', { class: 'sp-row sp-tools' }, modeBtns, nameIn, openBtn, saveSpike, savePy, pyBtn,
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', title: L('허브 두 대가 블루투스로 주고받기 — 사용법과 예제', 'Two hubs messaging over Bluetooth — how-to and examples'),
        onclick: () => commGuide({ mine: hub.mac, near: [...panelHubs].filter(([k]) => k !== no).map(([, x]) => x.mac).filter((m) => !!m), put: (c) => void (async () => { if (mode !== 'python') await setMode('python'); setCode(c); })() }) }, L('📡 허브끼리 통신', '📡 Hub messages')),
      fileIn),
    h('div', { class: 'sp-work' }, h('div', { class: 'sp-edit' }, host, wbBox, pyView), worldCol),
    h('div', { class: 'sp-con' }, conBar, conClear),
    out,
  );
  void setMode(mode, first?.project);
  return panel;
}

/** 새 프로젝트로 들어올 때 — 지난 작업(허브 칸 글 · 워드 블록)이 남아 있나 */
export function spikeHasSavedWork(): boolean {
  try {
    for (const n of [1, 2]) {
      const c = localStorage.getItem(`spike.code.${n}`);
      if ((c !== null && c.trim() !== SAMPLE.trim()) || localStorage.getItem(`spike.words.${n}`)) return true;
    }
  } catch { /* 저장소 없음 */ }
  return false;
}
export function spikeClearSavedWork(): void {
  try {
    for (const n of [1, 2]) for (const k of ['code', 'words', 'name']) localStorage.removeItem(`spike.${k}.${n}`);
    localStorage.removeItem('spike.two');
  } catch { /* 저장소 없음 */ }
}

export function spikeView(o: { toast(m: string): void; onBack(): void; file?: SpikeOpen; mode?: SpikeMode }): HTMLElement {
  const sup = spikeSupport();
  // 처음엔 허브 하나 — '허브 추가'를 누르면 두 번째 칸이 나옴 (두 대 따로 연결 · 실행)
  const hubs = h('div', { class: 'sp-hubs' }, hubPanel(1, o.toast, o.file, o.mode));
  let two: HTMLElement | null = null;
  const addBtn = h('button', { type: 'button', class: 'sp-add' }, L('＋ 허브 추가 (두 대 따로 연결)', '＋ Add a hub (connect two separately)')) as HTMLButtonElement;
  const layout = () => {
    hubs.classList.toggle('sp-two', !!two);
    // 칸 크기가 바뀌면 블록 작업판도 다시 맞춤
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  };
  const add = () => {
    addBtn.remove();
    two = hubPanel(2, o.toast, undefined, o.mode, () => {
      two?.remove();
      two = null;
      try { localStorage.removeItem('spike.two'); } catch { /* 저장소 없음 */ }
      hubs.append(addBtn);
      layout();
    });
    hubs.append(two);
    layout();
    try { localStorage.setItem('spike.two', '1'); } catch { /* 저장소 없음 */ }
  };
  addBtn.addEventListener('click', add);
  let wasTwo = false;
  try { wasTwo = localStorage.getItem('spike.two') === '1'; } catch { /* 저장소 없음 */ }
  if (wasTwo) add();
  else hubs.append(addBtn);
  return h('section', { class: 'spike' },
    h('div', { class: 'sp-top' },
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: o.onBack }, L('← 처음으로', '← Home')),
      h('h1', {}, L('스파이크 프라임 (시험판)', 'SPIKE Prime (preview)')),
    ),
    h('details', { class: 'sp-note sp-about' },
      h('summary', {}, L('ℹ️ 처음 쓰는 분은 읽어 보세요', 'ℹ️ Read this first')),
      h('p', {}, L(
        '공식 SPIKE App 3 펌웨어 그대로 써요 — 펌웨어를 바꾸지 않아요. 파이썬은 LEGO 스파이크 앱과 같은 문법(hub · motor · runloop …)으로 허브에서 그대로 돌아요. 허브 두 대를 USB · 블루투스 섞어서 동시에 연결할 수 있어요. 블루투스는 허브의 블루투스 단추를 눌러 깜박일 때 연결하세요. LEGO 스파이크 앱이 같은 허브에 연결돼 있으면 먼저 끊어 주세요.',
        'Uses the official SPIKE App 3 firmware as is — no firmware change. Python uses the same syntax as the LEGO SPIKE app (hub, motor, runloop…) and runs on the hub itself. You can connect two hubs at once, by USB or Bluetooth in any mix. For Bluetooth, press the hub\'s Bluetooth button so it blinks. Disconnect the LEGO SPIKE app from the hub first.',
      )),
      h('p', {}, L(
        '허브가 없으면 ▶ 가 이 화면의 가상 허브에서 돌아요 — 포트마다 모터 · 센서를 고르고, 센서 값 · 허브 단추 · 기울기를 손으로 바꿔 볼 수 있어요. 🤖 매트를 누르면 짝 모터(처음 A · B)가 바퀴인 로봇이 3D 매트 위를 달리고, 컬러 · 거리 센서와 회전(요)은 매트에서 읽어요. 가상 허브는 브라우저 안 파이썬(Pyodide, MPL-2.0)으로 돌고, 처음 한 번 약 10MB 를 받아요.',
        'Without a hub, ▶ runs on the virtual hub on this screen: choose a motor or sensor for each port and change sensor values, hub buttons and tilt by hand. 🤖 Mat drives a robot whose paired motors (A and B at first) are the wheels on the 3D mat; color and distance sensors and yaw read the mat. The virtual hub runs on Python in the browser (Pyodide, MPL-2.0) and downloads about 10 MB once.',
      )),
      h('p', {}, L(
        '허브끼리 블루투스로 주고받기: 파이썬에서 from cobricks import send, receive, check, set_peer, my_address, hang_up, keep_link 를 쓰면 (자세한 건 📡 허브끼리 통신 단추) ⬆ · ▶ 할 때 통신 모듈이 함께 들어가요(칸 19 는 메시지 자리라 비워 두세요). 두 허브 모두 블루투스 단추를 켜 깜박이게 하고, 한쪽에서 set_peer(\'상대 주소\') 로 상대를 정하면 다른 쪽은 처음 받을 때 저절로 기억해요. 받은 메시지는 늘 글자이고, 받은 뒤 5초가 지나야 보낼 수 있어요. 가상 허브도 ＋ 허브 추가로 두 대를 띄우면 서로 주고받아요.',
        "Hub-to-hub Bluetooth messages: in Python, from cobricks import send, receive, check, set_peer, my_address, hang_up, keep_link — the message module goes onto the hub with ⬆ / ▶ (keep slot 19 free for incoming messages). Turn on both hubs' Bluetooth so they blink; call set_peer('address') on one hub and the other learns it from the first message. Messages are always text, and a hub can send only 5 s after receiving. Two virtual hubs (＋ Add a hub) can message each other too.",
      )),
      h('p', { class: 'sp-small' }, L(
        'LEGO, SPIKE 는 LEGO Group 의 상표이며, 이 앱은 LEGO Group 과 관계없어요. 통신은 LEGO 가 공개한 SPIKE Prime 프로토콜 문서를 따라요.',
        'LEGO and SPIKE are trademarks of the LEGO Group, and this app is not affiliated with the LEGO Group. Communication follows LEGO\'s published SPIKE Prime protocol documentation.',
      )),
    ),
    !sup.secure ? h('p', { class: 'sp-warn' }, L('https 주소로 열어야 연결할 수 있어요.', 'Open this page over https to connect.')) : null,
    hubs,
  );
}
