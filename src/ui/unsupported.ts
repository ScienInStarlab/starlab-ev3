import type { Support } from '../support';
import { h } from './dom';

const NAME: Record<Support['browser'], string> = {
  chrome: '크롬',
  edge: '엣지',
  safari: '사파리',
  firefox: '파이어폭스',
  other: '이 브라우저',
};

/** 사파리 등 — 브릭 연결이 안 되는 브라우저 안내 */
/** @param viewOnly 브릭 연결 없이 파일만 보기 */
export function unsupported(s: Support, viewOnly?: () => void): HTMLElement {
  const url = location.origin + location.pathname; // ?sim=safari 같은 꼬리는 빼고
  const insecure = (s.browser === 'chrome' || s.browser === 'edge') && !s.secure;
  return h(
    'section',
    { class: 'notice' },
    h('div', { class: 'notice-icon', 'aria-hidden': 'true' }, '⚠'),
    insecure
      ? h('h1', {}, '보안 연결(https) 주소로 열어 주세요')
      : h('h1', {}, `${NAME[s.browser]}에서는 EV3 브릭에 연결할 수 없어요`),
    insecure
      ? h('p', {}, '브릭 연결(USB · 블루투스)은 https 주소에서만 켜져요. 주소창이 https:// 로 시작하는지 확인해 주세요.')
      : h('p', {}, 'EV3 웹앱은 USB(WebHID)와 블루투스(Web Serial)로 브릭과 연결해요. 이 기능은 크롬과 엣지(컴퓨터용)에만 있어요.'),
    h('ol', { class: 'steps' },
      h('li', {}, '크롬(Chrome) 또는 엣지(Edge)를 열어요.'),
      h('li', {}, '이 주소를 그대로 붙여 넣어요.'),
      h('li', {}, h('code', { class: 'url' }, url)),
    ),
    h('button', {
      class: 'btn',
      type: 'button',
      onclick: (e: Event) => {
        const btn = e.currentTarget as HTMLButtonElement;
        copyText(url).then(
          () => (btn.textContent = '✓ 주소를 복사했어요'),
          () => (btn.textContent = '주소를 직접 선택해 복사해 주세요'),
        );
      },
    }, '주소 복사'),
    viewOnly && !insecure
      ? h('p', { class: 'small' }, h('a', { href: '#', onclick: (e: Event) => { e.preventDefault(); viewOnly(); } }, '브릭 연결 없이 .ev3 파일만 보기'))
      : null,
    h('p', { class: 'small' }, '아이패드 · 휴대폰의 브라우저에서는 브릭 연결이 되지 않아요. 맥 · 윈도우 컴퓨터를 써 주세요.'),
  );
}

function copyText(t: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t);
  return new Promise((ok, no) => {
    const ta = document.createElement('textarea');
    ta.value = t;
    document.body.append(ta);
    ta.select();
    const done = document.execCommand('copy');
    ta.remove();
    if (done) ok();
    else no(new Error('copy'));
  });
}
