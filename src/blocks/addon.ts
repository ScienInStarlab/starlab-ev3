// 추가 설치 블록(EV3 Lab 의 '블록 가져오기' 로 넣던 것) — 많이 쓰는 것을 이 웹앱에서도 바로 쓰게.
// 이름(vix · 칸)은 원래 블록과 같아야 .ev3 가 서로 열린다. 이름 · 설명 · 그림은 모두 새로 썼다.
// RGB 컬러 센서: MindCub3r 의 블록 v1.00(RGB 읽기) + 1.4 판(RGB 비교 · 반사광 원래 값).
// 비교 모드도 interface 는 원래처럼 두지 않는다(기다리기 · 스위치 조건으로 넣으면 EV3 Lab 이 못 엶).
import type { StdBlockDef, StdParamDef } from './types';

const G = 'ColorSensorRGB';
const port: StdParamDef = { name: 'Port', dir: 'Input', default: '1.3', directive: 'OneInputPort' };
const out = (name: string, type = 'Single'): StdParamDef => ({ name, type, dir: 'Output' });
const inp = (name: string, def: string): StdParamDef => ({ name, type: 'Single', dir: 'Input', default: def });
const RGB = ['Red', 'Green', 'Blue'].map((x) => out(x));
const blk = (vix: string, mode: string, params: StdParamDef[]): StdBlockDef => ({ vix, group: G, family: 'Sensor', mode, params: [port, ...params] });

/** 추가 블록 정의 — 칸 차례 = 원래 블록의 차례 */
export const ADDON_BLOCKS: StdBlockDef[] = [
  blk('ColorSensorRGBValue.vix', 'ReadRGB', RGB),
  blk('ColorSensorRGBDect.vix', 'DectRGB', [...RGB, inp('Error_Amount', '20'), inp('Red_Range', '170'), inp('Green_Range', '160'), inp('Blue_Range', '120'), out('Result', 'Boolean')]),
  blk('ColorSensorRawValue.vix', 'ReadRaw', [out('RawValue')]),
];

export const ADDON_GROUP_KO: Record<string, string> = { [G]: 'RGB 컬러 센서' };
export const ADDON_GROUP_EN: Record<string, string> = { [G]: 'RGB Color Sensor' };
export const ADDON_MODE_KO: Record<string, string> = { [G + '.ReadRGB']: 'RGB 읽기', [G + '.DectRGB']: 'RGB 비교', [G + '.ReadRaw']: '반사광 원래 값' };
export const ADDON_MODE_EN: Record<string, string> = { [G + '.ReadRGB']: 'Read RGB', [G + '.DectRGB']: 'Compare RGB', [G + '.ReadRaw']: 'Raw Reflected Light' };
export const ADDON_PARAM_KO: Record<string, string> = { Red: '빨강', Green: '초록', Blue: '파랑', Error_Amount: '허용 차이', Red_Range: '빨강 기준', Green_Range: '초록 기준', Blue_Range: '파랑 기준', RawValue: '원래 값' };
export const ADDON_PARAM_EN: Record<string, string> = { Red: 'Red', Green: 'Green', Blue: 'Blue', Error_Amount: 'Tolerance', Red_Range: 'Red Reference', Green_Range: 'Green Reference', Blue_Range: 'Blue Reference', RawValue: 'Raw Value' };

/** 추가 설치 블록 무리인지 — EV3 Lab 에서 열려면 그 블록을 가져와야 함 */
export function isAddonGroup(group: string): boolean {
  return group in ADDON_GROUP_KO;
}
