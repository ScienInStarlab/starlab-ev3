// 가상 브릭 — 뒤로 버튼을 누르면 멈추고, 화면에도 멈췄다고 나오는지
import { expect, it, vi } from 'vitest';
import { compilePython } from '../python/compile';
import { VirtualBrick } from './virtual-brick';

it('뒤로 버튼 → 멈춤 + 화면 안내', () => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
  const r = compilePython('from pybricks.tools import wait\nwhile True:\n    wait(10)\n');
  const ends: string[] = [];
  const v = new VirtualBrick({ rbf: r.rbf!, files: new Map(), onEnd: (w) => ends.push(w) });
  const ended = v.el.querySelector<HTMLElement>('.vb-ended')!;
  v.start();
  expect(ended.hidden).toBe(true);
  v.el.querySelector('.vb-btn.back')!.dispatchEvent(new Event('pointerdown'));
  expect(ends).toEqual(['stop']);
  expect(v.isRunning).toBe(false);
  expect(ended.hidden).toBe(false);
  vi.restoreAllMocks();
});
