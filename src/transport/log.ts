// 연결 기록 — 끊긴 이유를 나중에 볼 수 있게 (최근 80줄, 이 창 안에서만)
import { L } from '../i18n';

export interface LogLine {
  at: number;
  text: string;
  bad?: boolean;
}

const lines: LogLine[] = [];
const MAX = 80;

export function log(text: string, bad = false): void {
  lines.push({ at: Date.now(), text, bad });
  if (lines.length > MAX) lines.splice(0, lines.length - MAX);
}

export function logLines(): readonly LogLine[] {
  return lines;
}

/** 마지막으로 끊긴 이유 */
export let lastDrop: { at: number; why: string } | null = null;
export function setDrop(why: string): void {
  lastDrop = { at: Date.now(), why };
  log(L('연결 끊김: ', 'Disconnected: ') + why, true);
}

export function clock(at: number): string {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
