import { L } from '../i18n';
import { h } from './dom';

export const REPORT_MAIL = 'scien@star-lab.co.kr';

/** 버그 보고 메일 주소 — 제목 · 적을 것 · 버전 · 브라우저를 미리 채움(보내기 전에 본인이 보고 고침) */
export function reportHref(): string {
  const subject = L('[EV3 웹앱] 버그 보고', '[EV3 Web App] Bug report');
  const body = L(
    '어떤 일이 있었나요?\n\n\n어떻게 하면 다시 나타나나요?\n1. \n2. \n\n(가능하면 화면 사진이나 .ev3 파일을 붙여 주세요)\n',
    'What happened?\n\n\nHow can we make it happen again?\n1. \n2. \n\n(If you can, please attach a screenshot or the .ev3 file)\n',
  ) + `\n---\nVersion ${__APP_VERSION__}\n${navigator.userAgent}\n`;
  return `mailto:${REPORT_MAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;
}

export function reportLink(text: string, cls = ''): HTMLElement {
  return h('a', { class: cls, href: reportHref(), target: '_blank', rel: 'noopener', title: L(`버그 보고 메일 쓰기 — ${REPORT_MAIL}`, `Email a bug report — ${REPORT_MAIL}`) }, text);
}
