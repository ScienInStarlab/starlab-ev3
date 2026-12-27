// 스크래치 3 블록 묶음(sb3 project.json 의 blocks) ↔ Blockly 저장 꼴
// 스파이크 앱 워드 블록 파일 = sb3. 블록 이름 · 입력 · 칸 · 그림자(메뉴) 블록을 그대로 옮겨 서로 바꿈.
import { BY_OP } from './catalog';
import type { ProcMut } from './blocks';

type Prim = [number, ...unknown[]];
type In = [number, string | Prim | null, (string | Prim | null)?];
export interface SBlock {
  opcode: string;
  next: string | null;
  parent: string | null;
  inputs: Record<string, In>;
  fields: Record<string, [unknown, (string | null)?]>;
  shadow: boolean;
  topLevel: boolean;
  x?: number;
  y?: number;
  mutation?: Record<string, unknown>;
}
export type SBlocks = Record<string, SBlock | unknown[]>;

interface BJ {
  type: string;
  id?: string;
  x?: number;
  y?: number;
  fields?: Record<string, unknown>;
  inputs?: Record<string, { shadow?: BJ; block?: BJ }>;
  next?: { block?: BJ; shadow?: BJ };
  extraState?: unknown;
}

const PRIM_TYPE: Record<number, [string, string]> = {
  4: ['math_number', 'NUM'], 5: ['math_positive_number', 'NUM'], 6: ['math_whole_number', 'NUM'], 7: ['math_integer', 'NUM'], 8: ['math_angle', 'NUM'], 10: ['text', 'TEXT'],
};
const TYPE_PRIM: Record<string, number> = { math_number: 4, math_positive_number: 5, math_whole_number: 6, math_integer: 7, math_angle: 8, text: 10 };
const STMT = new Set(['SUBSTACK', 'SUBSTACK2']);

const parseJ = <T>(s: unknown, d: T): T => {
  try {
    return typeof s === 'string' ? (JSON.parse(s) as T) : d;
  } catch {
    return d;
  }
};

export function mutFrom(m: Record<string, unknown> | undefined): ProcMut {
  return {
    proccode: String(m?.proccode ?? ''),
    argumentids: parseJ<string[]>(m?.argumentids, []),
    argumentnames: parseJ<string[]>(m?.argumentnames, []),
    argumentdefaults: parseJ<string[]>(m?.argumentdefaults, []),
    warp: String(m?.warp) === 'true',
  };
}

/** sb3 blocks → Blockly 저장 꼴 */
export function sbToBlockly(blocks: SBlocks, vars: { id: string; name: string }[]): { blocks: { languageVersion: number; blocks: BJ[] }; variables: { id: string; name: string }[] } {
  const get = (id: string) => blocks[id] as SBlock | undefined;
  const prim = (p: Prim): BJ | null => {
    const t = PRIM_TYPE[p[0]];
    if (t) return { type: t[0], fields: { [t[1]]: String(p[1] ?? '') } };
    if (p[0] === 11) return { type: 'text', fields: { TEXT: String(p[1] ?? '') } }; // 신호 이름
    if (p[0] === 12) return { type: 'data_variable', fields: { VARIABLE: { id: String(p[2]) } } };
    return null;
  };
  const conv = (id: string, top = false): BJ | null => {
    const b = get(id);
    if (!b || Array.isArray(b)) return null;
    const o: BJ = { type: b.opcode, id };
    if (top) { o.x = b.x ?? 0; o.y = b.y ?? 0; }
    if (b.opcode === 'procedures_definition') {
      const proto = get(String(b.inputs.custom_block?.[1] ?? ''));
      o.extraState = mutFrom(proto?.mutation);
    } else if (b.opcode === 'procedures_call') o.extraState = mutFrom(b.mutation);
    const f: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(b.fields ?? {})) f[k] = k === 'VARIABLE' ? { id: String(v[1] ?? '') } : String(v[0] ?? '');
    // 운전대 값 'right: 100' → '100' (스파이크 앱도 숫자 글로 읽음)
    if (b.opcode === 'flippermove_rotation-wheel') for (const k of Object.keys(f)) f[k] = steerNum(f[k]);
    if (Object.keys(f).length) o.fields = f;
    const ins: Record<string, { shadow?: BJ; block?: BJ }> = {};
    for (const [k, v] of Object.entries(b.inputs ?? {})) {
      if (b.opcode === 'procedures_definition') continue;
      const [kind, main, sh] = v;
      if (STMT.has(k)) {
        const c = typeof main === 'string' ? conv(main) : null;
        if (c) ins[k] = { block: c };
        continue;
      }
      const shRef = kind === 1 ? main : kind === 3 ? sh : null;
      const blk = kind === 1 ? null : main;
      const slot: { shadow?: BJ; block?: BJ } = {};
      if (shRef) {
        const s = Array.isArray(shRef) ? prim(shRef) : conv(shRef);
        if (s) slot.shadow = s;
      }
      if (blk) {
        const c = Array.isArray(blk) ? prim(blk) : conv(blk);
        if (c) slot.block = c;
      }
      if (slot.shadow || slot.block) ins[k] = slot;
    }
    if (Object.keys(ins).length) o.inputs = ins;
    if (b.next) {
      const n = conv(b.next);
      if (n) o.next = { block: n };
    }
    return o;
  };
  const tops: BJ[] = [];
  for (const [id, b] of Object.entries(blocks)) {
    if (Array.isArray(b)) {
      // 맨 위에 혼자 놓인 변수 [12, 이름, id, x, y]
      if (b[0] === 12) tops.push({ type: 'data_variable', id: `v_${String(b[2])}_${tops.length}`, x: Number(b[3]) || 0, y: Number(b[4]) || 0, fields: { VARIABLE: { id: String(b[2]) } } });
      continue;
    }
    const sb = b as SBlock;
    if (sb.topLevel && !sb.shadow) {
      const c = conv(id, true);
      if (c) tops.push(c);
    }
  }
  return { blocks: { languageVersion: 0, blocks: tops }, variables: vars };
}

/** Blockly 저장 꼴 → sb3 blocks (스파이크 앱이 읽는 모양) */
export function blocklyToSb(ws: { blocks?: { blocks?: BJ[] }; variables?: { id: string; name: string }[] }, broadcastId: (name: string) => string): SBlocks {
  const out: SBlocks = {};
  const vname = new Map((ws.variables ?? []).map((v) => [v.id, v.name]));
  let seq = 0;
  const nid = (pre: string) => `${pre}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 8)}`;

  const shadowRef = (sh: BJ, parent: string, owner: string, input: string): string | Prim => {
    if (owner === 'event_broadcast' && input === 'BROADCAST_INPUT') {
      const name = String(sh.fields?.TEXT ?? 'message1');
      return [11, name, broadcastId(name)];
    }
    const p = TYPE_PRIM[sh.type];
    if (p) return [p, String(sh.fields?.[PRIM_TYPE[p][1]] ?? '')];
    return emit(sh, parent, false, true);
  };
  const valueRef = (bj: BJ, parent: string): string | Prim => {
    if (bj.type === 'data_variable') {
      const vid = String((bj.fields?.VARIABLE as { id?: string } | undefined)?.id ?? '');
      return [12, vname.get(vid) ?? vid, vid];
    }
    return emit(bj, parent, false, false);
  };

  function emit(bj: BJ, parent: string | null, top: boolean, shadow: boolean): string {
    const id = bj.id && !out[bj.id] ? bj.id : nid('b');
    const o: SBlock = { opcode: bj.type, next: null, parent, inputs: {}, fields: {}, shadow, topLevel: top };
    if (top) { o.x = Math.round(bj.x ?? 0); o.y = Math.round(bj.y ?? 0); }
    out[id] = o;
    for (const [k, v] of Object.entries(bj.fields ?? {})) {
      if (k === 'VARIABLE') {
        const vid = String((v as { id?: string }).id ?? '');
        o.fields[k] = [vname.get(vid) ?? vid, vid];
      } else if (k === 'BROADCAST_OPTION') {
        o.fields[k] = [String(v), broadcastId(String(v))];
      } else o.fields[k] = [String(v), null];
    }
    if (bj.type === 'procedures_definition' || bj.type === 'procedures_call') {
      const m = (bj.extraState ?? {}) as ProcMut;
      const mut: Record<string, unknown> = { tagName: 'mutation', children: [], proccode: m.proccode ?? '', argumentids: JSON.stringify(m.argumentids ?? []), warp: String(!!m.warp) };
      if (bj.type === 'procedures_definition') {
        const pid = nid('p');
        const pin: Record<string, In> = {};
        const parts = (m.proccode ?? '').match(/%[snb]/g) ?? [];
        (m.argumentids ?? []).forEach((aid, i) => {
          const rid = nid('a');
          out[rid] = { opcode: parts[i] === '%b' ? 'argument_reporter_boolean' : 'argument_reporter_string_number', next: null, parent: pid, inputs: {}, fields: { VALUE: [m.argumentnames?.[i] ?? '', null] }, shadow: true, topLevel: false };
          pin[aid] = [1, rid];
        });
        out[pid] = { opcode: 'procedures_prototype', next: null, parent: id, inputs: pin, fields: {}, shadow: true, topLevel: false,
          mutation: { ...mut, argumentnames: JSON.stringify(m.argumentnames ?? []), argumentdefaults: JSON.stringify(m.argumentdefaults ?? []) } };
        o.inputs.custom_block = [1, pid];
      } else o.mutation = mut;
    }
    for (const [k, slot] of Object.entries(bj.inputs ?? {})) {
      if (STMT.has(k)) {
        if (slot.block) o.inputs[k] = [2, emit(slot.block, id, false, false)];
        continue;
      }
      const s = slot.shadow ? shadowRef(slot.shadow, id, bj.type, k) : null;
      const b = slot.block ? valueRef(slot.block, id) : null;
      if (b !== null && s !== null) o.inputs[k] = [3, b, s];
      else if (b !== null) o.inputs[k] = [2, b];
      else if (s !== null) o.inputs[k] = [1, s];
    }
    if (bj.next?.block) o.next = emit(bj.next.block, id, false, false);
    return id;
  }

  for (const t of ws.blocks?.blocks ?? []) {
    if (t.type === 'data_variable') {
      const vid = String((t.fields?.VARIABLE as { id?: string } | undefined)?.id ?? '');
      out[nid('v')] = [12, vname.get(vid) ?? vid, vid, Math.round(t.x ?? 0), Math.round(t.y ?? 0)];
      continue;
    }
    // 맨 위에 놓인 그림자 아닌 값 블록도 그대로
    emit(t, null, true, false);
  }
  return out;
}

/** 쓰인 확장 이름 (manifest · project.json) */
export function usedExtensions(blocks: SBlocks): string[] {
  const s = new Set<string>();
  for (const b of Object.values(blocks)) {
    if (Array.isArray(b)) continue;
    const m = /^(flipper[a-z]+)_/.exec((b as SBlock).opcode);
    if (m) s.add(m[1]);
  }
  return [...s];
}

export function knownOpcode(op: string): boolean {
  return BY_OP.has(op) || /^(procedures_|argument_reporter_|math_|text$)/.test(op) || /-selector|custom-|matrix-5x5/.test(op);
}

export function steerNum(v: unknown): string {
  const m = /-?\d+(\.\d+)?/.exec(String(v ?? ''));
  return m ? m[0] : '0';
}
