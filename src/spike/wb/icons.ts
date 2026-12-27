// 블록 · 분류 아이콘 — 직접 그린 그림 (LEGO 그림을 가져오지 않음). 흰 선, 24 × 24.
const S = 'fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';

const RAW: Record<string, string> = {
  // 모터: 둥근 몸 + 축 십자
  motor: `<rect x="3" y="5" width="18" height="14" rx="5" ${S}/><circle cx="12" cy="12" r="3.2" ${S}/><path d="M12 10.2v3.6M10.2 12h3.6" ${S}/>`,
  motor2: `<rect x="3" y="5" width="18" height="14" rx="5" ${S}/><circle cx="12" cy="12" r="3.2" ${S}/><path d="M18 3.5v3M16.5 5h3" ${S}/>`,
  // 움직이기: 바퀴 둘 + 앞으로 화살표
  move: `<circle cx="7" cy="16" r="3" ${S}/><circle cx="17" cy="16" r="3" ${S}/><path d="M4 9h12m-3-3 3 3-3 3" ${S}/>`,
  // 빛: 5 × 5 점 화면
  light: `<rect x="3.5" y="3.5" width="17" height="17" rx="3" ${S}/><g fill="#fff"><circle cx="8.5" cy="8.5" r="1.3"/><circle cx="15.5" cy="8.5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="8.5" cy="15.5" r="1.3"/><circle cx="15.5" cy="15.5" r="1.3"/></g>`,
  // 소리: 스피커 + 물결
  sound: `<path d="M4 10v4h3l5 4V6L7 10H4z" ${S}/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" ${S}/>`,
  // 시작: 깃발
  start: `<path d="M6 21V4m0 1h10l-2 3.5L16 12H6" ${S}/>`,
  // 단추: 허브 가운데 단추
  button: `<circle cx="12" cy="12" r="8" ${S}/><circle cx="12" cy="12" r="3.5" fill="#fff"/>`,
  // 힘 센서: 누르는 손가락 자리
  force: `<rect x="6" y="10" width="12" height="10" rx="3" ${S}/><path d="M12 3v5m-2.5-2.5L12 8l2.5-2.5" ${S}/>`,
  // 컬러 센서: 눈 + 빛
  color: `<rect x="4" y="6" width="16" height="12" rx="4" ${S}/><circle cx="12" cy="12" r="3" fill="#fff"/>`,
  // 거리 센서: 두 눈
  distance: `<rect x="2.5" y="7" width="19" height="10" rx="5" ${S}/><circle cx="8" cy="12" r="2.4" ${S}/><circle cx="16" cy="12" r="2.4" ${S}/>`,
  hub: `<rect x="4" y="3" width="16" height="18" rx="4" ${S}/><circle cx="12" cy="15.5" r="2" fill="#fff"/><path d="M8.5 7.5h7v4h-7z" ${S}/>`,
  timer: `<circle cx="12" cy="13" r="7.5" ${S}/><path d="M12 13V9M10 2.8h4" ${S}/>`,
  control: `<path d="M7 4v6a5 5 0 0 0 5 5h5m-3-3 3 3-3 3" ${S}/>`,
  operators: `<path d="M7 5v6M4 8h6M14 8h6M5 16l4 4m0-4-4 4M14 18h6" ${S}/>`,
  variables: `<path d="M8 4c-3 0-3 3-3 4s-1 2-2 2c1 0 2 1 2 2s0 4 3 4M16 4c3 0 3 3 3 4s1 2 2 2c-1 0-2 1-2 2s0 4-3 4" ${S}/>`,
  myblocks: `<path d="M4 7h5l2 2h9v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7z" ${S}/>`,
  // 방향 (메뉴 안, 어두운 색으로 다시 그림)
  cw: `<path d="M18 12a6 6 0 1 1-2-4.5M17 3.5v4h-4" ${S}/>`,
  ccw: `<path d="M6 12a6 6 0 1 0 2-4.5M7 3.5v4h4" ${S}/>`,
  fwd: `<path d="M12 19V5m-5 5 5-5 5 5" ${S}/>`,
  back: `<path d="M12 5v14m-5-5 5 5 5-5" ${S}/>`,
};

export function iconSvg(name: string, stroke = '#fff', size = 24): string {
  const body = (RAW[name] ?? '').replace(/#fff/g, stroke);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24">${body}</svg>`;
}

export function iconUri(name: string, stroke = '#fff', size = 24): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(iconSvg(name, stroke, size))}`;
}

/** 색 동그라미 (색 고르기 메뉴) */
export function dotUri(hex: string): string {
  const fill = hex === 'none' ? 'none' : hex;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18"><circle cx="9" cy="9" r="7.5" fill="${fill}" stroke="#94a3b8" stroke-width="1.2"/>${hex === 'none' ? '<path d="M4 14 14 4" stroke="#94a3b8" stroke-width="1.4"/>' : ''}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** 5 × 5 화면 그림 (밝기 숫자 0~9 스물다섯 개) */
export function matrixUri(code: string, size = 28): string {
  let dots = '';
  for (let i = 0; i < 25; i++) {
    const v = Number(code[i] ?? '0') / 9;
    const x = 2 + (i % 5) * 5;
    const y = 2 + Math.floor(i / 5) * 5;
    dots += `<rect x="${x}" y="${y}" width="4" height="4" rx="1" fill="${v > 0 ? '#ffffff' : '#ffffff'}" fill-opacity="${v > 0 ? 0.35 + v * 0.65 : 0.18}"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 28 28"><rect width="28" height="28" rx="5" fill="#3b2a6b"/>${dots}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
