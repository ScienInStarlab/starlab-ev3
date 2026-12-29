// 블록 레지스트리 — Target → 표시 이름 · 분류 · 파라미터. 화면(1단계) · 컴파일(3단계) · 저장(4단계)이 모두 여기서 읽는다.
import { FAMILY_EN, FAMILY_KO, GROUP_EN, GROUP_KO, MODE_EN, MODE_KO, PARAM_EN, PARAM_KO } from './ko';
import { L, lang } from '../i18n';
import { MUTATIONS } from './mutations.gen';
import { STD_BLOCKS as LEGO_BLOCKS } from './std.gen';
import { CAMERA_BLOCKS, CAMERA_GROUP_EN, CAMERA_GROUP_KO, CAMERA_MODE_EN, CAMERA_MODE_KO, CAMERA_PARAM_EN, CAMERA_PARAM_KO } from './camera';
import { ADDON_BLOCKS, ADDON_GROUP_EN, ADDON_GROUP_KO, ADDON_MODE_EN, ADDON_MODE_KO, ADDON_PARAM_EN, ADDON_PARAM_KO } from './addon';
import type { Family, StdBlockDef, StdParamDef } from './types';

export type { Family, StdBlockDef, StdParamDef };

/** LEGO 표준 블록 + 추가 설치 블록(RGB) + 이 웹앱이 더한 카메라 블록 */
const STD_BLOCKS: StdBlockDef[] = [...LEGO_BLOCKS, ...ADDON_BLOCKS, ...CAMERA_BLOCKS];
const fill = (to: Record<string, string>, from: Record<string, string>) => {
  for (const [k, v] of Object.entries(from)) if (!(k in to)) to[k] = v;
};
fill(GROUP_KO, ADDON_GROUP_KO);
fill(GROUP_EN, ADDON_GROUP_EN);
fill(MODE_KO, ADDON_MODE_KO);
fill(MODE_EN, ADDON_MODE_EN);
fill(PARAM_KO, ADDON_PARAM_KO);
fill(PARAM_EN, ADDON_PARAM_EN);
fill(GROUP_KO, CAMERA_GROUP_KO);
fill(GROUP_EN, CAMERA_GROUP_EN);
fill(MODE_KO, CAMERA_MODE_KO);
fill(MODE_EN, CAMERA_MODE_EN);
fill(PARAM_KO, CAMERA_PARAM_KO);
fill(PARAM_EN, CAMERA_PARAM_EN);
fill(FAMILY_KO, { Camera: '카메라' });
fill(FAMILY_EN, { Camera: 'Camera' });

/** LabVIEW 이스케이프 해제: `MoveUnlimited\.vix` → `MoveUnlimited.vix`, `Brake\ At\ End` → `Brake At End` */
export function unescapeName(s: string): string {
  return s.replace(/\\(.)/g, '$1');
}

/** 같은 vix 가 여러 그룹에 있으면(모터 회전 읽기 = 라지 · 미디엄 · 회전 센서) 센서 쪽을 대표로 */
const BY_VIX = new Map<string, StdBlockDef>();
for (const b of STD_BLOCKS) {
  const had = BY_VIX.get(b.vix);
  if (!had || (had.family !== 'Sensor' && b.family === 'Sensor')) BY_VIX.set(b.vix, b);
}

/** 레지스트리에 없는 것 — 파일에는 나오지만 표준 블록 정의가 아닌 것 */
const THIRD_PARTY: Record<string, () => string> = {
  'HTAngleSensorAccum.vix': () => L('HiTechnic 각도 센서', 'HiTechnic Angle Sensor'),
};
const ACCESSOR = 'X3.Lib:ConfigurableMegaAccessor';

export interface BlockInfo {
  /** 이스케이프를 푼 Target */
  target: string;
  def?: StdBlockDef;
  family: Family;
  /** 그룹 이름(우리 말) — 예: 조향 주행 */
  name: string;
  /** 모드 이름(우리 말) — 예: 계속 켜기 */
  mode: string;
  /** 표준 · 내 블록 · 내 블록 입출력이면 true, 서드파티 · 모르는 블록 · 없는 내 블록이면 false */
  supported: boolean;
  /** 내 블록 호출이면 그 이름(.ev3p 뺀 것) */
  myBlock?: string;
  /** 미지원 까닭 */
  why?: string;
}

export function isMyBlockTarget(target: string): boolean {
  return /\.ev3p$/i.test(target);
}

/** 지금 말의 이름 — 영어면 영어 지도 → 한국어 지도 → 키 그대로 */
function pick(en: Record<string, string>, ko: Record<string, string>, key: string): string | undefined {
  return lang === 'en' ? en[key] ?? ko[key] : ko[key];
}

export function modeKo(def: StdBlockDef): string {
  return pick(MODE_EN, MODE_KO, `${def.group}.${def.mode}`) ?? pick(MODE_EN, MODE_KO, def.mode) ?? def.mode;
}

export function groupKo(group: string): string {
  return pick(GROUP_EN, GROUP_KO, group) ?? group;
}

export function familyKo(f: Family): string {
  return pick(FAMILY_EN, FAMILY_KO, f) ?? f;
}

export function paramKo(name: string): string {
  return pick(PARAM_EN, PARAM_KO, name) ?? name;
}

/**
 * Target 로 블록을 찾는다.
 * @param rawTarget 파일의 Target 속성(이스케이프 그대로여도 됨)
 * @param myBlocks 이 프로젝트에 있는 내 블록 이름들(.ev3p 뺀 것)
 */
export function lookupBlock(rawTarget: string, myBlocks?: ReadonlySet<string>): BlockInfo {
  const target = unescapeName(rawTarget);
  const def = BY_VIX.get(target);
  if (def) {
    return { target, def, family: def.family, name: groupKo(def.group), mode: modeKo(def), supported: true };
  }
  if (target === ACCESSOR) {
    return { target, family: 'MyBlock', name: L('내 블록 입출력', 'My Block Input/Output'), mode: '', supported: true };
  }
  if (isMyBlockTarget(target)) {
    const name = target.replace(/\.ev3p$/i, '');
    const has = !myBlocks || myBlocks.has(name);
    return {
      target,
      family: 'MyBlock',
      name,
      mode: L('내 블록', 'My Block'),
      supported: has,
      myBlock: name,
      why: has ? undefined : L('이 프로젝트에 이 내 블록 파일이 없어요', 'This project has no file for this My Block'),
    };
  }
  const third = THIRD_PARTY[target];
  if (third) {
    return { target, family: 'Unknown', name: third(), mode: '', supported: false, why: L('LEGO 표준 블록이 아니에요 (추가 설치 블록)', 'Not a standard LEGO block (add-on block)') };
  }
  return {
    target,
    family: 'Unknown',
    name: target.replace(/\.vix$/, '').replace(/^X3\.Lib:/, ''),
    mode: '',
    supported: false,
    why: L('아직 모르는 블록이에요', 'This block is not supported yet'),
  };
}

/** 모든 표준 블록 정의 */
export function allStdBlocks(): readonly StdBlockDef[] {
  return STD_BLOCKS;
}

// ── 버전 사이 이름 바뀜(blocksmutation.xml) ─────────────────────────

/** '1.0.2.10' 꼴 버전 비교 */
export function cmpVersion(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/**
 * 예전 EV3 Lab 버전으로 만든 파일의 터미널 이름을 지금 이름으로.
 * @param fileVersion 프로그램(VirtualInstrument)의 Version — 없으면 모든 규칙을 봄
 * @returns 바뀐 이름(바뀐 게 없으면 그대로)
 */
export function mutateTerminal(target: string, terminal: string, fileVersion?: string): string {
  const vi = target.replace(/^.*[\\/]/, '');
  for (const m of MUTATIONS) {
    if (m.oldName !== terminal) continue;
    if (!m.all && m.vi !== vi) continue;
    if (fileVersion && cmpVersion(fileVersion, m.version) >= 0) continue;
    return m.newName;
  }
  return terminal;
}

/**
 * 블록의 터미널 하나에 맞는 파라미터 정의.
 * 지시서 부록 B: params 순서 = ConfigurableMethodTerminal 순서 → Terminal Id 가 맞으면 그것, 아니면 같은 자리.
 */
export function matchParam(def: StdBlockDef | undefined, ids: readonly string[], index: number): StdParamDef | undefined {
  if (!def) return undefined;
  for (const id of ids) {
    const p = def.params.find((q) => q.name === id);
    if (p) return p;
  }
  return def.params[index];
}
