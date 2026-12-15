// 브릭 화면 — 연결 안내 / 상태 · 포트 뷰 · 모터 시험 · 파일 목록
import { BrickError, isConnected, type BrickFile, type BrickInfo, type PortState } from '../protocol/brick';
import { DEVICES, deviceName, isMotor, showValue } from '../protocol/devices';
import type { Support } from '../support';
import type { TransportKind } from '../transport/types';
import { brick, connect, disconnect, KIND_KO, onBrick } from './connection';
import { add, h, put } from './dom';
import { clock, lastDrop, logLines } from '../transport/log';
import { isMac } from '../transport/helper';
import { helperGuide } from './helper-ui';
import { connFailBox } from './conn-fail';

const PORT_LABEL = ['1', '2', '3', '4', 'A', 'B', 'C', 'D'];
const ROOT = '../prjs/';

export interface BrickViewOptions {
  support: Support;
  onBack(): void;
  toast(msg: string): void;
}

export function brickView(o: BrickViewOptions): HTMLElement {
  const root = h('section', { class: 'brick' });
  let stopLoop: (() => void) | null = null;

  const render = () => {
    stopLoop?.();
    stopLoop = null;
    put(root, h('button', { type: 'button', class: 'btn btn-sm btn-ghost back', onclick: o.onBack }, '← 처음으로'));
    if (brick()) stopLoop = connected(root, o);
    else add(root, connectPanel(o));
  };
  const off = onBrick(() => {
    if (!root.isConnected) {
      off();
      stopLoop?.();
      return;
    }
    render();
  });
  render();
  return root;
}

/** 블루투스 카드 안 '도우미 설치 안내' 펼치기 */
function helperGuideLink(): HTMLElement {
  const d = h('details', { class: 'helper-more' }, h('summary', {}, '도우미 설치 안내'), helperGuide());
  return d;
}

// ── 연결 전: USB · 블루투스 안내
function connectPanel(o: BrickViewOptions): HTMLElement {
  const busy = { on: false };
  const failHolder = h('div', {});
  const go = async (kind: TransportKind, btn: HTMLButtonElement) => {
    if (busy.on) return;
    busy.on = true;
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = '연결하는 중…';
    try {
      await connect(kind);
    } catch (e) {
      const msg = (e as Error).message || '연결하지 못했어요.';
      if ((e as Error).name !== 'NotFoundError' && !/고르지 않았/.test(msg)) {
        o.toast(msg);
        put(failHolder, connFailBox(msg));
        failHolder.scrollIntoView({ block: 'nearest' });
      }
      btn.disabled = false;
      btn.textContent = label;
    } finally {
      busy.on = false;
    }
  };
  const card = (kind: TransportKind, title: string, ok: boolean, why: string, steps: (string | HTMLElement)[]) => {
    const btn = h('button', { type: 'button', class: 'btn', disabled: !ok }, `${title} 연결`) as HTMLButtonElement;
    btn.addEventListener('click', () => go(kind, btn));
    return h('div', { class: 'conn-card' },
      h('h2', {}, title),
      h('ol', { class: 'steps' }, ...steps.map((s) => h('li', {}, s))),
      ok ? btn : h('p', { class: 'warn' }, why),
    );
  };
  const simLink = h('a', { href: '#' }, '브릭 없이 화면 미리 보기 (가상 브릭)');
  simLink.addEventListener('click', (e) => {
    e.preventDefault();
    connect('sim').catch((err) => o.toast((err as Error).message));
  });
  return h('div', { class: 'conn' },
    h('h1', {}, '브릭 연결'),
    h('p', { class: 'muted' }, 'EV3 브릭을 켜고(가운데 단추), 아래 둘 중 하나로 연결하세요. 브릭은 LEGO 기본 펌웨어 그대로 써요.'),
    h('div', { class: 'conn-cards' },
      card('usb', 'USB', o.support.hid, '이 브라우저는 USB 연결(WebHID)을 지원하지 않아요. 크롬이나 엣지를 쓰세요.', [
        '브릭 위쪽 PC 포트(미니 USB)와 컴퓨터를 케이블로 이어요.',
        '아래 단추를 누르고, 뜨는 창에서 ‘EV3’를 골라 ‘연결’을 눌러요.',
      ]),
      isMac() ? card('bt', '블루투스', true, '', [
        h('span', {}, '브릭에서 ', h('b', {}, '설정(렌치) › Bluetooth'), ' 를 켜고 ', h('b', {}, 'Visibility'), ' 도 켜요.'),
        h('span', {}, h('b', {}, '처음 한 번만:'), ' 맥의 블루투스 설정에서 브릭(이름 EV3 등)을 연결(페어링)해요. 브릭 화면에 확인이 뜨면 가운데 단추, 암호를 물으면 ', h('b', {}, '1234'), '.'),
        h('span', {}, h('b', {}, '맥에서는 연결 도우미'), '가 블루투스를 맡아요(크롬만으로는 맥에서 EV3 블루투스가 안 돼요). ', helperGuideLink()),
        '아래 단추를 눌러요. 브릭이 여럿이면 고르는 창이 떠요. 몇 초 걸릴 수 있어요.',
      ]) : card('bt', '블루투스', o.support.serial, '이 브라우저는 블루투스 연결(Web Serial)을 지원하지 않아요. 크롬이나 엣지를 쓰세요.', [
        h('span', {}, '브릭에서 ', h('b', {}, '설정(렌치) › Bluetooth'), ' 를 켜고 ', h('b', {}, 'Visibility'), ' 도 켜요.'),
        h('span', {}, h('b', {}, '처음 한 번만:'), ' 컴퓨터의 블루투스 설정에서 브릭(이름 EV3 등)을 연결해요. 브릭 화면에 연결 확인이 뜨면 가운데 단추, 암호를 물으면 ', h('b', {}, '1234'), '.'),
        h('span', {}, '아래 단추를 누르고, 목록에서 브릭 이름이 든 항목(예: ', h('code', {}, 'EV3'), ' · ', h('code', {}, 'cu.EV3-SerialPort'), ')을 골라요. 컴퓨터 블루투스 설정에서 브릭이 \'연결됨\'이면 먼저 \'연결 끊기\' — 연결은 이 앱이 맺어요. 몇 초 걸릴 수 있어요.'),
      ]),
    ),
    failHolder,
    h('p', { class: 'small' }, simLink),
    lastDrop ? h('div', { class: 'drop-box' }, h('b', {}, `${clock(lastDrop.at)} 연결이 끊겼어요`), h('div', {}, lastDrop.why)) : null,
    logView(),
  );
}

/** 연결 기록 — 끊김 원인을 볼 때 (접힘) */
function logView(): HTMLElement | null {
  const ls = logLines();
  if (!ls.length) return null;
  return h('details', { class: 'log' },
    h('summary', {}, `연결 기록 (${ls.length})`),
    h('ol', {}, ...ls.slice().reverse().map((l) => h('li', { class: l.bad ? 'bad' : '' }, h('span', { class: 'muted' }, clock(l.at)), ' ', l.text))),
  );
}

// ── 연결 뒤: 상태 · 포트 뷰 · 모터 시험 · 파일
function connected(root: HTMLElement, o: BrickViewOptions): () => void {
  const b = brick()!;
  const kind = b.t.kind;
  const status = h('div', { class: 'b-status' });
  const portsEl = h('div', { class: 'ports' });
  const filesEl = h('div', { class: 'files' });
  const logHolder = h('section', { class: 'b-sec' });
  const speedIn = h('input', { type: 'range', min: '10', max: '100', step: '10', value: '50', class: 'speed', 'aria-label': '모터 속도' }) as HTMLInputElement;
  const speedOut = h('b', {}, '50');
  speedIn.addEventListener('input', () => (speedOut.textContent = speedIn.value));
  // 데이지체인 — 브릭 1 = 연결한 브릭, 2~4 = USB 케이블로 이어진 브릭
  let layer = 0;
  const layerBtns = [0, 1, 2, 3].map((l) => h('button', {
    type: 'button', class: 'btn btn-sm btn-ghost' + (l === 0 ? ' on' : ''), 'aria-pressed': l === 0 ? 'true' : 'false',
    title: l === 0 ? '연결한 브릭' : `데이지체인 ${l + 1}번 브릭 (1번 브릭에 USB 케이블로 이은 브릭)`,
    onclick: () => {
      if (layer === l) return;
      layer = l;
      layerBtns.forEach((x, i) => { x.classList.toggle('on', i === l); x.setAttribute('aria-pressed', i === l ? 'true' : 'false'); });
      for (const c of cells) c.key = '';
      pendingMode.length = 0;
      clearTimeout(timer);
      loop();
    },
  }, `브릭 ${l + 1}`));

  add(root,
    status,
    h('section', { class: 'b-sec' },
      h('div', { class: 'b-sec-head' },
        h('h2', {}, '포트 뷰'),
        h('div', { class: 'seg layer-seg', role: 'group', 'aria-label': '데이지체인 브릭 고르기' }, ...layerBtns),
        h('div', { class: 'speed-box' }, h('span', { class: 'muted' }, '모터 속도 '), speedIn, speedOut),
      ),
      h('p', { class: 'hint' }, '모터 칸의 ◀ ▶ 를 누르고 있는 동안 돌아요(손을 떼면 멈춤). 센서는 칸 아래에서 모드를 고를 수 있어요. 데이지체인으로 이은 브릭은 브릭 2~4 를 눌러 봐요.'),
      portsEl,
    ),
    h('section', { class: 'b-sec' }, filesEl),
    logHolder,
  );

  // 상태 줄
  let info: BrickInfo | null = null;
  const drawStatus = () => {
    const pct = info ? Math.max(0, Math.min(100, info.battery)) : 0;
    put(status,
      h('div', { class: 'b-name' },
        h('span', { class: 'chip chip-' + kind }, KIND_KO[kind]),
        h('b', {}, info?.name || 'EV3'),
        info?.firmware ? h('span', { class: 'muted' }, `펌웨어 ${info.firmware}`) : null,
      ),
      h('div', { class: 'battery' + (pct < 20 ? ' low' : '') },
        h('span', { class: 'bat-icon' }, h('i', { style: `width:${pct}%` })),
        h('span', {}, info ? `${pct}% · ${info.volts.toFixed(2)}V` : '—'),
      ),
      h('div', { class: 'b-actions' },
        h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => run(() => b.stopProgram(), '프로그램 · 모터를 멈췄어요') }, '■ 모두 멈춤'),
        h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => disconnect() }, '연결 끊기'),
      ),
    );
  };
  const run = async (job: () => Promise<unknown>, done?: string) => {
    try {
      await job();
      if (done) o.toast(done);
    } catch (e) {
      o.toast((e as Error).message);
    }
  };

  // 포트 칸 — 한 번 만들고 값만 바꿈
  const pendingMode: (number | undefined)[] = [];
  const cells: { el: HTMLElement; key: string }[] = [];
  for (let i = 0; i < 8; i++) {
    const el = h('div', { class: 'port' + (i >= 4 ? ' port-motor' : '') });
    cells.push({ el, key: '' });
    portsEl.append(el);
  }

  const drawPort = (p: PortState) => {
    const c = cells[p.index];
    const key = `${p.type}:${p.mode}`;
    const v = showValue(p.type, p.mode, p.value);
    if (c.key !== key) {
      c.key = key;
      const on = isConnected(p.type);
      const dev = DEVICES[p.type];
      const children: (HTMLElement | null)[] = [
        h('div', { class: 'port-head' }, h('span', { class: 'port-no' }, PORT_LABEL[p.index]), h('span', { class: 'port-dev' }, deviceName(p.type))),
        h('div', { class: 'port-val' }, h('span', { class: 'pv' }), h('span', { class: 'pu' })),
      ];
      if (on && !isMotor(p.type) && dev && dev.modes.length > 1) {
        const sel = h('select', { class: 'input input-sm', 'aria-label': `${PORT_LABEL[p.index]}번 센서 모드` },
          ...dev.modes.map((m) => h('option', { value: String(m.mode), selected: m.mode === p.mode }, m.label + (m.unit ? ` (${m.unit})` : ''))),
        ) as HTMLSelectElement;
        sel.addEventListener('change', () => (pendingMode[p.index] = Number(sel.value)));
        children.push(sel);
      } else if (on && !isMotor(p.type)) {
        children.push(h('div', { class: 'port-mode muted' }, dev?.modes[0]?.label ?? ''));
      }
      if (p.index >= 4) children.push(motorButtons(PORT_LABEL[p.index], on));
      c.el.classList.toggle('off', !on);
      put(c.el, ...children);
    }
    const pv = c.el.querySelector('.pv') as HTMLElement;
    const pu = c.el.querySelector('.pu') as HTMLElement;
    pv.textContent = v.text;
    pu.textContent = v.unit;
    pv.style.borderBottom = v.color ? `6px solid ${v.color}` : '';
  };

  const motorButtons = (port: string, on: boolean) => {
    const hold = (dir: number, label: string) => {
      const btn = h('button', { type: 'button', class: 'btn btn-sm hold', disabled: !on, 'aria-label': `${port} 모터 ${dir > 0 ? '앞으로' : '뒤로'}` }, label);
      let down = false;
      const start = (e: Event) => {
        e.preventDefault();
        if (down) return;
        down = true;
        btn.classList.add('on');
        b.motorRun(port, dir * Number(speedIn.value), layer).catch((err) => o.toast((err as Error).message));
      };
      const stop = () => {
        if (!down) return;
        down = false;
        btn.classList.remove('on');
        b.motorStop(port, true, layer).catch(() => undefined);
      };
      btn.addEventListener('pointerdown', start);
      btn.addEventListener('pointerup', stop);
      btn.addEventListener('pointerleave', stop);
      btn.addEventListener('pointercancel', stop);
      btn.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') start(e); });
      btn.addEventListener('keyup', stop);
      return btn;
    };
    return h('div', { class: 'motor-btns' },
      hold(-1, '◀'),
      hold(1, '▶'),
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', disabled: !on, title: '각도를 0 으로', onclick: () => run(() => b.motorReset(port, layer)) }, '0°'),
    );
  };

  // 되풀이 읽기 — USB 는 빠르게, 블루투스는 천천히, 창이 안 보이면 쉼
  let alive = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let fails = 0;
  const every = kind === 'bt' ? 400 : 200;
  const loop = async () => {
    if (!alive) return;
    if (document.hidden) {
      timer = setTimeout(loop, 1000);
      return;
    }
    try {
      const modes = pendingMode.slice();
      pendingMode.length = 0;
      const want = layer;
      const ps = await b.ports(modes, want);
      if (!alive) return;
      if (want === layer) ps.forEach(drawPort);
      fails = 0;
    } catch (e) {
      // 블루투스는 가끔 한두 번 늦을 수 있어 여러 번 연달아 실패할 때만 끊음
      if (++fails >= (kind === 'bt' ? 5 : 3)) {
        const why = `브릭이 ${fails}번 연달아 대답하지 않았어요 (${(e as Error).message})`;
        o.toast('연결을 끊었어요. ' + why);
        disconnect(why);
        return;
      }
      timer = setTimeout(loop, every * 2); // 쉬었다가 다시
      return;
    }
    timer = setTimeout(loop, every);
  };
  const refreshInfo = async () => {
    try {
      info = await b.info();
      if (alive) drawStatus();
    } catch {
      /* 다음에 */
    }
  };
  drawStatus();
  refreshInfo();
  const drawLog = () => {
    if (!alive) return;
    const v = logView();
    const open = (logHolder.querySelector('details') as HTMLDetailsElement | null)?.open;
    put(logHolder, v);
    if (v && open) (v as HTMLDetailsElement).open = true;
  };
  drawLog();
  const logTimer = setInterval(drawLog, 5000);
  const infoTimer = setInterval(refreshInfo, 30000);
  loop();
  files(filesEl, o);

  return () => {
    alive = false;
    clearTimeout(timer);
    clearInterval(infoTimer);
    clearInterval(logTimer);
  };
}

// ── 브릭 파일 목록 (lms2012/sys 기준 ../prjs/)
function files(el: HTMLElement, o: BrickViewOptions) {
  let path = ROOT;
  const load = async () => {
    const b = brick();
    if (!b) return;
    put(el, head(), h('p', { class: 'muted' }, '읽는 중…'));
    let list: BrickFile[];
    try {
      list = await b.listFiles(path);
    } catch (e) {
      put(el, head(), h('p', { class: 'warn' }, (e as Error).message));
      return;
    }
    put(el, head(),
      list.length
        ? h('ul', { class: 'flist' }, ...list.map((f) => row(f)))
        : h('p', { class: 'muted' }, '비어 있어요.'),
    );
  };
  const head = () => {
    const parts = path.slice(ROOT.length).split('/').filter(Boolean);
    const crumbs: HTMLElement[] = [crumb('프로젝트', ROOT)];
    let acc = ROOT;
    for (const p of parts) {
      acc += p + '/';
      crumbs.push(h('span', { class: 'sep' }, '›'), crumb(p, acc));
    }
    return h('div', {},
      h('div', { class: 'b-sec-head' },
        h('h2', {}, '브릭의 파일'),
        h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: load }, '새로 읽기'),
      ),
      h('div', { class: 'crumbs' }, ...crumbs),
    );
    function crumb(label: string, to: string) {
      return h('a', { href: '#', onclick: (e: Event) => { e.preventDefault(); path = to; load(); } }, label);
    }
  };
  const row = (f: BrickFile) => {
    const b = brick()!;
    const full = path + f.name + (f.dir ? '/' : '');
    const del = h('button', { type: 'button', class: 'btn btn-sm btn-ghost danger' }, '삭제');
    del.addEventListener('click', async () => {
      const what = f.dir ? `‘${f.name}’ 폴더와 안의 파일` : `‘${f.name}’`;
      if (!confirm(`${what}을(를) 브릭에서 삭제할까요? 되돌릴 수 없어요.`)) return;
      try {
        if (f.dir) {
          // 폴더는 안의 파일을 먼저 지우고(한 겹), 빈 폴더를 지움
          for (const c of await b.listFiles(full)) {
            if (c.dir) throw new BrickError(`‘${f.name}’ 안에 폴더가 있어 지우지 않았어요.`);
            await b.deleteFile(full + c.name);
          }
          await b.deleteFile(full.slice(0, -1));
        } else await b.deleteFile(full);
        o.toast('삭제했어요.');
      } catch (e) {
        o.toast((e as Error).message);
      }
      load();
    });
    const name = f.dir
      ? h('a', { href: '#', class: 'fname dir', onclick: (e: Event) => { e.preventDefault(); path = full; load(); } }, `📁 ${f.name}`)
      : h('span', { class: 'fname' }, `📄 ${f.name}`);
    return h('li', {}, name, h('span', { class: 'fsize muted' }, f.dir ? '' : size(f.size ?? 0)), del);
  };
  load();
}

function size(n: number): string {
  return n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`;
}
