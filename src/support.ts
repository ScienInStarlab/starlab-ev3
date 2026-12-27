// 브라우저 기능 감지 — 브릭 연결에 필요한 WebHID(USB) · Web Serial(블루투스)
export interface Support {
  /** USB 연결: navigator.hid */
  hid: boolean;
  /** 블루투스 연결: navigator.serial */
  serial: boolean;
  /** 스파이크 블루투스: navigator.bluetooth (없으면 false) */
  ble?: boolean;
  /** https 또는 localhost (두 API 모두 보안 연결에서만 열림) */
  secure: boolean;
  /** 파일 저장: File System Access API ('다른 이름으로 저장') */
  saveAs: boolean;
  /** 크롬 · 엣지처럼 쓸 수 있는 브라우저인가 (브릭 연결 둘 다 됨) */
  ok: boolean;
  /** 안내 화면에 쓸 브라우저 이름 */
  browser: 'chrome' | 'edge' | 'safari' | 'firefox' | 'other';
}

export function detectBrowser(ua: string): Support['browser'] {
  if (/Edg\//.test(ua)) return 'edge';
  if (/Firefox\//.test(ua)) return 'firefox';
  if (/Chrome\/|CriOS\//.test(ua)) return 'chrome';
  if (/Safari\//.test(ua)) return 'safari';
  return 'other';
}

export function detectSupport(
  nav: Navigator = navigator,
  win: { isSecureContext?: boolean; showSaveFilePicker?: unknown } = window as never,
): Support {
  const hid = 'hid' in nav && !!(nav as { hid?: unknown }).hid;
  const serial = 'serial' in nav && !!(nav as { serial?: unknown }).serial;
  const secure = !!win.isSecureContext;
  const ble = 'bluetooth' in nav && !!(nav as { bluetooth?: unknown }).bluetooth;
  const saveAs = typeof win.showSaveFilePicker === 'function';
  return {
    hid,
    serial,
    secure,
    saveAs,
    ble,
    ok: hid && serial && secure,
    browser: detectBrowser(nav.userAgent || ''),
  };
}
