// 블루투스 — 맥 연결 도우미(helper/macos) 를 거쳐서.
// 맥에서는 크롬 Web Serial 로 EV3 블루투스가 안 됨: EV3 가 SDP 질문에 대답하지 않아 크롬의 블루투스 연결은 시간 초과,
// /dev/cu.* 포트는 열려도 데이터가 흐르지 않음. 도우미가 IOBluetooth 로 RFCOMM 1번 채널을 직접 열고
// 이 컴퓨터 안(127.0.0.1)의 WebSocket 으로 바이트를 그대로 넘겨 줌.
import { Framer } from './framer';
import { counterOf, TransportError, type Transport } from './types';
import { log } from './log';
import { L } from '../i18n';
import { Waiter } from './waiter';

export const HELPER_PORT = 48230;
export const HELPER_URL = `ws://127.0.0.1:${HELPER_PORT}`;
/** 도우미가 꺼져 있으면 이 주소로 켜 봄(도우미 Info.plist 의 CFBundleURLSchemes) */
export const HELPER_SCHEME = 'starlab-ev3://start';
/** 내려받기 — GitHub Releases */
export const HELPER_VERSION = '1.0.2';
export const HELPER_DOWNLOAD = `https://github.com/ScienInStarlab/starlab-ev3/releases/download/helper-mac-${HELPER_VERSION}/STARLAB-EV3-Bridge-mac.zip`;

export interface HelperDevice {
  name: string;
  address: string;
  ev3: boolean;
  connected: boolean;
}

/** HelperMissing 메시지를 알아보는 글 — 두 말 모두 */
export const HELPER_MISSING_RE = /연결 도우미가 켜져 있지 않아요|connection helper is not running/;

/** 도우미가 없을 때 — 화면이 내려받기 안내를 보여 줌 */
export class HelperMissing extends TransportError {
  constructor() {
    super(L(
      '맥 연결 도우미가 켜져 있지 않아요. 맥에서는 블루투스를 도우미가 맡아요 — 도우미를 내려받아 실행한 뒤 다시 연결하세요.',
      'The Mac connection helper is not running. On a Mac, Bluetooth goes through the helper — download and run it, then connect again.',
    ));
    this.name = 'HelperMissing';
  }
}

/** 맥인가 — 블루투스를 도우미로 */
export function isMac(ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''): boolean {
  return /Macintosh|Mac OS X/.test(ua) && !/iPhone|iPad/.test(ua);
}

type Json = Record<string, unknown>;

/** WebSocket 열기 — 안 열리면 null */
export function openSocket(ms: number): Promise<WebSocket | null> {
  return new Promise((ok) => {
    let ws: WebSocket;
    try {
      ws = new WebSocket(HELPER_URL);
    } catch {
      ok(null);
      return;
    }
    ws.binaryType = 'arraybuffer';
    // 도우미는 열리자마자 hello 를 보내므로, 기다리는 쪽이 붙기 전에 온 글 메시지는 모아 둠
    const q: Json[] = [];
    inbox.set(ws, q);
    ws.addEventListener('message', (e) => {
      if (typeof e.data !== 'string' || inbox.get(ws) !== q) return;
      try {
        q.push(JSON.parse(e.data) as Json);
      } catch {
        /* 무시 */
      }
    });
    const t = setTimeout(() => {
      ws.close();
      ok(null);
    }, ms);
    ws.onopen = () => {
      clearTimeout(t);
      ok(ws);
    };
    ws.onerror = () => {
      clearTimeout(t);
      ok(null);
    };
  });
}

const inbox = new WeakMap<WebSocket, Json[]>();

/** 다음 글 메시지 하나(op 가 같은 것) — 이미 와 있으면 바로 */
function nextJson(ws: WebSocket, op: string, ms: number): Promise<Json> {
  const q = inbox.get(ws) ?? [];
  return new Promise((ok, no) => {
    const take = () => {
      const i = q.findIndex((o) => o.op === op);
      if (i < 0) return false;
      clearTimeout(t);
      ws.removeEventListener('message', on);
      ok(q.splice(i, 1)[0]);
      return true;
    };
    const on = () => void take();
    const t = setTimeout(() => {
      ws.removeEventListener('message', on);
      no(new TransportError(L('연결 도우미가 대답하지 않아요.', 'The connection helper is not responding.')));
    }, ms);
    if (take()) return;
    ws.addEventListener('message', on);
  });
}

const LAST_KEY = 'ev3.helper.last';

/**
 * 도우미로 연결 — 도우미가 꺼져 있으면 한 번 켜 보고(starlab-ev3://), 그래도 없으면 HelperMissing.
 * choose: 페어링된 EV3 가 여럿일 때 고르기(하나면 바로).
 */
export async function connectHelper(choose: (devs: HelperDevice[], last: string | null) => Promise<HelperDevice | null>): Promise<Transport> {
  let ws = await openSocket(1500);
  if (!ws) {
    log(L('연결 도우미가 꺼져 있어 켜 봄', 'Connection helper not running — trying to start it'));
    launchHelper();
    for (let i = 0; i < 8 && !ws; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      ws = await openSocket(1000);
    }
  }
  if (!ws) {
    log(L('연결 도우미를 찾지 못함', 'Connection helper not found'), true);
    throw new HelperMissing();
  }
  try {
    const hello = await nextJson(ws, 'hello', 3000);
    log(L(`연결 도우미 ${String(hello.version ?? '?')}`, `Connection helper ${String(hello.version ?? '?')}`));
    // 도우미가 브릭 연결을 붙잡고 있으면(새로 고침 · 다른 탭) 그대로 이어받음
    const held = await adopt(ws, hello);
    if (held) return held;
    ws.send(JSON.stringify({ op: 'list' }));
    const list = ((await nextJson(ws, 'list', 5000)).devices ?? []) as HelperDevice[];
    const ev3s = list.filter((d) => d.ev3);
    log(L(`페어링된 EV3: ${ev3s.map((d) => d.name).join(', ') || '없음'}`, `Paired EV3s: ${ev3s.map((d) => d.name).join(', ') || 'none'}`));
    if (!list.length) {
      throw new TransportError(L('연결 도우미가 페어링된 블루투스 기기를 보지 못해요. 도우미에게 블루투스 권한을 허용했는지(시스템 설정 › 개인정보 보호 및 보안 › 블루투스) 확인하세요.', 'The connection helper cannot see any paired Bluetooth devices. Check that the helper is allowed to use Bluetooth (System Settings › Privacy & Security › Bluetooth).'));
    }
    if (!ev3s.length) {
      throw new TransportError(L('맥에 페어링된 EV3 가 없어요. 처음 한 번은 맥의 블루투스 설정에서 브릭을 연결(페어링)하세요 — 브릭 화면에 확인이 뜨면 가운데 단추, 암호를 물으면 1234.', 'No EV3 is paired with this Mac. The first time, pair the brick in the Mac\'s Bluetooth settings — press the center button when the brick asks to confirm, and enter 1234 if asked for a passkey.'));
    }
    const last = localStorage.getItem(LAST_KEY);
    const dev = ev3s.length === 1 ? ev3s[0] : await choose(ev3s, last);
    if (!dev) throw new TransportError(L('브릭을 고르지 않았어요.', 'No brick was selected.'));
    localStorage.setItem(LAST_KEY, dev.address);
    log(L(`${dev.name} 에 연결하는 중 (도우미)`, `Connecting to ${dev.name} (helper)`));
    ws.send(JSON.stringify({ op: 'open', address: dev.address }));
    const r = await nextJson(ws, 'open', 35000);
    if (!r.ok) throw new TransportError(String(r.error ?? L('브릭과 연결하지 못했어요.', 'Could not connect to the brick.')));
    log(L(`${dev.name} 블루투스 채널 열림 (도우미)`, `${dev.name} Bluetooth channel open (helper)`));
    return helperTransport(ws);
  } catch (e) {
    ws.close();
    throw e;
  }
}

/** 도우미 켜기 — 크롬이 'STARLAB EV3 연결 도우미 을(를) 열까요?' 를 물음 */
export function launchHelper(): void {
  // 바깥 앱 주소는 페이지를 떠나지 않음(앱이 없으면 아무 일도 없음)
  try {
    window.location.href = HELPER_SCHEME;
  } catch {
    /* 무시 */
  }
}

/** 도우미가 붙잡고 있는 브릭 연결 이어받기 — 없으면 null */
async function adopt(ws: WebSocket, hello: Json): Promise<Transport | null> {
  const b = hello.brick as { name?: string } | null | undefined;
  if (!b) return null;
  ws.send(JSON.stringify({ op: 'adopt' }));
  const r = await nextJson(ws, 'adopt', 3000);
  if (!r.ok) return null;
  log(L(`${String(r.name ?? b.name ?? '브릭')} 블루투스 연결을 이어받음 (도우미)`, `Took over Bluetooth connection to ${String(r.name ?? b.name ?? 'brick')} (helper)`));
  return helperTransport(ws);
}

/**
 * 페이지를 열 때 — 도우미가 브릭 연결을 붙잡고 기다리는 중이면 저절로 이어받음.
 * 도우미가 꺼져 있거나 · 붙잡은 브릭이 없거나 · 다른 탭이 쓰는 중이면 null(아무것도 바꾸지 않음).
 */
export async function resumeHelper(): Promise<Transport | null> {
  if (!isMac() || typeof WebSocket === 'undefined') return null;
  // 새로 고친 직후엔 도우미가 앞 페이지가 떠난 것을 아직 모를 수 있어(busy) 몇 번 다시 봄
  for (let i = 0; i < 6; i++) {
    const ws = await openSocket(800);
    if (!ws) return null; // 도우미가 꺼져 있음 — 조용히
    try {
      const hello = await nextJson(ws, 'hello', 1500);
      const b = hello.brick as { name?: string } | null | undefined;
      if (i === 0) {
        log(L(
          `이어받기 확인: 도우미 ${String(hello.version ?? '?')} · 붙잡은 브릭 ${b ? b.name ?? '?' : '없음'}${hello.busy ? ' · 다른 탭이 쓰는 중' : ''}`,
          `Resume check: helper ${String(hello.version ?? '?')} · held brick ${b ? b.name ?? '?' : 'none'}${hello.busy ? ' · in use by another tab' : ''}`,
        ));
      }
      if (!('brick' in hello)) {
        log(L('이어받기는 도우미 1.0.1 부터 돼요 — 도우미를 새로 내려받아 바꿔 주세요', 'Resuming needs helper 1.0.1 or later — please download the new helper'), true);
        ws.close();
        return null;
      }
      if (!b) {
        ws.close();
        return null;
      }
      if (hello.busy) {
        ws.close();
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      const t = await adopt(ws, hello);
      if (!t) {
        log(L('이어받지 못함 — 도우미가 브릭 연결을 이미 놓았어요', 'Could not resume — the helper already released the brick'), true);
        ws.close();
      }
      return t;
    } catch (e) {
      log(L(`이어받기 실패: ${(e as Error).message}`, `Resume failed: ${(e as Error).message}`), true);
      ws.close();
      return null;
    }
  }
  log(L('이어받지 못함 — 다른 탭이 브릭을 쓰고 있어요', 'Could not resume — another tab is using the brick'), true);
  return null;
}

export function helperTransport(ws: WebSocket): Transport {
  inbox.delete(ws);
  const waiter = new Waiter();
  const framer = new Framer();
  waiter.ontimeout = () => framer.reset();
  let closed = false;

  const finish = (why: string) => {
    if (closed) return;
    closed = true;
    waiter.failAll(new TransportError(why));
    try {
      ws.close();
    } catch {
      /* 무시 */
    }
    t.onclose?.();
  };

  ws.onmessage = (e) => {
    if (typeof e.data === 'string') {
      try {
        const o = JSON.parse(e.data) as Json;
        if (o.op === 'closed') finish(String(o.why ?? L('블루투스 연결이 끊겼어요.', 'The Bluetooth connection was lost.')));
      } catch {
        /* 무시 */
      }
      return;
    }
    for (const m of framer.push(new Uint8Array(e.data as ArrayBuffer))) waiter.deliver(m);
  };
  ws.onclose = () => finish(L('연결 도우미와의 연결이 끊겼어요 (도우미를 끝냈거나 맥이 잠듦).', 'Lost the connection to the helper (the helper was closed or the Mac went to sleep).'));

  const write = (msg: Uint8Array) => {
    if (closed || ws.readyState !== WebSocket.OPEN) throw new TransportError(L('연결이 끊겼어요.', 'Disconnected.'));
    ws.send(msg.slice());
  };

  const t: Transport = {
    kind: 'bt',
    async send(msg, timeoutMs = 4000) {
      if (closed) throw new TransportError(L('연결이 끊겼어요.', 'Disconnected.'));
      const p = waiter.expect(counterOf(msg), timeoutMs);
      write(msg);
      return p;
    },
    async post(msg) {
      write(msg);
    },
    async close() {
      if (closed) return;
      closed = true;
      waiter.failAll(new TransportError(L('연결을 끊었어요.', 'Connection closed.')));
      try {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ op: 'close' }));
      } catch {
        /* 무시 */
      }
      ws.close();
    },
  };
  return t;
}
