// 샘플 프로그램 — 오른쪽 '샘플' 칸에서 보고 편집기로 엶. 두 파일(한국어 · 영어)은 주석만 다르다(시험에서 확인).
import { L } from '../i18n';
import showEn from './samples/robot_show.en.py?raw';
import showKo from './samples/robot_show.ko.py?raw';

export interface Sample {
  /** 열었을 때 프로그램 이름 */
  file: string;
  name: string;
  text: string;
  /** 하는 법 */
  steps: string[];
  /** 쓰인 기능 */
  uses: string[];
  src: string;
}

export const SAMPLES: Sample[] = [
  {
    file: 'robot_show',
    name: L('로봇 쇼', 'Robot show'),
    text: L('메뉴에서 골라 하는 다섯 가지 놀이예요. EV3 없이 가상 브릭에서 해 볼 수 있어요.', 'Five activities you pick from a menu. Works on the virtual brick, no EV3 needed.'),
    steps: [
      L('브릭의 위 · 아래 버튼으로 고르고 가운데 버튼으로 시작해요.', 'Pick with the Up / Down buttons on the brick and start with the center button.'),
      L('브릭의 뒤로 버튼은 언제든 프로그램을 끝내요. 메뉴로 돌아가는 버튼이 아니에요.', 'The Back button ends the program at any time. It does not go back to the menu.'),
      L('Dance — 음악에 맞춰 움직여요. 모터 각도를 보세요.', 'Dance: moves to music. Watch the motor angles.'),
      L('Guard — 초음파 거리를 줄이면 삑 소리가 빨라져요. 터치 센서를 누르면 끝나요.', 'Guard: lower the ultrasonic distance and the beeps get faster. Press the touch sensor to end.'),
      L('Colors — 컬러 센서를 빨강 · 초록 · 파랑 · 노랑으로 바꿔 모두 찾아요.', 'Colors: set the color sensor to red, green, blue and yellow to find them all.'),
      L('Tree — 재귀로 나무를 그려요.', 'Tree: draws a tree with recursion.'),
      L('Dice — 주사위 다섯 개를 굴려요.', 'Dice: rolls five dice.'),
    ],
    uses: [L('함수', 'functions'), L('재귀', 'recursion'), 'class', L('상속', 'inheritance'), L('동시 실행', 'threads'), L('목록', 'lists'), L('사전', 'dict'), L('집합', 'set'), L('모터', 'motors'), L('센서', 'sensors'), L('소리', 'sound'), L('화면', 'screen')],
    src: L(showKo, showEn),
  },
];
