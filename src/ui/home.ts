import type { Support } from '../support';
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
  connect(): void;
}

const actions = (a: HomeActions): Action[] => [
  { icon: '📂', title: '파일 열기', desc: '.ev3 프로젝트를 열어 보고 · 고치고 · 실행해요', run: a.openFile },
  { icon: '✚', title: '새 프로젝트', desc: '빈 프로젝트를 만들어 블록을 넣어요', run: a.newProject },
  { icon: '🔌', title: '브릭 연결', desc: 'USB 또는 블루투스로 EV3 를 연결해요', run: a.connect },
];

/** 첫 화면 — 큰 단추 세 개 + 이 브라우저 점검 결과 */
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
    h('p', { class: 'drop-hint' }, '.ev3 파일을 이 화면에 끌어다 놓아도 열려요. 파일은 이 컴퓨터 안에서만 읽고, 어디에도 올리지 않아요.'),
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
  return h('section', { class: 'checks', 'aria-label': '이 브라우저 점검' },
    h('h2', {}, '이 브라우저 점검'),
    h('ul', {},
      row(s.hid, 'USB 연결 (WebHID)', s.hid ? '사용할 수 있어요' : '없어요'),
      row(s.serial, '블루투스 연결 (Web Serial)', s.serial ? '사용할 수 있어요' : '없어요'),
      row(s.secure, '보안 연결 (https)', s.secure ? '맞아요' : 'https 주소로 열어 주세요'),
      row(s.saveAs, '다른 이름으로 저장', s.saveAs ? '사용할 수 있어요' : '없으면 다운로드로 저장해요', true),
    ),
  );
}
