// 샘플 프로그램 — 오른쪽 '샘플' 칸에서 보고 편집기로 엶. 쉬운 것부터. 샘플마다 두 파일(한국어 · 영어)은 주석만 다르다(시험에서 확인).
import { L } from '../i18n';
import helloEn from './samples/hello.en.py?raw';
import helloKo from './samples/hello.ko.py?raw';
import shapesEn from './samples/shapes.en.py?raw';
import shapesKo from './samples/shapes.ko.py?raw';
import remoteEn from './samples/remote.en.py?raw';
import remoteKo from './samples/remote.ko.py?raw';
import avoidEn from './samples/avoid.en.py?raw';
import avoidKo from './samples/avoid.ko.py?raw';
import lineEn from './samples/line.en.py?raw';
import lineKo from './samples/line.ko.py?raw';
import gateEn from './samples/gate.en.py?raw';
import gateKo from './samples/gate.ko.py?raw';
import reactionEn from './samples/reaction.en.py?raw';
import reactionKo from './samples/reaction.ko.py?raw';
import graphEn from './samples/graph.en.py?raw';
import graphKo from './samples/graph.ko.py?raw';
import showEn from './samples/robot_show.en.py?raw';
import showKo from './samples/robot_show.ko.py?raw';
import pixyEn from './samples/pixy_chase.en.py?raw';
import pixyKo from './samples/pixy_chase.ko.py?raw';
import matEn from './samples/mat_line.en.py?raw';
import matKo from './samples/mat_line.ko.py?raw';
import rescueEn from './samples/rescue.en.py?raw';
import rescueKo from './samples/rescue.ko.py?raw';
import mazeEn from './samples/maze.en.py?raw';
import mazeKo from './samples/maze.ko.py?raw';
import rlineEn from './samples/rline.en.py?raw';
import rlineKo from './samples/rline.ko.py?raw';
import rmazeEn from './samples/rmaze.en.py?raw';
import rmazeKo from './samples/rmaze.ko.py?raw';

export interface Sample {
  /** 열었을 때 프로그램 이름 */
  file: string;
  name: string;
  /** 쉬움 1 · 보통 2 · 어려움 3 */
  level: 1 | 2 | 3;
  text: string;
  /** 하는 법 */
  steps: string[];
  /** 쓰인 기능 */
  uses: string[];
  src: string;
}

export const SAMPLES: Sample[] = [
  {
    file: 'hello',
    name: L('화면 · 소리 · 불빛', 'Screen, sound, light'),
    level: 1,
    text: L('처음 해 보기 좋은 프로그램이에요. 글을 쓰고 얼굴을 그리고 노래해요.', 'A good first program: writes text, draws a face and plays a tune.'),
    steps: [
    ],
    uses: [L('화면', 'screen'), L('소리', 'sound'), L('불빛', 'light'), L('반복', 'loops'), L('함수', 'functions')],
    src: L(helloKo, helloEn),
  },
  {
    file: 'shapes',
    name: L('도형 그리며 달리기', 'Driving in shapes'),
    level: 1,
    text: L('삼각형 · 사각형 · 육각형 모양으로 달려요. 도형마다 변의 수만 바꿔 같은 함수를 써요.', 'Drives a triangle, a square and a hexagon with one function.'),
    steps: [
      L('가상 브릭에서는 모터 B · C 의 각도를 보세요.', 'On the virtual brick, watch motors B and C.'),
    ],
    uses: [L('바퀴 로봇', 'DriveBase'), L('함수', 'functions'), L('반복', 'loops')],
    src: L(shapesKo, shapesEn),
  },
  {
    file: 'remote',
    name: L('브릭 버튼으로 운전', 'Drive with buttons'),
    level: 1,
    text: L('누르고 있는 버튼에 따라 움직여요.', 'The robot moves while you hold a button.'),
    steps: [
      L('위 · 아래 · 왼쪽 · 오른쪽 버튼을 누르고 있어 보세요. 가운데 버튼은 끝이에요.', 'Hold Up, Down, Left or Right. The center button ends it.'),
    ],
    uses: [L('버튼', 'buttons'), L('조건', 'if'), 'while', L('바퀴 로봇', 'DriveBase')],
    src: L(remoteKo, remoteEn),
  },
  {
    file: 'mat_line',
    name: L('매트에서 선 따라가기', 'Follow the line on the mat'),
    level: 1,
    text: L('가상 매트 위의 로봇이 검은 선을 따라 한 바퀴 돌고 빨간 칸에서 멈춰요. EV3 없이 해 볼 수 있어요.', 'A robot on the virtual mat goes once around the black line and stops on the red square. No EV3 needed.'),
    steps: [
      L('위의 🤖 매트에서 실행 을 누르세요. 오른쪽 아래에 매트가 열리고 로봇이 움직여요.', 'Click 🤖 Run on the mat above. The mat opens on the right and the robot moves.'),
      L('GAIN 을 1 이나 6 으로 바꿔 다시 실행해 보세요. 지나간 길(주황 선)이 어떻게 달라지나요?', 'Change GAIN to 1 or 6 and run again. How does the path (orange line) change?'),
      L('매트의 📂 모형 넣기 로 BrickLink Studio 에서 만든 내 로봇(.io)을 넣을 수 있어요.', 'Use 📂 Load a model on the mat to bring in your own BrickLink Studio robot (.io).'),
    ],
    uses: [L('가상 매트', 'virtual mat'), L('컬러', 'color sensor'), L('바퀴 로봇', 'DriveBase'), 'while'],
    src: L(matKo, matEn),
  },
  {
    file: 'gate',
    name: L('주차장 차단기', 'Parking gate'),
    level: 2,
    text: L('차가 오면 차단봉을 열고, 자리가 다 차면 끝나요.', 'Opens the bar for each car and ends when the lot is full.'),
    steps: [
      L('4번 초음파를 15cm 보다 가깝게 했다가 멀리 하면 차 한 대가 지나간 거예요.', 'Set the ultrasonic sensor (port 4) below 15 cm, then far again: one car has passed.'),
      L('세 대가 들어가면 끝나요. 1번 터치를 눌러도 끝나요.', 'It ends after three cars, or when you press the touch sensor (port 1).'),
    ],
    uses: ['class', L('모터', 'motor'), L('초음파', 'ultrasonic')],
    src: L(gateKo, gateEn),
  },
  {
    file: 'avoid',
    name: L('장애물 피하기', 'Avoid obstacles'),
    level: 2,
    text: L('앞이 막히면 물러나서 아무 쪽으로나 돌아요.', 'Backs up and turns a random way when something is close.'),
    steps: [
      L('4번 초음파를 20cm 보다 가깝게 바꿔 보세요. 1번 터치를 누르고 있으면 끝나요.', 'Set the ultrasonic sensor (port 4) below 20 cm. Hold the touch sensor (port 1) to end.'),
    ],
    uses: [L('초음파', 'ultrasonic'), L('터치', 'touch'), L('무작위', 'random'), L('바퀴 로봇', 'DriveBase'), 'global'],
    src: L(avoidKo, avoidEn),
  },
  {
    file: 'reaction',
    name: L('반응 속도 게임', 'Reaction game'),
    level: 2,
    text: L('초록불이 켜지면 빨리 누르는 게임이에요. 세 판의 최고와 평균을 보여 줘요.', 'Press as soon as the light turns green. Shows the best and average of three rounds.'),
    steps: [
      L('초록불이 켜지면 가운데 버튼을 누르세요. 먼저 누르면 그 판은 다시 해요.', 'Press the center button on green. Too early means that round is played again.'),
    ],
    uses: [L('시간 재기', 'StopWatch'), L('목록', 'lists'), L('무작위', 'random'), L('버튼', 'buttons')],
    src: L(reactionKo, reactionEn),
  },
  {
    file: 'pixy_chase',
    name: L('색 물체 따라가기 (Pixy2)', 'Chase a color (Pixy2)'),
    level: 2,
    text: L('Pixy2 카메라가 서명 1 물체를 찾아 그쪽으로 가요. 가까워지면 멈춰요.', 'The Pixy2 camera finds signature 1 and drives toward it, stopping when it gets close.'),
    steps: [
      L('가상 브릭에서 1번 센서를 Pixy2 로 바꾸고 \'서명 1\' 을 고르세요.', 'On the virtual brick, set sensor 1 to Pixy2 and pick \'Signature 1\'.'),
      L('작은 카메라 화면에서 물체를 왼쪽 · 오른쪽으로 끌면 B · C 모터가 달라져요. 크기를 키우면 멈춰요.', 'Drag the object left and right in the camera view and watch motors B and C. Make it bigger and the robot stops.'),
    ],
    uses: [L('카메라', 'camera'), L('바퀴 로봇', 'DriveBase'), L('조건', 'if')],
    src: L(pixyKo, pixyEn),
  },
  {
    file: 'line_follow',
    name: L('선 따라가기', 'Follow a line'),
    level: 3,
    text: L('검정과 흰색을 먼저 재고, 선에서 벗어난 만큼 꺾어요(비례 제어).', 'Measures black and white first, then steers in proportion to the error.'),
    steps: [
      L('3번 컬러의 빛을 10% 로 하고 가운데 버튼, 80% 로 하고 가운데 버튼을 누르세요.', 'Set the color sensor (port 3) light to 10% and press center, then 80% and press center.'),
      L('그 뒤 빛을 바꾸면 B · C 모터 속도가 달라져요. 가운데 버튼은 끝이에요.', 'Then change the light and watch motors B and C. Center ends it.'),
    ],
    uses: [L('컬러', 'color sensor'), L('바퀴 로봇', 'DriveBase'), L('함수', 'functions'), L('계산', 'math')],
    src: L(lineKo, lineEn),
  },
  {
    file: 'sensor_graph',
    name: L('센서 그래프', 'Sensor graph'),
    level: 3,
    text: L('잰 거리를 목록에 모아 화면에 그래프로 그려요.', 'Collects distances in a list and draws them as a graph.'),
    steps: [
      L('4번 초음파를 천천히 움직여 보세요. 가운데 버튼을 누르면 평균을 보여 주고 끝나요.', 'Move the ultrasonic slider (port 4) slowly. The center button shows the average and ends.'),
    ],
    uses: [L('목록', 'lists'), L('초음파', 'ultrasonic'), L('화면', 'screen'), L('함수', 'functions')],
    src: L(graphKo, graphEn),
  },
  {
    file: 'robot_show',
    name: L('로봇 쇼', 'Robot show'),
    level: 3,
    text: L('메뉴에서 골라 하는 다섯 가지 놀이예요. EV3 없이 가상 브릭에서 해 볼 수 있어요.', 'Five activities you pick from a menu. Works on the virtual brick, no EV3 needed.'),
    steps: [
      L('브릭의 위 · 아래 버튼으로 고르고 가운데 버튼으로 시작해요.', 'Pick with the Up / Down buttons on the brick and start with the center button.'),
      L('놀이 중에 왼쪽 버튼을 누르면 메뉴로 돌아가요. 뒤로 버튼은 프로그램을 끝내요.', 'Press the Left button during an activity to go back to the menu. The Back button ends the program.'),
      L('Dance — 음악에 맞춰 움직여요. 모터 각도를 보세요.', 'Dance: moves to music. Watch the motor angles.'),
      L('Guard — 초음파 거리를 줄이면 삑 소리가 빨라져요.', 'Guard: lower the ultrasonic distance and the beeps get faster.'),
      L('Colors — 컬러 센서를 빨강 · 초록 · 파랑 · 노랑으로 바꿔 모두 찾아요.', 'Colors: set the color sensor to red, green, blue and yellow to find them all.'),
      L('Tree — 재귀로 나무를 그려요.', 'Tree: draws a tree with recursion.'),
      L('Dice — 주사위 다섯 개를 굴려요.', 'Dice: rolls five dice.'),
    ],
    uses: [L('함수', 'functions'), L('재귀', 'recursion'), 'class', L('상속', 'inheritance'), L('동시 실행', 'threads'), L('목록', 'lists'), L('사전', 'dict'), L('집합', 'set'), L('모터', 'motors'), L('센서', 'sensors'), L('소리', 'sound'), L('화면', 'screen')],
    src: L(showKo, showEn),
  },
  {
    file: 'rescue',
    name: L('레스큐 베이직 (매트)', 'Rescue Basic (mat)'),
    level: 3,
    text: L('로보컵 레스큐 베이직 경기장에서 컬러 센서 둘로 선을 따라가고, 초음파로 조난자 캔을 찾아 집게로 초록 칸에 옮겨요.', 'On the RoboCup Rescue Basic field, two color sensors follow the line; the ultrasonic sensor finds the victim can and the gripper carries it to the green area.'),
    steps: [
      L('위의 🤖 매트에서 실행 을 누르세요. 레스큐 경기장이 열리고 시간 · 점수가 나와요.', 'Click 🤖 Run on the mat above. The rescue field opens with the time and score.'),
      L('🏁 새 경기 를 누를 때마다 출발 · 조난자 방 말고 가운데 타일 열 장이 새로 섞여요. 여러 번 해 보세요.', 'Each 🏁 New match shuffles the ten tiles between the start and the rescue room. Try several.'),
      L('요철을 45° 섞어서 로 바꾸고, 🎲 조난자 다시 놓기 로 캔 자리도 바꿔 보세요.', 'Set the bumps to some at 45° and use 🎲 Move the victim too.'),
    ],
    uses: [L('가상 매트', 'virtual mat'), L('컬러 둘', 'two color sensors'), L('초음파', 'ultrasonic'), L('집게 모터', 'gripper motor'), 'math'],
    src: L(rescueKo, rescueEn),
  },
  {
    file: 'maze',
    name: L('메이즈 베이직 (매트)', 'Maze Basic (mat)'),
    level: 3,
    text: L('로보컵 메이즈 베이직 경기장에서 초음파 둘(앞 · 오른쪽)로 오른쪽 벽을 따라 미로를 지나고, 검정 · 빨강 칸 미션을 한 뒤 파란 선 출구로 나가요.', 'On the RoboCup Maze Basic field, two ultrasonic sensors (front and right) follow the right-hand wall; it does the black and red tile missions and leaves over the blue exit line.'),
    steps: [
      L('위의 🤖 매트에서 실행 을 누르세요. 메이즈 경기장이 열리고 시간 · 점수가 나와요.', 'Click 🤖 Run on the mat above. The maze field opens with the time and score.'),
      L('🏁 새 경기 를 누를 때마다 미로가 새로 만들어져요(미리 짠 길로는 못 가요). 여러 번 해 보세요.', 'Each 🏁 New match makes a new maze, so no path can be planned ahead. Try several.'),
      L('요철을 45° 섞어서 로 바꿔 보세요. 자이로가 방향을 바로잡아요.', 'Set the bumps to some at 45°. The gyro keeps the heading straight.'),
    ],
    uses: [L('가상 매트', 'virtual mat'), L('초음파 둘', 'two ultrasonic sensors'), L('자이로', 'gyro'), L('컬러', 'color'), L('화면 · 불빛', 'screen and light')],
    src: L(mazeKo, mazeEn),
  },
  {
    file: 'rline',
    name: L('레스큐 라인 (매트)', 'Rescue Line (mat)'),
    level: 3,
    text: L('로보컵 주니어 레스큐 라인 경기장에서 Pixy2 카메라의 선 추적으로 선을 따라가고, 컬러 센서 둘로 교차로 앞 초록 표시를 보고 꺾어 막다른 길에서 되돌아 도착 타일까지 가요. 2단계에서는 초음파 센서로 장애물을 찾아 돌아가고 경사로 · 시소 · 과속방지턱을 지나요. 3단계에서는 구조 구역에서 Pixy2 물체 신호로 공을 찾아 집게(A)로 잡아 팔(D)로 로봇 위 바구니에 담고, 대피 지점에 뒤로 다가가 바구니를 쏟은 뒤 출구로 나가요.', 'On the RoboCupJunior Rescue Line field, the Pixy2 camera follows the line with its line tracking mode, and two color sensors read the green markers to turn at intersections, turn back at dead ends and reach the goal tile. In stage 2 an ultrasonic sensor finds the obstacle to go round, and it crosses ramps, the seesaw and speed bumps. In stage 3 it finds the balls in the evacuation zone with Pixy2 colour signatures, grabs them with a gripper (A), lifts them into a basket on top with an arm (D), backs up to the evacuation points to tip the basket out and leaves by the exit.'),
    steps: [
      L('위의 🤖 매트에서 실행 을 누르세요. 레스큐 라인 경기장이 열리고 시간 · 점수가 나와요.', 'Click 🤖 Run on the mat above. The Rescue Line field opens with the time and score.'),
      L('🏁 새 경기 를 누를 때마다 코스가 새로 만들어져요. 단계 고르기에서 1단계(선 · 교차로) · 2단계(+ 장애물 · 경사로 · 시소) · 3단계(+ 구조 구역)를 바꿔 보세요.', 'Each 🏁 New match makes a new course. Use the stage menu to switch between stage 1 (line, intersections), stage 2 (+ obstacle, ramps, seesaw) and stage 3 (+ evacuation zone).'),
      L('길을 잃어 멈추면 다시 실행하세요. 마지막 체크포인트(CP)부터 다시 해요.', 'If it gets lost and stops, run it again: it restarts from the last checkpoint (CP).'),
    ],
    uses: [L('가상 매트', 'virtual mat'), L('Pixy2 선 추적', 'Pixy2 line tracking'), L('컬러 둘', 'two color sensors'), L('초음파', 'ultrasonic'), L('Pixy2 물체 신호', 'Pixy2 signatures'), L('집게 · 팔 모터 · 바구니', 'gripper, arm motor and basket'), L('함수', 'functions')],
    src: L(rlineKo, rlineEn),
  },
  {
    file: 'rmaze',
    name: L('레스큐 메이즈 (매트)', 'Rescue Maze (mat)'),
    level: 3,
    text: L('로보컵 주니어 레스큐 메이즈 경기장(30 cm 타일 8 × 5)에서 초음파 둘(앞 · 오른쪽)로 오른쪽 벽을 따라가고, OpenMV 카메라로 벽의 피해자(스마일 · 동심원)를 찾아 불빛을 5초 깜빡인 뒤 상태에 맞게 구조 키트를 떨어뜨려요. 검정 타일은 피하고 파랑 타일에서는 5초 멈추며, 한 바퀴 돌아 출발 타일에 오면 불을 켠 채 멈춰 탈출 보너스를 받아요.', 'On the RoboCupJunior Rescue Maze field (8 × 5 tiles of 30 cm), two ultrasonic sensors (front and right) follow the right wall, and an OpenMV camera finds victims (smileys and ring targets) on the walls: the robot blinks its light for 5 s and drops rescue kits for the victim\'s state. It avoids black tiles, stops 5 s on blue ones, and after a full lap stops on the start tile with the light on for the exit bonus.'),
    steps: [
      L('위의 🤖 매트에서 실행 을 누르세요. 레스큐 메이즈 경기장이 열리고 시간 · 점수가 나와요.', 'Click 🤖 Run on the mat above. The Rescue Maze field opens with the time and score.'),
      L('🏁 새 경기 를 누를 때마다 미로 · 색 타일 · 피해자가 새로 만들어져요. 👤 피해자 보기 로 답을 볼 수 있어요.', 'Each 🏁 New match makes a new maze, colored tiles and victims. 👤 Show victims shows the answers.'),
      L('경기장에는 빨간 입구 타일로 들어가는 위험 구역(잔해 · 높이 2 cm 과속방지턱 · 장애물), 경사로(지나면 10점), 계단(10점)도 있어요. 구석의 초록 테두리 창이 OpenMV 카메라가 보는 화면이에요(피해자를 찾으면 노란 네모).', 'The field also has a hazard zone behind a red entrance tile (debris, a 2 cm speed bump and an obstacle), a ramp (10 points once crossed) and stairs (10 points). The green-framed window in the corner shows what the OpenMV camera sees (a yellow box when it finds a victim).'),
      L('오른쪽 벽만 따라가서는 못 가는 \'떠 있는 타일\' 의 피해자는 점수가 3배예요. 왼쪽을 보는 OpenMV 를 하나 더 달고 고쳐 보세요.', 'Victims on \'floating\' tiles, which right-wall following never reaches, are worth 3 times as much. Add a second OpenMV looking left and improve the program.'),
    ],
    uses: [L('가상 매트', 'virtual mat'), L('초음파 둘', 'two ultrasonic sensors'), L('OpenMV 피해자 찾기', 'OpenMV victim detection'), L('컬러', 'color'), L('구조 키트 모터', 'rescue kit motor'), L('불빛', 'light'), L('함수', 'functions')],
    src: L(rmazeKo, rmazeEn),
  },
];
