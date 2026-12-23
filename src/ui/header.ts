import { L, lang, setLang, type Lang } from '../i18n';
import { h } from './dom';
import { reportLink } from './report';
import { portPanel } from './port-panel';

/** 화면 말 고르기 — English / 한국어 (고르면 기억하고 페이지를 다시 엶) */
export function langPicker(): HTMLElement {
  const sel = h('select', { class: 'input input-sm lang-pick', 'aria-label': L('화면 언어', 'Language'), title: L('화면 언어', 'Language') },
    h('option', { value: 'en', selected: lang === 'en' }, 'English'),
    h('option', { value: 'ko', selected: lang === 'ko' }, '한국어'),
  ) as HTMLSelectElement;
  sel.addEventListener('change', () => {
    const v = sel.value as Lang;
    if (v !== lang) setLang(v);
  });
  return sel;
}

/** 머리줄 — 로고 · 이름, 그 옆에 포트 뷰(늘 보임), 오른쪽 버그 보고 · 언어 */
export function header(toast?: (msg: string) => void): HTMLElement {
  return h(
    'header',
    { class: 'top' },
    h('div', { class: 'brand' },
      h('img', { class: 'logo', src: `${import.meta.env.BASE_URL}app-logo.svg`, alt: '', width: '32', height: '32' }),
      h('span', { class: 'brand-name' }, L('EV3 웹앱', 'EV3 Web App')),
    ),
    toast ? portPanel({ toast, bar: true }) : null,
    h('div', { class: 'top-right' },
      reportLink(L('버그 보고', 'Report a bug'), 'report-link'),
      langPicker(),
    ),
  );
}
