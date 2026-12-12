import './style.css';
import { readProject } from './ev3file/project';
import { detectSupport } from './support';
import { h } from './ui/dom';
import { header } from './ui/header';
import { home } from './ui/home';
import { dropZone, pickFile } from './ui/open';
import { projectView } from './ui/project-view';
import { unsupported } from './ui/unsupported';

const app = document.getElementById('app')!;
const support = detectSupport();
// 주소 끝 ?sim=safari — 크롬에서도 사파리 안내 화면을 미리 봄
if (/[?&]sim=safari\b/.test(location.search)) {
  Object.assign(support, { hid: false, serial: false, ok: false, browser: 'safari' });
}
document.documentElement.dataset.support = support.ok ? 'ok' : 'no';

const main = document.createElement('main');
const foot = document.createElement('footer');
foot.textContent = `버전 ${__APP_VERSION__} · LEGO, MINDSTORMS 는 LEGO Group 의 상표이며, 이 앱은 LEGO Group 과 관계없어요.`;
app.textContent = '';
app.append(header(), main, foot); // replaceChildren 은 사파리 13 에 없음

function show(el: HTMLElement, wide = false) {
  main.textContent = '';
  main.className = wide ? 'wide' : '';
  document.documentElement.classList.toggle('in-project', wide);
  main.append(el);
}

function toast(msg: string) {
  const t = h('div', { class: 'toast', role: 'alert' }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 5000);
}

async function openFile(f: File) {
  if (!/\.ev3$/i.test(f.name)) {
    toast('.ev3 파일만 열 수 있어요.');
    return;
  }
  try {
    const proj = await readProject(await f.arrayBuffer(), f.name);
    show(projectView(proj, goHome), true);
  } catch (e) {
    toast((e as Error).message || '파일을 열 수 없어요.');
  }
}

function goHome() {
  show(support.ok ? home(support, { openFile: () => pickFile(openFile) }) : unsupported(support, () => show(home(support, { openFile: () => pickFile(openFile) }))));
}

dropZone(document.body, openFile);
goHome();
