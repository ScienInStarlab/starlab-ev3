// BrickLink Studio .io 읽기 — .io 는 zip(옛 PKWARE 암호, 모든 Studio 파일이 같은 공개된 암호)이고
// 안의 model.ldr 이 LDraw 모형 글이다. 외부 라이브러리 없이 zip 목록 · 암호 풀기 · deflate 풀기.

const IO_PASS = 'soho0909';

let CRC: Uint32Array | null = null;
function crcTable(): Uint32Array {
  if (CRC) return CRC;
  CRC = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    CRC[n] = c >>> 0;
  }
  return CRC;
}

/** 옛 zip 암호(ZipCrypto) 풀기 — 앞 12 바이트는 암호 머리 */
function unZipCrypto(data: Uint8Array, pass: string): Uint8Array {
  const t = crcTable();
  const k = [0x12345678, 0x23456789, 0x34567890];
  const upd = (c: number) => {
    k[0] = (t[(k[0] ^ c) & 0xff] ^ (k[0] >>> 8)) >>> 0;
    k[1] = (k[1] + (k[0] & 0xff)) >>> 0;
    k[1] = (Math.imul(k[1], 134775813) + 1) >>> 0;
    k[2] = (t[(k[2] ^ (k[1] >>> 24)) & 0xff] ^ (k[2] >>> 8)) >>> 0;
  };
  for (let i = 0; i < pass.length; i++) upd(pass.charCodeAt(i));
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const tmp = (k[2] | 2) & 0xffff;
    const c = data[i] ^ ((Math.imul(tmp, tmp ^ 1) >>> 8) & 0xff);
    upd(c);
    out[i] = c;
  }
  return out.subarray(12);
}

async function inflateRaw(b: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const res = new Response(new Response(b as BodyInit).body!.pipeThrough(ds));
  return new Uint8Array(await res.arrayBuffer());
}

export interface ZipEntry {
  name: string;
  read(): Promise<Uint8Array>;
}

/** zip 목록(가운데 목록을 읽음) — 암호가 걸린 것은 pass 로 풂 */
export function zipEntries(buf: Uint8Array, pass = IO_PASS): ZipEntry[] {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('zip 이 아니에요');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out: ZipEntry[] = [];
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true);
    const xlen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const loc = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    out.push({
      name,
      read: async () => {
        const ln = dv.getUint16(loc + 26, true);
        const lx = dv.getUint16(loc + 28, true);
        let data = buf.subarray(loc + 30 + ln + lx, loc + 30 + ln + lx + csize);
        if (flags & 1) data = unZipCrypto(data, pass);
        if (method === 0) return data;
        if (method === 8) return inflateRaw(data);
        throw new Error('모르는 압축 방식 ' + method);
      },
    });
  }
  return out;
}

function text(b: Uint8Array): string {
  return new TextDecoder().decode(b).replace(/^\uFEFF/, '');
}

/** BrickLink Studio 부품 번호 중 공개 LDraw 부품 모음에 없는 것 → 모음에 있는 같은 부품 */
const SUBST: Record<string, string> = {
  // 스파이크 56 mm 바퀴 — 모음의 39367p01 은 이 불러오기가 모르는 색(10322)을 써서 멈추므로 두 조각을 직접:
  // 하늘색 타이어(322 Medium Azure) + 바퀴 몸(줄의 색)
  '39367pb01.dat': '@322 s/39367s01.dat|@ s/39367s03.dat',
  'bb1142c01.dat': '@15 45601.dat|@ 45610.dat', // 스파이크 프라임 허브(허브 전체)
  '55422c01.dat': '', // 허브의 다른 반쪽 — 위 허브 전체에 들어 있으므로 뺌
};
function subst(src: string): string {
  // 정규식 되돌아보기 없이 줄마다 나눠서 — 부품 이름은 14번째 칸부터(띄어쓰기 든 이름도 있음)
  return src
    .split('\n')
    .map((l) => {
      const t = l.trim().split(/\s+/);
      if (t[0] !== '1' || t.length < 15) return l;
      const f = t.slice(14).join(' ');
      const to = SUBST[f.toLowerCase()];
      if (to === undefined) return l;
      if (!to) return '0 // ' + f + ' (빠짐 — 공개 부품 모음에 없음)';
      // '@색 파일|@ 파일' = 여러 조각(@ 뒤가 비면 줄의 색 그대로)
      if (to.startsWith('@')) {
        return to
          .split('|')
          .map((x) => {
            const [c, file] = x.slice(1).split(' ');
            return ['1', c || t[1], ...t.slice(2, 14), file].join(' ');
          })
          .join('\n');
      }
      return t.slice(0, 14).join(' ') + ' ' + to;
    })
    .join('\n');
}

/** 넣은 파일(.io · .ldr · .mpd)에서 LDraw 글을 꺼냄 */
export async function modelText(name: string, bytes: Uint8Array): Promise<string> {
  if (/\.io$/i.test(name) || (bytes[0] === 0x50 && bytes[1] === 0x4b)) {
    const es = zipEntries(bytes);
    // model.ldr = 부품 이름만(모양은 공개 부품 모음에서). model2.ldr(부품 모양까지 든 것)는 4만 줄이 넘어 불러오기가 멈춰서 쓰지 않음
    const e = es.find((x) => x.name.toLowerCase() === 'model.ldr') ?? es.find((x) => /\.(ldr|mpd)$/i.test(x.name));
    if (!e) throw new Error('.io 안에 모형(model.ldr)이 없어요');
    let src = text(await e.read());
    // Studio 에서 직접 만든 부품(CustomParts/*.dat — 예: 58 mm 옴니휠)은 공개 부품 모음에 없으므로
    // 모형 글 뒤에 '0 FILE 부품이름' 으로 붙여 둠 — LDraw 불러오기가 모음보다 먼저 이것을 씀
    for (const c of es) {
      const m = /^CustomParts\/([^/]+\.dat)$/i.exec(c.name);
      if (!m) continue;
      if (!/^\s*0\s+FILE\s/i.test(src)) src = '0 FILE model.ldr\n' + src;
      if (src.toLowerCase().includes('0 file ' + m[1].toLowerCase())) continue; // 이미 들어 있음
      const part = text(await c.read());
      // 부품 글이 이미 '0 FILE 이름' 으로 시작하면 그대로(두 번 붙이면 빈 부품이 생겨 불러오기가 멈춤)
      src += '\n' + (/^\s*0\s+FILE\s/i.test(part) ? '' : '0 FILE ' + m[1] + '\n') + part + '\n';
    }
    return subst(src);
  }
  return subst(text(bytes));
}

/** LDraw 글의 부품 줄(맨 위 모형 + 안의 모형 펼침) — 이름 · 위치(LDU) */
export interface PartRef {
  file: string;
  color: number;
  pos: [number, number, number];
  /** 3 × 3 회전(줄 순서) */
  rot: number[];
}

export function flattenParts(src: string): PartRef[] {
  const files = new Map<string, string[]>();
  let cur = '';
  let first = '';
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.trim();
    const m = /^0\s+FILE\s+(.+)$/i.exec(line);
    if (m) {
      cur = m[1].trim().toLowerCase();
      if (!first) first = cur;
      files.set(cur, []);
      continue;
    }
    if (/^0\s+NOFILE/i.test(line)) continue;
    if (!files.has(cur)) files.set(cur, []);
    files.get(cur)!.push(line);
  }
  const out: PartRef[] = [];
  const mul = (a: number[], b: number[]) => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]));
  const walk = (name: string, pos: number[], rot: number[], depth: number) => {
    const lines = files.get(name);
    if (!lines || depth > 12) return;
    for (const l of lines) {
      const t = l.split(/\s+/);
      if (t[0] !== '1' || t.length < 15) continue;
      const f = t.slice(14).join(' ').toLowerCase();
      const v = t.slice(2, 14).map(Number);
      const lp = [v[0], v[1], v[2]];
      const lr = v.slice(3);
      const wp = [0, 1, 2].map((r) => pos[r] + rot[r * 3] * lp[0] + rot[r * 3 + 1] * lp[1] + rot[r * 3 + 2] * lp[2]);
      const wr = mul(rot, lr);
      // 부품(.dat)은 모양이 함께 들어 있어도(Studio 의 model2.ldr) 펼치지 않고 부품 하나로
      if (files.has(f) && !/\.dat$/.test(f)) walk(f, wp, wr, depth + 1);
      else out.push({ file: f, color: +t[1], pos: wp as [number, number, number], rot: wr });
    }
  };
  walk(first || '', [0, 0, 0], [1, 0, 0, 0, 1, 0, 0, 0, 1], 0);
  return out;
}
