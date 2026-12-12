// 프로그램 모델 — .ev3p XML 을 읽은 결과. 좌표는 모두 부모 기준(파일 그대로), 화면 좌표는 model/layout.ts.
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Term {
  /** 파일의 Terminal Id(이스케이프 푼 것) — 저장할 때 이 이름 */
  id: string;
  /** 버전 변환 규칙을 적용한 이름(blocksmutation.xml) */
  canon: string;
  dir: 'in' | 'out';
  /** DataType — Single · Int32 · Boolean · String · Single[] … 시퀀스 와이어는 'seq' */
  type: string;
  wire?: string;
  rect: Rect;
  /** 터미널 안 연결점(0~1) */
  hot: [number, number];
  /** ConfigurableMethodTerminal 안의 터미널이면 true(파라미터) */
  param: boolean;
  /** ConfiguredValue */
  value?: string;
}

interface Base {
  id: string;
  rect: Rect;
  /** XML 요소 이름 */
  tag: string;
  terms: Term[];
}

export interface BlockNode extends Base {
  kind: 'block';
  /** 이스케이프 푼 Target */
  target: string;
  /** 스위치 조건 블록이면 짝 스위치 Id */
  paired?: string;
  /** 내 블록 입출력(ConfigurableMegaAccessor) — Input · Output */
  accessor?: string;
  /** 블록에 붙은 메모 */
  note?: string;
}

export interface LoopNode extends Base {
  kind: 'loop';
  interrupt?: string;
  /** 왼쪽 반복 횟수 블록 */
  index?: BlockNode;
  /** 오른쪽 끝 조건 블록 */
  stop?: BlockNode;
  tunnels: TunnelNode[];
  body: Diagram;
}

export interface CaseDiagram extends Diagram {
  rect: Rect;
  pattern: string;
}

export interface SwitchNode extends Base {
  kind: 'switch';
  /** 펼친형(ConfigurableFlatCaseStructure) */
  flat: boolean;
  dataType: string;
  selected?: string;
  defaultCase?: string;
  /** 조건 블록(PairedConfigurableMethodCall) Id — 같은 다이어그램에 있음 */
  pairedId?: string;
  tunnels: TunnelNode[];
  cases: CaseDiagram[];
}

export interface TunnelNode {
  kind: 'tunnel';
  id: string;
  rect: Rect;
  tag: string;
  /** '구조 또는 안쪽 다이어그램 Id' → 와이어 Id */
  links: { side: string; wire: string }[];
}

export interface SeqNode extends Base {
  kind: 'seq';
}

export interface CommentNode {
  kind: 'comment';
  id: string;
  rect: Rect;
  text: string;
}

/** 모르는 요소 — 원본은 그대로 보존, 화면에는 회색 상자 */
export interface OtherNode extends Base {
  kind: 'other';
}

export type Node = BlockNode | LoopNode | SwitchNode | SeqNode | CommentNode | OtherNode;

export type Joint =
  | { t: 'N'; node: string; term: string }
  | { t: 'v'; d: number }
  | { t: 'h'; d: number }
  | { t: 'B'; i: number };

export interface Wire {
  id: string;
  joints: Joint[];
}

export interface Diagram {
  id: string;
  nodes: Node[];
  wires: Wire[];
}

export interface Program {
  /** 파일 이름(.ev3p) */
  file: string;
  name: string;
  /** VirtualInstrument Version */
  version?: string;
  root: Diagram;
}
