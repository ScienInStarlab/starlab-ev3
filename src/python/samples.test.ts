// 샘플 — 두 말 모두 컴파일되고, 메뉴를 차례로 눌러 끝까지 돌아가는지
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Vm } from '../compiler/vm';
import { compilePython } from './compile';

const read = (l: string) => readFileSync(`src/python/samples/robot_show.${l}.py`, 'utf8');
const bare = (s: string) => s.replace(/"""[^"]*"""/g, '').replace(/\s*#.*$/gm, '');

describe('샘플: 로봇 쇼', () => {
  it('한국어 · 영어 글은 주석만 다름', () => {
    expect(bare(read('en'))).toBe(bare(read('ko')));
    expect(/[가-힣]/.test(read('en'))).toBe(false);
  });
  it('메뉴를 차례로 해 보고 끝남', () => {
    const r = compilePython(read('ko'));
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    const v = new Vm(r.rbf!);
    // 다섯 놀이를 차례로: 가운데(시작) → 가운데(메뉴로) → 아래, 마지막은 Exit. Guard 는 터치 센서로 나와 바로 메뉴
    const presses = [0, 1, 2, 3, 4].flatMap((k) => (k === 1 ? [2, 3] : [2, 2, 3])).concat(2);
    let i = 0;
    let down = 0;
    let free = 400;
    let mode = '';
    let since = 0;
    const shown: string[] = [];
    v.io = {
      hw: (n, a) => {
        if (n !== 'UI_DRAW.TEXT') return;
        const s = String(a[3]);
        shown.push(s);
        if (/^[1-5]\. |^ROBOT/.test(s)) {
          mode = s;
          since = v.now;
        }
      },
      button: (id) => {
        const ask = /^ROBOT/.test(mode) || shown[shown.length - 1] === 'press a button';
        if (!down && ask && v.now > free && i < presses.length) down = v.now + 100;
        if (down && v.now > down) {
          down = 0;
          i++;
          free = v.now + 300;
        }
        return !!down && presses[i] === id;
      },
    };
    v.sensor = (port, m) => {
      const t = v.now - since;
      if (port === 0) return /^2/.test(mode) && t > 3000 ? 1 : 0;
      if (port === 2) return m === 2 ? [5, 3, 2, 4][Math.min(3, Math.floor(t / 400))] : 50;
      return 20;
    };
    v.run(2e7);
    expect(v.stopped).toBe(true);
    const all = shown.join('\n');
    expect(shown.filter((s) => s === 'ROBOT SHOW').length).toBe(11);
    for (const t of ['4. Tree', '5. Dice', 'step 4: -100mm -45', 'left 0', 'ALL!', 'BYE!', 'Shows: 5']) expect(all).toContain(t);
  });
  it('놀이 중 왼쪽 버튼을 짧게 눌러도 메뉴로 돌아옴', () => {
    const r = compilePython(read('ko'));
    for (const [k, name] of ['1. Dance', '2. Guard', '3. Colors', '5. Dice'].entries()) {
      const v = new Vm(r.rbf!);
      const downs = [0, 1, 2, 4][k];
      const plan = [...Array(downs).fill(3), 2].map((id, i) => ({ id, at: 300 + i * 300 }));
      let began = 0;
      let menu = 0;
      v.io = {
        hw: (n, a) => {
          if (n !== 'UI_DRAW.TEXT') return;
          if (a[3] === name) began = v.now;
          if (a[3] === 'ROBOT SHOW' && began && !menu) menu = v.now;
        },
        button: (id) => (began ? id === 5 && v.now > began + 300 && v.now < began + 360 : plan.some((p) => p.id === id && v.now > p.at && v.now < p.at + 80)),
      };
      v.sensor = (port) => (port === 3 ? 200 : 0);
      v.run(3e6, 8000);
      expect([name, began > 0, menu > 0, menu - began < 2000]).toEqual([name, true, true, true]);
    }
  });
});
