// 그림 · 소리 보관함 — 이 컴퓨터의 EV3 Lab 폴더에서 가져온 .rgf · .rsf 를 이 브라우저 안(IndexedDB)에만 둠.
// 웹앱에는 LEGO 파일을 넣지 않음(공개 저장소) — 사용자가 자기 컴퓨터의 EV3 Lab 에서 가져옴. 어디에도 올리지 않음.

export type MediaKind = 'rgf' | 'rsf';

export interface MediaItem {
  kind: MediaKind;
  /** 폴더 이름(EV3 Lab 분류 — Eyes · Animals …) */
  cat: string;
  /** 파일 이름(확장자 포함) — Neutral.rgf */
  file: string;
  bytes: Uint8Array;
}

const DB = 'ev3-media';
const STORE = 'files';

function open(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    if (typeof indexedDB === 'undefined') return no(new Error('IndexedDB'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE);
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}

function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return open().then((db) => new Promise((ok, no) => {
    const t = db.transaction(STORE, mode);
    const req = f(t.objectStore(STORE));
    t.oncomplete = () => {
      db.close();
      ok(req ? req.result : undefined);
    };
    t.onerror = () => {
      db.close();
      no(t.error);
    };
  }));
}

const key = (it: { kind: MediaKind; file: string }) => `${it.kind}:${it.file.toLowerCase()}`;

let cache: MediaItem[] | null = null;

/** 보관함 전체(분류 · 이름 순) */
export async function mediaList(): Promise<MediaItem[]> {
  if (cache) return cache;
  try {
    const all = ((await tx<MediaItem[]>('readonly', (s) => s.getAll() as IDBRequest<MediaItem[]>)) ?? []) as MediaItem[];
    cache = all.sort((a, b) => a.cat.localeCompare(b.cat) || a.file.localeCompare(b.file));
  } catch {
    cache = [];
  }
  return cache;
}

/** 이미 읽은 보관함(없으면 빈 목록) — 화면을 바로 그릴 때 */
export function mediaCached(): MediaItem[] {
  return cache ?? [];
}

/** 이 이름이 .rgf · .rsf 인가 */
export function mediaKindOf(name: string): MediaKind | null {
  const m = /\.(rgf|rsf)$/i.exec(name);
  return m ? (m[1].toLowerCase() as MediaKind) : null;
}

/**
 * 폴더에서 고른 파일들(input webkitdirectory) — .rgf · .rsf 만, 분류 = 바로 위 폴더 이름.
 * 넣은 그림 수 · 소리 수를 돌려줌.
 */
export async function mediaImport(files: Iterable<File>): Promise<{ rgf: number; rsf: number }> {
  const items: MediaItem[] = [];
  for (const f of files) {
    const kind = mediaKindOf(f.name);
    if (!kind) continue;
    const path = ((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name).split('/');
    const cat = path.length > 1 ? path[path.length - 2] : '';
    items.push({ kind, cat: cat === 'files' ? '' : cat, file: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
  }
  if (items.length) await mediaPut(items);
  return { rgf: items.filter((x) => x.kind === 'rgf').length, rsf: items.filter((x) => x.kind === 'rsf').length };
}

/** 보관함에 넣기(같은 이름은 바꿈) */
export async function mediaPut(items: MediaItem[]): Promise<void> {
  await tx('readwrite', (s) => {
    for (const it of items) s.put(it, key(it));
  });
  cache = null;
  await mediaList();
}

/** 보관함 비우기 */
export async function mediaClear(): Promise<void> {
  await tx('readwrite', (s) => s.clear());
  cache = [];
}

/** 보관함에서 이름(확장자 없이 · 대소문자 무시)으로 */
export function mediaFind(kind: MediaKind, name: string): MediaItem | undefined {
  const want = (name.replace(/\.(rgf|rsf)$/i, '') + '.' + kind).toLowerCase();
  return mediaCached().find((x) => x.kind === kind && x.file.toLowerCase() === want);
}
