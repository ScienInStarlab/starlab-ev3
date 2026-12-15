// 실행 막대 — ⬇ 다운로드(컴파일 → 브릭에 보내기) · ▶ 다운로드 후 실행 · ■ 멈춤 · 상태.
// 컴파일 오류는 오른쪽 칸에 목록으로, 누르면 그 블록으로 감.
import { type CompileResult, compileProgram, type Problem } from '../compiler/compile';
import type { Ev3Project, ProgramEntry } from '../ev3file/project';
import type { Brick } from '../protocol/brick';
import { planRun, sendAndRun } from '../protocol/upload';
import type { Support } from '../support';
import type { TransportKind } from '../transport/types';
import { brick, connect, onBrick } from './connection';
import { h } from './dom';
import { connFailBox } from './conn-fail';
import { isMac } from '../transport/helper';
import { VirtualBrick } from '../sim/virtual-brick';

export interface RunPanelOptions {
  proj: Ev3Project;
  support?: Support;
  toast(msg: string): void;
  /** 지금 화면의 프로그램 */
  current(): ProgramEntry | undefined;
  /** 오른쪽 칸에 내용 보이기 */
  showDetail(...kids: (Node | null)[]): void;
  /** 오류 블록으로 가기(그 프로그램을 열고 블록을 가운데로) */
  goTo(p: Problem): void;
  /** 오류가 바뀜(화면의 빨간 표시) */
  onProblems(ps: Problem[]): void;
}

export interface RunPanel {
  el: HTMLElement;
  /** 프로그램을 바꿔 열 때 */
  refresh(): void;
  /** 시작 블록 하나의 줄만 다운로드 후 실행 */
  runStart(startId: string): void;
  dispose(): void;
}

export function runPanel(o: RunPanelOptions): RunPanel {
  const RUN_TIP = '컴파일해서 브릭에 보내고 바로 실행해요';
  const DL_TIP = '컴파일해서 브릭에 보내기만 해요 — 브릭 메뉴에서 골라 실행해요';
  const dlBtn = h('button', { type: 'button', class: 'btn btn-sm btn-ghost btn-dl', title: DL_TIP }, '⬇ 다운로드');
  const runBtn = h('button', { type: 'button', class: 'btn btn-sm btn-run', title: RUN_TIP }, '▶ 다운로드 후 실행');
  const stopBtn = h('button', { type: 'button', class: 'btn btn-sm btn-ghost btn-stop', title: '브릭 프로그램 멈춤', disabled: true }, '■ 멈춤');
  const status = h('span', { class: 'run-status', role: 'status' });
  const el = h('div', { class: 'runbar' }, dlBtn, runBtn, stopBtn, status);
  let busy = false;
  let poll: number | undefined;
  let gen = 0;
  /** EV3 없이 실행 중인 가상 브릭 */
  let vb: VirtualBrick | null = null;

  const say = (t: string, kind: '' | 'ok' | 'err' | 'busy' = '') => {
    status.textContent = t;
    status.className = 'run-status' + (kind ? ' ' + kind : '');
  };

  function refresh() {
    const e = o.current();
    const can = !!e?.program && !e.myBlock;
    runBtn.disabled = dlBtn.disabled = busy || !can;
    runBtn.title = e?.myBlock ? '내 블록은 프로그램 안에서 실행돼요' : RUN_TIP;
    dlBtn.title = e?.myBlock ? '내 블록은 그것을 쓰는 프로그램과 함께 보내져요' : DL_TIP;
    stopBtn.disabled = !brick() && !vb?.isRunning;
  }

  function stopPoll() {
    if (poll !== undefined) clearInterval(poll);
    poll = undefined;
  }

  /** 실행이 끝났는지 1초마다 봄 */
  function watch(b: Brick) {
    stopPoll();
    const my = ++gen;
    poll = window.setInterval(async () => {
      if (!el.isConnected) return dispose();
      if (my !== gen || brick() !== b) return stopPoll();
      try {
        if (!(await b.programRunning())) {
          stopPoll();
          if (my === gen) say('프로그램이 끝났어요', 'ok');
        }
      } catch {
        stopPoll();
      }
    }, 1000);
  }

  function showErrors(res: CompileResult, e: ProgramEntry) {
    const list = h('ul', { class: 'errs' },
      ...res.errors.map((p) =>
        h('li', {},
          h('button', { type: 'button', class: 'err-item', onclick: () => o.goTo(p) },
            p.program !== e.file ? h('span', { class: 'err-where' }, `내 블록 ${p.program.replace(/\.ev3p$/i, '')}`) : null,
            h('span', {}, p.text),
          ),
        ),
      ),
    );
    o.showDetail(
      h('h2', {}, '실행할 수 없어요'),
      h('p', { class: 'muted' }, `고칠 곳 ${res.errors.length}개 — 누르면 그 블록으로 가요. 빨간 점선 블록이 문제예요.`),
      list,
    );
  }

  runBtn.addEventListener('click', () => go(true));
  dlBtn.addEventListener('click', () => go(false));

  /** run = 다운로드 후 실행, 아니면 다운로드만 · onlyStart = 그 시작 블록 줄만 */
  async function go(run: boolean, onlyStart?: string) {
    const e = o.current();
    if (!e?.program || busy) return;
    if (e.myBlock) {
      o.toast('내 블록은 그것을 쓰는 프로그램 안에서 실행돼요.');
      return;
    }
    const part = onlyStart && e.program.root.nodes.filter((x) => x.kind === 'block' && x.tag === 'StartBlock').length > 1 ? ' (누른 시작 블록만)' : '';
    busy = true;
    refresh();
    try {
      say('컴파일하는 중…', 'busy');
      const res = compileProgram(o.proj, e.file, onlyStart);
      o.onProblems(res.errors);
      if (!res.rbf) {
        say(`고칠 곳 ${res.errors.length}개`, 'err');
        showErrors(res, e);
        return;
      }
      vb?.stop();
      vb = null;
      const plan = planRun(o.proj, e, res.rbf, res.files);
      const b = brick();
      if (!b && !run) {
        say('브릭이 연결되지 않았어요', 'err');
        o.showDetail(
          h('h2', {}, '브릭을 연결하세요'),
          h('p', { class: 'muted' }, '다운로드는 EV3 브릭에 프로그램을 보내 두는 거라 브릭이 연결되어 있어야 해요. 연결한 뒤 ⬇ 다운로드를 다시 누르세요.'),
          h('p', { class: 'hint' }, 'EV3 없이 동작을 보려면 ▶ 다운로드 후 실행 — 가상 브릭에서 돌아요.'),
          connectRow(),
        );
        return;
      }
      if (!b) {
        // EV3 가 없으면 가상 브릭에서
        runVirtual(e, res.rbf, plan.files, res.warnings.map((w) => w.text));
        return;
      }
      if (plan.missing.length) o.toast(`프로젝트에 없는 파일이 있어요: ${plan.missing.join(', ')} — 그 소리 · 그림은 나오지 않아요.`);
      await sendAndRun(b, plan, (st) => {
        if (st.k === 'stop') say('브릭 준비 중…', 'busy');
        else if (st.k === 'send') say(`보내는 중 ${Math.round((st.sent / Math.max(1, st.total)) * 100)}%`, 'busy');
        else say('실행 시작…', 'busy');
      }, run);
      const where = plan.rbfPath.replace('../prjs/', '');
      if (!run) {
        say(`다운로드 완료 · ${where}`, 'ok');
        o.showDetail(
          h('h2', {}, '다운로드했어요'),
          h('p', { class: 'muted' }, `브릭의 ${where} 에 저장했어요. 브릭 화면의 파일 메뉴(두 번째 탭)에서 프로젝트 폴더 → ${e.name} 을 골라 가운데 버튼을 누르면 실행돼요.`),
          res.warnings.length ? h('ul', { class: 'errs warn-list' }, ...res.warnings.map((w) => h('li', {}, w.text))) : null,
          h('p', { class: 'hint' }, '바로 돌려 보려면 ▶ 다운로드 후 실행.'),
        );
        return;
      }
      say(`실행 중${part} · ${plan.rbfPath.replace('../prjs/', '')}`, 'ok');
      o.showDetail(
        h('h2', {}, '실행 중이에요' + part),
        part ? h('p', { class: 'hint' }, '다른 시작 블록 줄은 이번엔 돌지 않아요. 브릭에 저장된 파일도 이 줄만 들어 있어요 — 전체를 보내려면 ▶ 다운로드 후 실행.') : null,
        h('p', { class: 'muted' }, `브릭의 ${plan.rbfPath.replace('../prjs/', '')} 에 저장했어요. 다음엔 브릭 메뉴에서도 실행할 수 있어요.`),
        res.warnings.length ? h('ul', { class: 'errs warn-list' }, ...res.warnings.map((w) => h('li', {}, w.text))) : null,
        h('p', { class: 'hint' }, '멈추려면 ■ 멈춤, 또는 브릭의 뒤로 버튼.'),
      );
      watch(b);
    } catch (err) {
      const m = run ? '실행하지 못했어요' : '다운로드하지 못했어요';
      say(m, 'err');
      o.toast((err as Error).message || m + '.');
    } finally {
      busy = false;
      refresh();
    }
  }

  /** USB · 블루투스 연결 단추 줄 */
  function connectRow(after?: () => void): HTMLElement {
    const usb = h('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, 'USB 로 연결');
    const bt = h('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, '블루투스로 연결');
    const real = async (kind: TransportKind) => {
      try {
        await connect(kind);
        after?.();
        o.showDetail(h('p', { class: 'muted' }, '브릭을 연결했어요. ⬇ 다운로드 또는 ▶ 다운로드 후 실행을 누르세요.'));
      } catch (err) {
        const m = (err as Error).message || '연결하지 못했어요.';
        if ((err as Error).name !== 'NotFoundError' && !/고르지 않았/.test(m)) {
          o.toast(m);
          o.showDetail(h('div', {}, connFailBox(m), connectRow(after)));
        }
      }
    };
    usb.addEventListener('click', () => real('usb'));
    bt.addEventListener('click', () => real('bt'));
    const s = o.support;
    return h('div', { class: 'conn-row' }, s?.hid !== false ? usb : null, s?.serial !== false || isMac() ? bt : null);
  }

  function runVirtual(e: ProgramEntry, rbf: Uint8Array, files: { path: string; bytes: Uint8Array }[], warns: string[]) {
    const map = new Map<string, Uint8Array>();
    for (const f of files) map.set(f.path.replace(/^.*\//, ''), f.bytes);
    const v = new VirtualBrick({
      rbf,
      files: map,
      proj: o.proj,
      onEnd: (why, msg) => {
        if (vb !== v) return;
        say(why === 'done' ? '프로그램이 끝났어요 (가상 브릭)' : why === 'stop' ? '멈췄어요' : '오류로 멈췄어요', why === 'error' ? 'err' : 'ok');
        if (why === 'error' && msg) o.toast(msg);
        refresh();
      },
    });
    vb = v;
    if (import.meta.env.DEV) (window as unknown as { __vb: VirtualBrick }).__vb = v;
    o.showDetail(
      h('h2', {}, '가상 브릭'),
      h('p', { class: 'muted' }, `EV3 가 연결되지 않아 ${e.name} 를 가상 브릭에서 돌려요. 화면 · 표시등 · 소리 · 모터가 움직이고, 센서 값은 아래에서 바꿔요. 뒤로 버튼(왼쪽 위)이나 ■ 멈춤으로 멈춰요.`),
      v.el,
      warns.length ? h('ul', { class: 'errs warn-list' }, ...warns.map((w) => h('li', {}, w))) : null,
      h('p', { class: 'hint' }, '실제 브릭에서 돌리려면 연결하세요.'),
      connectRow(() => v.stop()),
    );
    v.start();
    say('가상 브릭에서 실행 중', 'ok');
  }

  stopBtn.addEventListener('click', async () => {
    if (vb?.isRunning) {
      vb.stop();
      return;
    }
    const b = brick();
    if (!b) return;
    gen++;
    stopPoll();
    try {
      await b.stopProgram();
      say('멈췄어요');
    } catch (err) {
      o.toast((err as Error).message || '멈추지 못했어요.');
    }
  });

  const off = onBrick((b) => {
    if (!el.isConnected) return dispose();
    if (!b) {
      stopPoll();
      if (status.classList.contains('ok') || status.classList.contains('busy')) say('브릭 연결이 끊겼어요', 'err');
    }
    refresh();
  });

  function dispose() {
    vb?.stop();
    off();
    stopPoll();
    gen++;
  }

  refresh();
  return { el, refresh, dispose, runStart: (id) => void go(true, id) };
}

