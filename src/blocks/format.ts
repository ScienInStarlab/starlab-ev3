// 파라미터 값을 화면 글로 — 예: '1.B+C' → 'B+C', 'True'(끝나면) → '브레이크'
import { lookupBlock, matchParam, paramKo } from './registry';
import type { StdParamDef } from './types';
import type { BlockNode, Term } from '../model/types';

const COLORS = ['없음', '검정', '파랑', '초록', '노랑', '빨강', '흰색', '갈색'];
const LED = ['초록', '주황', '빨강'];
const CMP = ['=', '≠', '>', '≥', '<', '≤'];
const BUTTONS = ['없음', '왼쪽', '가운데', '오른쪽', '위', '아래'];
const TOUCH = ['놓음', '눌림', '눌렀다 뗌'];
const PLAY = ['끝까지 기다리기', '한 번', '반복'];

export interface ParamView {
  /** 화면 이름 */
  label: string;
  /** 파일의 터미널 이름 */
  id: string;
  dir: 'in' | 'out';
  type: string;
  /** 화면 값 — 와이어로 받으면 '← 와이어' */
  text: string;
  wired: boolean;
  def?: StdParamDef;
}

function list(v: string, names: string[]): string {
  const m = v.match(/^\[(.*)\]$/);
  const xs = (m ? m[1] : v).split(',').map((s) => s.trim()).filter(Boolean);
  return xs.map((x) => names[Number(x)] ?? x).join(', ') || '없음';
}

/** 포트 값 '1.B+C' · '2.4' · '1.Wired_…' */
export function formatPort(v: string): string {
  const m = v.match(/^(\d+)\.(.*)$/);
  if (!m) return v;
  if (/^Wired/.test(m[2])) return '와이어로 정함';
  return m[1] === '1' ? m[2] : `브릭${m[1]} ${m[2]}`;
}

export function formatValue(name: string, raw: string | undefined, type: string, directive?: string): string {
  if (raw === undefined) return '';
  if (/^Wired_/.test(raw)) return '와이어로 정함';
  if (directive && /Port/.test(directive)) return formatPort(raw);
  if (/^(MotorPort|Ports|Port)$/.test(name)) return formatPort(raw);
  if (name === 'Brake At End') return raw === 'True' ? '브레이크' : raw === 'False' ? '멈추지 않고 풀기' : raw;
  if (/^Comparison/.test(name) && /^\d$/.test(raw)) return CMP[Number(raw)] ?? raw;
  if (name === 'Set of colors') return list(raw, COLORS);
  if (name === 'Color' && /^\d$/.test(raw)) return (type === 'Int32' ? LED : COLORS)[Number(raw)] ?? raw;
  if (name === 'Buttons') return list(raw, BUTTONS);
  if (name === 'Pressed, Released or Bumped' && /^\d$/.test(raw)) return TOUCH[Number(raw)] ?? raw;
  if (name === 'Play Type' && /^\d$/.test(raw)) return PLAY[Number(raw)] ?? raw;
  if (type === 'Boolean' || raw === 'True' || raw === 'False') return raw === 'True' ? '참' : raw === 'False' ? '거짓' : raw;
  if (type === 'String') return raw === '' ? '(빈 글자)' : `"${raw}"`;
  return raw;
}

/** 블록의 파라미터들을 화면용으로 — 숨은 터미널(InterruptsToListenFor…)은 뺌 */
export function paramViews(b: BlockNode): ParamView[] {
  const info = lookupBlock(b.target);
  const math = info.def?.group === 'Math';
  const params = b.terms.filter((t) => t.param && !/^InterruptsToListenFor/.test(t.id));
  const allParams = b.terms.filter((t) => t.param);
  // 수식 블록은 수식을 맨 앞에
  const ordered = params.slice().sort((x, y) => Number(y.id === 'Equation') - Number(x.id === 'Equation'));
  return ordered.map((t: Term) => {
    const def = matchParam(info.def, [t.id, t.canon], allParams.indexOf(t));
    const name = def?.name ?? t.id;
    const wired = !!t.wire && t.dir === 'in';
    return {
      // 계산 블록의 X · Y 는 EV3 화면처럼 a · b
      label: math && (name === 'X' || name === 'Y') ? (name === 'X' ? 'a' : 'b') : paramKo(name),
      id: t.id,
      dir: t.dir,
      type: t.type,
      text: wired ? '← 와이어' : t.dir === 'out' ? (t.wire ? '와이어로 →' : '') : formatValue(name, t.value, t.type, def?.directive),
      wired,
      def,
    };
  });
}

/** 한 줄 요약 — '조향 주행 · 계속 켜기 · 포트 B+C · 조향 50 · 파워 50' */
export function summary(b: BlockNode, myBlocks?: ReadonlySet<string>): string {
  const info = lookupBlock(b.target, myBlocks);
  const parts = [info.name];
  if (info.mode) parts.push(info.mode);
  for (const p of paramViews(b)) if (p.dir === 'in' && p.text) parts.push(`${p.label} ${p.text}`);
  return parts.join(' · ');
}
