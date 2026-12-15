// 연결 실패 상자 — 안내 문구가 금방 사라져서, 실패 이유와 연결 기록을 화면에 남기고 복사할 수 있게
import { clock, logLines } from '../transport/log';
import { L } from '../i18n';
import { HELPER_MISSING_RE } from '../transport/helper';
import { h } from './dom';
import { helperGuide } from './helper-ui';

/** '고르지 않았어요'(사용자가 창을 닫음) 오류 — 실패 상자를 띄우지 않음, 두 말 모두 */
export const NOT_PICKED_RE = /고르지 않았|^No (brick|port) was selected/;

export function connFailBox(msg: string): HTMLElement {
  const lines = logLines().slice(-30);
  const text = lines.map((l) => `${clock(l.at)} ${l.bad ? '✗ ' : ''}${l.text}`).join('\n');
  const copy = h('button', { type: 'button', class: 'btn btn-sm' }, L('📋 기록 복사', '📋 Copy log')) as HTMLButtonElement;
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
    copy.textContent = L('✓ 복사했어요', '✓ Copied');
  });
  return h('div', { class: 'fail-box' },
    h('b', {}, L('연결하지 못했어요', 'Could not connect')),
    h('p', {}, msg),
    HELPER_MISSING_RE.test(msg) ? helperGuide() : null,
    h('pre', { class: 'fail-log' }, text || L('(기록 없음)', '(no log)')),
    copy,
  );
}
