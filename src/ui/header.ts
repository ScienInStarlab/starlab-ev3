import { h } from './dom';

export function header(): HTMLElement {
  return h(
    'header',
    { class: 'top' },
    h('div', { class: 'brand' },
      h('img', { class: 'logo', src: `${import.meta.env.BASE_URL}starlab-logo.png`, alt: 'STARLAB', width: '64', height: '32' }),
      h('span', { class: 'brand-ko' }, '스타랩 용인센터'),
    ),
    h('div', { class: 'app-name' }, 'EV3 웹앱'),
  );
}
