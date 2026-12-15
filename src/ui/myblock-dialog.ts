// 마이 블록 만들기 창 — 이름 · 칸 이름을 정하고 '만들기'
import { L } from '../i18n';
import { PARAM_TYPES, type MbParam, type NewParam } from '../ev3file/myblock';
import { h } from './dom';

const TYPE: Record<string, () => string> = {
  Single: () => L('숫자', 'Number'),
  Boolean: () => L('참/거짓', 'Logic'),
  String: () => L('글자', 'Text'),
  'Single[]': () => L('숫자 배열', 'Number array'),
  'Boolean[]': () => L('참/거짓 배열', 'Logic array'),
};

export const paramTypeLabel = (t: string) => (TYPE[t] ?? (() => t))();

/**
 * 창을 띄움 — make(이름, 칸 이름들) 이 던지면 창에 오류를 보이고 그대로 둠.
 * count = 묶을 블록 수, taken = 이미 있는 프로그램 이름(처음 이름 고르기용)
 */
export function myBlockDialog(count: number, params: MbParam[], taken: string[], make: (name: string, names: string[], extra: NewParam[]) => void): void {
  const dlg = h('dialog', { class: 'mb-dialog' }) as HTMLDialogElement;
  const lower = new Set(taken.map((s) => s.toLowerCase()));
  let base = 'MyBlock';
  let i = 1;
  while (lower.has(`${base}${i}`.toLowerCase())) i++;
  base = `${base}${i}`;
  const nameInp = h('input', { type: 'text', class: 'input input-sm', value: base, maxlength: '32', 'aria-label': L('마이 블록 이름', 'My Block name') }) as HTMLInputElement;
  const inps = params.map((q) => h('input', { type: 'text', class: 'input input-sm', value: q.name, maxlength: '30' }) as HTMLInputElement);
  const extras: { name: HTMLInputElement; dir: HTMLSelectElement; type: HTMLSelectElement }[] = [];
  const extraBox = h('table', { class: 'ptable mb-params' });
  const addRow = (dir: 'in' | 'out') => {
    const r = {
      dir: h('select', { class: 'input input-sm', 'aria-label': L('입력 · 출력', 'Input or output') }, h('option', { value: 'in' }, L('입력', 'Input')), h('option', { value: 'out' }, L('출력', 'Output'))) as HTMLSelectElement,
      type: h('select', { class: 'input input-sm', 'aria-label': L('종류', 'Type') }, ...PARAM_TYPES.map((t) => h('option', { value: t }, paramTypeLabel(t)))) as HTMLSelectElement,
      name: h('input', { type: 'text', class: 'input input-sm', maxlength: '30', placeholder: L('칸 이름', 'Name') }) as HTMLInputElement,
    };
    r.dir.value = dir;
    const tr = h('tr', {}, h('td', {}, r.dir), h('td', {}, r.type), h('td', {}, r.name),
      h('td', {}, h('button', { type: 'button', class: 'btn btn-sm btn-ghost', title: L('이 칸 빼기', 'Remove'), onclick: () => { extras.splice(extras.indexOf(r), 1); tr.remove(); } }, '✕')));
    extras.push(r);
    extraBox.append(tr);
    r.name.focus();
  };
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
      make(nameInp.value, inps.map((x) => x.value), extras.map((r) => ({ name: r.name.value, dir: r.dir.value as 'in' | 'out', type: r.type.value })).filter((r) => r.name.trim()));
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
          h('p', { class: 'hint' }, L('고른 블록 밖과 와이어로 이어진 값이 마이 블록의 칸이 돼요.', "Values wired to blocks outside the selection become the My Block's parameters.")),
          h('table', { class: 'ptable mb-params' },
            ...params.map((q, k) => h('tr', {},
              h('th', {}, q.dir === 'in' ? L('입력', 'Input') : L('출력', 'Output')),
              h('td', { class: 'muted' }, paramTypeLabel(q.type)),
              h('td', {}, inps[k]),
            )),
          ),
        )
      : h('p', { class: 'hint' }, L('밖과 이어진 와이어가 없어요 — 필요하면 아래에서 칸을 넣으세요.', 'No wires lead outside — add parameters below if you need them.')),
    h('h3', {}, L('칸 더 넣기', 'More parameters')),
    h('p', { class: 'hint' }, L('와이어와 상관없이 입력 · 출력 칸을 직접 넣어요. 안에 칸 블록이 생겨서 나중에 와이어로 이어 쓰면 돼요.', 'Add input or output parameters yourself. A parameter block appears inside the My Block for you to wire up later.')),
    extraBox,
    h('div', { class: 'mb-addbtns' },
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => addRow('in') }, L('＋ 입력 칸', '＋ Input')),
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => addRow('out') }, L('＋ 출력 칸', '＋ Output'))),
    err,
    h('div', { class: 'mb-btns' }, cancel, ok),
  );
  document.body.append(dlg);
  dlg.showModal();
  nameInp.focus();
  nameInp.select();
}
