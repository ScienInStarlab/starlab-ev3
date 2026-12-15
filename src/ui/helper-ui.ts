// 맥 연결 도우미 — 내려받기 안내 · 브릭 고르기
import { HELPER_DOWNLOAD, launchHelper, type HelperDevice } from '../transport/helper';
import { h } from './dom';

/** 도우미 설치 안내 (연결 실패 상자 · 블루투스 카드) */
export function helperGuide(): HTMLElement {
  const start = h('a', { href: '#' }, '도우미 켜기');
  start.addEventListener('click', (e) => {
    e.preventDefault();
    launchHelper();
  });
  return h('div', { class: 'helper-guide' },
    h('b', {}, '맥 연결 도우미 설치 (처음 한 번)'),
    h('ol', { class: 'steps' },
      h('li', {}, h('a', { href: HELPER_DOWNLOAD }, '⬇ 연결 도우미 내려받기'), ' (맥용 · 작은 앱) → 압축을 풀고 ', h('b', {}, '응용 프로그램'), ' 폴더로 옮겨요.'),
      h('li', {}, '도우미를 ', h('b', {}, '오른쪽 클릭 › 열기'), '. 열리지 않으면 ', h('b', {}, '시스템 설정 › 개인정보 보호 및 보안'), ' 아래쪽의 ', h('b', {}, '그래도 열기'), '.'),
      h('li', {}, '블루투스 사용을 물으면 ', h('b', {}, '허용'), '. 화면 위 메뉴 막대에 ', h('code', {}, 'EV3'), ' 가 보이면 준비 끝.'),
      h('li', {}, '다시 ', h('b', {}, '블루투스 연결'), '. 크롬이 ‘이 기기의 앱에 연결’ 이나 ‘도우미를 열까요?’ 를 물으면 허용해요.'),
    ),
    h('p', { class: 'small muted' }, '다음부터는 연결할 때 도우미가 꺼져 있으면 웹앱이 켜 봐요. 직접 켜려면 ', start, '.'),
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
        const b = h('button', { type: 'button', class: 'btn' + (d.address === last ? '' : ' btn-ghost') }, d.name, d.connected ? h('span', { class: 'muted small' }, ' (맥과 연결됨)') : null);
        b.addEventListener('click', () => done(d));
        return b;
      }),
    );
    const cancel = h('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, '취소');
    cancel.addEventListener('click', () => done(null));
    dlg.addEventListener('cancel', () => done(null));
    dlg.append(h('h2', {}, '어느 브릭에 연결할까요?'), list, cancel);
    document.body.append(dlg);
    dlg.showModal();
  });
}
