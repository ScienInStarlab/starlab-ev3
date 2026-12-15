import { L, lang, setLang, type Lang } from '../i18n';
import { h } from './dom';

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

export function header(): HTMLElement {
  return h(
    'header',
    { class: 'top' },
    h('div', { class: 'brand' },
      h('img', { class: 'logo', src: `${import.meta.env.BASE_URL}starlab-logo.png`, alt: 'STARLAB', width: '64', height: '32' }),
      h('span', { class: 'brand-ko' }, L('스타랩 용인센터', 'STARLAB Yongin')),
    ),
    h('div', { class: 'top-right' },
      h('div', { class: 'app-name' }, L('EV3 웹앱', 'EV3 Web App')),
      langPicker(),
    ),
  );
}
