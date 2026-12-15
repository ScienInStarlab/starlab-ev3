// 연결 실패 상자 — 안내 문구가 금방 사라져서, 실패 이유와 연결 기록을 화면에 남기고 복사할 수 있게
import { clock, logLines } from '../transport/log';
import { h } from './dom';
import { helperGuide } from './helper-ui';

export function connFailBox(msg: string): HTMLElement {
  const lines = logLines().slice(-30);
  const text = lines.map((l) => `${clock(l.at)} ${l.bad ? '✗ ' : ''}${l.text}`).join('\n');
  const copy = h('button', { type: 'button', class: 'btn btn-sm' }, '📋 기록 복사') as HTMLButtonElement;
  copy.addEventListener('click', async () => {
    const all = `${msg}\n\n${text}\n\n${navigator.userAgent}`;
    try {
      await navigator.clipboard.writeText(all);
    } catch {
      const ta = h('textarea', {}, all) as HTMLTextAreaElement;
      document.body.append(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    copy.textContent = '✓ 복사했어요';
  });
  return h('div', { class: 'fail-box' },
    h('b', {}, '연결하지 못했어요'),
    h('p', {}, msg),
    /연결 도우미가 켜져 있지 않아요/.test(msg) ? helperGuide() : null,
    h('pre', { class: 'fail-log' }, text || '(기록 없음)'),
    copy,
  );
}
