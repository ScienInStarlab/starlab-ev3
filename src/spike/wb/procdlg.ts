// 스파이크 워드 블록 '내 블록 만들기' 창 — 스파이크 앱처럼 블록 모양을 보면서 이름 · 입력 칸을 넣음
import { L } from '../../i18n';
import { h } from '../../ui/dom';
import { procParts, type ProcMut } from './blocks';

type Piece = { k: 'label'; text: string } | { k: 's' | 'b'; name: string; id: string };

const newId = (i: number) => `arg${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}${i}`;

function fromMut(m: ProcMut): Piece[] {
  return procParts(m.proccode).map((p) => (typeof p === 'string' ? { k: 'label', text: p } : { k: p.t === 'b' ? 'b' : 's', name: m.argumentnames[p.i] ?? '', id: m.argumentids[p.i] ?? newId(p.i) }));
}

/** 조각 → 블록 정보 (빈 글자 · 빈 이름 정리, 같은 입력 이름은 뒤에 숫자) */
export function piecesToMut(ps: Piece[], warp = false): ProcMut | null {
  const used = new Set<string>();
  const code: string[] = [];
  const m: ProcMut = { proccode: '', argumentids: [], argumentnames: [], argumentdefaults: [], warp };
  for (const p of ps) {
    if (p.k === 'label') {
      const t = p.text.replace(/%/g, ' ').replace(/\s+/g, ' ').trim();
      if (t) code.push(t);
      continue;
    }
    let n = p.name.trim() || (p.k === 'b' ? L('참거짓', 'boolean') : L('입력', 'input'));
    if (used.has(n)) {
      let i = 2;
      while (used.has(`${n}${i}`)) i++;
      n = `${n}${i}`;
    }
    used.add(n);
    code.push(p.k === 'b' ? '%b' : '%s');
    m.argumentids.push(p.id);
    m.argumentnames.push(n);
    m.argumentdefaults.push(p.k === 'b' ? 'false' : '');
  }
  if (!code.some((c) => !/^%[sb]$/.test(c))) return null; // 글자 하나는 있어야 (이름)
  m.proccode = code.join(' ');
  return m;
}

/** 창을 띄움 — 만들기(또는 바꾸기)를 누르면 done(블록 정보) */
export function procDialog(init: ProcMut | null, taken: string[], done: (m: ProcMut) => void): void {
  let name = L('내 블록', 'my block');
  for (let i = 2; taken.includes(name); i++) name = `${L('내 블록', 'my block')} ${i}`;
  const ps: Piece[] = init ? fromMut(init) : [{ k: 'label', text: name }];

  const dlg = h('dialog', { class: 'mb-dialog wbp-dialog' }) as HTMLDialogElement;
  const preview = h('div', { class: 'wbp-block', 'aria-live': 'polite' });
  const list = h('div', { class: 'wbp-list' });
  const err = h('p', { class: 'warn mb-err', role: 'alert' });
  err.hidden = true;

  const drawPreview = () => {
    preview.textContent = '';
    for (const p of ps) {
      if (p.k === 'label') { if (p.text.trim()) preview.append(h('span', { class: 'wbp-t' }, p.text.trim())); }
      else preview.append(h('span', { class: p.k === 'b' ? 'wbp-b' : 'wbp-s' }, p.name.trim() || (p.k === 'b' ? L('참거짓', 'boolean') : L('입력', 'input'))));
    }
    if (!preview.childNodes.length) preview.append(h('span', { class: 'wbp-t muted' }, L('(이름을 넣어 주세요)', '(type a name)')));
  };
  const draw = (focus = -1) => {
    list.textContent = '';
    ps.forEach((p, i) => {
      const kind = p.k === 'label' ? L('글자', 'Label') : p.k === 's' ? L('입력 — 숫자 · 글자', 'Input — number or text') : L('입력 — 참 · 거짓', 'Input — true or false');
      const inp = h('input', { type: 'text', class: 'input input-sm', maxlength: '40', value: p.k === 'label' ? p.text : p.name, 'aria-label': kind,
        placeholder: p.k === 'label' ? L('블록에 보일 글자', 'Text shown on the block') : L('입력 이름 (예: 횟수)', 'Input name (e.g. times)') }) as HTMLInputElement;
      inp.addEventListener('input', () => {
        if (p.k === 'label') p.text = inp.value;
        else p.name = inp.value;
        err.hidden = true;
        drawPreview();
      });
      const btn = (t: string, title: string, fn: () => void, off = false) => {
        const b = h('button', { type: 'button', class: 'btn btn-sm btn-ghost', title, 'aria-label': title, onclick: fn }, t) as HTMLButtonElement;
        b.disabled = off;
        return b;
      };
      list.append(h('div', { class: `wbp-row wbp-k-${p.k}` },
        h('span', { class: 'wbp-kind' }, kind), inp,
        btn('↑', L('앞으로', 'Move left'), () => { [ps[i - 1], ps[i]] = [ps[i], ps[i - 1]]; draw(i - 1); }, i === 0),
        btn('↓', L('뒤로', 'Move right'), () => { [ps[i + 1], ps[i]] = [ps[i], ps[i + 1]]; draw(i + 1); }, i === ps.length - 1),
        btn('✕', L('빼기', 'Remove'), () => { ps.splice(i, 1); draw(Math.min(i, ps.length - 1)); }, ps.length === 1)));
      if (i === focus) queueMicrotask(() => { inp.focus(); inp.select(); });
    });
    drawPreview();
  };
  const add = (p: Piece) => { ps.push(p); draw(ps.length - 1); };

  const close = () => { dlg.close(); dlg.remove(); };
  const go = () => {
    const m = piecesToMut(ps, init?.warp ?? false);
    if (!m) {
      err.textContent = L('블록 이름(글자)을 하나는 넣어 주세요.', 'Add at least one label (the block name).');
      err.hidden = false;
      return;
    }
    if (m.proccode !== init?.proccode && taken.includes(m.proccode)) {
      err.textContent = L('같은 모양의 블록이 벌써 있어요 — 이름을 바꿔 주세요.', 'A block like this already exists — use another name.');
      err.hidden = false;
      return;
    }
    close();
    done(m);
  };
  const ok = h('button', { type: 'button', class: 'btn btn-sm' }, init ? L('바꾸기', 'Save') : L('만들기', 'Create'));
  ok.addEventListener('click', go);
  dlg.addEventListener('cancel', close);
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); go(); }
    e.stopPropagation();
  });
  dlg.append(
    h('h2', {}, init ? L('내 블록 바꾸기', 'Edit My Block') : L('내 블록 만들기', 'Make a Block')),
    h('div', { class: 'wbp-stage' }, preview),
    h('div', { class: 'mb-addbtns wbp-add' },
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => add({ k: 's', name: '', id: newId(ps.length) }) }, h('span', { class: 'wbp-s wbp-mini' }, ' '), L('입력 (숫자 · 글자)', 'Input (number or text)')),
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => add({ k: 'b', name: '', id: newId(ps.length) }) }, h('span', { class: 'wbp-b wbp-mini' }, ' '), L('입력 (참 · 거짓)', 'Input (true or false)')),
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => add({ k: 'label', text: '' }) }, L('＋ 글자', '＋ Label'))),
    list,
    h('p', { class: 'hint' }, init
      ? L('바꾸면 이미 놓은 이 블록들도 같이 바뀌어요.', 'Blocks already placed change too.')
      : L('만들면 작업판에 \'정의\' 블록이 생겨요. 그 아래에 할 일을 붙이고, 내 블록 칸에서 새 블록을 꺼내 쓰세요. 입력 이름 블록도 거기 있어요.', "A 'define' block appears on the workspace. Snap the steps under it, then use the new block from My Blocks. The input blocks are there too.")),
    err,
    h('div', { class: 'mb-btns' }, h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: close }, L('취소', 'Cancel')), ok),
  );
  document.body.append(dlg);
  dlg.showModal();
  draw(init ? -1 : 0);
}
