// 카메라 블록 — EV3 Lab 에는 없는, 이 웹앱이 새로 만든 블록(Pixy2 · OpenMV).
// 이 블록이 든 .ev3 는 EV3 Lab 에서 열리지 않는다(EV3 Lab 이 모르는 블록). 그림 · 이름 · 설명은 모두 새로 썼다.
import type { StdBlockDef, StdParamDef } from './types';

const port = (d: string): StdParamDef => ({ name: 'Port', dir: 'Input', default: d, directive: 'OneInputPort' });
const out = (name: string, type = 'Single', result = false): StdParamDef => ({ name, type, dir: 'Output', ...(result ? { directive: 'Result' } : {}) });
const inp = (name: string, type: string, def: string, min?: string, max?: string): StdParamDef => ({ name, type, dir: 'Input', default: def, ...(min ? { min } : {}), ...(max ? { max } : {}) });
const box = ['X', 'Y', 'Width', 'Height'].map((x) => out(x));

const P = 'Pixy2Camera';
const O = 'OpenMVCamera';
const blk = (vix: string, group: string, mode: string, iface: string | undefined, params: StdParamDef[]): StdBlockDef => ({ vix, group, family: 'Camera', mode, ...(iface ? { interface: iface } : {}), params });

/** 카메라 블록 정의 — 모드 순서 = 블록의 모드 고르기 순서 */
export const CAMERA_BLOCKS: StdBlockDef[] = [
  blk('Pixy2Signature.vix', P, 'MeasureSignature', 'Measure', [port('1.1'), inp('Signature', 'Single', '1', '1', '7'), out('Count', 'Single', true), ...box]),
  blk('Pixy2Largest.vix', P, 'MeasureLargest', 'Measure', [port('1.1'), out('Signature', 'Single', true), ...box]),
  blk('Pixy2ColorCode.vix', P, 'MeasureColorCode', 'Measure', [port('1.1'), inp('Code', 'Single', '12'), out('Count', 'Single', true), ...box, out('Angle')]),
  blk('Pixy2SignatureCompare.vix', P, 'CompareSignature', 'Compare', [port('1.1'), inp('Signature', 'Single', '1', '1', '7'), out('Result', 'Boolean', true), out('Count'), out('X')]),
  blk('Pixy2Lamp.vix', P, 'Lamp', undefined, [port('1.1'), inp('Lamp', 'Boolean', 'True')]),
  blk('OpenMVBlob.vix', O, 'MeasureBlob', 'Measure', [port('1.2'), out('Count', 'Single', true), ...box]),
  blk('OpenMVLine.vix', O, 'MeasureLine', 'Measure', [port('1.2'), out('Found', 'Boolean', true), out('Angle'), out('Offset')]),
  blk('OpenMVTag.vix', O, 'MeasureTag', 'Measure', [port('1.2'), out('Number', 'Single', true), out('X'), out('Y'), out('Angle')]),
  blk('OpenMVRead.vix', O, 'MeasureRead', 'Measure', [port('1.2'), ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => out('Value ' + i, 'Single', i === 1))]),
  blk('OpenMVBlobCompare.vix', O, 'CompareBlob', 'Compare', [port('1.2'), out('Result', 'Boolean', true), out('Count'), out('X')]),
  blk('OpenMVLineCompare.vix', O, 'CompareLine', 'Compare', [port('1.2'), out('Result', 'Boolean', true), out('Angle'), out('Offset')]),
  blk('OpenMVTagCompare.vix', O, 'CompareTag', 'Compare', [port('1.2'), inp('Number', 'Single', '0'), out('Result', 'Boolean', true), out('X')]),
];

export const CAMERA_GROUP_KO: Record<string, string> = { [P]: 'Pixy2 카메라', [O]: 'OpenMV 카메라' };
export const CAMERA_GROUP_EN: Record<string, string> = { [P]: 'Pixy2 Camera', [O]: 'OpenMV Camera' };
export const CAMERA_MODE_KO: Record<string, string> = {
  [P + '.MeasureSignature']: '서명 물체',
  [P + '.MeasureLargest']: '가장 큰 물체',
  [P + '.MeasureColorCode']: '컬러 코드',
  [P + '.CompareSignature']: '서명 물체가 보이면',
  [P + '.Lamp']: '조명',
  [O + '.MeasureBlob']: '색 물체',
  [O + '.MeasureLine']: '선',
  [O + '.MeasureTag']: 'AprilTag',
  [O + '.MeasureRead']: '내 값 8개',
  [O + '.CompareBlob']: '색 물체가 보이면',
  [O + '.CompareLine']: '선이 보이면',
  [O + '.CompareTag']: '그 태그가 보이면',
};
export const CAMERA_MODE_EN: Record<string, string> = {
  [P + '.MeasureSignature']: 'Signature Object',
  [P + '.MeasureLargest']: 'Biggest Object',
  [P + '.MeasureColorCode']: 'Color Code',
  [P + '.CompareSignature']: 'Signature Seen',
  [P + '.Lamp']: 'Lamp',
  [O + '.MeasureBlob']: 'Color Blob',
  [O + '.MeasureLine']: 'Line',
  [O + '.MeasureTag']: 'AprilTag',
  [O + '.MeasureRead']: 'My 8 Values',
  [O + '.CompareBlob']: 'Blob Seen',
  [O + '.CompareLine']: 'Line Seen',
  [O + '.CompareTag']: 'Tag Seen',
};
export const CAMERA_PARAM_KO: Record<string, string> = { Signature: '서명', Count: '개수', Code: '컬러 코드', Lamp: '조명', Found: '찾음', Offset: '위치', ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((i) => ['Value ' + i, '값 ' + i])) };
export const CAMERA_PARAM_EN: Record<string, string> = { Signature: 'Signature', Count: 'Count', Code: 'Color Code', Lamp: 'Lamp', Found: 'Found', Offset: 'Offset', ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((i) => ['Value ' + i, 'Value ' + i])) };

/** 카메라 블록인지(Target) */
export function isCameraTarget(target: string): boolean {
  return CAMERA_BLOCKS.some((b) => b.vix === target);
}
