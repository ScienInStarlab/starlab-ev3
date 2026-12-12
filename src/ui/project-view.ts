// 프로젝트 화면 — 왼쪽 목록(프로그램 · 내 블록 · 변수 · 소리 · 그림) / 가운데 프로그램 그림 / 오른쪽 블록 설명
import { familyKo, lookupBlock } from '../blocks/registry';
import { paramViews, summary } from '../blocks/format';
import { myBlockNames, supportStats, type Ev3Project, type ProgramEntry, type SupportStats } from '../ev3file/project';
import type { BlockNode } from '../model/types';
import { diagramView, FAMILY_COLOR } from './diagram';
import { add, h, put } from './dom';

const VAR_TYPE: Record<string, string> = {
  X3Numeric: '숫자',
  X3Boolean: '참/거짓',
  X3String: '글자',
  X3NumericArray: '숫자 배열',
  X3BooleanArray: '참/거짓 배열',
};

function pct(st: SupportStats): number {
  return st.total ? Math.floor((st.supported / st.total) * 1000) / 10 : 100;
}

function statBox(st: SupportStats, label: string): HTMLElement {
  const p = pct(st);
  const missing = [...st.missing.entries()].sort((a, b) => b[1] - a[1]);
  return h('div', { class: 'stat' },
    h('div', { class: 'stat-top' }, h('span', {}, label), h('b', {}, `${p}%`)),
    h('div', { class: 'bar' }, h('i', { style: `width:${p}%` })),
    h('div', { class: 'stat-sub' }, `블록 ${st.total.toLocaleString()}개 중 ${st.supported.toLocaleString()}개 지원`),
    missing.length ? h('ul', { class: 'missing' }, ...missing.map(([n, c]) => h('li', {}, `미지원 · ${n} ${c}개`))) : null,
  );
}

export function projectView(proj: Ev3Project, onClose: () => void): HTMLElement {
  const mine = myBlockNames(proj);
  const root = h('section', { class: 'proj' });
  const side = h('aside', { class: 'side' });
  const stage = h('div', { class: 'stage' });
  const detail = h('aside', { class: 'detail' });
  const title = h('div', { class: 'stage-title' });
  const holder = h('div', { class: 'stage-canvas' });
  stage.append(title, holder);
  root.append(side, stage, detail);

  let current: ProgramEntry | undefined;
  const items = new Map<ProgramEntry, HTMLElement>();

  // ── 왼쪽 목록
  const all = supportStats(proj);
  const programs = proj.programs.filter((e) => !e.myBlock);
  const blocks = proj.programs.filter((e) => e.myBlock);
  const listOf = (es: ProgramEntry[]) =>
    h('ul', { class: 'list' }, ...es.map((e) => {
      const st = e.program ? supportStats(proj, e) : null;
      const li = h('li', {},
        h('button', { type: 'button', class: 'item', onclick: () => open(e) },
          h('span', { class: 'item-name' }, e.name),
          e.error ? h('span', { class: 'tag tag-err' }, '열 수 없음') : st && st.supported < st.total ? h('span', { class: 'tag tag-warn' }, `미지원 ${st.total - st.supported}`) : null,
        ),
      );
      items.set(e, li);
      return li;
    }));
  const section = (name: string, n: number, body: HTMLElement | null, open = true) =>
    n ? h('details', { class: 'sec', open }, h('summary', {}, `${name} `, h('span', { class: 'count' }, String(n))), body) : null;
  add(side, 
    h('div', { class: 'proj-head' },
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost back', onclick: onClose }, '← 처음으로'),
      h('h1', { class: 'proj-title', title: proj.fileName }, proj.title),
      h('div', { class: 'proj-file' }, proj.fileName),
    ),
    statBox(all, '이 프로젝트 지원률'),
    section('프로그램', programs.length, listOf(programs)),
    section('내 블록', blocks.length, listOf(blocks)),
    section('변수', proj.variables.length,
      h('ul', { class: 'list plain' }, ...proj.variables.map((v) => h('li', {}, h('span', {}, v.name), h('span', { class: 'muted' }, VAR_TYPE[v.type] ?? v.type))))),
    section('소리 파일', proj.sounds.length, h('ul', { class: 'list plain' }, ...proj.sounds.map((n) => h('li', {}, n))), false),
    section('그림 파일', proj.images.length, h('ul', { class: 'list plain' }, ...proj.images.map((n) => h('li', {}, n))), false),
    section('그 밖의 파일 (그대로 둠)', proj.others.length, h('ul', { class: 'list plain' }, ...proj.others.map((n) => h('li', { class: 'muted' }, n))), false),
  );

  // ── 오른쪽 설명
  function showProgramInfo(e: ProgramEntry) {
    const st = supportStats(proj, e);
    put(detail, 
      h('h2', {}, e.myBlock ? '내 블록' : '프로그램'),
      h('p', { class: 'muted' }, '블록을 누르면 설정 값이 여기에 나와요. 내 블록은 두 번 누르면 열려요.'),
      statBox(st, '이 프로그램 지원률'),
      h('p', { class: 'hint' }, '움직이기: 끌기 또는 스크롤 · 확대: ⌘/Ctrl + 스크롤 · 한눈에: 맞춤'),
    );
  }

  function showBlock(b: BlockNode) {
    const info = lookupBlock(b.target, mine);
    const pvs = paramViews(b);
    const ins = pvs.filter((p) => p.dir === 'in');
    const outs = pvs.filter((p) => p.dir === 'out');
    const fam = info.supported ? info.family : 'Unknown';
    put(detail, 
      h('div', { class: 'd-head' },
        h('span', { class: 'chip', style: `background:${FAMILY_COLOR[fam]}` }, familyKo(fam)),
        info.supported ? null : h('span', { class: 'chip chip-no' }, '미지원'),
      ),
      h('h2', {}, info.name),
      info.mode ? h('div', { class: 'd-mode' }, info.mode) : null,
      info.why ? h('p', { class: 'warn' }, info.why) : null,
      h('p', { class: 'd-sum' }, summary(b, mine)),
      ins.length ? h('h3', {}, '설정 값') : null,
      ins.length ? h('table', { class: 'ptable' }, ...ins.map((p) => h('tr', {}, h('th', {}, p.label), h('td', { class: p.wired ? 'wired' : '' }, p.text || '—')))) : null,
      outs.length ? h('h3', {}, '내보내는 값') : null,
      outs.length ? h('table', { class: 'ptable' }, ...outs.map((p) => h('tr', {}, h('th', {}, p.label), h('td', { class: 'muted' }, p.text || '쓰지 않음')))) : null,
      info.myBlock && info.supported
        ? h('button', { type: 'button', class: 'btn btn-sm', onclick: () => {
            const e = proj.programs.find((x) => x.myBlock && x.name === info.myBlock);
            if (e) open(e);
          } }, `‘${info.myBlock}’ 열기`)
        : null,
      b.note ? h('p', { class: 'note-t' }, `메모: ${b.note}`) : null,
      h('p', { class: 'raw' }, b.target),
    );
  }

  function open(e: ProgramEntry) {
    if (current) items.get(current)?.classList.remove('on');
    current = e;
    items.get(e)?.classList.add('on');
    put(title, h('span', { class: 'kind' }, e.myBlock ? '내 블록' : '프로그램'), h('b', {}, e.name));
    put(holder);
    if (!e.program) {
      holder.append(h('div', { class: 'empty' }, h('p', {}, '이 프로그램을 읽지 못했어요.'), h('p', { class: 'muted' }, e.error ?? '')));
      put(detail, );
      return;
    }
    const dv = diagramView(e.program, {
      myBlocks: mine,
      onSelect: (b) => (b ? showBlock(b) : showProgramInfo(e)),
      onOpenMyBlock: (name) => {
        const t = proj.programs.find((x) => x.myBlock && x.name === name);
        if (t) open(t);
      },
    });
    holder.append(dv.el);
    showProgramInfo(e);
  }

  const first = programs[0] ?? proj.programs[0];
  if (first) open(first);
  else holder.append(h('div', { class: 'empty' }, '이 프로젝트에는 프로그램이 없어요.'));
  return root;
}
