import type { Support } from '../support';
import { h } from './dom';

interface Action {
  icon: string;
  title: string;
  desc: string;
  stage: string;
}

const ACTIONS: Action[] = [
  { icon: '📂', title: '파일 열기', desc: '.ev3 프로젝트를 열어 프로그램을 봐요', stage: '1단계에서 열려요' },
  { icon: '✚', title: '새 프로젝트', desc: '빈 프로젝트를 만들어요', stage: '4단계에서 열려요' },
  { icon: '🔌', title: '브릭 연결', desc: 'USB 또는 블루투스로 EV3 를 연결해요', stage: '2단계에서 열려요' },
];

/** 첫 화면 — 큰 단추 세 개 + 이 브라우저 점검 결과 */
export function home(s: Support): HTMLElement {
  return h(
    'section',
    { class: 'home' },
    h('div', { class: 'actions' },
      ...ACTIONS.map((a) =>
        h('button', { class: 'action', type: 'button', disabled: true, title: a.stage },
          h('span', { class: 'action-icon', 'aria-hidden': 'true' }, a.icon),
          h('span', { class: 'action-title' }, a.title),
          h('span', { class: 'action-desc' }, a.desc),
          h('span', { class: 'action-soon' }, a.stage),
        ),
      ),
    ),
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
