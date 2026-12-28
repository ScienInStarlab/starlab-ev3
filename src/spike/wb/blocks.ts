// 워드 블록을 Blockly 에 올림 — 블록 종류(type) 이름 = 스파이크 앱 opcode 그대로
import * as Blockly from 'blockly/core';
import 'blockly/blocks';
import * as En from 'blockly/msg/en';
import * as Ko from 'blockly/msg/ko';
import { L, lang } from '../../i18n';
import { BLOCKS, CATS, CAT_COLOR, COLORS, MENUS, menuField as fieldName, type Arg, type BlockDef, type Cat, type MenuDef } from './catalog';
import { dotUri, iconUri, matrixUri } from './icons';

let done = false;

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c * k)));
  return `#${((f(n >> 16) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).padStart(6, '0')}`;
}

export function spikeTheme(): Blockly.Theme {
  const blockStyles: Record<string, Partial<Blockly.Theme.BlockStyle>> = {};
  const categoryStyles: Record<string, Blockly.Theme.CategoryStyle> = {};
  for (const c of CATS) {
    const st = { colourPrimary: c.color, colourSecondary: shade(c.color, 1.18), colourTertiary: shade(c.color, 0.8) };
    blockStyles[c.id] = st;
    blockStyles[`${c.id}_hat`] = { ...st, hat: 'cap' };
    categoryStyles[c.id] = { colour: c.color };
  }
  return Blockly.Theme.defineTheme('spike-words', {
    name: 'spike-words',
    base: Blockly.Themes.Classic,
    blockStyles: blockStyles as never,
    categoryStyles,
    componentStyles: { workspaceBackgroundColour: '#f6f7fb', toolboxBackgroundColour: '#ffffff', flyoutBackgroundColour: '#eef1f7', flyoutOpacity: 1, scrollbarColour: '#c9cfdb' },
    fontStyle: { family: 'system-ui, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', weight: '600', size: 12 },
    startHats: true,
  });
}

// ---- 5 × 5 화면 고르기 칸 ----
class FieldMatrix extends Blockly.Field<string> {
  override EDITABLE = true;
  override SERIALIZABLE = true;
  private img?: SVGImageElement;
  constructor(v?: string) {
    super(v ?? '0'.repeat(25));
    this.size_ = new Blockly.utils.Size(30, 30);
  }
  static override fromJson(o: Blockly.FieldConfig & { value?: string }) {
    return new FieldMatrix(o.value);
  }
  protected override doClassValidation_(v?: unknown): string | null {
    return typeof v === 'string' && /^[0-9]{25}$/.test(v) ? v : null;
  }
  override initView(): void {
    this.img = Blockly.utils.dom.createSvgElement('image', { height: 28, width: 28, x: 1, y: 1 }, this.fieldGroup_) as SVGImageElement;
    this.paint();
  }
  private paint() {
    this.img?.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', matrixUri(this.getValue() ?? ''));
  }
  protected override render_(): void {
    this.paint();
    this.size_ = new Blockly.utils.Size(30, 30);
  }
  protected override showEditor_(): void {
    const box = document.createElement('div');
    box.className = 'wb-matrix-edit';
    let v = (this.getValue() ?? '0'.repeat(25)).split('');
    const cells: HTMLButtonElement[] = [];
    const draw = () => cells.forEach((c, i) => { c.style.opacity = String(Number(v[i]) ? 0.35 + (Number(v[i]) / 9) * 0.65 : 0.15); });
    for (let i = 0; i < 25; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.addEventListener('click', () => {
        // 누를 때마다 꺼짐 → 9(밝음) → 5(중간) → 꺼짐
        v[i] = v[i] === '0' ? '9' : v[i] === '9' ? '5' : '0';
        this.setValue(v.join(''));
        draw();
      });
      cells.push(b);
      box.append(b);
    }
    const row = document.createElement('div');
    row.className = 'wb-matrix-row';
    const all = (c: string, t: string) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = t;
      b.addEventListener('click', () => { v = Array(25).fill(c); this.setValue(v.join('')); draw(); });
      row.append(b);
    };
    all('9', L('모두 켜기', 'All on'));
    all('0', L('모두 끄기', 'All off'));
    draw();
    const wrap = document.createElement('div');
    wrap.append(box, row);
    Blockly.DropDownDiv.getContentDiv().append(wrap);
    Blockly.DropDownDiv.setColour('#3b2a6b', '#2a1d4d');
    Blockly.DropDownDiv.showPositionedByField(this as unknown as Blockly.Field, () => {});
  }
}

const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTE_KO = ['도', '도#', '레', '레#', '미', '파', '파#', '솔', '솔#', '라', '라#', '시'];

function menuFieldOf(m: MenuDef): Blockly.Field {
  const img = (n: string, alt: string): Blockly.MenuOption => [{ src: iconUri(n, '#334155', 20), width: 20, height: 20, alt }, n === 'cw' ? 'clockwise' : n === 'ccw' ? 'counterclockwise' : n === 'fwd' ? 'forward' : 'back'];
  switch (m.kind) {
    case 'ports':
      return new Blockly.FieldTextInput(m.def, (s: string) => {
        const u = Array.from(new Set(String(s).toUpperCase().replace(/[^A-F]/g, '').split(''))).sort().join('');
        return u || null;
      });
    case 'port':
      return new Blockly.FieldDropdown('ABCDEF'.split('').map((p) => [p, p] as [string, string]));
    case 'rotdir':
    case 'lightdir':
      return new Blockly.FieldDropdown([img('cw', L('시계 방향', 'clockwise')), img('ccw', L('반시계 방향', 'counterclockwise'))]);
    case 'movedir':
      return new Blockly.FieldDropdown([img('fwd', L('앞으로', 'forward')), img('back', L('뒤로', 'back'))]);
    case 'steer':
      return new Blockly.FieldNumber(m.def, -100, 100, 1);
    case 'number':
      return new Blockly.FieldNumber(m.def, 0, 1000, 0.1);
    case 'pair':
      return new Blockly.FieldTextInput(m.def, (s: string) => {
        const u = String(s).toUpperCase().replace(/[^A-F]/g, '');
        return u.length === 2 && u[0] !== u[1] ? u : null;
      });
    case 'leds':
      return new Blockly.FieldTextInput(m.def, (s: string) => {
        const n = String(s).trim().split(/[\s,]+/).map((x) => Math.max(0, Math.min(100, Math.round(Number(x) || 0))));
        while (n.length < 4) n.push(0);
        return n.slice(0, 4).join(' ');
      });
    case 'pixel':
      return new Blockly.FieldDropdown(['1', '2', '3', '4', '5'].map((v) => [v, v] as [string, string]));
    case 'tilt':
      return new Blockly.FieldDropdown([
        [L('앞으로', 'forward'), '1'], [L('뒤로', 'backward'), '2'], [L('왼쪽', 'left'), '3'], [L('오른쪽', 'right'), '4'], [L('아무 쪽', 'any'), '5'],
      ]);
    case 'orient':
      return new Blockly.FieldDropdown([[L('바로', 'upright'), '1'], [L('왼쪽', 'left'), '2'], [L('오른쪽', 'right'), '3'], [L('거꾸로', 'upside down'), '4']]);
    case 'evcolor':
    case 'color':
    case 'lightcolor':
      return new Blockly.FieldDropdown(COLORS.filter((c) => m.kind !== 'lightcolor' || c.v !== '-1').map((c) => [{ src: dotUri(c.hex), width: 18, height: 18, alt: L(c.ko, c.en) }, c.v] as Blockly.MenuOption));
    case 'piano': {
      const o: [string, string][] = [];
      for (let n = 48; n <= 84; n++) o.push([`${lang === 'ko' ? NOTE_KO[n % 12] : NOTE[n % 12]}${Math.floor(n / 12) - 1} (${n})`, String(n)]);
      return new Blockly.FieldDropdown(o);
    }
    case 'matrix':
      return new FieldMatrix(m.def);
    case 'angle':
      return new Blockly.FieldNumber(m.def, -360, 360, 1);
  }
}

function blockJson(b: BlockDef): object {
  const text = L(b.ko, b.en);
  const args: object[] = [];
  let msg = text;
  // %n → 실제 args 번호 (아이콘이 있으면 1 칸 밀림)
  const off = b.icon ? 1 : 0;
  if (b.icon) {
    args.push({ type: 'field_image', src: iconUri(b.icon), width: 24, height: 24, alt: '' });
    msg = `%1 ${msg.replace(/%(\d+)/g, (_, n: string) => `%${Number(n) + off}`)}`;
  }
  for (const a of b.args) args.push(argJson(a));
  const j: Record<string, unknown> = { type: b.op, message0: msg, args0: args, style: b.shape === 'hat' ? `${b.cat}_hat` : b.cat, inputsInline: true };
  if (b.shape === 'c' || b.shape === 'c2') {
    j.message1 = '%1';
    j.args1 = [{ type: 'input_statement', name: 'SUBSTACK' }];
    if (b.shape === 'c2') {
      j.message2 = L('아니면', 'else');
      j.message3 = '%1';
      j.args3 = [{ type: 'input_statement', name: 'SUBSTACK2' }];
    }
  }
  if (b.shape === 'stack' || b.shape === 'c' || b.shape === 'c2') {
    j.previousStatement = null;
    if (b.op !== 'control_forever') j.nextStatement = null;
  } else if (b.shape === 'hat') j.nextStatement = null;
  else if (b.shape === 'cap') j.previousStatement = null;
  else if (b.shape === 'reporter') j.output = null;
  else if (b.shape === 'bool') j.output = 'Boolean';
  return j;
}

function argJson(a: Arg): object {
  switch (a.k) {
    case 'menu':
    case 'num':
    case 'text':
      return { type: 'input_value', name: a.name };
    case 'bool':
      return { type: 'input_value', name: a.name, check: 'Boolean' };
    case 'field':
      return a.opts.length ? { type: 'field_dropdown', name: a.name, options: a.opts } : { type: 'field_input', name: a.name, text: 'message1' };
    case 'var':
      return { type: 'field_variable', name: a.name, variable: null };
  }
}

/** 한 번만 — 블록 · 칸 등록 */
export function registerSpikeBlocks(): void {
  if (done) return;
  done = true;
  Blockly.setLocale((lang === 'ko' ? Ko : En) as unknown as Record<string, string>);
  Blockly.fieldRegistry.register('field_matrix', FieldMatrix as never);
  for (const m of MENUS) {
    Blockly.Blocks[m.op] = {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField(menuFieldOf(m), fieldName(m));
        this.setOutput(true, null);
        this.setStyle(m.cat);
      },
    };
  }
  for (const b of BLOCKS) Blockly.common.defineBlocksWithJsonArray([blockJson(b)]);
  // 숫자 그림자 종류 (sb3 4~8)
  for (const t of ['math_positive_number', 'math_whole_number', 'math_integer', 'math_angle']) {
    Blockly.Blocks[t] = {
      init(this: Blockly.Block) {
        this.appendDummyInput().appendField(new Blockly.FieldNumber(0), 'NUM');
        this.setOutput(true, 'Number');
        this.setStyle('math_blocks');
      },
    };
  }
  registerProcedures();
}

// ---- 내 블록 (procedures) — 스파이크 앱처럼 정의 · 부르기 · 인자 ----
export interface ProcMut {
  proccode: string;
  argumentids: string[];
  argumentnames: string[];
  argumentdefaults: string[];
  warp: boolean;
}

/** proccode('jump %s times %b') → 조각 */
export function procParts(code: string): (string | { t: 's' | 'n' | 'b'; i: number })[] {
  const out: (string | { t: 's' | 'n' | 'b'; i: number })[] = [];
  let i = 0;
  for (const part of code.split(/(%[snb])/)) {
    if (/^%[snb]$/.test(part)) out.push({ t: part[1] as 's' | 'n' | 'b', i: i++ });
    else if (part.trim()) out.push(part.trim());
  }
  return out;
}

/** 정의 블록의 ✎ · 오른쪽 단추 '바꾸기' 를 누르면 (편집기가 정함) */
export const procHooks: { edit: ((b: Blockly.Block) => void) | null } = { edit: null };
const PENCIL = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#fff" fill-opacity=".25"/><path d="M7 17l1-4 7-7 3 3-7 7-4 1z" fill="#fff"/></svg>');

function registerProcedures() {
  const mutMixin = {
    mut: null as ProcMut | null,
    saveExtraState(this: { mut: ProcMut | null }) {
      return this.mut;
    },
  };
  Blockly.Blocks.procedures_definition = {
    ...mutMixin,
    init(this: Blockly.Block & { mut: ProcMut | null }) {
      this.setStyle('myblocks_hat');
      this.setNextStatement(true);
      this.appendDummyInput('HEAD').appendField(L('정의', 'define'));
    },
    loadExtraState(this: Blockly.Block & { mut: ProcMut | null }, m: ProcMut) {
      this.mut = m;
      this.removeInput('HEAD', true);
      const head = this.appendDummyInput('HEAD').appendField(L('정의', 'define'));
      for (const p of procParts(m.proccode)) {
        if (typeof p === 'string') head.appendField(p);
        else head.appendField(new Blockly.FieldLabel(`(${m.argumentnames[p.i] ?? '?'})`, 'wb-arg'));
      }
      head.appendField(new Blockly.FieldImage(PENCIL, 22, 22, L('바꾸기', 'Edit'), () => procHooks.edit?.(this)));
    },
    customContextMenu(this: Blockly.Block, items: unknown[]) {
      if (this.isInFlyout) return;
      items.unshift({ text: L('✎ 이 블록 바꾸기 (이름 · 입력)', '✎ Edit this block (name · inputs)'), enabled: true, callback: () => procHooks.edit?.(this) });
    },
  };
  Blockly.Blocks.procedures_call = {
    ...mutMixin,
    init(this: Blockly.Block) {
      this.setStyle('myblocks');
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setInputsInline(true);
    },
    loadExtraState(this: Blockly.Block & { mut: ProcMut | null }, m: ProcMut) {
      // 다시 불러도 (바꾸기 · 되돌리기) 이어 둔 블록은 그대로
      const kept = new Map<string, Blockly.Block>();
      const shadows = new Map<string, Blockly.serialization.blocks.State>();
      for (const inp of [...this.inputList]) {
        const c = inp.connection;
        if (c && m.argumentids.includes(inp.name)) {
          const st = c.getShadowState(true);
          if (st) shadows.set(inp.name, st);
        }
        const t = c?.targetBlock();
        if (t && !t.isShadow() && m.argumentids.includes(inp.name)) kept.set(inp.name, t);
        if (c) {
          c.setShadowState(null);
          if (t && !t.isShadow()) t.unplug();
        }
        this.removeInput(inp.name, true);
      }
      this.mut = m;
      let n = 0;
      for (const p of procParts(m.proccode)) {
        if (typeof p === 'string') this.appendDummyInput(`L${n++}`).appendField(p);
        else {
          const id = m.argumentids[p.i];
          const inp = this.appendValueInput(id);
          if (p.t === 'b') inp.setCheck('Boolean');
          const sh = shadows.get(id);
          if (sh && inp.connection && p.t !== 'b') inp.connection.setShadowState(sh);
          const t = kept.get(id);
          if (t?.outputConnection && inp.connection) {
            try { inp.connection.connect(t.outputConnection); } catch { /* 종류가 바뀌면 놓아 둠 */ }
          }
        }
      }
    },
  };
  Blockly.Blocks.argument_reporter_string_number = {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField(new Blockly.FieldLabelSerializable(''), 'VALUE');
      this.setOutput(true, null);
      this.setStyle('myblocks');
    },
  };
  Blockly.Blocks.argument_reporter_boolean = {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField(new Blockly.FieldLabelSerializable(''), 'VALUE');
      this.setOutput(true, 'Boolean');
      this.setStyle('myblocks');
    },
  };
}

// ---- 도구 상자 ----
function inputDefaults(b: BlockDef): Record<string, unknown> {
  const inputs: Record<string, unknown> = {};
  for (const a of b.args) {
    if (a.k === 'menu') {
      const m = MENUS.find((x) => x.op === a.menu)!;
      inputs[a.name] = { shadow: { type: m.op, fields: { [fieldName(m)]: m.def } } };
    } else if (a.k === 'num') inputs[a.name] = { shadow: { type: 'math_number', fields: { NUM: a.def } } };
    else if (a.k === 'text') inputs[a.name] = { shadow: { type: 'text', fields: { TEXT: a.def } } };
  }
  return inputs;
}

export function spikeToolbox(): Blockly.utils.toolbox.ToolboxDefinition {
  const cat = (c: (typeof CATS)[number]) => {
    if (c.id === 'variables') return { kind: 'category', name: L(c.ko, c.en), categorystyle: c.id, custom: 'WB_VARIABLES' };
    if (c.id === 'myblocks') return { kind: 'category', name: L(c.ko, c.en), categorystyle: c.id, custom: 'WB_MYBLOCKS' };
    return {
      kind: 'category',
      name: L(c.ko, c.en),
      categorystyle: c.id,
      contents: BLOCKS.filter((b) => b.cat === c.id && !b.hidden && b.op !== 'data_variable').map((b) => ({ kind: 'block', type: b.op, inputs: inputDefaults(b) })),
    };
  };
  return { kind: 'categoryToolbox', contents: CATS.map(cat) } as Blockly.utils.toolbox.ToolboxDefinition;
}

export { inputDefaults, CAT_COLOR };
export type { Cat };
