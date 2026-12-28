import { REPORT_MAIL, reportLink } from './ui/report';
import './style.css';
import { readProject, type Ev3Project } from './ev3file/project';
import { newProject } from './ev3file/template';
import { detectSupport } from './support';
import { L, lang } from './i18n';
import { h } from './ui/dom';
import { header } from './ui/header';
import { brickView } from './ui/brick-view';
import { connect, onBrick, resume } from './ui/connection';
import { isSpikePython } from './spike/detect';
import { home } from './ui/home';
import { dropZone, pickFile } from './ui/open';
import { projectView } from './ui/project-view';
import { unsupported } from './ui/unsupported';
import { askResume } from './ui/resume';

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
app.append(header(toast), main, foot); // replaceChildren 은 사파리 13 에 없음

function show(el: HTMLElement, wide = false) {
  main.querySelector('.py')?.dispatchEvent(new Event('py-close')); // 파이썬 화면을 떠남 — 쓰던 글을 남기고 가상 브릭을 멈춤
  main.textContent = '';
  main.className = wide ? 'wide' : '';
  document.documentElement.classList.toggle('in-project', wide);
  // 스파이크 화면에서는 EV3 가 연결됐을 때만 위의 EV3 포트 뷰를 보임
  document.documentElement.classList.toggle('in-spike', el.classList.contains('spike'));
  main.append(el);
}
onBrick((b) => document.documentElement.classList.toggle('ev3-on', !!b));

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
async function showPython(file?: { name: string; src: string }, back?: { go(): void; label: string; title: string }) {
  try {
    const { pythonView } = await import('./python/view');
    show(pythonView({ support, toast, file, onBack: back?.go ?? goHome, back }), true);
  } catch (e) {
    toast((e as Error).message || L('파이썬 화면을 열지 못했어요.', 'Could not open the Python editor.'));
  }
}

async function openFile(f: File) {
  if (/\.llsp3?$/i.test(f.name)) {
    try {
      const { readLlsp3 } = await import('./spike/llsp3');
      const r = await readLlsp3(await f.arrayBuffer());
      if (r.type !== 'python' && !(r.type === 'word-blocks' && r.project)) return toast(L('이 종류의 스파이크 프로젝트는 아직 열 수 없어요.', 'This kind of SPIKE project cannot be opened yet.'));
      await showSpike({ name: r.name || f.name.replace(/\.llsp3?$/i, ''), code: r.code, slot: r.slot, id: r.id, created: r.created, project: r.project });
    } catch (e) {
      toast(L('스파이크 파일을 열 수 없어요. 스파이크 앱 3 의 .llsp3 파일만 열려요.', 'Could not open the SPIKE file. Only SPIKE App 3 .llsp3 files can be opened.'));
    }
    return;
  }
  if (/\.py$/i.test(f.name)) {
    const src = (await f.text()).replace(/\r\n?/g, '\n');
    const name = f.name.replace(/\.py$/i, '');
    // 스파이크 파이썬(hub · runloop …)이면 스파이크 화면, 아니면 EV3 파이썬
    if (isSpikePython(src)) await showSpike({ name, code: src }, 'python');
    else await showPython({ name, src });
    return;
  }
  if (!/\.ev3$/i.test(f.name)) {
    toast(L('.ev3 · .py · .llsp3 파일만 열 수 있어요.', 'Only .ev3, .py and .llsp3 files can be opened.'));
    return;
  }
  try {
    showProject(await readProject(await f.arrayBuffer(), f.name));
  } catch (e) {
    toast((e as Error).message || L('파일을 열 수 없어요.', 'Could not open the file.'));
  }
}

function showProject(proj: Ev3Project, start?: string) {
  show(projectView(proj, goHome, { support, toast, start, reopen: (s) => showProject(proj, s), toPython: (f) => void toPython(proj, f) }), true);
}

/** 블록 프로그램 → 파이썬 편집기 (뒤로 가면 그 블록 프로그램으로) */
async function toPython(proj: Ev3Project, file: string) {
  try {
    const { ev3ToPython } = await import('./python/from-ev3');
    const r = ev3ToPython(proj, file);
    if (!r.src) return toast(r.notes[0] ?? L('바꾸지 못했어요.', 'Could not convert.'));
    const name = proj.programs.find((p) => p.file === file)?.name ?? proj.title;
    await showPython({ name, src: r.src }, {
      go: () => showProject(proj, file),
      label: L('← 블록으로', '← Blocks'),
      title: L('블록 프로젝트로 돌아가요 — 파이썬 글도 남아 있어요', 'Back to the block project — the Python code is kept'),
    });
    toast(
      r.todo
        ? L(`파이썬으로 바꿨어요 — 블록 ${r.blocks}개 중 ${r.todo}개는 바꾸지 못해 TODO 로 남겼어요. 확인할 곳은 글 맨 아래에 있어요.`, `Converted to Python — ${r.todo} of ${r.blocks} blocks could not be converted and are left as TODO. Things to check are at the bottom.`)
        : r.notes.length
          ? L(`파이썬으로 바꿨어요 (블록 ${r.blocks}개). 조금 달라지는 곳은 글 맨 아래에 적어 두었어요.`, `Converted to Python (${r.blocks} blocks). Small differences are noted at the bottom.`)
          : L(`파이썬으로 바꿨어요 (블록 ${r.blocks}개).`, `Converted to Python (${r.blocks} blocks).`),
    );
  } catch (e) {
    toast((e as Error).message || L('파이썬으로 바꾸지 못했어요.', 'Could not convert to Python.'));
  }
}

const actions = {
  openFile: () => pickFile(openFile),
  newProject: () => showProject(newProject()),
  python: () => void (async () => {
    const v = await import('./python/view');
    if (v.hasSavedWork() && !(await askResume(L('EV3 파이썬에서 만들던 프로그램이 남아 있어요.', 'An EV3 Python program you were working on is still here.')))) v.clearSavedWork();
    await showPython();
  })(),
  connect: () => show(brickView({ support, onBack: goHome, toast })),
  spike: () => void newSpike(),
  spikePython: () => void newSpike('python'),
  spikeWords: () => void newSpike('words'),
};

/** 새 프로젝트 → 스파이크 — 지난 작업이 있으면 이어서 할지 물음 */
async function newSpike(mode?: import('./spike/view').SpikeMode) {
  try {
    const v = await import('./spike/view');
    if (v.spikeHasSavedWork() && !(await askResume(L('스파이크 프라임에서 만들던 프로그램이 남아 있어요.', 'A SPIKE Prime program you were working on is still here.')))) v.spikeClearSavedWork();
  } catch { /* 화면을 못 불러오면 showSpike 가 알림 */ }
  await showSpike(undefined, mode);
}

/** 스파이크 프라임 화면 — 열 때만 불러옴 */
async function showSpike(file?: import('./spike/view').SpikeOpen, mode?: import('./spike/view').SpikeMode) {
  try {
    const { spikeView } = await import('./spike/view');
    show(spikeView({ toast, onBack: goHome, file, mode }), true);
  } catch (e) {
    toast((e as Error).message || L('스파이크 화면을 열지 못했어요.', 'Could not open the SPIKE screen.'));
  }
}

function goHome() {
  show(support.ok ? home(support, actions) : unsupported(support, () => show(home(support, actions))));
}

dropZone(document.body, openFile);
// 주소 끝 ?sim=brick — 가상 브릭으로 바로 브릭 화면
if (/[?&]spike\b/.test(location.search)) void showSpike();
else if (/[?&]sim=brick\b/.test(location.search)) {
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
