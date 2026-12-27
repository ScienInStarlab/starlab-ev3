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
  /** 워드 블록이면 scratch.sb3 의 project.json */
  project?: Sb3Project;
}

/** 스크래치 3 project.json (필요한 곳만) */
export interface Sb3Project {
  targets: {
    isStage: boolean;
    name: string;
    variables: Record<string, [string, unknown]>;
    lists: Record<string, unknown>;
    broadcasts: Record<string, string>;
    blocks: Record<string, unknown>;
    [k: string]: unknown;
  }[];
  monitors: unknown[];
  extensions: string[];
  meta: Record<string, unknown>;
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

// 빈 모양 그림 (스크래치가 꼭 하나 요구함) — 내용 없는 svg, md5 = 빈 파일
const EMPTY_SVG = 'd41d8cd98f00b204e9800998ecf8427e';
const WB_ICON = '<svg width="60" height="60" xmlns="http://www.w3.org/2000/svg"><rect x="12" y="7" width="36" height="46" rx="4" fill="#fff" stroke="#D8D8D8" stroke-width="1.6"/><rect x="18" y="18" width="24" height="8" rx="3" fill="#2B8CEE"/><rect x="18" y="29" width="18" height="8" rx="3" fill="#F5B21B"/><rect x="18" y="40" width="21" height="6" rx="3" fill="#8E5CF6"/></svg>';

/** 워드 블록 project.json 틀 — 스파이크 앱 파일과 같은 칸 */
export function sb3Project(blocks: Record<string, unknown>, variables: Record<string, [string, unknown]>, broadcasts: Record<string, string>, extensions: string[]): Sb3Project {
  const costume = (name: string, cx: number, cy: number) => ({ assetId: EMPTY_SVG, name, bitmapResolution: 1, md5ext: `${EMPTY_SVG}.svg`, dataFormat: 'svg', rotationCenterX: cx, rotationCenterY: cy });
  return {
    targets: [
      { isStage: true, name: 'Stage', variables: {}, lists: {}, broadcasts, blocks: {}, comments: {}, currentCostume: 0, costumes: [costume('backdrop1', 47, 55)], sounds: [], volume: 100, tempo: 60, videoTransparency: 50, videoState: 'on', textToSpeechLanguage: null },
      { isStage: false, name: newId().replace(/[-_]/g, 'x') + 'abcdefgh', variables, lists: {}, broadcasts: {}, blocks, comments: {}, currentCostume: 0, costumes: [costume(newId(), 240, 180)], sounds: [], volume: 100, visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' },
    ],
    monitors: [],
    extensions,
    meta: { semver: '3.0.0', vm: '0.2.0', agent: 'codebrix' },
  };
}

export async function writeWordLlsp3(name: string, project: Sb3Project, slot = 0, prev?: { id?: string; created?: string }): Promise<Blob> {
  const now = new Date().toISOString();
  const manifest = {
    type: 'word-blocks',
    appType: 'llsp3',
    autoDelete: false,
    created: prev?.created ?? now,
    id: prev?.id ?? newId(),
    lastsaved: now,
    size: 0,
    name,
    slotIndex: Math.max(0, Math.min(19, slot | 0)),
    workspaceX: 0,
    workspaceY: 0,
    zoomLevel: 0.675,
    version: 38,
    showAllBlocks: false,
    hardware: {},
    state: { canvasDrawerOpen: false, playMode: 'download' },
    extraFiles: [],
    extensions: project.extensions,
    lastConnectedHubType: 'flipper',
  };
  const sb = new JSZip();
  sb.file('project.json', JSON.stringify(project));
  sb.file(`${EMPTY_SVG}.svg`, '');
  const sbBytes = await sb.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  const z = new JSZip();
  z.file('manifest.json', JSON.stringify(manifest));
  z.file('scratch.sb3', sbBytes);
  z.file('icon.svg', WB_ICON);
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
  let project: Sb3Project | undefined;
  if (m.type === 'word-blocks') {
    const sbf = z.file('scratch.sb3');
    if (sbf) {
      const sb = await JSZip.loadAsync(await sbf.async('uint8array'));
      const pj = sb.file('project.json');
      if (pj) project = JSON.parse(await pj.async('string')) as Sb3Project;
    }
  }
  return { type: m.type ?? '', name: m.name ?? '', code, slot: m.slotIndex ?? 0, id: m.id, created: m.created, project };
}
