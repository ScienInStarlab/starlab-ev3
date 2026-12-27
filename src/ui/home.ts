import type { Support } from '../support';
import { L } from '../i18n';
import { h } from './dom';

interface Action {
  icon: string;
  title: string;
  desc: string;
  /** 아직 안 열린 단계면 안내 글 */
  stage?: string;
  run?: () => void;
}

export interface HomeActions {
  openFile(): void;
  newProject(): void;
  python(): void;
  connect(): void;
  spike(): void;
  /** 새 스파이크 파이썬 */
  spikePython?(): void;
  /** 새 스파이크 워드 블록 */
  spikeWords?(): void;
}

const actions = (a: HomeActions, pick: () => void, link: () => void): Action[] => [
  { icon: '📂', title: L('파일 열기', 'Open file'), desc: L('블록 프로젝트(.ev3) · 파이썬 파일(.py) · 스파이크 파일(.llsp3)을 열어 보고 · 고치고 · 실행해요', 'Open a block project (.ev3), a Python file (.py) or a SPIKE file (.llsp3) to view, edit and run it'), run: a.openFile },
  { icon: '✚', title: L('새 프로젝트', 'New project'), desc: L('EV3 · 스파이크 프라임 — 블록이나 파이썬으로 새로 만들어요', 'EV3 or SPIKE Prime — start something new with blocks or Python'), run: pick },
  { icon: '🔌', title: L('로봇 연결', 'Connect robot'), desc: L('EV3 · 스파이크 프라임을 USB 또는 블루투스로 연결해요', 'Connect an EV3 or SPIKE Prime by USB or Bluetooth'), run: link },
];

/** 로봇 연결 — 어떤 로봇인지 */
const robots = (a: HomeActions): Action[] => [
  { icon: '🧱', title: 'EV3', desc: L('EV3 브릭을 USB 또는 블루투스로 연결해요', 'Connect an EV3 brick by USB or Bluetooth'), run: a.connect },
  { icon: '🟡', title: L('스파이크 프라임', 'SPIKE Prime'), desc: L('스파이크 허브를 USB 또는 블루투스로 연결해요 — 두 대까지 따로 (시험판)', 'Connect SPIKE hubs by USB or Bluetooth — up to two, separately (preview)'), run: a.spike },
];

/** 새 프로젝트 — 먼저 어떤 로봇인지 (EV3 와 스파이크는 API 가 달라서) */
const devices = (ev3: () => void, spike: () => void): Action[] => [
  { icon: '🧱', title: 'EV3', desc: L('LEGO MINDSTORMS EV3 브릭으로 프로그램해요', 'Program a LEGO MINDSTORMS EV3 brick'), run: ev3 },
  { icon: '🟡', title: L('스파이크 프라임', 'SPIKE Prime'), desc: L('LEGO SPIKE Prime 허브로 프로그램해요 (시험판)', 'Program a LEGO SPIKE Prime hub (preview)'), run: spike },
];

/** 스파이크 — 무엇으로 만들지 */
const spikeLangs = (a: HomeActions): Action[] => [
  { icon: '🧩', title: L('워드 블록 (스크래치)', 'Word blocks (Scratch)'), desc: L('스파이크 앱과 같은 워드 블록 — 저장한 파일(.llsp3)은 스파이크 앱에서도 열려요 (시험판)', 'The same word blocks as the SPIKE app — saved files (.llsp3) open in the SPIKE app too (preview)'), run: a.spikeWords ?? a.spike },
  { icon: '🐍', title: L('파이썬', 'Python'), desc: L('스파이크 앱과 같은 파이썬 — 펌웨어를 바꾸지 않고, 저장한 파일(.llsp3)은 스파이크 앱에서도 열려요', 'The same Python as the SPIKE app — no firmware change, and saved files (.llsp3) open in the SPIKE app too'), run: a.spikePython ?? a.spike },
];

/** EV3 — 무엇으로 만들지 */
const langs = (a: HomeActions): Action[] => [
  { icon: '🧩', title: L('블록', 'Blocks'), desc: L('EV3 Lab 처럼 블록을 끌어다 이어요', 'Drag and connect blocks, like EV3 Lab'), run: a.newProject },
  { icon: '🐍', title: L('파이썬', 'Python'), desc: L('글로 코딩해요 — 펌웨어를 바꾸지 않고 EV3 에서 바로 돌아요', 'Write code as text — it runs on the EV3 without changing the firmware'), run: a.python },
  { icon: '⌨️', title: L('C 언어', 'C language'), desc: L('C 로 코딩해요 — 이것도 펌웨어를 바꾸지 않아요', 'Write C code — also without changing the firmware'), stage: L('곧 지원해요', 'Coming soon') },
];

const card = (x: Action) =>
  h('button', { class: 'action', type: 'button', disabled: !x.run, title: x.stage, onclick: x.run },
    h('span', { class: 'action-icon', 'aria-hidden': 'true' }, x.icon),
    h('span', { class: 'action-title' }, x.title),
    h('span', { class: 'action-desc' }, x.desc),
    x.stage ? h('span', { class: 'action-soon' }, x.stage) : null,
  );

/** 첫 화면 — 큰 단추 + 이 브라우저 점검 결과 */
export function home(s: Support, a: HomeActions): HTMLElement {
  const box = h('div', { class: 'actions' });
  const main = () => {
    box.classList.remove('langs');
    box.replaceChildren(...actions(a, choose, link).map(card));
  };
  // 새 프로젝트를 누르면 같은 자리에서 로봇 → 블록 · 파이썬을 고름
  const step = (ask: string, list: Action[], back: () => void) => {
    box.classList.add('langs');
    box.replaceChildren(
      h('p', { class: 'home-ask' }, ask),
      ...list.map(card),
      h('p', { class: 'home-back' }, h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: back }, L('← 뒤로', '← Back'))),
    );
    (box.querySelector('.action') as HTMLElement | null)?.focus();
  };
  const link = () => step(L('어떤 로봇을 연결할까요?', 'Which robot do you want to connect?'), robots(a), main);
  const choose = () => step(L('어떤 로봇으로 만들까요?', 'Which robot?'), devices(chooseEv3, chooseSpike), main);
  const chooseEv3 = () => step(L('EV3 — 무엇으로 만들까요?', 'EV3 — what would you like to use?'), langs(a), choose);
  const chooseSpike = () => step(L('스파이크 프라임 — 무엇으로 만들까요?', 'SPIKE Prime — what would you like to use?'), spikeLangs(a), choose);
  main();
  return h(
    'section',
    { class: 'home' },
    box,
    h('p', { class: 'home-drop' }, L('.ev3 · .py · .llsp3 파일을 이 화면에 끌어다 놓아도 열려요. 파일은 이 컴퓨터 안에서만 읽고, 어디에도 올리지 않아요.', 'You can also drop an .ev3, .py or .llsp3 file onto this page. Files are read only on this computer and never uploaded.')),
    checks(s),
  );
}

function checks(s: Support): HTMLElement {
  // opt = 없어도 되는 기능(빨간 ✕ 대신 회색 –)
  const row = (ok: boolean, label: string, note: string, opt = false) =>
    h('li', { class: ok ? 'ok' : opt ? 'opt' : 'no' },
      h('span', { class: 'mark', 'aria-hidden': 'true' }, ok ? '✓' : opt ? '–' : '✕'),
      h('span', { class: 'label' }, label),
      h('span', { class: 'note' }, note),
    );
  const yes = L('사용할 수 있어요', 'Available');
  const no = L('없어요', 'Not available');
  const must = s.hid && s.serial && s.secure;
  // 다 되면 한 줄로 접어 둠 — 안 되는 것이 있으면 펼쳐서 보여 줌
  return h('details', { class: 'checks', 'aria-label': L('이 브라우저 점검', 'Browser check'), open: !must },
    h('summary', {}, L('이 브라우저 점검', 'Browser check'), h('span', { class: must ? 'sum-ok' : 'sum-no' }, must ? L(' — 모두 쓸 수 있어요 ✓', ' — all set ✓') : L(' — 확인이 필요해요', ' — needs attention'))),
    h('ul', {},
      row(s.hid, L('EV3 USB 연결 (WebHID)', 'EV3 USB (WebHID)'), s.hid ? yes : no),
      row(s.serial, L('EV3 블루투스 · 스파이크 USB (Web Serial)', 'EV3 Bluetooth · SPIKE USB (Web Serial)'), s.serial ? yes : no),
      row(!!s.ble, L('스파이크 블루투스 (Web Bluetooth)', 'SPIKE Bluetooth (Web Bluetooth)'), s.ble ? yes : no, true),
      row(s.secure, L('보안 연결 (https)', 'Secure connection (https)'), s.secure ? L('맞아요', 'Yes') : L('https 주소로 열어 주세요', 'Please open this page over https')),
      row(s.saveAs, L('다른 이름으로 저장', 'Save as'), s.saveAs ? yes : L('없으면 다운로드로 저장해요', 'Not available — files are saved as downloads'), true),
    ),
  );
}
