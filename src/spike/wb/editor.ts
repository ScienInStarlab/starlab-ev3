// 워드 블록 편집기 — Blockly 작업판 하나 (허브 칸마다 하나씩)
import * as Blockly from 'blockly/core';
import { L } from '../../i18n';
import { sb3Project, type Sb3Project } from '../llsp3';
import { registerSpikeBlocks, spikeTheme, spikeToolbox, type ProcMut } from './blocks';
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

  function procs(w: Blockly.Workspace): ProcMut[] {
    return w.getBlocksByType('procedures_definition', false).map((b) => (b as unknown as { mut: ProcMut }).mut).filter(Boolean);
  }
  function procFlyout(w: Blockly.WorkspaceSvg): Blockly.utils.toolbox.FlyoutItemInfoArray {
    const out: Blockly.utils.toolbox.FlyoutItemInfoArray = [{ kind: 'button', text: L('블록 만들기', 'Make a Block'), callbackkey: 'WB_NEWPROC' }];
    for (const m of procs(w)) {
      out.push({ kind: 'block', type: 'procedures_call', extraState: m } as never);
      const parts = m.proccode.match(/%[snb]/g) ?? [];
      m.argumentnames.forEach((n, i) => out.push({ kind: 'block', type: parts[i] === '%b' ? 'argument_reporter_boolean' : 'argument_reporter_string_number', fields: { VALUE: n } } as never));
    }
    return out;
  }
  function newProc() {
    if (!ws) return;
    const name = prompt(L('새 블록 이름 (인자는 %s 숫자·글, %b 참거짓 — 예: jump %s times)', 'New block name (%s number/text, %b boolean — e.g. jump %s times)'), 'my block');
    if (!name?.trim()) return;
    const code = name.trim();
    const parts = code.match(/%[snb]/g) ?? [];
    const m: ProcMut = { proccode: code, argumentids: parts.map((_, i) => `arg${Date.now().toString(36)}${i}`), argumentnames: parts.map((p, i) => (p === '%b' ? `bool${i + 1}` : `input${i + 1}`)), argumentdefaults: parts.map((p) => (p === '%b' ? 'false' : '')), warp: false };
    const b = ws.newBlock('procedures_definition');
    (b as unknown as { loadExtraState(m: ProcMut): void }).loadExtraState(m);
    b.initSvg();
    b.render();
    const c = ws.getMetricsManager().getViewMetrics(true);
    b.moveBy(c.left + 40, c.top + 40);
    ws.getToolbox()?.refreshSelection();
  }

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
