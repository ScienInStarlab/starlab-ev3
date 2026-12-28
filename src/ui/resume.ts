// 새 프로젝트로 들어올 때 지난 작업이 남아 있으면 '이어서 하기 / 새로 시작' 을 물음
import { L } from '../i18n';
import { h } from './dom';

/** true = 이어서, false = 새로 시작 */
export function askResume(what: string): Promise<boolean> {
  return new Promise((done) => {
    const dlg = h('dialog', { class: 'mb-dialog resume-dlg' }) as HTMLDialogElement;
    const end = (v: boolean) => { dlg.close(); dlg.remove(); done(v); };
    const fresh = h('button', { type: 'button', class: 'btn btn-sm', onclick: () => end(false) }, L('새로 시작', 'Start new')) as HTMLButtonElement;
    dlg.append(
      h('h2', {}, L('지난번에 만들던 프로그램이 있어요', 'You have an unfinished program')),
      h('p', { class: 'muted small' }, what),
      h('p', { class: 'hint' }, L('새로 시작하면 지난 작업은 사라져요. 남겨 두려면 이어서 연 뒤 파일로 저장하세요.', 'Starting new discards it. To keep it, continue and save it as a file first.')),
      h('div', { class: 'mb-btns' }, h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => end(true) }, L('이어서 하기', 'Continue')), fresh),
    );
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); end(true); });
    document.body.append(dlg);
    dlg.showModal();
    fresh.focus();
  });
}
