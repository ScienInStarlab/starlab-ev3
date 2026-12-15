// 그림(.rgf) 미리보기 · 소리(.rsf) 들어 보기 — 가상 브릭과 같은 꼴 읽기

/** .rgf → 캔버스(너비 · 높이 바이트, 줄마다 왼쪽부터 아래 비트 = 검정) */
export function rgfCanvas(b: Uint8Array, scale = 1): HTMLCanvasElement {
  const w = b[0] || 1;
  const hh = b[1] || 1;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = hh;
  cv.className = 'rgf';
  cv.style.width = `${w * scale}px`;
  cv.style.height = `${hh * scale}px`;
  const c = cv.getContext('2d');
  if (!c) return cv;
  c.fillStyle = '#fff';
  c.fillRect(0, 0, w, hh);
  c.fillStyle = '#000';
  const row = Math.ceil(w / 8);
  for (let r = 0; r < hh; r++)
    for (let x = 0; x < w; x++) {
      const byte = b[2 + r * row + (x >> 3)];
      if (byte !== undefined && byte & (1 << (x & 7))) c.fillRect(x, r, 1, 1);
    }
  return cv;
}

let ctx: AudioContext | null = null;
let cur: AudioBufferSourceNode | null = null;

/** .rsf 소리 들어 보기(머리 8바이트, 부호 없는 8비트) — 다시 부르면 앞 소리는 멈춤 */
export function playRsf(b: Uint8Array): void {
  stopRsf();
  if (b.length < 9) return;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx ??= new AC();
  ctx.resume().catch(() => undefined);
  const rate = ((b[4] << 8) | b[5]) || 8000;
  const n = b.length - 8;
  const buf = ctx.createBuffer(1, n, Math.max(3000, Math.min(96000, rate)));
  const ch = buf.getChannelData(0);
  for (let i = 0; i < n; i++) ch[i] = (b[8 + i] - 128) / 128;
  const g = ctx.createGain();
  g.gain.value = 0.4;
  g.connect(ctx.destination);
  const s = ctx.createBufferSource();
  s.buffer = buf;
  s.connect(g);
  s.start();
  cur = s;
}

export function stopRsf(): void {
  try {
    cur?.stop();
  } catch {
    /* 이미 멈춤 */
  }
  cur = null;
}
