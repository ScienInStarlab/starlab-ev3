// API 안내서 — 블록 팔레트를 대신함. 설명은 모두 우리가 쓴 글이고, 예시는 시험에서 전부 컴파일해 본다.
import { L } from '../i18n';
import { API, MODULES } from './api';

export interface GuideItem {
  /** 화면에 보이는 꼴 */
  sig: string;
  /** api.ts 의 이름(시험에서 빠진 것이 없는지 봄) */
  keys: string[];
  text: string;
  /** 커서 자리에 넣을 코드 */
  code: string;
  /** code 가 쓰는 준비 줄(모터 · 센서 만들기) — 없는 것만 위에 넣음 */
  needs?: string[];
  /** 찾기에만 쓰는 말 */
  tags?: string;
  /** 보관함에서 골라 넣는 칸(소리 · 그림) */
  media?: 'rsf' | 'rgf';
}
export interface GuideGroup {
  id: string;
  name: string;
  items: GuideItem[];
}

const EV3 = 'ev3 = EV3Brick()';
const M = 'motor = Motor(Port.A)';
const ROBOT = ['left = Motor(Port.B)', 'right = Motor(Port.C)', 'robot = DriveBase(left, right, wheel_diameter=56, axle_track=120)'];
const T = 'touch = TouchSensor(Port.S1)';
const G = 'gyro = GyroSensor(Port.S2)';
const C = 'color = ColorSensor(Port.S3)';
const U = 'ultra = UltrasonicSensor(Port.S4)';
const I = 'infra = InfraredSensor(Port.S4)';
const W = 'watch = StopWatch()';
const PX = 'pixy = Pixy2(Port.S1)';
const MV = 'cam = OpenMV(Port.S2)';
/** 카메라 연결 안내 페이지 */
export const CAMERA_HELP = 'cameras/';

export const GUIDE: GuideGroup[] = [
  {
    id: 'start',
    name: L('시작', 'Start'),
    items: [
      {
        sig: 'from … import …',
        keys: [],
        text: L('맨 위에 두는 준비 줄이에요. 모터 · 센서 · 포트 이름을 쓰려면 먼저 가져와야 해요. 안내서에서 코드를 넣으면 빠진 줄이 저절로 들어가요.', 'Setup lines at the very top. Motors, sensors and port names must be imported before use. Inserting code from this guide adds any missing line for you.'),
        code: 'from pybricks.hubs import EV3Brick\nfrom pybricks.ev3devices import Motor\nfrom pybricks.parameters import Port',
        tags: '가져오기 준비 import',
      },
      {
        sig: 'ev3 = EV3Brick()',
        keys: ['EV3Brick'],
        text: L('EV3 브릭이에요. 화면(ev3.screen) · 소리(ev3.speaker) · 불빛(ev3.light) · 버튼(ev3.buttons) · 배터리(ev3.battery)를 쓸 때 필요해요.', 'The EV3 brick itself. You need it for the screen (ev3.screen), sound (ev3.speaker), light (ev3.light), buttons (ev3.buttons) and battery (ev3.battery).'),
        code: EV3,
        tags: '브릭 본체',
      },
    ],
  },
  {
    id: 'motor',
    name: L('모터', 'Motors'),
    items: [
      {
        sig: 'Motor(port, positive_direction)',
        keys: ['Motor'],
        text: L('모터를 준비해요. 큰 모터 · 중간 모터는 저절로 알아봐요. 반대로 달린 모터는 Direction.COUNTERCLOCKWISE 를 넣으면 방향이 뒤집혀요.', 'Sets up a motor. Large and medium motors are detected automatically. Add Direction.COUNTERCLOCKWISE if the motor is mounted the other way round.'),
        code: M,
        tags: '포트 라지 미디엄 만들기',
      },
      {
        sig: 'motor.run(speed)',
        keys: ['Motor.run'],
        text: L('멈추라고 할 때까지 돌아요. 속도는 1초에 도는 각도(도)예요 — 360 이면 1초에 한 바퀴. 큰 모터는 1050, 중간 모터는 1560 쯤이 가장 빨라요.', 'Turns until told to stop. Speed is in degrees per second, so 360 is one turn a second. The top speed is about 1050 for the large motor and 1560 for the medium one.'),
        code: 'motor.run(360)\nwait(1000)\nmotor.stop()',
        needs: [M],
        tags: '켜기 돌리기 계속',
      },
      {
        sig: 'motor.run_time(speed, time, then, wait)',
        keys: ['Motor.run_time'],
        text: L('정한 시간(밀리초, 1000 = 1초) 동안 돌아요.', 'Turns for a set time in milliseconds (1000 = 1 second).'),
        code: 'motor.run_time(500, 2000)',
        needs: [M],
        tags: '초 시간',
      },
      {
        sig: 'motor.run_angle(speed, rotation_angle, then, wait)',
        keys: ['Motor.run_angle'],
        text: L('정한 각도만큼 돌아요. 360 이면 한 바퀴, 음수면 반대쪽. wait=False 를 넣으면 다 돌 때까지 기다리지 않고 다음 줄로 가요.', 'Turns by an angle. 360 is one full turn; a negative angle goes the other way. With wait=False the program moves on without waiting.'),
        code: 'motor.run_angle(500, 360)',
        needs: [M],
        tags: '바퀴 회전 도',
      },
      {
        sig: 'motor.run_target(speed, target_angle, then, wait)',
        keys: ['Motor.run_target'],
        text: L('angle() 값이 정한 각도가 될 때까지 돌아요. 팔을 늘 같은 자리로 보낼 때 좋아요.', 'Turns until angle() reaches the target. Good for sending an arm back to the same position.'),
        code: 'motor.run_target(300, 90)\nmotor.run_target(300, 0)',
        needs: [M],
        tags: '목표 위치 팔',
      },
      {
        sig: 'motor.run_until_stalled(speed, then)',
        keys: ['Motor.run_until_stalled'],
        text: L('무언가에 막혀 거의 못 돌 때까지 돌고, 그때 각도를 알려 줘요. 집게를 닫을 때 써요.', 'Turns until something blocks it, then gives the angle. Useful for closing a gripper.'),
        code: 'motor.run_until_stalled(200)',
        needs: [M],
        tags: '막힘 집게',
      },
      {
        sig: 'motor.dc(duty)',
        keys: ['Motor.dc'],
        text: L('힘(−100 ~ 100)을 바로 정해 돌려요. 속도를 맞춰 주지 않아서 무거우면 느려져요.', 'Drives the motor with raw power from -100 to 100. The speed is not regulated, so it slows down under load.'),
        code: 'motor.dc(50)\nwait(1000)\nmotor.stop()',
        needs: [M],
        tags: '파워 힘',
      },
      {
        sig: 'motor.stop() · brake() · hold()',
        keys: ['Motor.stop', 'Motor.brake', 'Motor.hold'],
        text: L('stop 은 힘을 풀어 스르르 멈추고, brake · hold 는 바로 잡아 멈춰요. then= 에는 Stop.COAST · Stop.BRAKE · Stop.HOLD 를 넣어요.', 'stop lets the motor roll to a stop; brake and hold stop it right away. For then= use Stop.COAST, Stop.BRAKE or Stop.HOLD.'),
        code: 'motor.hold()',
        needs: [M],
        tags: '멈춤 정지 브레이크',
      },
      {
        sig: 'motor.angle() · speed() · reset_angle(angle)',
        keys: ['Motor.angle', 'Motor.speed', 'Motor.reset_angle'],
        text: L('지금까지 돈 각도 · 지금 속도를 읽어요. reset_angle(0) 은 지금 자리를 0 으로 정해요.', 'Reads how far the motor has turned and how fast it is going. reset_angle(0) makes the current position 0.'),
        code: 'motor.reset_angle(0)\nmotor.run_angle(300, 90)\nprint(motor.angle())',
        needs: [M],
        tags: '읽기 회전 센서 초기화',
      },
      {
        sig: 'Motor(port, gears=[12, 36])',
        keys: [],
        text: L('모터에 톱니바퀴를 물렸을 때 톱니 수를 모터 쪽부터 적어요. 그러면 각도 · 속도가 모두 마지막 톱니(팔 · 바퀴) 기준이 돼요. 여러 단이면 [[12, 36], [20, 40]].', 'Give the tooth counts of your gears, starting at the motor. Angles and speeds then refer to the last gear. For several stages use [[12, 36], [20, 40]].'),
        code: 'geared = Motor(Port.D, gears=[12, 36])\ngeared.run_angle(100, 90)\nprint(geared.angle())',
        tags: '기어 톱니 감속 비율 gear',
      },
      {
        sig: 'Motor(port, brick=2) · TouchSensor(port, brick=2)',
        keys: [],
        text: L('브릭을 USB 줄로 이어 붙이면(데이지체인) 다른 브릭의 모터 · 센서도 써요. brick=1 이 컴퓨터와 이은 브릭, 2 ~ 4 는 그 뒤로 이은 브릭이에요. 각 브릭은 펌웨어 설정에서 데이지체인을 켜 두세요. Pybricks 에는 없는 이 앱만의 기능이고, 가상 브릭은 브릭 1 만 그려요.', 'Link bricks with a USB cable (daisy chain) to use motors and sensors on the other bricks. brick=1 is the brick connected to the computer, 2 to 4 are the bricks chained after it. Turn on daisy chain in each brick\'s settings. This is a feature of this app, not of Pybricks, and the virtual brick only draws brick 1.'),
        code: 'arm2 = Motor(Port.A, brick=2)\ntouch2 = TouchSensor(Port.S1, brick=2)\narm2.run_angle(300, 180)\nprint(touch2.pressed())',
        tags: '데이지체인 브릭 여러 대 이어 붙이기 daisy chain brick 2',
      },
      {
        sig: 'motor.run_until_stalled(speed, duty_limit)',
        keys: [],
        text: L('duty_limit 으로 힘을 1 ~ 100 으로 줄이면 집게가 물건을 세게 누르지 않아요.', 'duty_limit keeps the power low (1 to 100), so a gripper does not squeeze too hard.'),
        code: 'motor.run_until_stalled(200, duty_limit=40)',
        needs: [M],
        tags: '막힘 집게 힘 줄이기 살살',
      },
      {
        sig: 'motor.stalled() · done()',
        keys: ['Motor.stalled', 'Motor.done'],
        text: L('stalled 는 돌라고 했는데 막혀서 거의 못 돌면 True, done 은 wait=False 로 시킨 일이 끝났으면 True 예요.', 'stalled is True when the motor is blocked; done is True when a move started with wait=False has finished.'),
        code: 'motor.run_angle(300, 720, wait=False)\nwhile not motor.done():\n    if motor.stalled():\n        motor.stop()\n    wait(10)',
        needs: [M],
        tags: '막힘 끝났는지 기다리지 않기',
      },
      {
        sig: 'motor.track_target(target_angle)',
        keys: ['Motor.track_target'],
        text: L('정한 각도를 계속 따라가요. 반복문 안에서 각도를 바꿔 가며 불러요. EV3 기본 펌웨어에는 없는 기능이라 움직임이 조금 뚝뚝 끊길 수 있어요.', 'Keeps following an angle. Call it in a loop with a changing value. The standard EV3 firmware has no such command, so the movement can be a little jerky.'),
        code: 'for deg in range(0, 180, 5):\n    motor.track_target(deg)\n    wait(50)',
        needs: [M],
        tags: '따라가기 서보 리모컨',
      },
    ],
  },
  {
    id: 'drive',
    name: L('주행', 'Driving'),
    items: [
      {
        sig: 'DriveBase(left_motor, right_motor, wheel_diameter, axle_track)',
        keys: ['DriveBase'],
        text: L('바퀴 두 개로 달리는 로봇이에요. 바퀴 지름과 두 바퀴 사이 거리를 밀리미터로 재서 넣으면 거리 · 각도로 움직일 수 있어요. 덜 돌거나 더 돌면 axle_track 을 조금씩 바꿔 맞춰요.', 'A robot that drives on two wheels. Measure the wheel diameter and the distance between the wheels in millimetres. If turns come out too small or too large, adjust axle_track a little.'),
        code: ROBOT.join('\n'),
        tags: '로봇 바퀴 탱크',
      },
      {
        sig: 'robot.straight(distance, then, wait)',
        keys: ['DriveBase.straight'],
        text: L('정한 거리(밀리미터)만큼 똑바로 가요. 100 이면 10cm, 음수면 뒤로.', 'Drives straight by a distance in millimetres. 100 is 10 cm; a negative value goes backwards.'),
        code: 'robot.straight(200)',
        needs: ROBOT,
        tags: '앞으로 직진 뒤로 전진 후진',
      },
      {
        sig: 'robot.turn(angle, then, wait)',
        keys: ['DriveBase.turn'],
        text: L('제자리에서 돌아요. 90 은 오른쪽 직각, −90 은 왼쪽 직각.', 'Turns on the spot. 90 is a right-angle turn to the right, -90 to the left.'),
        code: 'robot.turn(90)',
        needs: ROBOT,
        tags: '회전 오른쪽 왼쪽 제자리',
      },
      {
        sig: 'robot.drive(speed, turn_rate)',
        keys: ['DriveBase.drive'],
        text: L('멈추라고 할 때까지 달려요. 속도는 1초에 가는 거리(mm), 둘째 값은 1초에 도는 각도예요. 선 따라가기에 좋아요.', 'Keeps driving until told to stop. The first value is millimetres per second, the second is degrees of turn per second. Good for line following.'),
        code: 'robot.drive(150, 0)\nwait(1000)\nrobot.stop()',
        needs: ROBOT,
        tags: '계속 달리기 조향 라인',
      },
      {
        sig: 'robot.stop() · brake()',
        keys: ['DriveBase.stop', 'DriveBase.brake'],
        text: L('stop 은 스르르, brake 는 바로 멈춰요.', 'stop rolls to a halt; brake stops right away.'),
        code: 'robot.brake()',
        needs: ROBOT,
        tags: '멈춤 정지',
      },
      {
        sig: 'robot.settings(straight_speed, turn_rate)',
        keys: ['DriveBase.settings'],
        text: L('straight · turn 의 빠르기를 정해요 — 1초에 가는 거리(mm), 1초에 도는 각도.', 'Sets how fast straight and turn move: millimetres per second and degrees per second.'),
        code: 'robot.settings(200, 90)',
        needs: ROBOT,
        tags: '속도 설정',
      },
      {
        sig: 'robot.distance() · angle() · reset()',
        keys: ['DriveBase.distance', 'DriveBase.angle', 'DriveBase.reset'],
        text: L('지금까지 간 거리(mm) · 돈 각도를 읽어요. reset() 은 0 부터 다시 재요.', 'Reads the distance driven (mm) and the angle turned. reset() starts again from 0.'),
        code: 'robot.reset()\nrobot.drive(150, 0)\nwhile robot.distance() < 300:\n    wait(10)\nrobot.stop()',
        needs: ROBOT,
        tags: '거리 읽기',
      },
      {
        sig: 'robot.arc(radius, angle, distance)',
        keys: ['DriveBase.arc'],
        text: L('원을 그리며 달려요. 반지름(mm)이 양수면 오른쪽, 음수면 왼쪽으로 휘어요. 얼마나 갈지는 angle(도는 각도)이나 distance(거리) 하나로 정해요.', 'Drives along a circle. A positive radius (mm) curves right, a negative one left. Give either angle or distance for how far to go.'),
        code: 'robot.arc(150, angle=90)\nrobot.arc(-150, distance=200)',
        needs: ROBOT,
        tags: '원 곡선 호 커브',
      },
      {
        sig: 'robot.state() · done()',
        keys: ['DriveBase.state', 'DriveBase.done'],
        text: L('state 는 (간 거리, 속도, 돈 각도, 도는 빠르기)를 한꺼번에, done 은 wait=False 로 시킨 일이 끝났는지 알려 줘요.', 'state gives (distance, speed, angle, turn rate) together; done tells whether a move started with wait=False has finished.'),
        code: 'robot.straight(300, wait=False)\nwhile not robot.done():\n    wait(10)\nfar, now, heading, rate = robot.state()\nprint(far, heading)',
        needs: ROBOT,
        tags: '상태 끝났는지',
      },
    ],
  },
  {
    id: 'sensor',
    name: L('센서', 'Sensors'),
    items: [
      {
        sig: 'touch.pressed()',
        keys: ['TouchSensor', 'TouchSensor.pressed'],
        text: L('터치 센서가 눌려 있으면 True 예요.', 'True while the touch sensor is pressed.'),
        code: 'while not touch.pressed():\n    wait(10)\nprint("pressed")',
        needs: [T],
        tags: '터치 누름 버튼',
      },
      {
        sig: 'color.color()',
        keys: ['ColorSensor', 'ColorSensor.color'],
        text: L('보이는 색을 알려 줘요 — Color.BLACK · BLUE · GREEN · YELLOW · RED · WHITE · BROWN, 없으면 None.', 'Tells which color it sees: Color.BLACK, BLUE, GREEN, YELLOW, RED, WHITE or BROWN, or None.'),
        code: 'if color.color() == Color.RED:\n    print("red")',
        needs: [C],
        tags: '컬러 색깔 빨강',
      },
      {
        sig: 'color.reflection() · ambient()',
        keys: ['ColorSensor.reflection', 'ColorSensor.ambient'],
        text: L('reflection 은 바닥에서 되돌아온 빛(0 어두움 ~ 100 밝음) — 검은 선 찾기에 써요. ambient 는 주변 밝기예요.', 'reflection is the light bounced back from the floor (0 dark to 100 bright), handy for finding a black line. ambient is the brightness of the room.'),
        code: 'if color.reflection() < 30:\n    print("line")',
        needs: [C],
        tags: '반사광 라인 빛 밝기',
      },
      {
        sig: 'ultra.distance() · presence()',
        keys: ['UltrasonicSensor', 'UltrasonicSensor.distance', 'UltrasonicSensor.presence'],
        text: L('앞에 있는 물체까지의 거리(밀리미터)예요. 100 = 10cm. presence 는 다른 초음파 센서가 근처에 있으면 True.', 'Distance to the object in front, in millimetres (100 = 10 cm). presence is True when another ultrasonic sensor is nearby.'),
        code: 'while ultra.distance() > 100:\n    wait(10)\nprint("close")',
        needs: [U],
        tags: '초음파 거리 장애물',
      },
      {
        sig: 'gyro.angle() · speed() · reset_angle(angle)',
        keys: ['GyroSensor', 'GyroSensor.angle', 'GyroSensor.speed', 'GyroSensor.reset_angle'],
        text: L('로봇이 돈 각도(도) · 도는 빠르기(도/초)예요. 준비할 때 방향이 0 이에요. 켤 때는 로봇을 움직이지 마세요.', 'How far the robot has turned (degrees) and how fast (degrees per second). The direction at setup counts as 0. Keep the robot still while it starts.'),
        code: 'gyro.reset_angle(0)\nwhile gyro.angle() < 90:\n    wait(10)\nprint(gyro.angle())',
        needs: [G],
        tags: '자이로 각도 방향',
      },
      {
        sig: 'infra.distance()',
        keys: ['InfraredSensor', 'InfraredSensor.distance'],
        text: L('적외선 센서로 본 가까운 정도예요 — 0 가까움 ~ 100 멂(cm 가 아님).', 'How close something is to the infrared sensor: 0 is near, 100 is far (not centimetres).'),
        code: 'if infra.distance() < 30:\n    print("near")',
        needs: [I],
        tags: '적외선 근접',
      },
      {
        sig: 'color.rgb()',
        keys: ['ColorSensor.rgb'],
        text: L('빨강 · 초록 · 파랑 빛이 얼마나 되돌아오는지 0 ~ 100 으로 알려 줘요. 센서마다 조금씩 다르니 먼저 print 로 값을 보고 기준을 정하세요.', 'How much red, green and blue light comes back, 0 to 100. Every sensor differs a little, so print the values first and choose your own limits.'),
        code: 'red, green, blue = color.rgb()\nprint(red, green, blue)\nif red > green and red > blue:\n    print("reddish")',
        needs: [C],
        tags: '컬러 색깔 값 rgb 빨강 초록 파랑',
      },
      {
        sig: 'ultra.distance(silent=True)',
        keys: [],
        text: L('재는 순간에만 소리를 내고 바로 꺼요. 다른 로봇의 초음파 센서를 방해하지 않아요.', 'Measures once and then switches the sensor off, so it does not disturb other robots.'),
        code: 'print(ultra.distance(silent=True))',
        needs: [U],
        tags: '초음파 한 번 조용히',
      },
      {
        sig: 'infra.beacon(channel)',
        keys: ['InfraredSensor.beacon'],
        text: L('적외선 리모컨(비컨)까지의 거리(0 ~ 100)와 방향(−75 왼쪽 ~ 75 오른쪽)이에요. 안 보이면 (100, 0). 채널 1 ~ 4 는 리모컨의 빨간 스위치와 맞춰요.', 'Distance (0 to 100) and direction (-75 left to 75 right) of the infrared beacon, or (100, 0) when it cannot be seen. Match the channel (1 to 4) with the red switch on the remote.'),
        code: 'away, side = infra.beacon(1)\nif side > 10:\n    print("right")\nelif side < -10:\n    print("left")',
        needs: [I],
        tags: '비컨 리모컨 찾기 따라가기 적외선',
      },
      {
        sig: 'infra.buttons(channel)',
        keys: ['InfraredSensor.buttons'],
        text: L('적외선 리모컨에서 눌린 버튼이에요 — Button.LEFT_UP · LEFT_DOWN · RIGHT_UP · RIGHT_DOWN · BEACON. 한 번에 두 개까지 알아봐요.', 'Buttons pressed on the infrared remote: Button.LEFT_UP, LEFT_DOWN, RIGHT_UP, RIGHT_DOWN and BEACON. Up to two at once.'),
        code: 'keys = infra.buttons(1)\nif Button.LEFT_UP in keys:\n    print("left up")\nif Button.BEACON in keys:\n    print("beacon")',
        needs: [I],
        tags: '리모컨 조종 적외선 버튼',
      },
    ],
  },
  {
    id: 'camera',
    name: L('카메라', 'Cameras'),
    items: [
      {
        sig: 'Pixy2(port)',
        keys: ['Pixy2'],
        text: L('Pixy2(레고판 펌웨어)를 센서 포트에 꽂아 써요. 브릭 펌웨어는 그대로예요. PixyMon 에서 색을 서명 1 ~ 7 로 가르쳐 두세요. 연결 방법은 위의 \'📷 카메라 연결 안내\'.', 'Use a Pixy2 with its LEGO firmware on a sensor port. The brick firmware stays as it is. Teach colors as signatures 1 to 7 in PixyMon first. See \'📷 Camera setup\' above.'),
        code: 'sig, x, y, w, h = pixy.largest()\nprint(sig, x, y)',
        needs: [PX],
        tags: '픽시 pixy 카메라 비전 색 물체 추적',
      },
      {
        sig: 'pixy.largest()',
        keys: ['Pixy2.largest'],
        text: L('가장 큰 물체의 (서명, x, y, 너비, 높이)예요. x · y 는 0 ~ 255(왼쪽 위가 0). 안 보이면 모두 0.', 'The biggest object as (signature, x, y, width, height). x and y run 0 to 255 from the top left. All 0 when nothing is seen.'),
        code: 'sig, x, y, w, h = pixy.largest()\nif sig == 0:\n    print("nothing")\nelif x < 100:\n    print("left")',
        needs: [PX],
        tags: '픽시 가장 큰 물체',
      },
      {
        sig: 'pixy.signature(number)',
        keys: ['Pixy2.signature'],
        text: L('그 서명(1 ~ 7) 물체의 (개수, x, y, 너비, 높이) — 가장 큰 것의 자리예요. 개수가 0 이면 안 보여요.', 'For signature 1 to 7: (count, x, y, width, height) of the biggest one. A count of 0 means it is not seen.'),
        code: 'count, x, y, w, h = pixy.signature(1)\nif count > 0:\n    print("seen at", x)',
        needs: [PX],
        tags: '픽시 서명 색 찾기 따라가기',
      },
      {
        sig: 'pixy.color_code(code)',
        keys: ['Pixy2.color_code'],
        text: L('컬러 코드(서명 두 개 이상을 붙인 스티커) 12 · 135 처럼 적어요. (개수, x, y, 너비, 높이, 각도) — 각도는 −180 ~ 180 도쯤.', 'A color code (a sticker of two or more signatures) written like 12 or 135. Gives (count, x, y, width, height, angle); the angle is about -180 to 180 degrees.'),
        code: 'count, x, y, w, h, angle = pixy.color_code(12)\nprint(count, angle)',
        needs: [PX],
        tags: '픽시 컬러코드 각도 방향',
      },
      {
        sig: 'pixy.line(turn=0)',
        keys: ['Pixy2.line'],
        text: L('선 추적 모드 — 앞쪽 바닥의 검은 선을 \'벡터\' 로 알려 줘요. (x, 바코드, 갈래 수, 뒤쪽) — x 는 벡터 머리 0 ~ 128(가운데 64), 선이 없으면 −1. 갈래 수는 교차로가 보일 때 3 · 4, 아니면 −1. turn 은 다음 갈림길에서 고를 방향(도, 0 곧장 · 90 왼쪽 · −90 오른쪽). 가상 매트에서는 보라 테두리가 보는 곳, 보라 선이 벡터예요.', 'Line tracking mode: reports the black line on the floor ahead as a \'vector\'. Gives (x, barcode, branches, back): x is the vector head, 0 to 128 (middle 64), or -1 when there is no line. Branches is 3 or 4 while an intersection is in view, otherwise -1. turn is the way to take at the next intersection (degrees: 0 straight, 90 left, -90 right). On the virtual mat the purple outline is what it sees and the purple line is the vector.'),
        code: 'x, code, n, back = pixy.line()\nif x < 0:\n    robot.drive(100, 0)\nelse:\n    robot.drive(100, (x - 64) * 1.6)',
        needs: [...ROBOT, PX],
        tags: '픽시 선 추적 라인 벡터 교차로 레스큐',
      },
      {
        sig: 'pixy.rgb(x, y)',
        keys: ['Pixy2.rgb'],
        text: L('그림의 (x, y) 자리(0 ~ 255, 왼쪽 위 0) 색 (r, g, b)예요. 선 추적과 함께 쓰면 Pixy2 가 모드를 바꾸느라 조금 느려져요.', 'The color (r, g, b) at a point (x, y) in the picture (0 to 255 from the top left). Using it together with line tracking is a little slower, because the Pixy2 switches modes.'),
        code: 'r, g, b = pixy.rgb(128, 200)\nif g > r + 40 and g > b + 40:\n    print("green")',
        needs: [PX],
        tags: '픽시 색 픽셀 초록',
      },
      {
        sig: 'pixy.lamp(on)',
        keys: ['Pixy2.lamp'],
        text: L('Pixy2 아래쪽 흰 조명을 켜고(True) 꺼요(False). 어두운 곳에서 색을 잘 보게 해요.', 'Turns the white lamp under the Pixy2 on (True) or off (False). Helps it see colors in the dark.'),
        code: 'pixy.lamp(True)\nwait(1000)\npixy.lamp(False)',
        needs: [PX],
        tags: '픽시 조명 불빛 램프',
      },
      {
        sig: 'OpenMV(port)',
        keys: ['OpenMV'],
        text: L('OpenMV 카메라에 우리 프로그램(ev3_openmv.py)을 넣으면 EV3 센서처럼 꽂아 써요. 화면은 320 × 240, 왼쪽 위가 0. 연결 방법은 위의 \'📷 카메라 연결 안내\'.', 'Put our program (ev3_openmv.py) on the OpenMV camera and it plugs in like an EV3 sensor. The picture is 320 × 240 with 0 at the top left. See \'📷 Camera setup\' above.'),
        code: 'count, x, y, w, h = cam.blob()\nprint(count, x, y)',
        needs: [MV],
        tags: 'openmv 오픈엠브이 카메라 비전',
      },
      {
        sig: 'cam.blob()',
        keys: ['OpenMV.blob'],
        text: L('가르쳐 둔 색의 가장 큰 물체 — (개수, x, y, 너비, 높이). 개수가 0 이면 안 보여요. 찾을 색은 OpenMV 프로그램 맨 위 COLOR 에서 바꿔요.', 'The biggest blob of the taught color: (count, x, y, width, height). A count of 0 means none is seen. Change the color in COLOR at the top of the OpenMV program.'),
        code: 'count, x, y, w, h = cam.blob()\nif count > 0 and x < 140:\n    print("left")',
        needs: [MV],
        tags: 'openmv 색 물체 공 찾기',
      },
      {
        sig: 'cam.line()',
        keys: ['OpenMV.line'],
        text: L('바닥의 검은 선 — (찾음, 각도, 위치). 각도는 −90 ~ 90(0 이 곧게 앞), 위치는 화면 가운데에서 −160 ~ 160. 찾음이 0 이면 선이 없어요.', 'The dark line on the floor: (found, angle, offset). The angle is -90 to 90 (0 points straight ahead); the offset is -160 to 160 from the middle. found is 0 when there is no line.'),
        code: 'found, angle, offset = cam.line()\nif found:\n    print(angle, offset)',
        needs: [MV],
        tags: 'openmv 라인 선 따라가기 트레이싱',
      },
      {
        sig: 'cam.tag()',
        keys: ['OpenMV.tag'],
        text: L('AprilTag(tag36h11) — (번호, x, y, 각도). 안 보이면 번호가 −1.', 'An AprilTag (tag36h11): (number, x, y, angle). The number is -1 when none is seen.'),
        code: 'number, x, y, angle = cam.tag()\nif number == 3:\n    print("tag 3")',
        needs: [MV],
        tags: 'openmv 에이프릴태그 apriltag 표식 번호',
      },
      {
        sig: 'cam.read()',
        keys: ['OpenMV.read'],
        text: L('OpenMV 프로그램의 my_values( ) 에서 내가 정한 숫자 8개(−32768 ~ 32767)를 받아요. 얼굴 · QR · 내가 만든 비전 처리 결과를 보낼 때 써요.', 'Reads the 8 numbers (-32768 to 32767) you set in my_values( ) of the OpenMV program, for faces, QR codes or your own vision code.'),
        code: 'values = cam.read()\nprint(values[0], values[1])',
        needs: [MV],
        tags: 'openmv 내 값 직접',
      },
      {
        sig: 'cam.victim()',
        keys: ['OpenMV.victim'],
        text: L('레스큐 메이즈 피해자 — (찾음, 종류, 상태, x). 종류 1 스마일 · 2 동심원(인지 피해자), 상태 2 다침 · 1 안정 · 0 다치지 않음, x 는 0 ~ 320. 찾음이 0 이면 안 보여요. 매트에서는 낮은 포트의 OpenMV 가 로봇 오른쪽, 다음 것이 왼쪽 벽을 봐요.', 'A Rescue Maze victim: (found, kind, state, x). kind 1 is a smiley and 2 is a ring (cognitive) victim; state 2 is harmed, 1 stable and 0 unharmed; x is 0 to 320. found is 0 when none is seen. On the mat the OpenMV on the lower port looks at the wall on the robot\'s right and the next one at the left.'),
        code: 'found, kind, state, x = cam.victim()\nif found:\n    print(kind, state)',
        needs: [MV],
        tags: 'openmv 피해자 레스큐 메이즈 victim 스마일 동심원',
      },
    ],
  },
  {
    id: 'brick',
    name: L('화면 · 소리 · 버튼', 'Screen, sound, buttons'),
    items: [
      {
        sig: L('print(값, …)', 'print(value, …)'),
        keys: ['builtin.print', 'Screen.print'],
        text: L('EV3 화면에 한 줄씩 찍어요(한 줄에 22글자쯤, 12줄). ev3.screen.print 도 같아요. 영어 · 숫자만 보여요.', 'Writes a line on the EV3 screen (about 22 characters, 12 lines). ev3.screen.print does the same. English letters, numbers and symbols only.'),
        code: 'print("Hello", 123)',
        tags: '출력 글자 디스플레이',
      },
      {
        sig: 'ev3.screen.draw_text(x, y, text)',
        keys: ['Screen.draw_text'],
        text: L('화면의 정한 자리에 글을 써요. 화면은 가로 178 · 세로 128 점이고 왼쪽 위가 (0, 0).', 'Writes text at a position. The screen is 178 by 128 pixels and the top left is (0, 0).'),
        code: 'ev3.screen.draw_text(40, 50, "EV3")',
        needs: [EV3],
        tags: '글자 좌표',
      },
      {
        sig: 'ev3.screen.draw_line · draw_box · draw_circle · draw_pixel',
        keys: ['Screen.draw_line', 'Screen.draw_box', 'Screen.draw_circle', 'Screen.draw_pixel'],
        text: L('선(두 끝) · 네모(왼쪽 위, 오른쪽 아래) · 동그라미(가운데, 반지름) · 점을 그려요. fill=True 면 안을 채우고, color=Color.WHITE 면 지워요.', 'Draws a line (two ends), a box (top left, bottom right), a circle (center, radius) or a dot. fill=True fills the shape; color=Color.WHITE erases.'),
        code: 'ev3.screen.draw_line(0, 0, 177, 127)\nev3.screen.draw_box(20, 20, 60, 50)\nev3.screen.draw_circle(100, 60, 20, fill=True)\nev3.screen.draw_pixel(5, 5)',
        needs: [EV3],
        tags: '그림 그리기 선 사각형 원 점',
      },
      {
        sig: 'ev3.screen.clear()',
        keys: ['Screen.clear'],
        text: L('화면을 지우고 print 를 첫 줄부터 다시 시작해요.', 'Clears the screen; print starts again from the first line.'),
        code: 'ev3.screen.clear()',
        needs: [EV3],
        tags: '지우기',
      },
      {
        sig: 'ev3.screen.load_image(name) · draw_image(x, y, name)',
        keys: ['Screen.load_image', 'Screen.draw_image'],
        text: L('그림 파일을 보여 줘요. load_image 는 화면을 지우고 가운데에, draw_image 는 정한 자리에 그려요. 그림은 이 컴퓨터의 EV3 Lab 에서 가져온 것을 쓰고, 프로그램에 쓴 것만 함께 보내요.', 'Shows an image file. load_image clears the screen and centers it; draw_image puts it at a position. Images come from EV3 Lab on this computer, and only the ones you use are sent.'),
        code: 'ev3.screen.load_image("Neutral")\nwait(2000)',
        needs: [EV3],
        tags: '그림 이미지 파일 사진 얼굴 눈 rgf ImageFile',
        media: 'rgf',
      },
      {
        sig: 'ev3.speaker.play_file(name)',
        keys: ['Speaker.play_file'],
        text: L('소리 파일을 끝까지 틀어요. 소리는 이 컴퓨터의 EV3 Lab 에서 가져온 것을 쓰고, 프로그램에 쓴 것만 함께 보내요. 다른 일과 함께 틀려면 Thread 안에 넣어요.', 'Plays a sound file to the end. Sounds come from EV3 Lab on this computer, and only the ones you use are sent. To play it alongside other work, put it in a Thread.'),
        code: 'ev3.speaker.play_file("Hello")',
        needs: [EV3],
        tags: '소리 파일 음성 말하기 효과음 rsf SoundFile',
        media: 'rsf',
      },
      {
        sig: 'ev3.speaker.beep(frequency, duration)',
        keys: ['Speaker.beep'],
        text: L('삐 소리를 내요. 높이(Hz)와 길이(밀리초)를 정할 수 있어요 — 440 이 "라".', 'Beeps. You can set the pitch (Hz) and length (milliseconds); 440 is the note A.'),
        code: 'ev3.speaker.beep()\nev3.speaker.beep(440, 500)',
        needs: [EV3],
        tags: '소리 음 삐',
      },
      {
        sig: 'ev3.speaker.play_notes(notes, tempo)',
        keys: ['Speaker.play_notes'],
        text: L("악보를 연주해요. 'C4/4' 는 4옥타브 도 · 4분음표, 'F#4/8' 은 파# · 8분음표, 'R/4' 는 쉼표예요.", "Plays a tune. 'C4/4' is C in octave 4 as a quarter note, 'F#4/8' is an eighth note, and 'R/4' is a rest."),
        code: 'ev3.speaker.play_notes(["C4/4", "E4/4", "G4/2"], tempo=120)',
        needs: [EV3],
        tags: '음악 노래 멜로디',
      },
      {
        sig: 'ev3.speaker.set_volume(volume)',
        keys: ['Speaker.set_volume'],
        text: L('소리 크기를 0 ~ 100 으로 정해요.', 'Sets the volume from 0 to 100.'),
        code: 'ev3.speaker.set_volume(80)',
        needs: [EV3],
        tags: '볼륨',
      },
      {
        sig: 'ev3.light.on(color) · off()',
        keys: ['Light.on', 'Light.off'],
        text: L('버튼 둘레 불빛이에요. 초록 · 빨강 · 주황만 돼요.', 'The light around the buttons. Only green, red and orange are available.'),
        code: 'ev3.light.on(Color.RED)\nwait(500)\nev3.light.off()',
        needs: [EV3],
        tags: '표시등 led 불',
      },
      {
        sig: 'ev3.buttons.pressed()',
        keys: ['Buttons.pressed'],
        text: L('지금 눌린 브릭 버튼들이에요 — Button.UP · DOWN · LEFT · RIGHT · CENTER 가 들었는지 in 으로 봐요.', 'The brick buttons being pressed now. Use in to check for Button.UP, DOWN, LEFT, RIGHT or CENTER.'),
        code: 'while Button.CENTER not in ev3.buttons.pressed():\n    wait(10)',
        needs: [EV3],
        tags: '브릭 버튼 가운데',
      },
      {
        sig: 'print(…, end=\'\')',
        keys: [],
        text: L('줄을 바꾸지 않고 다음 print 가 이어서 써요.', 'Stays on the same line so the next print continues there.'),
        code: 'for k in range(5):\n    print(k, end=\' \')\nprint(\'go\')',
        tags: '줄바꿈 이어서 한 줄',
      },
      {
        sig: 'Font(size) · ev3.screen.set_font(font)',
        keys: ['Font', 'Screen.set_font'],
        text: L('글자 크기를 바꿔요. EV3 에 들어 있는 두 가지만 돼요 — size 가 14 보다 작으면 작은 글자, 14 이상이면 큰 글자.', 'Changes the text size. Only the two fonts inside the EV3 work: size below 14 is small, 14 or more is big.'),
        code: 'ev3.screen.set_font(Font(size=24))\nprint("BIG")\nev3.screen.set_font(Font(size=10))\nprint("small")',
        needs: [EV3],
        tags: '글꼴 폰트 크게 글자 크기',
      },
      {
        sig: 'ev3.battery.voltage() · current()',
        keys: ['Battery.voltage', 'Battery.current'],
        text: L('배터리 전압(밀리볼트)과 쓰고 있는 전류(밀리암페어)예요. 새 건전지는 9000, 충전지는 8000 쯤이고 7000 아래면 힘이 약해져요.', 'Battery voltage (millivolts) and current (milliamperes). About 9000 with new batteries and 8000 with the rechargeable pack; below 7000 the robot gets weak.'),
        code: 'if ev3.battery.voltage() < 7000:\n    print("low battery")',
        needs: [EV3],
        tags: '배터리 건전지 전압',
      },
      {
        sig: 'DataLog(\'time\', \'angle\', name=\'log\')',
        keys: ['DataLog', 'DataLog.log'],
        text: L('브릭 안의 파일에 값을 한 줄씩 적어요(log.csv). 첫 줄에는 칸 이름이 들어가고, 프로그램을 다시 돌리면 새로 써요. append=True 면 이어 써요.', 'Writes values line by line to a file on the brick (log.csv). The first line holds the column names. Each run starts over unless you add append=True.'),
        code: 'log = DataLog(\'i\', \'square\', name=\'numbers\')\nfor k in range(5):\n    log.log(k, k * k)',
        tags: '기록 파일 저장 엑셀 csv 데이터',
      },
    ],
  },
  {
    id: 'time',
    name: L('시간', 'Time'),
    items: [
      {
        sig: 'wait(time)',
        keys: ['tools.wait', 'time.sleep'],
        text: L('밀리초만큼 기다려요(1000 = 1초). 초로 쓰려면 import time 뒤에 time.sleep(1.5).', 'Waits in milliseconds (1000 = 1 second). For seconds, use import time and time.sleep(1.5).'),
        code: 'wait(1000)',
        tags: '기다리기 대기 초 sleep',
      },
      {
        sig: 'StopWatch() — time() · reset() · pause() · resume()',
        keys: ['StopWatch', 'StopWatch.time', 'StopWatch.reset', 'StopWatch.pause', 'StopWatch.resume', 'time.time'],
        text: L('스톱워치예요. time() 은 지난 시간(밀리초). 잠깐 멈추고(pause) 이어 갈(resume) 수 있어요.', 'A stopwatch. time() gives the elapsed milliseconds. You can pause and resume it.'),
        code: 'watch.reset()\nwhile watch.time() < 3000:\n    wait(10)\nprint(watch.time())',
        needs: [W],
        tags: '타이머 시간 재기',
      },
      {
        sig: 'sys.exit()',
        keys: ['sys.exit'],
        text: L('프로그램을 바로 끝내요. 돌던 모터도 멈추고, 함께 돌던 Thread 도 끝나요. 맨 위에 import sys 가 있어야 해요.', 'Ends the program right away. Motors stop and running Threads end too. Needs import sys at the top.'),
        code: 'import sys\nprint("끝")\nsys.exit()',
        tags: '끝내기 멈추기 종료 프로그램 끝 exit stop',
      },
    ],
  },
  {
    id: 'flow',
    name: L('흐름 · 함수', 'Flow and functions'),
    items: [
      {
        sig: 'if … elif … else',
        keys: [],
        text: L('조건에 따라 다른 일을 해요. 조건 끝에 : 를 붙이고 안쪽 줄은 빈칸 4개로 들여써요.', 'Does different things depending on a condition. End the condition with : and indent the inside by 4 spaces.'),
        code: 'n = 5\nif n > 10:\n    print("big")\nelif n > 3:\n    print("middle")\nelse:\n    print("small")',
        tags: '조건 만약 스위치',
      },
      {
        sig: L('while 조건:', 'while condition:'),
        keys: [],
        text: L('조건이 참인 동안 되풀이해요. while True: 는 끝없이 — break 로 빠져나오고, continue 는 처음으로 돌아가요.', 'Repeats while the condition is true. while True: repeats forever; break leaves the loop and continue jumps back to the top.'),
        code: 'n = 0\nwhile True:\n    n += 1\n    if n == 5:\n        break\nprint(n)',
        tags: '반복 루프 무한',
      },
      {
        sig: 'for i in range(n):',
        keys: ['builtin.range'],
        text: L('정한 횟수만큼 되풀이해요. i 는 0 부터 n−1 까지. range(시작, 끝, 간격)도 돼요.', 'Repeats a set number of times. i goes from 0 to n-1. range(start, stop, step) works too.'),
        code: 'for i in range(3):\n    print(i)',
        tags: '반복 횟수 루프',
      },
      {
        sig: L('def 이름(값):', 'def name(value):'),
        keys: [],
        text: L('자주 쓰는 일을 묶어 이름을 붙여요(내 블록과 같음). return 으로 값 하나를 돌려줘요.', 'Gives a name to steps you use often, like a My Block. return gives back one value.'),
        code: 'def double(x):\n    return x * 2\n\nprint(double(21))',
        tags: '함수 내블록 마이블록',
      },
      {
        sig: L('재귀 — 자기를 다시 부르기', 'Recursion: a function that calls itself'),
        keys: [],
        text: L('함수가 자기 자신을 다시 불러요. 멈추는 조건(if)을 꼭 넣어요. 너무 깊어지면 화면에 RecursionError 가 나오고 프로그램이 멈춰요. while 이나 for 보다 느려요.', 'A function that calls itself. Always include a condition that stops it. If it goes too deep, the screen shows RecursionError and the program stops. It is slower than while or for.'),
        code: 'def fact(n):\n    if n <= 1:\n        return 1\n    return n * fact(n - 1)\n\nprint(fact(5))',
        tags: '재귀 함수 되부르기 recursion 팩토리얼 하노이 피보나치',
      },
      {
        sig: 'lambda x: …',
        keys: [],
        text: L('한 줄짜리 작은 함수예요. 이름을 붙여 쓰거나 sorted 의 key 에 바로 넣어요.', 'A tiny one-line function. Give it a name, or pass it straight to key in sorted.'),
        code: 'half = lambda x: x / 2\nprint(half(9))',
        tags: '람다 함수 한 줄',
      },
      {
        sig: L('global 변수', 'global variable'),
        keys: [],
        text: L('함수 안에서 바깥 변수를 바꾸려면 global 로 적어 줘요.', 'Write global to change an outside variable from inside a function.'),
        code: 'score = 0\n\ndef add():\n    global score\n    score += 1\n\nadd()\nprint(score)',
        tags: '전역 변수',
      },
      {
        sig: L('함수 안의 함수 · nonlocal', 'Function inside a function, nonlocal'),
        keys: [],
        text: L('함수 안에서만 쓰는 작은 함수를 그 안에 만들어요. 바깥 함수의 변수를 그대로 읽을 수 있고, 바꾸려면 nonlocal 로 적어 줘요.', 'Makes a small helper that only its outer function uses. It can read the outer variables; write nonlocal to change them.'),
        code: 'def count_up(times):\n    n = 0\n    def add():\n        nonlocal n\n        n += 1\n    for i in range(times):\n        add()\n    return n\n\nprint(count_up(3))',
        tags: '중첩 함수 내부 함수 안쪽 함수 nested',
      },
      {
        sig: L('함수를 돌려주는 함수', 'Function that returns a function'),
        keys: [],
        text: L('안에서 만든 함수를 return 이름 으로 돌려줘요(괄호 없이). 돌려받은 함수는 만들 때 받은 값을 기억해요.', 'Returns the inner function by its name, without parentheses. It remembers the values it was made with.'),
        code: 'def times(k):\n    def f(x):\n        return x * k\n    return f\n\ntriple = times(3)\nten = times(10)\nprint(triple(4), ten(4))',
        tags: '클로저 closure 중첩 함수',
      },
      {
        sig: 'for … else · while … else',
        keys: [],
        text: L('else 는 break 없이 끝까지 돌았을 때만 해요. 찾아보고 없을 때 할 일을 적기 좋아요.', 'The else part runs only when the loop finished without break. Handy for "not found".'),
        code: 'for n in [4, 6, 9]:\n    if n % 2 == 1:\n        print(\'odd\', n)\n        break\nelse:\n    print(\'all even\')',
        tags: '반복 찾기 없으면 break',
      },
      {
        sig: 'match … case',
        keys: [],
        text: L('값에 따라 갈라져요(스위치와 같음). | 는 "또는", _ 는 나머지 모두예요. (이름, 값) 묶음을 나눠 받을 수도 있어요.', 'Chooses by value, like a switch. | means or, and _ matches everything else. It can also take tuples apart.'),
        code: 'order = (\'turn\', 90)\nmatch order:\n    case (\'stop\', _):\n        print(\'stop\')\n    case (\'turn\', amount):\n        print(\'turn\', amount)\n    case _:\n        print(\'?\')',
        tags: '스위치 switch 경우 갈라지기',
      },
      {
        sig: 'while (x := …) < 10:',
        keys: [],
        text: L(':= 는 값을 변수에 넣으면서 그 값을 바로 써요. 센서 값을 한 번만 읽고 조건과 안쪽에서 함께 쓸 때 좋아요.', ':= stores a value and uses it at the same time. Good for reading a sensor once and using it in both the condition and the body.'),
        code: 'while (light := color.reflection()) > 90:\n    print(light)\n    wait(100)',
        needs: [C],
        tags: '바다코끼리 대입 walrus',
      },
    ],
  },
  {
    id: 'thread',
    name: L('동시 실행', 'At the same time'),
    items: [
      {
        sig: 'Thread(target, args, daemon)',
        keys: ['Thread', 'Thread.start', 'Thread.join', 'Thread.is_alive'],
        text: L('함수를 다른 일과 동시에 돌려요. target 에는 함수 이름만(괄호 없이), 넘길 값은 args=(1, 2) 처럼 넣어요. start() 로 시작하고 join() 은 끝날 때까지 기다려요. 모두 끝나야 프로그램이 끝나는데, daemon=True 인 일은 기다리지 않아요.', 'Runs a function at the same time as the rest. Give target just the function name (no parentheses) and pass values with args=(1, 2). start() begins it and join() waits for it. The program ends when all of them are done, except those with daemon=True.'),
        code: 'def blink(times):\n    for i in range(times):\n        ev3.light.on(Color.RED)\n        wait(300)\n        ev3.light.off()\n        wait(300)\n\nt = Thread(target=blink, args=(5,))\nt.start()\nfor i in range(3):\n    print(i)\n    wait(500)\nt.join()',
        needs: [EV3],
        tags: '스레드 병렬 동시에 함께 멀티태스킹 thread',
      },
      {
        sig: L('달리면서 노래하기', 'Drive and play at once'),
        keys: [],
        text: L('로봇이 네모를 그리는 동안 음악이 되풀이돼요. 한 모터를 두 곳에서 함께 움직이지 않게 해 주세요.', 'Music repeats while the robot drives a square. Avoid moving the same motor from two places at once.'),
        code: "def music():\n    while True:\n        ev3.speaker.play_notes(['C4/4', 'E4/4', 'G4/2'])\n\nThread(target=music, daemon=True).start()\nfor i in range(4):\n    robot.straight(200)\n    robot.turn(90)",
        needs: [EV3, ...ROBOT],
        tags: '음악 동시 병렬',
      },
    ],
  },
  {
    id: 'message',
    name: L('브릭끼리 메시지', 'Messages between bricks'),
    items: [
      {
        sig: 'BluetoothMailboxServer() — wait_for_connection()',
        keys: ['BluetoothMailboxServer', 'BluetoothMailboxServer.wait_for_connection', 'TextMailbox', 'TextMailbox.wait', 'TextMailbox.wait_new', 'TextMailbox.read', 'TextMailbox.send'],
        text: L('브릭 두 대 가운데 기다리는 쪽이에요. 먼저 두 브릭을 브릭 메뉴에서 블루투스로 한 번 짝지어 두세요. 두 브릭에서 상자 이름을 똑같이 적고, 이쪽 프로그램을 먼저 시작해요.', 'The brick that waits. Pair the two bricks once in the brick menu first. Use the same mailbox name on both, and start this program first.'),
        code: 'server = BluetoothMailboxServer()\ninbox = TextMailbox(\'hello\', server)\nserver.wait_for_connection()\nprint(inbox.wait_new())\ninbox.send(\'got it\')',
        tags: '블루투스 통신 메시지 서버 받기',
      },
      {
        sig: 'BluetoothMailboxClient() — connect(\'EV3\')',
        keys: ['BluetoothMailboxClient', 'BluetoothMailboxClient.connect'],
        text: L('이어 주는 쪽이에요. connect 에는 상대 브릭의 이름을 넣어요.', 'The brick that connects. Give connect the name of the other brick.'),
        code: 'client = BluetoothMailboxClient()\noutbox = TextMailbox(\'hello\', client)\nclient.connect(\'EV3\')\noutbox.send(\'hi\')\nprint(outbox.wait_new())',
        tags: '블루투스 통신 메시지 보내기 연결',
      },
      {
        sig: 'NumericMailbox(\'name\', server) · LogicMailbox',
        keys: ['NumericMailbox', 'NumericMailbox.send', 'NumericMailbox.read', 'NumericMailbox.wait', 'NumericMailbox.wait_new', 'LogicMailbox', 'LogicMailbox.send', 'LogicMailbox.read', 'LogicMailbox.wait', 'LogicMailbox.wait_new'],
        text: L('숫자 · 참/거짓을 주고받는 상자예요. read 는 마지막에 온 값, wait_new 는 새로 올 때까지 기다렸다가 그 값을 줘요.', 'Mailboxes for numbers and True/False. read gives the last value received; wait_new waits for a new one.'),
        code: 'link = BluetoothMailboxServer()\nspeed_box = NumericMailbox(\'speed\', link)\nstop_box = LogicMailbox(\'stop\', link)\nlink.wait_for_connection()\nspeed_box.send(200)\nstop_box.send(False)\nprint(speed_box.read(), stop_box.read())',
        tags: '블루투스 숫자 참거짓 메시지',
      },
    ],
  },
  {
    id: 'data',
    name: L('숫자 · 글자 · 목록 · 사전', 'Numbers, text, lists, dictionaries'),
    items: [
      {
        sig: '+  −  *  /  //  %  **',
        keys: [],
        text: L('/ 는 나누기(소수), // 는 몫, % 는 나머지, ** 는 거듭제곱이에요. 비교는 ==  !=  <  >  <=  >= , 묶을 때는 and · or · not.', '/ divides (with decimals), // gives the whole part, % the remainder and ** a power. Compare with == != < > <= >= and combine with and, or, not.'),
        code: 'print(7 / 2, 7 // 2, 7 % 2, 2 ** 3)',
        tags: '계산 연산 비교 나머지',
      },
      {
        sig: L("f'…{값}…'", "f'…{value}…'"),
        keys: ['builtin.str'],
        text: L('글자 안에 값을 끼워 넣어요. {x:.1f} 는 소수 첫째 자리까지(0 ~ 4자리), {n:03d} 는 007 처럼 0 을 채워 세 자리, {s:>5} 는 다섯 칸에 오른쪽 맞춤(<  왼쪽 · ^ 가운데), {n:+d} 는 부호까지. str(값)은 값을 글자로 바꿔요.', 'Puts values inside text. {x:.1f} shows one decimal (0 to 4), {n:03d} fills with zeros like 007, {s:>5} right-aligns in five spaces (< left, ^ centre) and {n:+d} shows the sign. str(value) turns a value into text.'),
        code: 'speed = 12.345\nn = 7\nprint(f"speed {speed:.1f}")\nprint(f"{n:03d} {n:>5}")',
        tags: '문자열 포맷 글자 자리 맞춤 0 채우기 너비 format',
      },
      {
        sig: "s.split( ) · ','.join(a)",
        keys: ['str.split', 'str.join'],
        text: L("split 은 글자를 나눠 목록으로 만들어요. 비워 두면 빈칸에서, split(',') 은 쉼표에서 나눠요. join 은 반대로 글자 목록을 이어요. 숫자 목록은 [str(n) for n in a] 로 바꿔 이어요.", 'split cuts text into a list: at spaces when empty, or at commas with split(\',\'). join does the opposite and glues a list of text together. For numbers use [str(n) for n in a] first.'),
        code: "cmd, num = 'left 90'.split()\nprint(cmd, int(num) + 1)\nprint('-'.join(['a', 'b', 'c']))",
        tags: '문자열 나누기 쪼개기 잇기 합치기',
      },
      {
        sig: 's.upper() · lower() · strip() · replace(a, b)',
        keys: ['str.upper', 'str.lower', 'str.strip', 'str.lstrip', 'str.rstrip', 'str.replace'],
        text: L('upper 는 대문자로, lower 는 소문자로, strip 은 앞뒤 빈칸을 없애고(lstrip 앞만 · rstrip 뒤만), replace 는 글자를 바꿔요. 원래 글자는 그대로이고 새 글자를 돌려줘요. 글자 하나는 127자까지예요.', 'upper and lower change the case, strip removes spaces at both ends (lstrip left, rstrip right) and replace swaps text. The original stays the same; a new text is returned. Text can hold up to 127 characters.'),
        code: "s = ' Go Left '\ns = s.strip()\nprint(s.upper(), s.replace('Left', 'Right'))",
        tags: '문자열 대문자 소문자 공백 바꾸기',
      },
      {
        sig: 's.find(x) · count(x) · startswith(x) · x in s',
        keys: ['str.find', 'str.count', 'str.startswith', 'str.endswith', 'str.isdigit', 'str.isalpha'],
        text: L("'a' in s 는 들어 있는지, find 는 처음 나오는 자리(없으면 -1), count 는 몇 번 나오는지, startswith · endswith 는 그 글자로 시작 · 끝나는지 봐요. isdigit 은 모두 숫자인지, isalpha 는 모두 영어 글자인지 봐요. for c in s 로 한 자씩 꺼낼 수 있어요.", "'a' in s checks whether text is inside, find gives its first position (-1 if missing) and count how many times it appears. startswith and endswith check the ends, isdigit whether all are digits and isalpha whether all are English letters. for c in s goes letter by letter."),
        code: "s = 'go 100'\nif s.startswith('go'):\n    print(s.find('1'), s.count('0'))\nfor c in 'abc':\n    print(c)",
        tags: '문자열 찾기 포함 세기 시작 끝 숫자인지',
      },
      {
        sig: "s.zfill(3) · ljust · rjust · center · '-' * 10",
        keys: ['str.zfill', 'str.ljust', 'str.rjust', 'str.center', 'str.format'],
        text: L("zfill 은 앞을 0 으로, rjust · ljust · center 는 빈칸을 채워 너비를 맞춰요. '-' * 10 은 같은 글자를 열 번 이어요. '{} 점'.format(5) 도 되지만 f'…' 이 더 쉬워요.", "zfill pads with zeros; rjust, ljust and center pad with spaces to a width. '-' * 10 repeats text ten times. '{} points'.format(5) works too, but f'…' is easier."),
        code: "print('7'.zfill(3), 'ab'.rjust(5), 'ab'.center(6, '*'))\nprint('-' * 10)",
        tags: '문자열 너비 맞춤 0 채우기 되풀이 곱하기',
      },
      {
        sig: 'abs · min · max · sum · round · int · float',
        keys: ['builtin.abs', 'builtin.min', 'builtin.max', 'builtin.sum', 'builtin.round', 'builtin.int', 'builtin.float', 'builtin.bool'],
        text: L('절댓값 · 가장 작은/큰 값 · 합 · 반올림 · 정수로 · 소수로 바꾸기예요.', 'Absolute value, smallest, largest, total, rounding, and turning into whole or decimal numbers.'),
        code: 'print(abs(-5), min(3, 1), max(3, 1), round(2.6), int(3.9))',
        tags: '절댓값 최소 최대 합계 반올림 정수 변환',
      },
      {
        sig: '[a, b, …]',
        keys: ['builtin.len', 'list.append', 'list.pop', 'list.clear', 'builtin.any'],
        text: L('숫자나 글자 여러 개를 담는 목록이에요(한 목록에는 한 종류만). 첫째가 0번, 마지막은 −1번. append 로 뒤에 더하고 pop() 은 마지막, pop(0) 은 첫째를 꺼내요. len 은 개수, 있는지는 in 으로 봐요.', 'A list that holds several numbers or pieces of text (one kind per list). The first is item 0 and the last is -1. append adds to the end, pop() takes out the last and pop(0) the first. len counts them and in checks whether something is there.'),
        code: 'values = [3, 1, 2]\nvalues.append(10)\nvalues[0] = 7\nfor v in values:\n    print(v)\nprint(len(values), values[-1])',
        tags: '리스트 배열',
      },
      {
        sig: 'a.insert(i, x) · remove(x) · index(x) · count(x)',
        keys: ['list.insert', 'list.extend', 'list.remove', 'list.reverse', 'list.index', 'list.count', 'list.copy'],
        text: L('insert 는 i 번 자리에 끼워 넣고, remove 는 그 값을 처음 나온 것 하나만 빼요(없으면 그냥 지나가요). index 는 몇 번 자리에 있는지(없으면 -1), count 는 몇 개인지. extend 는 다른 목록을 뒤에 붙이고, reverse 는 거꾸로 뒤집고, copy 는 하나 더 만들어요. 두 목록이 같은지는 == 로 봐요.', 'insert puts a value at position i and remove takes out the first match (nothing happens if it is missing). index gives its position (-1 if missing) and count how many there are. extend adds another list to the end, reverse flips the list and copy makes another one. Compare two lists with ==.'),
        code: "a = [3, 1, 2]\na.insert(1, 9)\na.remove(3)\na.reverse()\nprint(a, a.index(9), a.count(1))\nprint(a == [2, 1, 9])",
        tags: '리스트 끼워 넣기 빼기 찾기 세기 뒤집기 비교',
      },
      {
        sig: 'for i, x in enumerate(a)',
        keys: ['builtin.enumerate', 'builtin.zip', 'builtin.reversed'],
        text: L('enumerate 는 순번과 값을 함께, zip 은 두 목록에서 하나씩 짝지어, reversed 는 뒤에서부터 꺼내요. 순번을 1 부터 세려면 enumerate(a, 1). 짧은 목록이 끝나면 zip 도 끝나요. for 나 한 줄 목록에서 써요.', 'enumerate gives the position and the value together, zip pairs up items from two lists, and reversed goes from the end. Use enumerate(a, 1) to count from 1. zip stops at the shorter list. Use them in a for loop or a one-line list.'),
        code: "moves = ['go', 'left']\nwaits = [500, 200]\nfor i, move in enumerate(moves):\n    print(i, move)\nfor move, ms in zip(moves, waits):\n    print(move, ms)",
        tags: '순번 번호 짝 함께 거꾸로 되풀이 반복',
      },
      {
        sig: L('map(함수, 목록) · filter(함수, 목록)', 'map(function, list) · filter(function, list)'),
        keys: ['builtin.map', 'builtin.filter', 'builtin.all'],
        text: L('map 은 목록의 값마다 함수를 불러 새 목록을, filter 는 함수가 참인 값만 모은 목록을 만들어요. 글자를 나눠 숫자로 바꿀 때 편해요. all 은 모두 참인지, any 는 하나라도 참인지 봐요.', 'map calls a function on every item and makes a new list; filter keeps only the items for which the function is true. Handy for turning split text into numbers. all checks whether everything is true and any whether at least one is.'),
        code: "a = list(map(int, '3 1 2'.split()))\nbig = list(filter(lambda n: n > 1, a))\nprint(a, big, all(n > 0 for n in a))",
        tags: '숫자로 바꾸기 거르기 모두 하나라도',
      },
      {
        sig: '(a, b) · x, y = f()',
        keys: [],
        text: L('튜플은 값을 묶어 두는 것이에요. 종류가 달라도 되고, 만든 뒤에는 바꿀 수 없어요. 함수에서 return a, b 로 값을 여러 개 돌려주고 x, y = f() 로 한 번에 받아요.', 'A tuple groups values together. They may be different kinds, and a tuple cannot be changed once made. Return several values from a function with return a, b and receive them with x, y = f().'),
        code: "def check(v):\n    return v * 2, v > 10\ntwice, over = check(30)\nprint(twice, over)\npos = (5, 'left')\nprint(pos[1])",
        tags: '튜플 묶음 여러 개 돌려주기 반환 return',
      },
      {
        sig: 'a[1:3] · a[::-1] · a + b',
        keys: ['builtin.list'],
        text: L('목록이나 글자를 잘라 내요. a[1:3] 은 1번부터 3번 앞까지, a[:2] 는 앞의 두 개, a[-2:] 는 뒤의 두 개, a[::-1] 은 거꾸로. 목록끼리는 + 로 이어 붙이고, list(range(5)) 는 [0, 1, 2, 3, 4] 예요.', 'Cuts out part of a list or text. a[1:3] goes from item 1 up to (not including) 3, a[:2] is the first two, a[-2:] the last two and a[::-1] reversed. Join lists with +, and list(range(5)) gives [0, 1, 2, 3, 4].'),
        code: 'a = [5, 1, 4, 2]\nprint(a[1:3], a[-2:], a[::-1])\nprint(a + [7, 8])',
        tags: '자르기 슬라이스 거꾸로 뒤집기 이어 붙이기',
      },
      {
        sig: L('[식 for x in 목록 if 조건]', '[expression for x in list if condition]'),
        keys: [],
        text: L('한 줄로 새 목록을 만들어요. if 를 붙이면 맞는 것만 담아요. 센서를 여러 번 재서 평균을 낼 때 편해요.', 'Builds a new list in one line. Add if to keep only matching items. Handy for averaging several sensor readings.'),
        code: 'squares = [x * x for x in range(5)]\nbig = [x for x in squares if x > 3]\nprint(squares, big)',
        tags: '리스트 컴프리헨션 내포 거르기 평균',
      },
      {
        sig: 'sorted(a, key, reverse) · a.sort()',
        keys: ['builtin.sorted', 'list.sort'],
        text: L('작은 것부터 차례로 늘어놓아요. reverse=True 는 큰 것부터. key 에 함수를 넣으면 그 값을 기준으로 해요. sorted 는 새 목록을, sort 는 그 목록 자체를 바꿔요.', 'Puts items in order, smallest first; reverse=True starts with the largest. key takes a function to sort by. sorted gives a new list; sort changes the list itself.'),
        code: 'a = [5, -1, 4, -2]\nprint(sorted(a))\nprint(sorted(a, key=lambda v: abs(v), reverse=True))',
        tags: '정렬 순서 가운데 값 중간값',
      },
      {
        sig: "{'a': 1, 'b': 2}",
        keys: ['builtin.dict', 'dict.get', 'dict.pop', 'dict.update', 'dict.clear'],
        text: L("이름표를 붙여 값을 담는 사전이에요. d['키'] 로 꺼내고 d['키'] = 값 으로 넣거나 바꿔요. 있는지는 '키' in d, 없을 수도 있으면 d.get('키', 0) 처럼 대신 쓸 값을 적어요. 지우기는 del d['키']. 키끼리, 값끼리는 같은 종류여야 해요.", "A dictionary stores values under labels. Read one with d['key'] and add or change it with d['key'] = value. Check with 'key' in d, or use d.get('key', 0) to give a fallback. Remove one with del d['key']. All keys must be one kind, and all values one kind."),
        code: "speeds = {'slow': 100, 'fast': 500}\nspeeds['mid'] = 300\nprint(speeds['fast'], speeds.get('none', 0))\nif 'slow' in speeds:\n    print(len(speeds))",
        tags: '딕셔너리 딕트 dict 사전 키 값 이름표',
      },
      {
        sig: 'for k, v in d.items()',
        keys: ['dict.items', 'dict.keys', 'dict.values'],
        text: L('사전에서 키와 값을 하나씩 꺼내요. 키만이면 for k in d, 값만이면 d.values() 를 써요. 두 목록으로 사전을 만들 때는 dict(zip(키, 값)).', 'Goes through a dictionary one key and value at a time. Use for k in d for the keys only, or d.values() for the values only. dict(zip(a, b)) builds a dictionary from two lists.'),
        code: "names = {Color.RED: 'stop', Color.GREEN: 'go'}\nfor key, text in names.items():\n    print(key, text)",
        tags: '딕셔너리 되풀이 반복 키 값 색 이름',
      },
      {
        sig: '{a, b, …} · set()',
        keys: ['builtin.set', 'set.add', 'set.remove', 'set.discard', 'set.update', 'set.clear'],
        text: L("같은 값을 한 번만 담는 집합이에요. 중복을 없애거나 이미 나온 값인지 볼 때 써요. add 로 넣고 discard 로 빼요. 빈 집합은 set() 이에요({ } 는 빈 사전). a | b 는 합친 것, a & b 는 둘 다 있는 것, a - b 는 a 에만 있는 것. 차례가 없어서 순번은 못 쓰고, 차례대로 보려면 sorted(s) 를 써요.", 'A set keeps each value only once. Use it to drop repeats or to check whether a value was already seen. add puts one in and discard takes it out. An empty set is set() ({ } is an empty dictionary). a | b joins two sets, a & b keeps what is in both, and a - b what is only in a. A set has no order, so there is no index; use sorted(s) to go in order.'),
        code: 'found = set()\nfor n in [3, 1, 3, 2, 1]:\n    found.add(n)\nprint(len(found), 3 in found)\nprint(sorted(found | {7, 8}))',
        tags: '집합 셋 set 중복 없애기 합집합 교집합 차집합',
      },
      {
        sig: 'random.randint(a, b)',
        keys: ['random.randint', 'random.random', 'random.choice', 'random.shuffle'],
        text: L('a 부터 b 까지 정수 하나를 아무렇게나 골라요(둘 다 −32768 ~ 32767). random() 은 0 ~ 1 사이 소수, choice(목록)은 목록에서 하나, shuffle(목록)은 그 목록의 차례를 섞어요.', 'Picks a random whole number from a to b (both within -32768 to 32767). random() gives a decimal from 0 to 1 choice(list) picks an item and shuffle(list) mixes up its order.'),
        code: 'print(random.randint(1, 6))',
        needs: ['import random'],
        tags: '무작위 랜덤 주사위',
      },
      {
        sig: 'math.sqrt · sin · cos · floor · pi …',
        keys: Object.keys(API).filter((k) => k.startsWith('math.')),
        text: L('제곱근 · 삼각함수 · 내림(floor) · 올림(ceil) 등이에요. sin · cos 는 라디안이라 math.radians(각도)로 바꿔 넣어요.', 'Square root, trigonometry, rounding down (floor) and up (ceil) and more. sin and cos use radians, so convert with math.radians(degrees).'),
        code: 'print(math.sqrt(16), math.sin(math.radians(30)))',
        needs: ['import math'],
        tags: '수학 제곱근 사인 코사인 파이',
      },
      {
        sig: '[[0] * 3 for _ in range(3)]',
        keys: [],
        text: L('목록 안의 목록 — 바둑판 · 지도를 만들어요. board[줄][칸] 으로 읽고 바꿔요. for 로 꺼낸 줄은 복사본이라, 바꿀 때는 꼭 board[y][x] = … 로 적어요.', 'A list of lists, for boards and maps. Read and change cells with board[row][column]. A row taken out with for is a copy, so always change cells with board[y][x] = ….'),
        code: 'board = [[0] * 3 for _ in range(3)]\nboard[1][2] = 5\nfor row in board:\n    print(row)',
        tags: '2차원 이차원 격자 지도 바둑판 표 grid',
      },
      {
        sig: 'for d, a in [(100, 90), (50, 0)]:',
        keys: [],
        text: L('튜플을 목록에 담아 차례로 나눠 꺼내요. 로봇이 갈 길을 적어 두기 좋아요.', 'Keep tuples in a list and take them apart one by one. Good for writing down a route.'),
        code: 'route = [(200, 90), (100, 90)]\nroute.append((50, 0))\nfor far_mm, turn_deg in route:\n    robot.straight(far_mm)\n    robot.turn(turn_deg)',
        needs: ROBOT,
        tags: '튜플 목록 경로 좌표 길',
      },
      {
        sig: 'a[1:3] = [ … ] · del a[1:3]',
        keys: [],
        text: L('목록의 한 부분을 통째로 바꾸거나 지워요.', 'Replaces or deletes a part of a list.'),
        code: 'nums = [1, 2, 3, 4, 5]\nnums[1:3] = [9]\ndel nums[-1:]\nprint(nums)',
        tags: '자르기 슬라이스 바꾸기 지우기',
      },
      {
        sig: '\'%d cm\' % x',
        keys: [],
        text: L('예전 방식의 글자 만들기예요. %d 는 정수, %.2f 는 소수 두 자리, %s 는 아무 값. 새로 쓸 때는 f 글이 더 쉬워요.', 'The older way to build text: %d whole number, %.2f two decimals, %s anything. For new code f-strings are easier.'),
        code: 'print(\'%d cm, %.1f%%\' % (12, 45.67))',
        tags: '퍼센트 서식 format',
      },
    ],
  },
  {
    id: 'class',
    name: L('클래스(class)', 'Classes'),
    items: [
      {
        sig: L('class 이름:', 'class Name:'),
        keys: [],
        text: L('값과 할 일을 한데 묶어요. __init__ 은 만들 때 한 번 실행되고, self.이름 이 그 객체의 값이에요. 메서드의 첫 칸에는 늘 self 를 적어요. 객체마다 변수를 하나씩 두세요 — 목록에 담거나 한 변수에 두 객체를 번갈아 넣을 수는 없어요.', 'Bundles values and actions together. __init__ runs once when the object is made, and self.name is a value that belongs to it. Always put self first in a method. Keep each object in its own variable — objects cannot go in lists, and one variable cannot switch between two objects.'),
        code: 'class Lamp:\n    def __init__(self, times):\n        self.times = times\n        self.count = 0\n\n    def blink(self):\n        for i in range(self.times):\n            ev3.light.on(Color.ORANGE)\n            wait(200)\n            ev3.light.off()\n            wait(200)\n        self.count += 1\n\nlamp = Lamp(3)\nlamp.blink()\nprint(lamp.count)',
        needs: [EV3],
        tags: '클래스 객체 물체 메서드 init self 오브젝트',
      },
      {
        sig: L('모터를 담은 class', 'A class with motors'),
        keys: [],
        text: L('모터 · 센서를 self 에 담으면 로봇의 일부를 이름으로 부를 수 있어요.', 'Put motors and sensors in self to control a part of your robot by name.'),
        code: 'class Arm:\n    def __init__(self, port):\n        self.motor = Motor(port)\n        self.is_up = False\n\n    def up(self):\n        if not self.is_up:\n            self.motor.run_angle(300, 90)\n            self.is_up = True\n\n    def down(self):\n        if self.is_up:\n            self.motor.run_angle(300, -90)\n            self.is_up = False\n\narm = Arm(Port.A)\narm.up()\narm.down()',
        needs: [],
        tags: '클래스 로봇 팔 집게',
      },
      {
        sig: L('class 새것(원래것):', 'class New(Base):'),
        keys: [],
        text: L('이미 만든 내 class 를 물려받아 다른 부분만 새로 적어요. super() 로 원래 메서드를 불러요. __str__ 이 돌려준 글자가 print 에 보여요.', 'Builds on one of your own classes and rewrites only what is different. super() calls the original method. The text returned by __str__ is what print shows.'),
        code: "class Pet:\n    def __init__(self, name):\n        self.name = name\n\n    def sound(self):\n        return '...'\n\n    def __str__(self):\n        return self.name + ': ' + self.sound()\n\nclass Puppy(Pet):\n    def __init__(self, name, age):\n        super().__init__(name)\n        self.age = age\n\n    def sound(self):\n        return 'woof'\n\npet = Puppy('Rex', 2)\nprint(pet, pet.age)",
        tags: '상속 물려받기 super str 클래스',
      },
    ],
  },
  {
    id: 'recipe',
    name: L('예제', 'Examples'),
    items: [
      {
        sig: L('벽 앞에서 멈추기', 'Stop before a wall'),
        keys: [],
        text: L('앞으로 가다가 10cm 안에 무언가 있으면 멈춰요.', 'Drives forward and stops when something is within 10 cm.'),
        code: 'robot.drive(150, 0)\nwhile ultra.distance() > 100:\n    wait(10)\nrobot.brake()\nev3.speaker.beep()',
        needs: [EV3, ...ROBOT, U],
        tags: '장애물 초음파',
      },
      {
        sig: L('선 따라가기', 'Line following'),
        keys: [],
        text: L('검은 선의 가장자리를 따라가요. target 은 선과 바닥 밝기의 가운데 값, gain 은 꺾는 세기예요.', 'Follows the edge of a black line. target is halfway between the line and the floor brightness, and gain is how hard it steers.'),
        code: 'target = 40\ngain = 1.5\nwhile Button.CENTER not in ev3.buttons.pressed():\n    error = color.reflection() - target\n    robot.drive(100, error * gain)\n    wait(10)\nrobot.stop()',
        needs: [EV3, ...ROBOT, C],
        tags: '라인트레이서 비례 제어 p제어',
      },
      {
        sig: L('네모 그리며 달리기', 'Drive in a square'),
        keys: [],
        text: L('직진과 직각 돌기를 네 번 되풀이해요.', 'Repeats a straight drive and a right-angle turn four times.'),
        code: 'for i in range(4):\n    robot.straight(200)\n    robot.turn(90)',
        needs: ROBOT,
        tags: '사각형',
      },
      {
        sig: L('버튼으로 조종', 'Button control'),
        keys: [],
        text: L('브릭 위 · 아래 버튼으로 모터를 돌리고, 가운데 버튼으로 끝내요.', 'The up and down buttons turn the motor and the center button ends the program.'),
        code: 'while True:\n    pressed = ev3.buttons.pressed()\n    if Button.CENTER in pressed:\n        break\n    elif Button.UP in pressed:\n        motor.run(300)\n    elif Button.DOWN in pressed:\n        motor.run(-300)\n    else:\n        motor.brake()\n    wait(10)',
        needs: [EV3, M],
        tags: '리모컨 조작',
      },
    ],
  },
];

/** 찾기 — 띄어 쓴 말이 모두 든 것 */
export function searchGuide(q: string): GuideGroup[] {
  const ws = q.toLowerCase().normalize('NFC').split(/\s+/).filter(Boolean);
  if (!ws.length) return GUIDE;
  return GUIDE.map((g) => ({
    ...g,
    items: g.items.filter((i) => {
      const t = [g.name, i.sig, i.text, i.code, i.tags ?? ''].join(' ').toLowerCase();
      return ws.every((w) => t.includes(w));
    }),
  })).filter((g) => g.items.length);
}

/** 코드에 나오는 이름들(따옴표 · 주석 안, 점 뒤는 빼고) */
function namesIn(code: string): Set<string> {
  const bare = code.replace(/#.*$/gm, '').replace(/"[^"\n]*"|'[^'\n]*'/g, '""');
  return new Set([...bare.matchAll(/(?<![\w.])[A-Za-z_]\w*/g)].map((m) => m[0]));
}

/** 지금 글에 없는 준비 줄(import · 만들기)만 골라 알맞은 자리에 넣을 것 */
export function missingSetup(src: string, item: Pick<GuideItem, 'code' | 'needs'>): { imports: string[]; setup: string[] } {
  const has = (re: RegExp) => re.test(src);
  const setup: string[] = [];
  const imports: string[] = [];
  for (const n of item.needs ?? []) {
    if (n.startsWith('import ')) {
      if (!has(new RegExp(`^${n}\\s*(#.*)?$`, 'm'))) imports.push(n);
      continue;
    }
    const v = n.split(' = ')[0];
    if (!has(new RegExp(`^${v}\\s*=`, 'm'))) setup.push(n);
  }
  const used = namesIn([item.code, ...setup].join('\n'));
  const got = new Set<string>();
  for (const m of src.matchAll(/^\s*from\s+([\w.]+)\s+import\s+(\([^)]*\)|[^\n#]*)/gm)) {
    if (m[2].includes('*')) Object.keys(MODULES[m[1]] ?? {}).forEach((k) => got.add(k));
    for (const x of m[2].replace(/[()]/g, '').split(',')) got.add((x.trim().split(/\s+as\s+/).pop() ?? '').trim());
  }
  if (!/^(from|import) /.test(item.code))
    for (const mod of Object.keys(MODULES).filter((m) => m.startsWith('pybricks') || m === 'threading')) {
      const need = Object.keys(MODULES[mod]).filter((k) => used.has(k) && !got.has(k));
      if (need.length) imports.push(`from ${mod} import ${need.join(', ')}`);
    }
  return { imports, setup };
}

/** 안내서의 코드를 글에 넣기 — 빠진 import · 준비 줄은 위에, 코드는 커서 줄의 들여쓰기에 맞춰. 넣은 뒤 글과 커서 자리 */
export function insertItem(src: string, pos: number, item: Pick<GuideItem, 'code' | 'needs'>): { src: string; pos: number } {
  const lines = src.split('\n');
  let at = src.slice(0, pos).split('\n').length - 1;
  const { imports, setup: want } = missingSetup(src, item);
  // 그 센서 포트를 이미 쓰고 있으면 빈 포트로
  const used = new Set([...src.matchAll(/Sensor\(\s*Port\.(S[1-4])(?![^)]*\bbrick\s*=\s*[234])/g)].map((m) => m[1]));
  const setup = want.map((s) =>
    s.replace(/(Sensor\(Port\.)(S[1-4])/, (_, a: string, p: string) => {
      const q = used.has(p) ? (['S1', 'S2', 'S3', 'S4'].find((x) => !used.has(x)) ?? p) : p;
      used.add(q);
      return a + q;
    }),
  );
  const isImport = (s: string) => /^(from|import)\s/.test(s);
  const isSetup = (s: string) => /^\w+\s*=\s*(EV3Brick|Motor|DriveBase|StopWatch|\w+Sensor)\(/.test(s);
  const add = (i: number, ls: string[]) => {
    lines.splice(i, 0, ...ls);
    if (at >= i) at += ls.length;
  };
  // 같은 모듈 줄이 있으면 이름만 더함
  const rest = imports.filter((im) => {
    const m = /^from (\S+) import (.*)$/.exec(im);
    const i = m ? lines.findIndex((s) => new RegExp(`^from ${m[1].replace(/\./g, '\\.')} import [\\w, ]+$`).test(s)) : -1;
    if (i >= 0) lines[i] = lines[i].trimEnd() + ', ' + m![2];
    return i < 0;
  });
  const lastOf = (f: (s: string) => boolean) => lines.reduce((r, s, i) => (f(s) ? i : r), -1);
  if (rest.length) {
    let i = lastOf(isImport) + 1;
    // import 가 없으면 맨 위 주석 다음
    if (!i) while (i < lines.length && lines[i].startsWith('#')) i++;
    add(i, rest);
  }
  if (setup.length) {
    const s = lastOf(isSetup);
    const i = s >= 0 ? s + 1 : lastOf(isImport) + 1;
    add(i, s < 0 && i ? ['', ...setup] : setup);
  }
  // 준비 줄보다 위에 커서가 있으면 그 아래로
  const low = Math.max(lastOf(isImport), lastOf(isSetup));
  if (isImport(item.code) || isSetup(item.code)) {
    const code = item.code.split('\n').filter((c) => !lines.some((s) => s.trim() === c.trim()));
    const i = (isImport(item.code) ? lastOf(isImport) : low) + 1;
    add(i, code);
    at = i + code.length - 1;
  } else {
    if (at <= low) at = lines.length - 1;
    const cur = lines[at] ?? '';
    const pad = /^\s*/.exec(cur)![0] + (/:\s*(#.*)?$/.test(cur) ? '    ' : '');
    const code = item.code.split('\n').map((s) => (s ? pad + s : s));
    if (!cur.trim() && at > low) {
      lines.splice(at, 1, ...code);
      at += code.length - 1;
    } else {
      lines.splice(at + 1, 0, ...(at === low ? ['', ...code] : code));
      at += code.length + (at === low ? 1 : 0);
    }
  }
  at = Math.max(0, at);
  if (lines[lines.length - 1].trim()) lines.push('');
  return { src: lines.join('\n'), pos: lines.slice(0, at + 1).join('\n').length };
}

/** 낱말(점 앞뒤)로 안내서 항목 찾기 — 편집 화면의 F1 · 말풍선 */
export function itemFor(word: string): GuideItem | undefined {
  const all = GUIDE.flatMap((g) => g.items);
  const last = word.split('.').pop()!;
  if (!last) return undefined;
  const hit = (k: string) => k.split('.').pop() === last;
  const want = all.filter((i) => i.keys.some(hit));
  if (want.length < 2) return want[0];
  return want.find((i) => i.sig.startsWith(word)) ?? want[0];
}
