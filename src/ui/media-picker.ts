// 그림 · 소리 고르기 — 이 프로젝트에 든 것 + 이 컴퓨터의 EV3 Lab 에서 가져온 것(브라우저 보관함)
import { L } from '../i18n';
import type { BlockNode, Term } from '../model/types';
import { mediaImport, mediaList, type MediaItem, type MediaKind } from '../media/library';
import { playRsf, rgfCanvas, stopRsf } from '../media/preview';
import { mediaFromHelper } from '../media/from-helper';
import { h, put } from './dom';

/** 이 칸이 그림 · 소리 파일 이름 칸인가 */
export function mediaKindFor(b: BlockNode, t: Term): MediaKind | null {
  if (!t.param || t.dir !== 'in' || t.wire) return null;
  if (/^DisplayFile/.test(b.target) && t.id === 'Filename') return 'rgf';
  if (/^PlaySoundFile/.test(b.target) && t.id === 'Name') return 'rsf';
  return null;
}

export const MAC_PATH = '/Applications/LEGO MINDSTORMS Education EV3.app/Contents/MonoBundle/Resources/BrickResources/Education';

export interface PickerHost {
  /** 이 프로젝트에 든 파일(이름 → 내용) */
  projectFiles(kind: MediaKind): { file: string; bytes: Uint8Array }[];
  /** 골랐을 때 — item 은 보관함에서 고른 것(프로젝트에 넣어야 함) */
  pick(name: string, item?: MediaItem): void;
}

const bare = (f: string) => f.replace(/\.(rgf|rsf)$/i, '');

/** EV3 Lab 폴더 고르기 → 보관함에 넣기 */
export function importButton(after: () => void, cls = 'btn btn-sm'): HTMLElement {
  const inp = h('input', { type: 'file', multiple: true, hidden: true }) as HTMLInputElement;
  inp.setAttribute('webkitdirectory', '');
  const btn = h('button', { type: 'button', class: cls }, L('📁 EV3 Lab에서 가져오기', '📁 Import from EV3 Lab'));
  btn.addEventListener('click', () => inp.click());
  inp.addEventListener('change', async () => {
    if (!inp.files?.length) return;
    btn.textContent = L('가져오는 중…', 'Importing…');
    try {
      const r = await mediaImport(inp.files);
      if (!r.rgf && !r.rsf) alert(L('이 폴더에서 그림(.rgf) · 소리(.rsf) 파일을 찾지 못했어요. 아래 안내의 폴더를 골라 주세요.', 'No image (.rgf) or sound (.rsf) files were found in that folder. Please choose the folder shown in the guide below.'));
      else alert(L(`그림 ${r.rgf}개 · 소리 ${r.rsf}개를 가져왔어요. 이 브라우저에 남아 있어서 다음부터는 바로 고를 수 있어요.`, `Imported ${r.rgf} images and ${r.rsf} sounds. They stay in this browser, so you can pick them right away next time.`));
    } catch (e) {
      alert((e as Error).message);
    }
    btn.textContent = L('📁 EV3 Lab에서 가져오기', '📁 Import from EV3 Lab');
    inp.value = '';
    after();
  });
  return h('span', {}, btn, inp);
}

/** 가져올 폴더 안내 */
export function importGuide(): HTMLElement {
  const copy = h('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, L('경로 복사', 'Copy path'));
  copy.addEventListener('click', () => {
    navigator.clipboard?.writeText(MAC_PATH).then(() => (copy.textContent = L('복사했어요', 'Copied')), () => undefined);
  });
  return h('details', { class: 'media-guide' },
    h('summary', {}, L('어느 폴더를 고르나요?', 'Which folder do I choose?')),
    h('p', {}, L('EV3 Lab(EV3 Classroom 아님)이 깔린 컴퓨터에서 BrickResources 안의 Education 폴더를 고르세요. 그 안의 그림 · 소리를 모두 가져와요.', 'On a computer with EV3 Lab installed (not EV3 Classroom), choose the Education folder inside BrickResources. All images and sounds inside are imported.')),
    h('p', {}, h('b', {}, 'Mac: '), L('폴더 고르기 창에서 ⌘⇧G 를 누르고 아래 경로를 붙여 넣은 뒤 「업로드」를 누르세요.', 'In the folder dialog press ⌘⇧G, paste the path below, then click "Upload".')),
    h('code', { class: 'media-path' }, MAC_PATH), copy,
    h('p', {}, h('b', {}, 'Windows: '), L('EV3 Lab 설치 폴더(보통 C:\\Program Files (x86)\\LEGO Software\\…) 안의 Resources\\BrickResources\\Education 폴더를 고르세요.', 'Choose the Resources\\BrickResources\\Education folder inside the EV3 Lab install folder (usually C:\\Program Files (x86)\\LEGO Software\\…).')),
    h('p', { class: 'muted small' }, L('파일은 이 브라우저 안에만 저장되고 어디에도 올라가지 않아요.', 'Files are kept only in this browser and are never uploaded anywhere.')),
  );
}

/** 고르기 창 내용 — 비동기로 보관함을 읽어 채움 */
export function mediaPicker(kind: MediaKind, current: string, host: PickerHost): HTMLElement {
  const box = h('div', { class: 'media-pick ' + kind });
  const search = h('input', { type: 'search', class: 'input input-sm', placeholder: L('이름으로 찾기', 'Search by name') }) as HTMLInputElement;
  const body = h('div', { class: 'media-body' });
  let asked = false;
  const render = async () => {
    const lib = (await mediaList()).filter((x) => x.kind === kind);
    if (!lib.length && !asked) {
      asked = true;
      void mediaFromHelper(true).then((n) => { if (n) void render(); });
    }
    const proj = host.projectFiles(kind);
    const q = search.value.trim().toLowerCase();
    const groups: { title: string; items: { file: string; bytes: Uint8Array; lib?: MediaItem }[] }[] = [];
    const inProj = new Set(proj.map((p) => p.file.toLowerCase()));
    if (proj.length) groups.push({ title: L('이 프로젝트', 'This project'), items: proj });
    const cats = new Map<string, MediaItem[]>();
    for (const it of lib) {
      if (inProj.has(it.file.toLowerCase())) continue;
      const c = it.cat || L('기타', 'Other');
      cats.set(c, [...(cats.get(c) ?? []), it]);
    }
    for (const [c, xs] of cats) groups.push({ title: c, items: xs.map((x) => ({ file: x.file, bytes: x.bytes, lib: x })) });
    const tile = (it: { file: string; bytes: Uint8Array; lib?: MediaItem }) => {
      const name = bare(it.file);
      const on = name.toLowerCase() === current.toLowerCase();
      const choose = () => {
        stopRsf();
        host.pick(name, it.lib);
      };
      if (kind === 'rgf') {
        return h('button', { type: 'button', class: 'media-tile' + (on ? ' on' : ''), title: name, onclick: choose }, rgfCanvas(it.bytes, 0.5), h('span', {}, name));
      }
      return h('div', { class: 'media-row' + (on ? ' on' : '') },
        h('button', { type: 'button', class: 'btn btn-sm btn-ghost media-play', title: L('들어 보기', 'Listen'), onclick: () => playRsf(it.bytes) }, '▶'),
        h('span', { class: 'media-name' }, name),
        h('button', { type: 'button', class: 'btn btn-sm', onclick: choose }, on ? L('고름', 'Chosen') : L('고르기', 'Pick')));
    };
    const kids: HTMLElement[] = [];
    for (const g of groups) {
      const items = g.items.filter((x) => !q || bare(x.file).toLowerCase().includes(q));
      if (!items.length) continue;
      kids.push(h('div', { class: 'media-cat' }, g.title), h('div', { class: kind === 'rgf' ? 'media-grid' : 'media-list' }, ...items.map(tile)));
    }
    if (!lib.length) kids.push(h('p', { class: 'media-empty' }, kind === 'rgf'
      ? L('EV3 Lab 그림이 아직 없어요. 맥에서는 연결 도우미(1.0.2 이상)를 켜 두면 저절로 불러와요. 아니면 아래 단추로 한 번만 가져오세요.', "No EV3 Lab images yet. On a Mac, keep the connection helper (1.0.2 or later) running and they load automatically. Otherwise import them once with the button below.")
      : L('EV3 Lab 소리가 아직 없어요. 맥에서는 연결 도우미(1.0.2 이상)를 켜 두면 저절로 불러와요. 아니면 아래 단추로 한 번만 가져오세요.', "No EV3 Lab sounds yet. On a Mac, keep the connection helper (1.0.2 or later) running and they load automatically. Otherwise import them once with the button below.")));
    else if (!kids.length) kids.push(h('p', { class: 'muted small' }, L('찾는 이름이 없어요', 'No matches')));
    put(body, ...kids);
  };
  search.addEventListener('input', () => void render());
  search.addEventListener('keydown', (e) => e.stopPropagation());
  put(box,
    h('div', { class: 'pop-title' }, kind === 'rgf' ? L('그림 고르기', 'Pick an image') : L('소리 고르기', 'Pick a sound')),
    search, body,
    h('div', { class: 'media-foot' }, importButton(() => void render(), 'btn btn-sm btn-ghost'), importGuide()),
  );
  void render();
  return box;
}
