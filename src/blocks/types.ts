// 블록 정의 타입 — std.gen.ts(사실 정보) + ko.ts(우리 말) 를 registry.ts 가 합친다.
export type Family = 'Action' | 'FlowControl' | 'Sensor' | 'DataOperations' | 'Advanced' | 'Camera' | 'MyBlock' | 'Unknown';

export interface StdParamDef {
  name: string;
  type?: string;
  dir: 'Input' | 'Output';
  default?: string;
  min?: string;
  max?: string;
  directive?: string;
}

export interface StdBlockDef {
  vix: string;
  group: string;
  family: Family;
  mode: string;
  interface?: string;
  category?: string;
  hw?: { name?: string; id?: string; range?: string; unit?: string };
  params: StdParamDef[];
}

export interface StdGroupDef {
  group: string;
  family: Family;
}

export interface TerminalMutation {
  vi?: string;
  all?: boolean;
  version: string;
  oldName: string;
  newName: string;
  newType?: string;
  newVi?: string;
}
