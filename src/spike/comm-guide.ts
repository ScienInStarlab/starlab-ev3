// '📡 허브끼리 통신' 안내 창 — 순서 · 예제(받는 허브 · 보내는 허브)를 보여 주고, 예제를 코드 칸에 넣음
import { L } from '../i18n';
import { h } from '../ui/dom';
import { COMM_SLOT } from './comm';
import { MAC_SLOT } from './hub';

export function receiverCode(): string {
  return `# 받는 허브 — 'GO' 를 받으면 A 포트 모터를 한 바퀴 돌리고 'OK' 를 되돌려 보내요
from codebrix import send, receive, my_address
from hub import light_matrix, sound, port
import runloop, motor

async def main():
    print('내 주소:', my_address())
    await light_matrix.write('B')
    while True:
        msg = await receive()          # 메시지가 올 때까지 기다림 (늘 글자)
        print('받음:', msg)
        if msg == 'GO':
            await sound.beep(1000, 200)
            await motor.run_for_degrees(port.A, 360, 500)
            await light_matrix.write('>')
            ok = await send('OK')      # 받은 뒤 5초가 지나야 보내요 (저절로 기다림)
            await light_matrix.write('K' if ok else 'F')

runloop.run(main())
`;
}

export function senderCode(peer: string): string {
  return `# 보내는 허브 — 왼쪽 버튼을 누르면 상대에게 'GO', 'OK' 가 오면 모터를 반 바퀴
from codebrix import send, check, set_peer, my_address
from hub import light_matrix, sound, button, port
import runloop, motor

set_peer('${peer || '여기에 상대 허브 주소'}')     # 상대(받는 허브) 주소

async def main():
    print('내 주소:', my_address())
    await light_matrix.write('A')
    while True:
        msg = check()                  # 기다리지 않고 온 메시지 보기 (없으면 None)
        if msg == 'OK':
            await sound.beep(1500, 200)
            await light_matrix.write('K')
            await motor.run_for_degrees(port.A, 180, 500)
        if button.pressed(button.LEFT):
            while button.pressed(button.LEFT):
                await runloop.sleep_ms(50)
            await light_matrix.write('>')
            await light_matrix.write('G' if await send('GO') else 'F')
        await runloop.sleep_ms(100)

runloop.run(main())
`;
}

export function streamCode(peer: string): string {
  return `# 계속 보내기 — 1초마다 숫자를 보내요. keep_link() 로 연결을 끊지 않고 한 번만 연결해요 (받는 쪽은 받는 허브 예제 그대로)
from codebrix import send, set_peer, keep_link
from hub import light_matrix
import runloop

set_peer('${peer || '여기에 상대 허브 주소'}')     # 상대(받는 허브) 주소
keep_link()          # 보내기만 하니까 연결을 계속 이어 둠

async def main():
    n = 0
    while True:
        n += 1
        await light_matrix.write(str(n % 10))
        await send(str(n))
        await runloop.sleep_ms(1000)

runloop.run(main())
`;
}

/** 기억해 둔 허브 주소들 (이 허브 것 빼고) */
function otherMacs(mine: string): string[] {
  const out: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? '';
      if (!k.startsWith('spike.mac.')) continue;
      const v = localStorage.getItem(k) ?? '';
      if (v && v !== mine && !out.includes(v)) out.push(v);
    }
  } catch { /* 저장소 없음 */ }
  return out;
}

export function commGuide(o: { mine: string; put(code: string): void }): void {
  const dlg = h('dialog', { class: 'mb-dialog sp-cg' }) as HTMLDialogElement;
  const close = () => { dlg.close(); dlg.remove(); };
  const others = otherMacs(o.mine);
  const peer = others.length === 1 ? others[0] : '';
  const use = (code: string) => {
    if (!confirm(L('지금 코드 칸의 글을 이 예제로 바꿀까요?', 'Replace the code with this example?'))) return;
    o.put(code);
    close();
  };
  const li = (ko: string, en: string) => h('li', {}, L(ko, en));
  dlg.append(
    h('h2', {}, L('📡 허브끼리 통신', '📡 Hub-to-hub messages')),
    h('p', { class: 'muted small' }, L('스파이크 허브 두 대가 블루투스로 직접 글자를 주고받아요. 펌웨어는 그대로, 웹앱은 프로그램을 넣을 때만 써요.', 'Two SPIKE hubs send text to each other directly over Bluetooth. Same firmware; the web app is only used to load the programs.')),
    h('h3', {}, L('순서', 'Steps')),
    h('ol', { class: 'sp-cg-steps' },
      li('＋ 허브 추가로 칸을 두 개 만들고, 두 허브를 각각 연결해요. 연결하면 칸 위에 허브 주소가 보여요(누르면 복사).', '＋ Add a hub, then connect each hub. Its address appears at the top (click to copy).'),
      li('한 칸에 받는 허브 예제, 다른 칸에 보내는 허브 예제를 넣어요. 보내는 쪽 set_peer(…) 에 받는 허브의 주소를 넣어요.', "Put the receiver example in one panel and the sender example in the other. In the sender's set_peer(…), put the receiver's address."),
      li(`▶ 로 두 허브에 넣어 실행해요. 칸 ${COMM_SLOT}(메시지 자리) · 칸 ${MAC_SLOT}(주소 읽기)는 쓰지 마세요.`, `Press ▶ on both. Don't use slot ${COMM_SLOT} (messages) or slot ${MAC_SLOT} (address check).`),
      li('끊기를 눌러 웹앱 연결을 끊고, 두 허브의 블루투스 단추를 눌러 불이 깜박이게 해요. (웹앱에 연결돼 있으면 허브끼리 연결이 안 돼요)', "Press Disconnect, then press both hubs' Bluetooth buttons so they blink. (Hubs can't link while connected to the web app.)"),
      li('보내는 허브의 왼쪽 단추 → 받는 허브 모터가 한 바퀴 → 몇 초 뒤 보내는 허브에 K, 모터 반 바퀴.', "Sender's left button → receiver's motor turns once → a few seconds later the sender shows K and turns half."),
    ),
    h('h3', {}, L('쓸 수 있는 것', 'Functions')),
    h('pre', { class: 'sp-cg-api' },
      `from codebrix import send, receive, check, set_peer, my_address, hang_up, keep_link\n\n` +
      L(`await send('GO')       상대에게 보내기 (보냈으면 True)\nmsg = await receive()  올 때까지 기다렸다가 받기\nmsg = check()          기다리지 않고 보기 (없으면 None)\nset_peer('E0:FF:…')    상대 허브 주소 정하기\nmy_address()           이 허브 주소\nhang_up()              연결 바로 끊기\nkeep_link()            프로그램이 끝날 때까지 연결 유지 (보내기만 하는 허브)\nkeep_link(5)           마지막으로 보낸 뒤 5초 지나면 저절로 끊기`,
        `await send('GO')       send to the other hub (True if sent)\nmsg = await receive()  wait for a message\nmsg = check()          look without waiting (None if none)\nset_peer('E0:FF:…')    set the other hub's address\nmy_address()           this hub's address\nhang_up()              drop the link now\nkeep_link()            keep the link until the program ends (sender-only)\nkeep_link(5)           drop 5 s after the last send`)),
    h('ul', { class: 'sp-cg-notes' },
      li('받는 쪽은 상대 주소를 몰라도 돼요 — 처음 받을 때 보낸 허브 주소를 기억해서 답장해요.', "The receiver doesn't need an address — it remembers the sender from the first message."),
      li('메시지는 늘 글자예요. 숫자는 int(msg) 로 바꿔 써요. 짧게 보내요.', 'Messages are always text — use int(msg) for numbers. Keep them short.'),
      li('계속 보내는 동안은 연결을 이어 둬서 빨라요. 3초 동안 안 보내면 연결을 끊는데, 끊어야 상대가 이쪽으로 보낼 수 있어요. 보내기만 하는 허브(마스터)는 keep_link() 로 프로그램이 끝날 때까지 이어 두고, 끊는 시간을 바꾸려면 keep_link(초), 바로 끊으려면 hang_up(). 서로 주고받을 때 끊는 시간을 5초보다 길게 하면 상대가 답을 못 보낼 수 있어요.', "While you keep sending, the link stays up and it's fast. After 3 s without sending it drops — the other hub can only send back then. hang_up() drops it at once."),
      li('받은 뒤 5초가 지나야 보낼 수 있어요(send 가 저절로 기다림).', 'A hub can send 5 s after receiving (send waits by itself).'),
      li('허브가 없으면 가상 허브 두 대(＋ 허브 추가)끼리도 주고받아요 — 받는 쪽을 먼저 ▶ 해요.', 'Without hubs, two virtual hubs (＋ Add a hub) can message each other — start the receiver first.'),
    ),
    h('div', { class: 'mb-btns sp-cg-btns' },
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: close }, L('닫기', 'Close')),
      h('button', { type: 'button', class: 'btn btn-sm', onclick: () => use(receiverCode()) }, L('받는 허브 예제 넣기', 'Use receiver example')),
      h('button', { type: 'button', class: 'btn btn-sm', onclick: () => use(senderCode(peer)) }, L('보내는 허브 예제 넣기', 'Use sender example')),
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => use(streamCode(peer)) }, L('계속 보내기 예제 넣기', 'Use streaming example')),
    ),
    peer ? h('p', { class: 'hint' }, L(`보내는 허브 예제에는 기억해 둔 다른 허브 주소(${peer})를 넣어요.`, `The sender example uses the other hub's address (${peer}).`)) : h('p', { class: 'hint' }, L('다른 허브를 한 번 연결하면 그 주소를 보내는 허브 예제에 저절로 넣어요.', 'Connect the other hub once and its address fills the sender example.')),
  );
  document.body.append(dlg);
  dlg.showModal();
}
