// 4-1 저장 — 원본 XML 글에서 바꾼 ConfiguredValue 자리만 고쳐 쓰고, 나머지 글자 · 파일은 그대로 둔다.
// (DOM 을 다시 직렬화하면 따옴표 · 들여쓰기 · 빈 태그 꼴이 바뀌어 EV3 Lab 과 어긋날 수 있어서)
import { L } from '../i18n';
import JSZip from 'jszip';
import type { Term } from '../model/types';
import type { Ev3Project, ProgramEntry } from './project';
import { xmlOf } from './program';
import { filesForSave } from './prune';

/** 속성 값 이스케이프 — EV3 Lab 파일처럼 &lt; &gt; 도 바꿈 */
export function escAttr(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** XML 글에서 요소 시작 태그들의 위치(문서 순서) — 주석 · CDATA · 처리 지시 · 닫는 태그는 건너뜀 */
export function startTags(xml: string): number[] {
  const out: number[] = [];
  let i = 0;
  const n = xml.length;
  while (i < n) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) break;
    if (xml.startsWith('<!--', lt)) {
      const e = xml.indexOf('-->', lt + 4);
      i = e < 0 ? n : e + 3;
      continue;
    }
    if (xml.startsWith('<![CDATA[', lt)) {
      const e = xml.indexOf(']]>', lt + 9);
      i = e < 0 ? n : e + 3;
      continue;
    }
    const c = xml[lt + 1];
    if (c === '?' || c === '!' || c === '/') {
      const e = xml.indexOf('>', lt + 1);
      i = e < 0 ? n : e + 1;
      continue;
    }
    out.push(lt);
    i = tagEnd(xml, lt) + 1;
  }
  return out;
}

/** 시작 태그의 '>' 위치 — 따옴표 안의 '>' 는 건너뜀 */
export function tagEnd(xml: string, lt: number): number {
  let q = '';
  for (let j = lt + 1; j < xml.length; j++) {
    const ch = xml[j];
    if (q) {
      if (ch === q) q = '';
    } else if (ch === '"' || ch === "'") q = ch;
    else if (ch === '>') return j;
  }
  return xml.length - 1;
}

const ORDER = new WeakMap<Document, Map<Element, number>>();
function orderOf(el: Element): number {
  const doc = el.ownerDocument;
  let m = ORDER.get(doc);
  if (!m) {
    m = new Map();
    const all = doc.getElementsByTagName('*');
    for (let i = 0; i < all.length; i++) m.set(all[i], i);
    ORDER.set(doc, m);
  }
  const k = m.get(el);
  if (k === undefined) throw new Error(L('저장할 자리를 찾지 못했어요', "Couldn't find where to save"));
  return k;
}

/** el(같은 문서에서 읽은 요소)의 속성 하나를 원본 글에서 바꿈. 없으면 태그 이름 뒤에 넣음 */
export function setAttrInText(xml: string, el: Element, attr: string, value: string): string {
  const tags = startTags(xml);
  const at = tags[orderOf(el)];
  if (at === undefined) throw new Error(L('저장할 자리를 찾지 못했어요', "Couldn't find where to save"));
  const end = tagEnd(xml, at);
  const tag = xml.slice(at, end);
  const re = new RegExp(`(\\s${attr}\\s*=\\s*)("[^"]*"|'[^']*')`);
  const m = re.exec(tag);
  let nt: string;
  if (m) nt = tag.slice(0, m.index) + m[1] + `"${escAttr(value)}"` + tag.slice(m.index + m[0].length);
  else {
    const nameEnd = tag.search(/[\s/]|$/);
    nt = tag.slice(0, nameEnd) + ` ${attr}="${escAttr(value)}"` + tag.slice(nameEnd);
  }
  return xml.slice(0, at) + nt + xml.slice(end);
}

const BOM = '﻿';
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8');

/** 파라미터 값 바꾸기 — 모델(term.value) · DOM · 프로젝트 파일 바이트를 함께 */
export function setParam(proj: Ev3Project, entry: ProgramEntry, term: Term, value: string): void {
  const cmt = xmlOf(term);
  if (!cmt) throw new Error(L('이 값은 바꿀 수 없어요', "This value can't be changed"));
  const raw = proj.files.get(entry.file);
  if (!raw) throw new Error(L('프로그램 파일이 없어요', 'Program file is missing'));
  const text = dec.decode(raw);
  const bom = text.startsWith(BOM);
  const body = bom ? text.slice(1) : text;
  const next = setAttrInText(body, cmt, 'ConfiguredValue', value);
  proj.files.set(entry.file, enc.encode((bom ? BOM : '') + next));
  cmt.setAttribute('ConfiguredValue', value);
  term.value = value;
  proj.dirty = true;
}

/** 다시 .ev3(ZIP) 으로 — 파일 순서 · 이름 그대로 */
export async function packProject(proj: Ev3Project): Promise<Blob> {
  const z = new JSZip();
  // 안 쓰는 그림 · 소리는 빼고(프로젝트 안에는 남음 — 다시 고르면 그대로 씀)
  for (const [name, bytes] of filesForSave(proj).files) z.file(name, bytes, { date: proj.dates?.get(name) });
  return z.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 }, mimeType: 'application/octet-stream' });
}

export async function packBytes(proj: Ev3Project): Promise<Uint8Array> {
  const z = new JSZip();
  // 안 쓰는 그림 · 소리는 빼고(프로젝트 안에는 남음 — 다시 고르면 그대로 씀)
  for (const [name, bytes] of filesForSave(proj).files) z.file(name, bytes, { date: proj.dates?.get(name) });
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

interface SaveWin {
  showSaveFilePicker?: (o: unknown) => Promise<{ name: string; createWritable(): Promise<{ write(b: Blob): Promise<void>; close(): Promise<void> }> }>;
}

/** 저장 — 크롬은 '다른 이름으로 저장' 창, 아니면 다운로드. 저장한 파일 이름(취소면 null) */
export async function saveProject(proj: Ev3Project, w: Window & SaveWin = window as never): Promise<string | null> {
  const blob = await packProject(proj);
  const name = /\.ev3$/i.test(proj.fileName) ? proj.fileName : proj.fileName + '.ev3';
  if (w.showSaveFilePicker) {
    try {
      const h = await w.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: L('EV3 프로젝트', 'EV3 project'), accept: { 'application/octet-stream': ['.ev3'] } }],
      });
      const s = await h.createWritable();
      await s.write(blob);
      await s.close();
      proj.fileName = h.name;
      proj.dirty = false;
      return h.name;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return null;
      throw e;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  proj.dirty = false;
  return name;
}
