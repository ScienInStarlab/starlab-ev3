import { REPORT_MAIL, reportLink } from './ui/report';
import './style.css';
import { readProject, type Ev3Project } from './ev3file/project';
import { newProject } from './ev3file/template';
import { detectSupport } from './support';
import { L, lang } from './i18n';
import { h } from './ui/dom';
import { header } from './ui/header';
import { brickView } from './ui/brick-view';
import { connect, resume } from './ui/connection';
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
document.documentElement.lang = lang;
document.documentElement.dataset.support = support.ok ? 'ok' : 'no';

const main = document.createElement('main');
const foot = document.createElement('footer');
foot.textContent = L(
  `버전 ${__APP_VERSION__} · STARLAB · 만든 사람 Sungho, Hong in KOREA · LEGO, MINDSTORMS 는 LEGO Group 의 상표이며, 이 앱은 LEGO Group 과 관계없어요.`,
  `Version ${__APP_VERSION__} · STARLAB · Made by Sungho, Hong in KOREA · LEGO and MINDSTORMS are trademarks of the LEGO Group, and this app is not affiliated with the LEGO Group.`,
);
foot.append(L(' · 버그 보고: ', ' · Report a bug: '), reportLink(REPORT_MAIL));
app.textContent = '';
app.append(header(), main, foot); // replaceChildren 은 사파리 13 에 없음

function show(el: HTMLElement, wide = false) {
  main.querySelector('.py')?.dispatchEvent(new Event('py-close')); // 파이썬 화면을 떠남 — 쓰던 글을 남기고 가상 브릭을 멈춤
  main.textContent = '';
  main.className = wide ? 'wide' : '';
  document.documentElement.classList.toggle('in-project', wide);
  main.append(el);
}

/** 알림 — 짧은 말은 5초 뒤 저절로, 긴 말(오류 안내 등)은 '확인'을 누를 때까지 남김 */
function toast(msg: string) {
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  const ok = h('button', { type: 'button', class: 'btn btn-sm toast-ok' }, L('확인', 'OK'));
  const t = h('div', { class: 'toast', role: 'alert' }, h('span', { class: 'toast-msg' }, msg), ok);
  ok.addEventListener('click', () => t.remove());
  document.body.append(t);
  if (msg.length <= 40) setTimeout(() => t.remove(), 5000);
}

/** 파이썬 화면 — 편집기가 커서 열 때만 불러옴 */
async function showPython(file?: { name: string; src: string }) {
  try {
    const { pythonView } = await import('./python/view');
    show(pythonView({ support, toast, file, onBack: goHome }), true);
  } catch (e) {
    toast((e as Error).message || L('파이썬 화면을 열지 못했어요.', 'Could not open the Python editor.'));
  }
}

async function openFile(f: File) {
  if (/\.py$/i.test(f.name)) {
    await showPython({ name: f.name.replace(/\.py$/i, ''), src: (await f.text()).replace(/\r\n?/g, '\n') });
    return;
  }
  if (!/\.ev3$/i.test(f.name)) {
    toast(L('.ev3 · .py 파일만 열 수 있어요.', 'Only .ev3 and .py files can be opened.'));
    return;
  }
  try {
    showProject(await readProject(await f.arrayBuffer(), f.name));
  } catch (e) {
    toast((e as Error).message || L('파일을 열 수 없어요.', 'Could not open the file.'));
  }
}

function showProject(proj: Ev3Project, start?: string) {
  show(projectView(proj, goHome, { support, toast, start, reopen: (s) => showProject(proj, s) }), true);
}

const actions = {
  openFile: () => pickFile(openFile),
  newProject: () => showProject(newProject()),
  python: () => void showPython(),
  connect: () => show(brickView({ support, onBack: goHome, toast })),
};

function goHome() {
  show(support.ok ? home(support, actions) : unsupported(support, () => show(home(support, actions))));
}

dropZone(document.body, openFile);
// 주소 끝 ?sim=brick — 가상 브릭으로 바로 브릭 화면
if (/[?&]sim=brick\b/.test(location.search)) {
  actions.connect();
  connect('sim').catch((e) => toast((e as Error).message));
}
else goHome();

// 오프라인 캐시(배포판에서만 — 개발 서버에서는 고친 것이 바로 보이게)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js?v=${encodeURIComponent(__APP_VERSION__)}`)
      .then(async (reg) => {
        await navigator.serviceWorker.ready;
        const urls = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin));
        (reg.active ?? navigator.serviceWorker.controller)?.postMessage({ cache: [location.href.split('#')[0].split('?')[0], ...urls] });
      })
      .catch(() => {});
  });
}

// 맥: 새로 고침 전 블루투스 연결을 연결 도우미가 붙잡고 있으면 저절로 이어받음
if (support.ok) {
  void resume().then((b) => {
    if (b) toast(L('블루투스 연결을 이어받았어요', 'Resumed the Bluetooth connection'));
  });
}
