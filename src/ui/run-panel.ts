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
import { connFailBox, NOT_PICKED_RE } from './conn-fail';
import { L } from '../i18n';
import { isMac } from '../transport/helper';
import { VirtualBrick, openWorldNext } from '../sim/virtual-brick';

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
  /** 브릭에 보내기 전 — 프로젝트 · 프로그램 이름이 영어인지(아니면 영어 이름을 물어 바꿈). false = 이번엔 멈춤 */
  checkNames?(): boolean;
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
  const RUN_TIP = L('컴파일해서 브릭에 보내고 바로 실행해요', 'Compile, send to the brick and run right away');
  const DL_TIP = L('컴파일해서 브릭에 보내기만 해요 — 브릭 메뉴에서 골라 실행해요', 'Compile and send to the brick only — run it from the brick menu');
  const dlBtn = h('button', { type: 'button', class: 'btn btn-sm btn-ghost btn-dl', title: DL_TIP }, L('⬇ 다운로드', '⬇ Download'));
  const runBtn = h('button', { type: 'button', class: 'btn btn-sm btn-run', title: RUN_TIP }, L('▶ 다운로드 후 실행', '▶ Download and run'));
  const simBtn = h('button', { type: 'button', class: 'btn btn-sm btn-ghost btn-sim', title: L('브릭 연결은 그대로 두고 이 화면의 가상 브릭에서 돌려요', 'Keep the brick connected and run on the virtual brick on this screen'), hidden: true }, L('🖥 가상 브릭에서 실행', '🖥 Run on virtual brick'));
  const stopBtn = h('button', { type: 'button', class: 'btn btn-sm btn-ghost btn-stop', title: L('브릭 프로그램 멈춤', 'Stop the brick program'), disabled: true }, L('■ 멈춤', '■ Stop'));
  const status = h('span', { class: 'run-status', role: 'status' });
  const matBtn = h('button', { type: 'button', class: 'btn btn-sm btn-ghost btn-sim', title: L('가상 브릭에서 돌리고 3D 로봇 · 매트를 바로 열어요', 'Run on the virtual brick and open the 3D robot and mat') }, L('🤖 매트에서 실행', '🤖 Run on the mat'));
  const el = h('div', { class: 'runbar' }, dlBtn, runBtn, matBtn, simBtn, stopBtn, status);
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
    runBtn.disabled = dlBtn.disabled = simBtn.disabled = matBtn.disabled = busy || !can;
    simBtn.hidden = !brick(); // 브릭이 없으면 ▶ 다운로드 후 실행이 곧 가상 브릭
    runBtn.title = e?.myBlock ? L('내 블록은 프로그램 안에서 실행돼요', 'My Blocks run inside a program') : RUN_TIP;
    dlBtn.title = e?.myBlock ? L('내 블록은 그것을 쓰는 프로그램과 함께 보내져요', 'My Blocks are sent along with the programs that use them') : DL_TIP;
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
          if (my === gen) say(L('프로그램이 끝났어요', 'Program finished'), 'ok');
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
            p.program !== e.file ? h('span', { class: 'err-where' }, L(`내 블록 ${p.program.replace(/\.ev3p$/i, '')}`, `My Block ${p.program.replace(/\.ev3p$/i, '')}`)) : null,
            h('span', {}, p.text),
          ),
        ),
      ),
    );
    o.showDetail(
      h('h2', {}, L('실행할 수 없어요', 'Cannot run')),
      h('p', { class: 'muted' }, L(`고칠 곳 ${res.errors.length}개 — 누르면 그 블록으로 가요. 빨간 점선 블록이 문제예요.`, `${res.errors.length} problem(s) to fix — click one to go to its block. Blocks with a red dashed outline have problems.`)),
      list,
    );
  }

  runBtn.addEventListener('click', () => go(true));
  simBtn.addEventListener('click', () => go(true, undefined, true));
  matBtn.addEventListener('click', () => {
    openWorldNext();
    go(true, undefined, true);
  });
  dlBtn.addEventListener('click', () => go(false));

  /** run = 다운로드 후 실행, 아니면 다운로드만 · onlyStart = 그 시작 블록 줄만 · sim = 브릭이 있어도 가상 브릭에서 */
  async function go(run: boolean, onlyStart?: string, sim = false) {
    const e = o.current();
    if (!e?.program || busy) return;
    if (e.myBlock) {
      o.toast(L('내 블록은 그것을 쓰는 프로그램 안에서 실행돼요.', 'My Blocks run inside the programs that use them.'));
      return;
    }
    if (o.checkNames && !o.checkNames()) return;
    const part = onlyStart && e.program.root.nodes.filter((x) => x.kind === 'block' && x.tag === 'StartBlock').length > 1 ? L(' (누른 시작 블록만)', ' (this Start block only)') : '';
    busy = true;
    refresh();
    try {
      say(L('컴파일하는 중…', 'Compiling…'), 'busy');
      const res = compileProgram(o.proj, e.file, onlyStart);
      o.onProblems(res.errors);
      if (!res.rbf) {
        say(L(`고칠 곳 ${res.errors.length}개`, `${res.errors.length} problem(s) to fix`), 'err');
        showErrors(res, e);
        return;
      }
      vb?.stop();
      vb = null;
      const plan = planRun(o.proj, e, res.rbf, res.files);
      const b = sim ? null : brick();
      if (!b && !run) {
        say(L('브릭이 연결되지 않았어요', 'No brick connected'), 'err');
        o.showDetail(
          h('h2', {}, L('브릭을 연결하세요', 'Connect a brick')),
          h('p', { class: 'muted' }, L('다운로드는 EV3 브릭에 프로그램을 보내 두는 거라 브릭이 연결되어 있어야 해요. 연결한 뒤 ⬇ 다운로드를 다시 누르세요.', 'Download stores the program on the EV3 brick, so a brick must be connected. Connect one, then click ⬇ Download again.')),
          h('p', { class: 'hint' }, L('EV3 없이 동작을 보려면 ▶ 다운로드 후 실행 — 가상 브릭에서 돌아요.', 'To see it run without an EV3, click ▶ Download and run — it runs on a virtual brick.')),
          connectRow(),
        );
        return;
      }
      if (!b) {
        // EV3 가 없으면 가상 브릭에서
        runVirtual(e, res.rbf, plan.files, res.warnings.map((w) => w.text));
        return;
      }
      if (plan.missing.length) o.toast(L(`프로젝트에 없는 파일이 있어요: ${plan.missing.join(', ')} — 그 소리 · 그림은 나오지 않아요.`, `Some files are missing from the project: ${plan.missing.join(', ')} — those sounds and images will not play.`));
      await sendAndRun(b, plan, (st) => {
        if (st.k === 'stop') say(L('브릭 준비 중…', 'Preparing the brick…'), 'busy');
        else if (st.k === 'send') say(L(`보내는 중 ${Math.round((st.sent / Math.max(1, st.total)) * 100)}%`, `Sending ${Math.round((st.sent / Math.max(1, st.total)) * 100)}%`), 'busy');
        else say(L('실행 시작…', 'Starting…'), 'busy');
      }, run);
      const where = plan.rbfPath.replace('../prjs/', '');
      if (!run) {
        say(L(`다운로드 완료 · ${where}`, `Downloaded · ${where}`), 'ok');
        o.showDetail(
          h('h2', {}, L('다운로드했어요', 'Downloaded')),
          h('p', { class: 'muted' }, L(`브릭의 ${where} 에 저장했어요. 브릭 화면의 파일 메뉴(두 번째 탭)에서 프로젝트 폴더 → ${e.name} 을 골라 가운데 버튼을 누르면 실행돼요.`, `Saved to ${where} on the brick. To run it, open the file menu (second tab) on the brick screen, choose the project folder → ${e.name}, and press the center button.`)),
          res.warnings.length ? h('ul', { class: 'errs warn-list' }, ...res.warnings.map((w) => h('li', {}, w.text))) : null,
          h('p', { class: 'hint' }, L('바로 돌려 보려면 ▶ 다운로드 후 실행.', 'To run it right away, click ▶ Download and run.')),
        );
        return;
      }
      say(L(`실행 중${part} · ${plan.rbfPath.replace('../prjs/', '')}`, `Running${part} · ${plan.rbfPath.replace('../prjs/', '')}`), 'ok');
      o.showDetail(
        h('h2', {}, L('실행 중이에요', 'Running') + part),
        part ? h('p', { class: 'hint' }, L('다른 시작 블록 줄은 이번엔 돌지 않아요. 브릭에 저장된 파일도 이 줄만 들어 있어요 — 전체를 보내려면 ▶ 다운로드 후 실행.', 'Other Start block sequences do not run this time, and the file saved on the brick contains only this one — to send everything, click ▶ Download and run.')) : null,
        h('p', { class: 'muted' }, L(`브릭의 ${plan.rbfPath.replace('../prjs/', '')} 에 저장했어요. 다음엔 브릭 메뉴에서도 실행할 수 있어요.`, `Saved to ${plan.rbfPath.replace('../prjs/', '')} on the brick. Next time you can also run it from the brick menu.`)),
        res.warnings.length ? h('ul', { class: 'errs warn-list' }, ...res.warnings.map((w) => h('li', {}, w.text))) : null,
        h('p', { class: 'hint' }, L('멈추려면 ■ 멈춤, 또는 브릭의 뒤로 버튼.', 'To stop, click ■ Stop or press the Back button on the brick.')),
      );
      watch(b);
    } catch (err) {
      const m = run ? L('실행하지 못했어요', 'Could not run') : L('다운로드하지 못했어요', 'Could not download');
      say(m, 'err');
      o.toast((err as Error).message || m + '.');
    } finally {
      busy = false;
      refresh();
    }
  }

  /** USB · 블루투스 연결 단추 줄 */
  function connectRow(after?: () => void): HTMLElement {
    const usb = h('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, L('USB 로 연결', 'Connect via USB'));
    const bt = h('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, L('블루투스로 연결', 'Connect via Bluetooth'));
    const real = async (kind: TransportKind) => {
      try {
        await connect(kind);
        after?.();
        o.showDetail(h('p', { class: 'muted' }, L('브릭을 연결했어요. ⬇ 다운로드 또는 ▶ 다운로드 후 실행을 누르세요.', 'Brick connected. Click ⬇ Download or ▶ Download and run.')));
      } catch (err) {
        const m = (err as Error).message || L('연결하지 못했어요.', 'Could not connect.');
        if ((err as Error).name !== 'NotFoundError' && !NOT_PICKED_RE.test(m)) {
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
        say(why === 'done' ? L('프로그램이 끝났어요 (가상 브릭)', 'Program finished (virtual brick)') : why === 'stop' ? L('멈췄어요', 'Stopped') : L('오류로 멈췄어요', 'Stopped with an error'), why === 'error' ? 'err' : 'ok');
        if (why === 'error' && msg) o.toast(msg);
        refresh();
      },
    });
    vb = v;
    if (import.meta.env.DEV) (window as unknown as { __vb: VirtualBrick }).__vb = v;
    const on = !!brick();
    o.showDetail(
      h('h2', {}, L('가상 브릭', 'Virtual brick')),
      on ? h('p', { class: 'muted' }, L(`브릭은 연결된 채로 두고 ${e.name} 를 가상 브릭에서 돌려요. 화면 · 표시등 · 소리 · 모터가 움직이고, 센서 값은 아래에서 바꿔요. 실제 브릭에서 돌리려면 ▶ 다운로드 후 실행.`, `The brick stays connected; ${e.name} runs on the virtual brick. The screen, lights, sounds and motors work; change sensor values below. To run it on the brick, click ▶ Download and run.`)) :
      h('p', { class: 'muted' }, L(`EV3 가 연결되지 않아 ${e.name} 를 가상 브릭에서 돌려요. 화면 · 표시등 · 소리 · 모터가 움직이고, 센서 값은 아래에서 바꿔요. 뒤로 버튼(왼쪽 위)이나 ■ 멈춤으로 멈춰요.`, `No EV3 is connected, so ${e.name} runs on a virtual brick. The screen, lights, sounds and motors work; change sensor values below. Stop it with the Back button (top left) or ■ Stop.`)),
      v.el,
      warns.length ? h('ul', { class: 'errs warn-list' }, ...warns.map((w) => h('li', {}, w))) : null,
      on ? null : h('p', { class: 'hint' }, L('실제 브릭에서 돌리려면 연결하세요.', 'Connect a brick to run it on real hardware.')),
      on ? null : connectRow(() => v.stop()),
    );
    v.start();
    say(L('가상 브릭에서 실행 중', 'Running on the virtual brick'), 'ok');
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
      say(L('멈췄어요', 'Stopped'));
    } catch (err) {
      o.toast((err as Error).message || L('멈추지 못했어요.', 'Could not stop.'));
    }
  });

  const off = onBrick((b) => {
    if (!el.isConnected) return dispose();
    if (!b) {
      stopPoll();
      if (status.classList.contains('ok') || status.classList.contains('busy')) say(L('브릭 연결이 끊겼어요', 'Brick disconnected'), 'err');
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

