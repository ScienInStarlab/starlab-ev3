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
    // 다섯 놀이를 차례로: 가운데(시작) → 가운데(메뉴로) → 아래, 마지막은 Exit
    const presses = [...Array(5)].flatMap(() => [2, 2, 3]).concat(2);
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
      if (port === 0) return t > 3000 ? 1 : 0;
      if (port === 2) return m === 2 ? [5, 3, 2, 4][Math.min(3, Math.floor(t / 400))] : 50;
      return 20;
    };
    v.run(2e7);
    expect(v.stopped).toBe(true);
    const all = shown.join('\n');
    for (const t of ['4. Tree', '5. Dice', 'step 4: -100mm -45', 'left 0', 'ALL!', 'BYE!', 'Shows: 5']) expect(all).toContain(t);
  });
});
