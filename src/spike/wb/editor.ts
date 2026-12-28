// 워드 블록 편집기 — Blockly 작업판 하나 (허브 칸마다 하나씩)
import * as Blockly from 'blockly/core';
import { procDialog } from './procdlg';
import { L } from '../../i18n';
import { sb3Project, type Sb3Project } from '../llsp3';
import { procHooks, registerSpikeBlocks, spikeTheme, spikeToolbox, type ProcMut } from './blocks';
import { blocklyToSb, sbToBlockly, usedExtensions, type SBlocks } from './sb3';
import { blocksToPython } from './python';
import './wb.css';

export interface WordEditor {
  el: HTMLElement;
  python(): { code: string; unknown: string[] };
  project(): Sb3Project;
  load(p: Sb3Project): void;
  resize(): void;
  dispose(): void;
}

const START: Sb3Project['targets'][number]['blocks'] = {
  s1: { opcode: 'flipperevents_whenProgramStarts', next: 's2', parent: null, inputs: {}, fields: {}, shadow: false, topLevel: true, x: 40, y: 40 },
  s2: { opcode: 'flipperlight_lightDisplayText', next: 's4', parent: 's1', inputs: { TEXT: [1, [10, 'Hi']] }, fields: {}, shadow: false, topLevel: false },
  s4: { opcode: 'flippersound_beepForTime', next: null, parent: 's2', inputs: { NOTE: [1, 's5'], DURATION: [1, [4, '0.2']] }, fields: {}, shadow: false, topLevel: false },
  s5: { opcode: 'flippersound_custom-piano', next: null, parent: 's4', inputs: {}, fields: { 'field_flippersound_custom-piano': ['60', null] }, shadow: true, topLevel: false },
};
export const sampleProject = () => sb3Project(START, {}, {}, ['flipperevents', 'flipperlight', 'flippersound']);

export function wordEditor(onChange: () => void): WordEditor {
  registerSpikeBlocks();
  const el = document.createElement('div');
  el.className = 'wb-host';
  let broadcasts: Record<string, string> = {};
  let ws: Blockly.WorkspaceSvg | null = null;
  let pending: Sb3Project | null = null;

  // 작업판은 화면에 붙은 뒤 만들어야 크기가 맞음
  const make = () => {
    if (ws || !el.isConnected) return;
    ws = Blockly.inject(el, {
      toolbox: spikeToolbox(),
      theme: spikeTheme(),
      renderer: 'zelos',
      trashcan: true,
      sounds: false,
      zoom: { controls: true, wheel: true, startScale: 0.75, maxScale: 2, minScale: 0.3 },
      move: { scrollbars: true, drag: true, wheel: false },
      grid: { spacing: 24, length: 2, colour: '#e3e7ef', snap: false },
    });
    ws.registerToolboxCategoryCallback('WB_VARIABLES', varFlyout);
    ws.registerToolboxCategoryCallback('WB_MYBLOCKS', procFlyout);
    ws.registerButtonCallback('WB_NEWVAR', () => Blockly.Variables.createVariableButtonHandler(ws!, undefined, ''));
    ws.registerButtonCallback('WB_NEWPROC', newProc);
    ws.addChangeListener((e) => { if (!e.isUiEvent) onChange(); });
    // 칸 크기가 바뀌면 (허브 추가 · 닫기, 창 크기) 작업판도 맞춤
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (ws) Blockly.svgResize(ws); }).observe(el);
    load(pending ?? sampleProject());
    pending = null;
  };
  const mo = new MutationObserver(() => { make(); if (ws) mo.disconnect(); });
  mo.observe(document.body, { childList: true, subtree: true });
  queueMicrotask(make);

  function varFlyout(w: Blockly.WorkspaceSvg): Blockly.utils.toolbox.FlyoutItemInfoArray {
    const out: Blockly.utils.toolbox.FlyoutItemInfoArray = [{ kind: 'button', text: L('변수 만들기', 'Make a Variable'), callbackkey: 'WB_NEWVAR' }];
    const vars = w.getVariableMap().getAllVariables();
    if (!vars.length) return out;
    const first = { id: vars[0].getId() };
    for (const v of vars) out.push({ kind: 'block', type: 'data_variable', fields: { VARIABLE: { id: v.getId() } } } as never);
    out.push({ kind: 'block', type: 'data_setvariableto', fields: { VARIABLE: first }, inputs: { VALUE: { shadow: { type: 'text', fields: { TEXT: '0' } } } } } as never);
    out.push({ kind: 'block', type: 'data_changevariableby', fields: { VARIABLE: first }, inputs: { VALUE: { shadow: { type: 'math_number', fields: { NUM: '1' } } } } } as never);
    return out;
  }

  /** 숫자 · 글자 입력 칸에는 바로 칠 수 있게 흰 칸 */
  function callShadows(m: ProcMut): Record<string, unknown> {
    const parts = m.proccode.match(/%[snb]/g) ?? [];
    const out: Record<string, unknown> = {};
    m.argumentids.forEach((id, i) => { if (parts[i] !== '%b') out[id] = { shadow: { type: 'text', fields: { TEXT: '' } } }; });
    return out;
  }
  function procs(w: Blockly.Workspace): ProcMut[] {
    return w.getBlocksByType('procedures_definition', false).map((b) => (b as unknown as { mut: ProcMut }).mut).filter(Boolean);
  }
  function procFlyout(w: Blockly.WorkspaceSvg): Blockly.utils.toolbox.FlyoutItemInfoArray {
    const out: Blockly.utils.toolbox.FlyoutItemInfoArray = [{ kind: 'button', text: L('블록 만들기', 'Make a Block'), callbackkey: 'WB_NEWPROC' }];
    for (const m of procs(w)) {
      out.push({ kind: 'block', type: 'procedures_call', extraState: m, inputs: callShadows(m) } as never);
      const parts = m.proccode.match(/%[snb]/g) ?? [];
      m.argumentnames.forEach((n, i) => out.push({ kind: 'block', type: parts[i] === '%b' ? 'argument_reporter_boolean' : 'argument_reporter_string_number', fields: { VALUE: n } } as never));
    }
    return out;
  }
  function newProc() {
    if (!ws) return;
    procDialog(null, procs(ws).map((m) => m.proccode), (m) => {
      if (!ws) return;
      const b = ws.newBlock('procedures_definition');
      (b as unknown as { loadExtraState(m: ProcMut): void }).loadExtraState(m);
      b.initSvg();
      b.render();
      const c = ws.getMetricsManager().getViewMetrics(true);
      // 열린 블록 서랍에 가리지 않게 — 보이는 칸 왼쪽 위에서 조금 안쪽, 다른 블록과 안 겹치게 아래로
      let y = c.top + 30;
      const x = c.left + Math.max(240, c.width * 0.3);
      for (const t of ws.getTopBlocks(false)) {
        if (t === b) continue;
        const r = t.getBoundingRectangle();
        if (r.right > x && r.left < x + 260 && r.bottom > y - 10 && r.top < y + 70) y = r.bottom + 24;
      }
      b.moveBy(x, y);
      b.select();
      ws.getToolbox()?.refreshSelection();
    });
  }
  /** 정의 블록 바꾸기 — 같은 블록을 부르는 곳 · 입력 이름 블록도 함께 */
  procHooks.edit = (def) => {
    const w = def.workspace as Blockly.WorkspaceSvg;
    if (w !== ws) return;
    const old = (def as unknown as { mut: ProcMut }).mut;
    if (!old) return;
    procDialog(old, procs(w).map((m) => m.proccode), (m) => {
      const rename = new Map<string, string>();
      old.argumentids.forEach((id, i) => {
        const j = m.argumentids.indexOf(id);
        if (j >= 0 && old.argumentnames[i] !== m.argumentnames[j]) rename.set(old.argumentnames[i], m.argumentnames[j]);
      });
      Blockly.Events.setGroup(true);
      try {
        const change = (b: Blockly.Block) => {
          const before = JSON.stringify((b as unknown as { mut: ProcMut }).mut);
          (b as unknown as { loadExtraState(m: ProcMut): void }).loadExtraState(m);
          if (b.type === 'procedures_call') {
            for (const [id, st] of Object.entries(callShadows(m))) {
              const inp = b.getInput(id);
              if (inp?.connection && !inp.connection.targetBlock()) inp.connection.setShadowState((st as { shadow: Blockly.serialization.blocks.State }).shadow);
            }
            (b as Blockly.BlockSvg).initSvg?.();
          }
          (b as Blockly.BlockSvg).render?.();
          Blockly.Events.fire(new (Blockly.Events.get(Blockly.Events.BLOCK_CHANGE))(b, 'mutation', null, before, JSON.stringify(m)));
        };
        change(def);
        for (const c of w.getBlocksByType('procedures_call', false)) if ((c as unknown as { mut: ProcMut }).mut?.proccode === old.proccode) change(c);
        // 정의 아래 입력 이름 블록
        for (const b of def.getDescendants(false)) {
          if (!/^argument_reporter_/.test(b.type)) continue;
          const v = String(b.getFieldValue('VALUE'));
          if (rename.has(v)) b.setFieldValue(rename.get(v)!, 'VALUE');
        }
      } finally {
        Blockly.Events.setGroup(false);
      }
      w.getToolbox()?.refreshSelection();
    });
  };

  function load(p: Sb3Project) {
    if (!ws) {
      pending = p;
      return;
    }
    const t = p.targets.find((x) => !x.isStage) ?? p.targets[0];
    const stage = p.targets.find((x) => x.isStage);
    broadcasts = { ...(stage?.broadcasts ?? {}), ...(t.broadcasts ?? {}) };
    const vars: { id: string; name: string }[] = [];
    for (const x of [stage, t]) for (const [id, v] of Object.entries(x?.variables ?? {})) vars.push({ id, name: String(v[0]) });
    const bj = sbToBlockly(t.blocks as SBlocks, vars);
    ws.clear();
    Blockly.Events.disable();
    try {
      Blockly.serialization.workspaces.load({ blocks: bj.blocks, variables: vars }, ws);
    } finally {
      Blockly.Events.enable();
    }
    ws.scrollCenter();
  }

  function current(): { blocks: SBlocks; vars: Record<string, [string, unknown]>; names: Record<string, string> } {
    if (!ws) {
      const p = pending ?? sampleProject();
      const t = p.targets.find((x) => !x.isStage)!;
      const names = Object.fromEntries(Object.entries(t.variables).map(([id, v]) => [id, String(v[0])]));
      return { blocks: t.blocks as SBlocks, vars: t.variables, names };
    }
    const save = Blockly.serialization.workspaces.save(ws) as never;
    const bid = (name: string) => {
      for (const [id, n] of Object.entries(broadcasts)) if (n === name) return id;
      const id = `bc${Object.keys(broadcasts).length}${Math.random().toString(36).slice(2, 8)}`;
      broadcasts[id] = name;
      return id;
    };
    const blocks = blocklyToSb(save, bid);
    const vars: Record<string, [string, unknown]> = {};
    const names: Record<string, string> = {};
    for (const v of ws.getVariableMap().getAllVariables()) {
      vars[v.getId()] = [v.getName(), 0];
      names[v.getId()] = v.getName();
    }
    return { blocks, vars, names };
  }

  return {
    el,
    python() {
      const c = current();
      return blocksToPython(c.blocks, c.names);
    },
    project() {
      const c = current();
      const used = new Set(usedExtensions(c.blocks));
      const ext = ['flipperevents', 'flippermotor', 'flippermove', 'flipperlight', 'flippersound', 'flippersensors', 'flippercontrol', 'flippermoremotor', 'flippermoremove', 'flipperoperator'].filter((e) => used.has(e));
      // 신호 이름은 무대에 (스크래치와 같게)
      return sb3Project(c.blocks, c.vars, { ...broadcasts }, ext);
    },
    load,
    resize() {
      if (ws) Blockly.svgResize(ws);
      else make();
    },
    dispose() {
      ws?.dispose();
      ws = null;
    },
  };
}
