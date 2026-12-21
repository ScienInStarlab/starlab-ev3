// 자주 나는 오류의 쉬운 설명 — 고칠 곳 목록의 '왜?' 를 누르면 나옴.
// 오류 문구(한국어 · 영어 둘 다)를 보고 고르고, 인터넷 없이 이 앱 안에서만 보여 준다.
import { L } from '../i18n';

export interface Explain {
  /** 왜 그럴까요 */
  why: string;
  /** 이렇게 고쳐요 */
  fix: string;
  /** 틀린 예 → 맞는 예 */
  bad?: string;
  good?: string;
}

interface Rule {
  re: RegExp;
  ex: () => Explain;
}

const RULES: Rule[] = [
  {
    re: /무엇인지 몰라요|is not defined/,
    ex: () => ({
      why: L('이 이름을 아직 만들지 않았거나, 글자가 조금 틀렸거나, 맨 위에서 import 하지 않았어요. 파이썬은 대문자 · 소문자도 다른 이름으로 봐요.', 'This name was not made yet, is spelled a little differently, or was not imported at the top. Python treats upper and lower case as different names.'),
      fix: L('① 철자와 대소문자를 확인해요. ② 쓰기 전에 위에서 먼저 만들었는지 봐요(변수 = 값). ③ Motor · Port 같은 것은 맨 위 from … import … 줄에 들어 있어야 해요.', '1) Check the spelling and capitals. 2) Make sure it is created above before use (name = value). 3) Things like Motor or Port must be in a from … import … line at the top.'),
      bad: 'speed = 100\nleft.run(sped)',
      good: 'speed = 100\nleft.run(speed)',
    }),
  },
  {
    re: /':' 이 빠졌어요|Missing ':'/,
    ex: () => ({
      why: L('if · while · for · def · class · else 줄은 끝에 콜론(:)이 있어야 "여기서부터 안쪽 내용이 시작돼요" 라는 뜻이 돼요.', 'Lines with if, while, for, def, class or else need a colon (:) at the end. It means "the inside part starts here".'),
      fix: L('그 줄 맨 끝에 : 을 붙여요.', 'Add : at the very end of that line.'),
      bad: 'if distance < 100\n    robot.stop()',
      good: 'if distance < 100:\n    robot.stop()',
    }),
  },
  {
    re: /들여써야 해요|must be indented|들여쓰기가 달라요|Unexpected indent|들여쓰기 칸 수|Indentation does not match|들여쓰지 않아야|should not be indented/,
    ex: () => ({
      why: L('파이썬은 줄 앞의 빈칸(들여쓰기)으로 "어디까지가 안쪽인지" 를 알아요. 빈칸 수가 하나라도 다르면 다른 묶음으로 봐요.', 'Python uses the spaces at the start of a line (indentation) to know what is inside what. Even one space off makes it a different group.'),
      fix: L(': 로 끝난 줄 다음 줄은 빈칸 4개 더 들여써요. 같은 묶음의 줄은 모두 똑같은 칸에서 시작해야 해요. Tab 과 빈칸을 섞지 말아요.', 'After a line ending in :, indent 4 more spaces. Lines in the same group must all start at the same column. Do not mix Tab and spaces.'),
      bad: 'while True:\nleft.run(200)\n    wait(100)',
      good: 'while True:\n    left.run(200)\n    wait(100)',
    }),
  },
  {
    re: /따옴표가 닫히지|string is not closed/,
    ex: () => ({
      why: L('글자는 따옴표로 열고 같은 따옴표로 닫아야 해요. 닫는 따옴표가 없으면 줄 끝까지를 모두 글자로 봐요.', 'Text starts and ends with the same quote mark. Without the closing quote, the rest of the line is read as text.'),
      fix: L('글자 끝에 여는 것과 같은 따옴표(" 또는 \')를 붙여요.', 'Add the same quote (" or \') at the end of the text.'),
      bad: 'print("Hello)',
      good: 'print("Hello")',
    }),
  },
  {
    re: /짝이 되는 if 가 없어요|No matching if/,
    ex: () => ({
      why: L('else · elif 는 바로 위 if 와 같은 칸에서 시작해야 짝이 돼요.', 'else and elif pair with the if above only when they start at the same column.'),
      fix: L('else · elif 의 들여쓰기를 짝이 되는 if 와 똑같이 맞춰요.', 'Line up else / elif with its if.'),
      bad: 'if a > 5:\n    print("big")\n  else:\n    print("small")',
      good: 'if a > 5:\n    print("big")\nelse:\n    print("small")',
    }),
  },
  {
    re: /담다가 .* 넣었어요|held .* but is now given/,
    ex: () => ({
      why: L('EV3 는 변수 하나에 한 종류의 값만 담을 수 있어요. 처음에 숫자를 담은 변수에 나중에 글자를 넣으면 안 돼요.', 'On the EV3 a variable can hold only one kind of value. A variable that first held a number cannot later hold text.'),
      fix: L('다른 종류를 담을 때는 새 이름의 변수를 써요. 숫자를 글자로 보여 주려면 str( ) 로 바꿔요.', 'Use a new variable name for the other kind. To show a number as text, use str( ).'),
      bad: 'x = 10\nx = "ten"',
      good: 'x = 10\nlabel = "ten"',
    }),
  },
  {
    re: /한 종류만 담을 수|only one kind|한 종류여야|must be the same kind/,
    ex: () => ({
      why: L('EV3 에서는 목록 · 사전 하나에 같은 종류의 값만 담을 수 있어요(숫자끼리, 글자끼리).', 'On the EV3 one list or dictionary can hold only one kind of value (all numbers, or all text).'),
      fix: L('종류마다 목록을 나누거나, 숫자를 str( ) 로 바꿔 글자끼리 맞춰요.', 'Split into one list per kind, or turn numbers into text with str( ).'),
      bad: 'data = [1, "two", 3]',
      good: 'nums = [1, 3]\nwords = ["two"]',
    }),
  },
  {
    re: /와야 하는데|Expected an? \w+ here but got|\+ 로 이을 수 없어요|Cannot add text and a number/,
    ex: () => ({
      why: L('이 자리는 정해진 종류의 값(숫자 · 글자 · 목록)만 받아요. 다른 종류를 넣었어요.', 'This place only accepts one kind of value (number, text or list), and a different kind was given.'),
      fix: L('숫자 → 글자는 str(x), 글자 → 숫자는 int(x) 나 float(x) 로 바꿔요. 글자와 숫자를 이을 때는 f"…{x}…" 가 편해요.', 'Number to text: str(x). Text to number: int(x) or float(x). To join text and numbers, f"…{x}…" is easiest.'),
      bad: 'print("distance " + d)',
      good: 'print(f"distance {d}")',
    }),
  },
  {
    re: /값이 너무 많아요|Too many values|too many arguments/,
    ex: () => ({
      why: L('함수를 만들 때 정한 칸 수보다 많은 값을 넣었어요.', 'More values were given than the function has parameters.'),
      fix: L('def 줄의 괄호 안 칸 수와 부를 때 넣는 값의 수를 맞춰요.', 'Match the number of values to the parameters in the def line.'),
      bad: 'def go(speed):\n    ...\ngo(200, 3)',
      good: 'def go(speed, times):\n    ...\ngo(200, 3)',
    }),
  },
  {
    re: /모듈은 쓸 수 없어요|Module .* is not available|에는 .* 없거나|has no .* or it is not supported|is not in .* or is not supported/,
    ex: () => ({
      why: L('가져오려는 이름이 그 모듈에 없거나, 이 웹앱에서 아직 지원하지 않아요. 이름이 조금 틀렸을 수도 있어요.', 'The name is not in that module, or this app does not support it yet. It may also be slightly misspelled.'),
      fix: L('오른쪽 API 안내서에서 찾아 그 예시의 import 줄을 그대로 써요. "혹시 … 인가요?" 가 보이면 그 이름으로 바꿔 봐요.', 'Search the API guide on the right and copy the import line from its example. If you see "did you mean …?", try that name.'),
      bad: 'from pybricks.ev3devices import Motors',
      good: 'from pybricks.ev3devices import Motor',
    }),
  },
  {
    re: /지원하지 않아요|not supported/,
    ex: () => ({
      why: L('이 웹앱은 파이썬을 EV3 의 원래 펌웨어가 알아듣는 명령으로 바꿔서, 펌웨어를 바꾸지 않고 돌려요. 그래서 파이썬의 일부 기능(try/except · yield · @데코레이터 · *args · input 등)은 쓸 수 없어요.', 'This app turns Python into commands the original EV3 firmware understands, so no firmware change is needed. Because of that, some Python features (try/except, yield, @decorators, *args, input and so on) are not available.'),
      fix: L('같은 일을 if · while · 함수로 바꿔 써요. 오른쪽 API 안내서의 예시와 샘플에서 되는 방법을 찾을 수 있어요.', 'Write the same thing with if, while and functions. The API guide and samples on the right show what works.'),
    }),
  },
  {
    re: /멈추는 조건이 없어요|never stops/,
    ex: () => ({
      why: L('자기 자신을 부르는 함수(재귀)는 언젠가 멈춰야 해요. 멈추는 조건이 없으면 끝없이 불러요.', 'A function that calls itself (recursion) must stop at some point. Without a stopping condition it never ends.'),
      fix: L('함수 맨 앞에 "이럴 때는 자기를 부르지 않고 값을 돌려줌" 을 넣어요.', 'At the start of the function, return a value without calling itself in some case.'),
      bad: 'def count(n):\n    return n + count(n - 1)',
      good: 'def count(n):\n    if n == 0:\n        return 0\n    return n + count(n - 1)',
    }),
  },
  {
    re: /range\( \) 에는 정수만|range\( \) needs whole|순번은 정수여야|index must be a whole/i,
    ex: () => ({
      why: L('몇 번 돌지, 몇 번째 칸인지는 정수(소수점 없는 수)여야 해요. 나누기 / 는 늘 소수가 나와요.', 'How many times, or which position, must be a whole number. Division with / always gives a decimal.'),
      fix: L('나눌 때 // 를 쓰거나 int( ) 로 감싸요.', 'Use // to divide, or wrap it in int( ).'),
      bad: 'for i in range(n / 2):',
      good: 'for i in range(n // 2):',
    }),
  },
  {
    re: /return 은 함수|return can only be used/,
    ex: () => ({
      why: L('return 은 함수(def) 안에서 "값을 돌려주고 끝내기" 예요. 함수 밖에서는 쓸 수 없어요.', 'return means "give back a value and finish" inside a function (def). It cannot be used outside one.'),
      fix: L('반복을 끝내려면 break, 프로그램을 끝내려면 그냥 그 뒤에 아무것도 두지 않아요.', 'To leave a loop use break. To end the program, simply put nothing after it.'),
    }),
  },
  {
    re: /21억|2147483647|too big/i,
    ex: () => ({
      why: L('EV3 의 정수는 약 21억까지만 담을 수 있어요.', 'Whole numbers on the EV3 only go up to about 2.1 billion.'),
      fix: L('더 큰 수가 필요하면 소수(예: 3000000000.0)로 쓰거나 단위를 바꿔요(ms → 초).', 'For bigger numbers, use a decimal (e.g. 3000000000.0) or a different unit (ms → seconds).'),
    }),
  },
  {
    re: /식을 읽지 못했어요|Could not read the expression|이\(가\) 있어야 하는데|Expected '/,
    ex: () => ({
      why: L('괄호 ( ) [ ] { } 의 짝이 안 맞거나, 쉼표 · 연산자가 빠졌거나, 비교할 때 == 대신 = 를 썼을 때 자주 나요.', 'This often happens when brackets ( ) [ ] { } do not match, a comma or operator is missing, or = was used instead of == for comparing.'),
      fix: L('그 줄의 여는 괄호와 닫는 괄호 수를 세어 봐요. 같은지 비교할 때는 == 를 써요.', 'Count the opening and closing brackets on that line. Use == to compare.'),
      bad: 'if color = Color.RED:',
      good: 'if color == Color.RED:',
    }),
  },
];

/** 오류 문구에 맞는 쉬운 설명 — 없으면 null */
export function explain(text: string): Explain | null {
  for (const r of RULES) if (r.re.test(text)) return r.ex();
  return null;
}

/** 시험용 — 규칙 수 */
export const EXPLAIN_COUNT = RULES.length;
