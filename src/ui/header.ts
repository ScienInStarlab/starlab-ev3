import { h } from './dom';

export function header(): HTMLElement {
  return h(
    'header',
    { class: 'top' },
    h('div', { class: 'brand' },
      h('span', { class: 'logo', 'aria-hidden': 'true' }, '★'),
      h('span', { class: 'brand-en' }, 'STARLAB'),
      h('span', { class: 'brand-dot' }, '·'),
      h('span', { class: 'brand-ko' }, '스타랩 용인센터'),
    ),
    h('div', { class: 'app-name' }, 'EV3 웹앱'),
  );
}
