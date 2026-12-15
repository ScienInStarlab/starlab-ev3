// 마이 블록 만들기 창 — 이름 · 칸 이름을 정하고 '만들기'
import { L } from '../i18n';
import type { MbParam } from '../ev3file/myblock';
import { h } from './dom';

const TYPE: Record<string, () => string> = {
  Single: () => L('숫자', 'Number'),
  Boolean: () => L('참/거짓', 'Logic'),
  String: () => L('글자', 'Text'),
  'Single[]': () => L('숫자 배열', 'Number array'),
  'Boolean[]': () => L('참/거짓 배열', 'Logic array'),
};

/**
 * 창을 띄움 — make(이름, 칸 이름들) 이 던지면 창에 오류를 보이고 그대로 둠.
 * count = 묶을 블록 수, taken = 이미 있는 프로그램 이름(처음 이름 고르기용)
 */
export function myBlockDialog(count: number, params: MbParam[], taken: string[], make: (name: string, names: string[]) => void): void {
  const dlg = h('dialog', { class: 'mb-dialog' }) as HTMLDialogElement;
  const lower = new Set(taken.map((s) => s.toLowerCase()));
  let base = 'MyBlock';
  let i = 1;
  while (lower.has(`${base}${i}`.toLowerCase())) i++;
  base = `${base}${i}`;
  const nameInp = h('input', { type: 'text', class: 'input input-sm', value: base, maxlength: '32', 'aria-label': L('마이 블록 이름', 'My Block name') }) as HTMLInputElement;
  const inps = params.map((q) => h('input', { type: 'text', class: 'input input-sm', value: q.name, maxlength: '30' }) as HTMLInputElement);
  const err = h('p', { class: 'warn mb-err', role: 'alert' });
  err.hidden = true;
  const close = () => {
    dlg.close();
    dlg.remove();
  };
  const ok = h('button', { type: 'button', class: 'btn btn-sm' }, L('만들기', 'Create'));
  const cancel = h('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, L('취소', 'Cancel'));
  const go = () => {
    try {
      make(nameInp.value, inps.map((x) => x.value));
      close();
    } catch (e) {
      err.textContent = (e as Error).message;
      err.hidden = false;
    }
  };
  ok.addEventListener('click', go);
  cancel.addEventListener('click', close);
  dlg.addEventListener('cancel', close);
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') go();
    e.stopPropagation();
  });
  dlg.append(
    h('h2', {}, L('마이 블록 만들기', 'Create a My Block')),
    h('p', { class: 'muted small' }, L(`고른 블록 ${count}개를 새 마이 블록 하나로 묶어요. 그 자리에는 마이 블록이 들어가요.`, `The ${count} selected block(s) become one new My Block, placed where they were.`)),
    h('label', { class: 'mb-row' }, h('span', {}, L('이름', 'Name')), nameInp),
    h('p', { class: 'hint' }, L('영문 · 숫자 · 띄어쓰기 · _ - . ( ) 만 (한글 이름은 브릭에서 실행되지 않아요)', 'Letters, numbers, spaces and _ - . ( ) only (the brick cannot run non-English names)')),
    params.length
      ? h('div', {},
          h('h3', {}, L('칸', 'Parameters')),
          h('p', { class: 'hint' }, L('고른 블록 밖과 와이어로 이어진 값이 마이 블록의 칸이 돼요.', 'Values wired to blocks outside the selection become the My Block\'s parameters.')),
          h('table', { class: 'ptable mb-params' },
            ...params.map((q, k) => h('tr', {},
              h('th', {}, q.dir === 'in' ? L('입력', 'Input') : L('출력', 'Output')),
              h('td', { class: 'muted' }, (TYPE[q.type] ?? (() => q.type))()),
              h('td', {}, inps[k]),
            )),
          ),
        )
      : h('p', { class: 'hint' }, L('밖과 이어진 와이어가 없어 칸이 없는 마이 블록이 돼요.', 'No wires lead outside, so the My Block will have no parameters.')),
    err,
    h('div', { class: 'mb-btns' }, cancel, ok),
  );
  document.body.append(dlg);
  dlg.showModal();
  nameInp.focus();
  nameInp.select();
}
