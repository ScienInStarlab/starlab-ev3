// 맥 연결 도우미 — 내려받기 안내 · 브릭 고르기
import { HELPER_DOWNLOAD, launchHelper, type HelperDevice } from '../transport/helper';
import { L, lang } from '../i18n';
import { h } from './dom';

/** 도우미 설치 안내 (연결 실패 상자 · 블루투스 카드) */
export function helperGuide(): HTMLElement {
  const start = h('a', { href: '#' }, L('도우미 켜기', 'start the helper'));
  start.addEventListener('click', (e) => {
    e.preventDefault();
    launchHelper();
  });
  return h('div', { class: 'helper-guide' },
    h('b', {}, L('맥 연결 도우미 설치 (처음 한 번)', 'Install the Mac connection helper (one time)')),
    h('ol', { class: 'steps' },
      lang === 'ko'
        ? h('li', {}, h('a', { href: HELPER_DOWNLOAD }, '⬇ 연결 도우미 내려받기'), ' (맥용 · 작은 앱) → 압축을 풀고 ', h('b', {}, '응용 프로그램'), ' 폴더로 옮겨요.')
        : h('li', {}, h('a', { href: HELPER_DOWNLOAD }, '⬇ Download the connection helper'), ' (a small Mac app) → unzip it and move it to your ', h('b', {}, 'Applications'), ' folder.'),
      lang === 'ko'
        ? h('li', {}, '도우미를 ', h('b', {}, '오른쪽 클릭 › 열기'), '. 열리지 않으면 ', h('b', {}, '시스템 설정 › 개인정보 보호 및 보안'), ' 아래쪽의 ', h('b', {}, '그래도 열기'), '.')
        : h('li', {}, h('b', {}, 'Right-click › Open'), ' the helper. If macOS blocks it, go to ', h('b', {}, 'System Settings › Privacy & Security'), ' and click ', h('b', {}, 'Open Anyway'), ' near the bottom.'),
      lang === 'ko'
        ? h('li', {}, '블루투스 사용을 물으면 ', h('b', {}, '허용'), '. 화면 위 메뉴 막대에 ', h('code', {}, 'EV3'), ' 가 보이면 준비 끝.')
        : h('li', {}, 'When asked about Bluetooth, click ', h('b', {}, 'Allow'), '. Once ', h('code', {}, 'EV3'), ' shows in the menu bar, it is ready.'),
      lang === 'ko'
        ? h('li', {}, '다시 ', h('b', {}, '블루투스 연결'), '. 크롬이 ‘이 기기의 앱에 연결’ 이나 ‘도우미를 열까요?’ 를 물으면 허용해요.')
        : h('li', {}, 'Click ', h('b', {}, 'Connect Bluetooth'), ' again. If Chrome asks to connect to an app on this device or to open the helper, allow it.'),
    ),
    h('p', { class: 'small muted' }, L('다음부터는 연결할 때 도우미가 꺼져 있으면 웹앱이 켜 봐요. 직접 켜려면 ', 'Next time, the web app will try to start the helper if it is not running. To start it yourself, '), start, '.'),
  );
}

/** 페어링된 EV3 가 여럿일 때 고르기 */
export function chooseBrick(devs: HelperDevice[], last: string | null): Promise<HelperDevice | null> {
  return new Promise((ok) => {
    const dlg = h('dialog', { class: 'pick-brick' }) as HTMLDialogElement;
    const done = (d: HelperDevice | null) => {
      dlg.close();
      dlg.remove();
      ok(d);
    };
    const list = h('div', { class: 'pick-list' },
      ...devs.map((d) => {
        const b = h('button', { type: 'button', class: 'btn' + (d.address === last ? '' : ' btn-ghost') }, d.name, d.connected ? h('span', { class: 'muted small' }, L(' (맥과 연결됨)', ' (connected to Mac)')) : null);
        b.addEventListener('click', () => done(d));
        return b;
      }),
    );
    const cancel = h('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, L('취소', 'Cancel'));
    cancel.addEventListener('click', () => done(null));
    dlg.addEventListener('cancel', () => done(null));
    dlg.append(h('h2', {}, L('어느 브릭에 연결할까요?', 'Which brick do you want to connect to?')), list, cancel);
    document.body.append(dlg);
    dlg.showModal();
  });
}
