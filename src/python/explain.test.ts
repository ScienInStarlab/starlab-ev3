// 쉬운 설명이 실제 오류에 붙는지 · AI 에게 보낼 글이 맞게 만들어지는지
import { describe, expect, it } from 'vitest';
import { buildPrompt } from './ask-ai';
import { compilePython } from './compile';
import { explain } from './explain';
import { setLang } from '../i18n';

const HEAD = `from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor
from pybricks.parameters import Port, Color
from pybricks.tools import wait
ev3 = EV3Brick()
`;
const first = (src: string) => {
  const e = compilePython(HEAD + src).errors;
  expect(e.length).toBeGreaterThan(0);
  return e[0].text;
};

const CASES: [string, string, RegExp][] = [
  ['이름 오타', 'speed = 1\nprint(sped)', /철자|spelling/],
  ['콜론 빠짐', 'if 1 > 0\n    print(1)', /콜론|colon/],
  ['들여쓰기', 'while True:\nprint(1)', /들여쓰기|indent/i],
  ['따옴표', 'print("hi)', /따옴표|quote/],
  ['변수 종류 바뀜', 'x = 10\nx = "ten"', /한 종류|one kind/],
  ['목록에 섞임', 'a = [1, "two"]', /같은 종류|one kind/],
  ['글자 + 숫자', 'd = 5\nprint("d " + d)', /str\(|f"/],
  ['지원 안 함', 'try:\n    x = 1\nexcept:\n    x = 2', /펌웨어|firmware/],
  ['모듈 없음', 'from pybricks.ev3devices import Motors', /API 안내서|API guide/],
  ['재귀 멈춤 없음', 'def f(n):\n    return f(n - 1)\nprint(f(3))', /멈춰야|stop/],
  ['range 소수', 'n = 4\nfor i in range(n / 2):\n    print(i)', /\/\//],
  ['return 밖', 'return 1', /break/],
];

describe('쉬운 설명', () => {
  for (const lang of ['ko', 'en'] as const) {
    for (const [name, src, want] of CASES) {
      it(`${lang} · ${name}`, () => {
        setLang(lang);
        const t = first(src);
        const ex = explain(t);
        expect(ex, t).not.toBeNull();
        expect(ex!.why + ex!.fix, t).toMatch(want);
      });
    }
  }
  it('맞는 설명이 없으면 null', () => {
    expect(explain('아무 상관 없는 글')).toBeNull();
  });
});

describe('AI 에게 보낼 글', () => {
  it('코드에 줄 번호 · 오류 · 되는 범위 · 부탁이 들어감', () => {
    setLang('ko');
    const src = HEAD + 'print(sped)\n';
    const r = compilePython(src);
    const t = buildPrompt({ name: 'test', src, errors: r.errors, warnings: [] }, 'hint', '왜 안 돼요?');
    expect(t).toContain('\n6 | print(sped)');
    expect(t).toContain('- 6줄: ');
    expect(t).toContain('try/except');
    expect(t).toContain('정답 코드를 통째로 주지 말고');
    expect(t).toContain('## 궁금한 점\n\n왜 안 돼요?');
    const fix = buildPrompt({ name: 'test', src, errors: [], warnings: [] }, 'explain', '');
    expect(fix).not.toContain('## 앱이 알려 준 오류');
    expect(fix).not.toContain('## 궁금한 점');
    setLang('en');
    expect(buildPrompt({ name: 'a', src: 'print(1)', errors: [], warnings: [] }, 'fix', '')).toContain('whole fixed code');
  });
});
