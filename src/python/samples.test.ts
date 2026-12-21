// 샘플 — 두 말 모두 컴파일되고, 메뉴를 차례로 눌러 끝까지 돌아가는지
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Vm } from '../compiler/vm';
import { compilePython } from './compile';
import { SAMPLES } from './samples';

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

/** 컬러 · 초음파 · 터치 값과 버튼을 시간에 맞춰 넣고 돌려 화면 글을 모음 */
function play(file: string, o: { sensor?: (port: number, t: number) => number; button?: (id: number, t: number, shown: string[]) => boolean } = {}) {
  const r = compilePython(readFileSync(`src/python/samples/${file}.ko.py`, 'utf8'));
  const v = new Vm(r.rbf!);
  const shown: string[] = [];
  v.io = {
    hw: (n, a) => {
      if (n === 'UI_DRAW.TEXT') shown.push(String(a[3]));
    },
    button: (id) => o.button?.(id, v.now, shown) ?? false,
  };
  v.sensor = (port) => o.sensor?.(port, v.now) ?? 0;
  v.run(5e6, 60000);
  expect([file, v.stopped || v.threads.every((t) => t.done)]).toEqual([file, true]);
  return shown;
}

describe('샘플 모두', () => {
  const files = readdirSync('src/python/samples').filter((f) => f.endsWith('.ko.py')).map((f) => f.slice(0, -6));
  it('컴파일되고, 한국어 · 영어 글은 주석만 다르고, 샘플 칸에 다 있음', () => {
    expect(SAMPLES.length).toBe(files.length);
    expect(SAMPLES.map((s) => s.level)).toEqual(SAMPLES.map((s) => s.level).sort());
    for (const f of files) {
      const [ko, en] = ['ko', 'en'].map((l) => readFileSync(`src/python/samples/${f}.${l}.py`, 'utf8'));
      const r = compilePython(ko);
      expect([f, r.errors, r.warnings]).toEqual([f, [], []]);
      expect(bare(en)).toBe(bare(ko));
      expect(/[가-힣]/.test(en)).toBe(false);
      expect(SAMPLES.some((s) => s.src === ko || s.src === en)).toBe(true);
    }
  });
  it('하나씩 끝까지 돌아감', () => {
    expect(play('hello')).toContain('Good job!');
    expect(play('shapes').join()).toContain('side 6 of 6');
    expect(play('remote', { button: (id, t) => (t < 500 ? id === 1 : t < 1000 ? id === 5 : t > 1500 && id === 2) })).toEqual(['forward', 'left', 'stop']);
    expect(play('avoid', { sensor: (p, t) => (p === 0 ? (t > 2000 ? 1 : 0) : t > 500 && t < 600 ? 10 : 100) }).join()).toMatch(/turn 1 : -?\d+.*escaped [1-9]\d* times/);
    expect(play('gate', { sensor: (p, t) => (p === 0 ? 0 : t % 4000 > 1000 && t % 4000 < 2000 ? 10 : 100) })).toEqual(expect.arrayContaining(['cars 3  left 0', 'FULL']));
    const line = play('line', { sensor: (_, t) => (t < 1000 ? 10 : t < 2000 ? 80 : 60), button: (id, t) => id === 2 && ((t > 500 && t < 600) || (t > 1500 && t < 1600) || t > 4000) });
    expect(line).toEqual(expect.arrayContaining(['target 45.0', 'error 15', 'turn  23']));
    expect(play('graph', { sensor: (_, t) => (t < 2000 ? 50 : 10), button: (id, t) => id === 2 && t > 5000 })).toEqual(expect.arrayContaining(['min 100  max 500']));
    // 초록불(준비 글 뒤 3초)을 기다려 누름
    let ready = 0;
    let seen = 0;
    const re = play('reaction', { button: (id, t, s) => {
      const n = s.filter((x) => x === 'ready...').length;
      if (n > seen) {
        seen = n;
        ready = t;
      }
      return id === 2 && n > 0 && t > ready + 3100 && t < ready + 3200;
    } });
    expect(re.join()).toMatch(/best \d+ ms.*average \d+ ms/);
  });
});
