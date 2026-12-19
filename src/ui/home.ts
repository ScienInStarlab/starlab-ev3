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
}

const actions = (a: HomeActions): Action[] => [
  { icon: '📂', title: L('파일 열기', 'Open file'), desc: L('.ev3 프로젝트를 열어 보고 · 고치고 · 실행해요', 'Open an .ev3 project to view, edit and run it'), run: a.openFile },
  { icon: '✚', title: L('새 프로젝트', 'New project'), desc: L('빈 프로젝트를 만들어 블록을 넣어요', 'Start an empty project and add blocks'), run: a.newProject },
  { icon: '🐍', title: L('파이썬', 'Python'), desc: L('글로 코딩해요 — 펌웨어를 바꾸지 않고 EV3 에서 바로 돌아요', 'Write code as text — it runs on the EV3 without changing the firmware'), run: a.python },
  { icon: '🔌', title: L('브릭 연결', 'Connect brick'), desc: L('USB 또는 블루투스로 EV3 를 연결해요', 'Connect your EV3 by USB or Bluetooth'), run: a.connect },
];

/** 첫 화면 — 큰 단추 + 이 브라우저 점검 결과 */
export function home(s: Support, a: HomeActions): HTMLElement {
  return h(
    'section',
    { class: 'home' },
    h('div', { class: 'actions' },
      ...actions(a).map((x) =>
        h('button', { class: 'action', type: 'button', disabled: !x.run, title: x.stage, onclick: x.run },
          h('span', { class: 'action-icon', 'aria-hidden': 'true' }, x.icon),
          h('span', { class: 'action-title' }, x.title),
          h('span', { class: 'action-desc' }, x.desc),
          x.stage ? h('span', { class: 'action-soon' }, x.stage) : null,
        ),
      ),
    ),
    h('p', { class: 'home-drop' }, L('.ev3 파일을 이 화면에 끌어다 놓아도 열려요. 파일은 이 컴퓨터 안에서만 읽고, 어디에도 올리지 않아요.', 'You can also drop an .ev3 file onto this page. Files are read only on this computer and never uploaded.')),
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
  return h('section', { class: 'checks', 'aria-label': L('이 브라우저 점검', 'Browser check') },
    h('h2', {}, L('이 브라우저 점검', 'Browser check')),
    h('ul', {},
      row(s.hid, L('USB 연결 (WebHID)', 'USB connection (WebHID)'), s.hid ? L('사용할 수 있어요', 'Available') : L('없어요', 'Not available')),
      row(s.serial, L('블루투스 연결 (Web Serial)', 'Bluetooth connection (Web Serial)'), s.serial ? L('사용할 수 있어요', 'Available') : L('없어요', 'Not available')),
      row(s.secure, L('보안 연결 (https)', 'Secure connection (https)'), s.secure ? L('맞아요', 'Yes') : L('https 주소로 열어 주세요', 'Please open this page over https')),
      row(s.saveAs, L('다른 이름으로 저장', 'Save as'), s.saveAs ? L('사용할 수 있어요', 'Available') : L('없으면 다운로드로 저장해요', 'Not available — files are saved as downloads'), true),
    ),
  );
}
