// 스파이크 앱(SPIKE App 3) 프로젝트 파일 .llsp3 — zip 안에 manifest.json · projectbody.json · icon.svg
// 파이썬 프로젝트는 projectbody.json = { "main": "<코드>" } (실제 스파이크 앱 파일을 열어 확인한 모양)
// 워드 블록 프로젝트는 scratch.sb3 가 들어 있음 — 아직 여는 것만 알아봄.
import JSZip from 'jszip';

export interface SpikeFile {
  type: 'python' | 'word-blocks' | string;
  name: string;
  /** 파이썬 코드 (워드 블록이면 '') */
  code: string;
  slot: number;
}

// 우리가 그린 단순한 파일 그림 (스파이크 앱 목록에 보이는 작은 그림)
const ICON = '<svg width="60" height="60" xmlns="http://www.w3.org/2000/svg"><rect x="12" y="7" width="36" height="46" rx="4" fill="#fff" stroke="#D8D8D8" stroke-width="1.6"/><text x="30" y="36" font-family="monospace" font-size="12" text-anchor="middle" fill="#6b7280">py</text></svg>';

const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function newId(): string {
  let s = '';
  const r = new Uint8Array(12);
  crypto.getRandomValues(r);
  for (const b of r) s += ID_CHARS[b % 64];
  return s;
}

export async function writeLlsp3(name: string, code: string, slot = 0, prev?: { id?: string; created?: string }): Promise<Blob> {
  const now = new Date().toISOString();
  const manifest = {
    type: 'python',
    appType: 'llsp3',
    autoDelete: false,
    created: prev?.created ?? now,
    id: prev?.id ?? newId(),
    lastsaved: now,
    size: 0,
    name,
    slotIndex: Math.max(0, Math.min(19, slot | 0)),
    workspaceX: -155,
    workspaceY: 0,
    zoomLevel: 0.5,
    hardware: {},
    state: { canvasDrawerOpen: false, playMode: 'download' },
    extraFiles: [],
    lastConnectedHubType: 'flipper',
  };
  const z = new JSZip();
  // 순서도 스파이크 앱 파일과 같게
  z.file('manifest.json', JSON.stringify(manifest));
  z.file('projectbody.json', JSON.stringify({ main: code }));
  z.file('icon.svg', ICON);
  return z.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/octet-stream' });
}

export async function readLlsp3(data: ArrayBuffer | Uint8Array): Promise<SpikeFile & { id?: string; created?: string }> {
  const z = await JSZip.loadAsync(data);
  const mf = z.file('manifest.json');
  if (!mf) throw new Error('manifest.json');
  const m = JSON.parse(await mf.async('string')) as { type?: string; name?: string; slotIndex?: number; id?: string; created?: string };
  let code = '';
  if (m.type === 'python') {
    const b = z.file('projectbody.json');
    if (b) code = String((JSON.parse(await b.async('string')) as { main?: string }).main ?? '');
  }
  return { type: m.type ?? '', name: m.name ?? '', code, slot: m.slotIndex ?? 0, id: m.id, created: m.created };
}
