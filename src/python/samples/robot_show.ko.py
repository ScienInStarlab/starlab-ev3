# 로봇 쇼 — 여러 기능을 한꺼번에 쓰는 샘플 (시뮬레이터용)
#
# 조작: 브릭의 위 · 아래 버튼으로 고르고 가운데 버튼으로 시작.
#       2번 · 3번은 터치 센서를 누르면 메뉴로 돌아와요.
#       뒤로 버튼은 프로그램을 끝내요.
# 꽂는 곳: 모터 B · C(바퀴), A(팔) / 센서 1 터치, 3 컬러, 4 초음파
import math
import random
from threading import Thread
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, TouchSensor, ColorSensor, UltrasonicSensor
from pybricks.parameters import Port, Button, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait, StopWatch

ev3 = EV3Brick()
arm = Motor(Port.A)
left = Motor(Port.B)
right = Motor(Port.C)
robot = DriveBase(left, right, 56, 120)
touch = TouchSensor(Port.S1)
eye = ColorSensor(Port.S3)
sonar = UltrasonicSensor(Port.S4)
watch = StopWatch()

MENU = ["Dance", "Guard", "Colors", "Tree", "Dice", "Exit"]
played = {}                 # 사전: 메뉴 이름 -> 해 본 횟수


# ── class 와 상속 ─────────────────────────
class Score:
    def __init__(self, name):
        self.name = name
        self.points = 0

    def add(self, n):
        self.points += n

    def __str__(self):
        return self.name + ": " + str(self.points)


class BestScore(Score):     # Score 를 물려받아 최고 기록도 기억
    def __init__(self, name):
        super().__init__(name)
        self.best = 0

    def add(self, n):
        super().add(n)
        self.best = max(self.best, n)


total = Score("Shows")
dice = BestScore("Dice")


# ── 여러 곳에서 쓰는 함수 ──────────────────
def title(text):
    ev3.screen.clear()
    ev3.screen.draw_text(4, 2, text)
    ev3.screen.draw_line(0, 16, 177, 16)


def wait_button():
    """버튼을 눌렀다 뗄 때까지 기다림. 위 -1, 아래 1, 가운데 0 을 돌려줌"""
    while True:
        pressed = ev3.buttons.pressed()
        move = 9
        if Button.UP in pressed:
            move = -1
        elif Button.DOWN in pressed:
            move = 1
        elif Button.CENTER in pressed:
            move = 0
        if move != 9:
            while len(ev3.buttons.pressed()) > 0:
                wait(10)
            return move
        wait(10)


def limiter(low, high):
    """함수를 돌려주는 함수: 값을 low ~ high 안으로 맞춤"""
    def f(x):
        return max(low, min(high, x))
    return f


bar_width = limiter(0, 160)
beep_gap = limiter(80, 1000)


# ── 1. 춤: 음악과 움직임을 동시에 ───────────
def music():
    ev3.speaker.play_notes(["C4/4", "E4/4", "G4/4", "C5/4",
                            "G4/4", "E4/4", "C4/2"], tempo=150)


def lights():
    while True:
        for c in [Color.RED, Color.ORANGE, Color.GREEN]:
            ev3.light.on(c)
            wait(150)


def dance():
    title("1. Dance")
    steps = 0

    def step(distance, angle):      # 함수 안의 함수
        nonlocal steps
        steps += 1
        ev3.screen.draw_box(4, 40, 170, 60, fill=True, color=Color.WHITE)
        ev3.screen.draw_text(4, 45, f"step {steps}: {distance}mm {angle}")
        robot.straight(distance)
        robot.turn(angle)

    song = Thread(target=music)
    song.start()
    robot.settings(150, 90)
    for i in range(2):
        arm.run_angle(500, 90, wait=False)
        step(100, 45)
        arm.run_angle(500, -90, wait=False)
        step(-100, -45)
    song.join()
    ev3.screen.draw_text(4, 80, f"arm {arm.angle()} deg")
    total.add(1)


# ── 2. 경비: 가까울수록 빨리 삑 ─────────────
def guard():
    title("2. Guard (touch=end)")
    nearest = 2550
    while not touch.pressed():
        mm = sonar.distance()
        nearest = min(nearest, mm)
        ev3.screen.draw_box(0, 30, 177, 100, fill=True, color=Color.WHITE)
        ev3.screen.draw_text(4, 32, f"distance {mm} mm")
        ev3.screen.draw_box(8, 52, 170, 66)
        w = bar_width(160 - mm / 5)
        if w > 0:
            ev3.screen.draw_box(9, 53, 9 + w, 65, fill=True)
        ev3.screen.draw_text(4, 80, f"nearest {nearest} mm")
        if mm < 100:
            ev3.light.on(Color.RED)
            robot.stop()
        elif mm < 400:
            ev3.light.on(Color.ORANGE)
            robot.drive(60, 0)
        else:
            ev3.light.on(Color.GREEN)
            robot.drive(200, 0)
        if mm < 400:
            ev3.speaker.beep(1200 - mm * 2, 50)
        wait(beep_gap(mm))
    robot.stop()
    total.add(1)


# ── 3. 색 모으기: 사전과 집합 ───────────────
def color_name(c):
    if c == Color.RED:
        return "red"
    elif c == Color.GREEN:
        return "green"
    elif c == Color.BLUE:
        return "blue"
    elif c == Color.YELLOW:
        return "yellow"
    return ""


def colors():
    title("3. Colors (touch=end)")
    goal = {"red", "green", "blue", "yellow"}
    found = set()
    count = {}
    last = ""
    watch.reset()
    while not touch.pressed() and len(found) < len(goal):
        name = color_name(eye.color())
        if name != last and name != "":
            found.add(name)
            count[name] = count.get(name, 0) + 1
            ev3.speaker.beep(400 + 150 * len(found), 100)
            ev3.screen.draw_box(0, 20, 177, 110, fill=True, color=Color.WHITE)
            y = 24
            for k, n in count.items():
                ev3.screen.draw_text(4, y, f"{k} x {n}")
                y += 14
            ev3.screen.draw_text(4, 100, f"left {len(goal - found)}")
        last = name
        wait(50)
    if len(found) == len(goal):
        ev3.screen.draw_text(4, 84, f"ALL! {watch.time() / 1000:.1f} sec")
        ev3.speaker.play_notes(["C5/8", "E5/8", "G5/4"])
        total.add(1)


# ── 4. 나무 그리기: 재귀 ────────────────────
def branch(x, y, length, angle):
    """가지 하나를 그리고, 끝에서 더 짧은 가지 두 개를 다시 그림"""
    if length < 5:
        return
    x2 = x + length * math.cos(math.radians(angle))
    y2 = y - length * math.sin(math.radians(angle))
    ev3.screen.draw_line(int(x), int(y), int(x2), int(y2))
    branch(x2, y2, length * 0.72, angle - 25)
    branch(x2, y2, length * 0.72, angle + 25)


def tree():
    title("4. Tree")
    watch.reset()
    branch(89, 126, 30, 90)
    ev3.screen.draw_text(4, 20, f"{watch.time()} ms")
    total.add(1)


# ── 5. 주사위: 목록과 정렬 ──────────────────
def roll_dice():
    title("5. Dice")
    rolls = []
    for i in range(5):
        n = 0
        for j in range(6):          # 굴러가는 것처럼
            n = random.randint(1, 6)
            ev3.screen.draw_box(10 + i * 32, 30, 34 + i * 32, 54, fill=True, color=Color.WHITE)
            ev3.screen.draw_box(10 + i * 32, 30, 34 + i * 32, 54)
            ev3.screen.draw_text(19 + i * 32, 36, n)
            wait(60)
        rolls.append(n)
        ev3.speaker.beep(300 + n * 100, 60)
    big = [n for n in rolls if n >= 5]
    dice.add(sum(rolls))
    ev3.screen.draw_text(4, 62, sorted(rolls, reverse=True))
    ev3.screen.draw_text(4, 78, f"sum {sum(rolls)}  5+: {len(big)}")
    ev3.screen.draw_text(4, 94, f"best {dice.best}")
    total.add(1)


# ── 메뉴 ──────────────────────────────────
def show_menu(pos):
    title("ROBOT SHOW")
    for i in range(len(MENU)):
        mark = ">" if i == pos else " "
        n = played.get(MENU[i], 0)
        ev3.screen.draw_text(4, 22 + i * 14, f"{mark} {MENU[i]}")
        if n > 0:
            ev3.screen.draw_text(120, 22 + i * 14, f"x{n}")


def main():
    pos = 0
    Thread(target=lights, daemon=True).start()
    while True:
        show_menu(pos)
        move = wait_button()
        if move != 0:
            pos = (pos + move) % len(MENU)
        else:
            name = MENU[pos]
            if name == "Exit":
                break
            elif name == "Dance":
                dance()
            elif name == "Guard":
                guard()
            elif name == "Colors":
                colors()
            elif name == "Tree":
                tree()
            else:
                roll_dice()
            played[name] = played.get(name, 0) + 1
            ev3.screen.draw_text(4, 114, "press a button")
            wait_button()
    title("BYE!")
    ev3.screen.draw_text(4, 30, total)
    ev3.screen.draw_text(4, 46, dice)
    ev3.speaker.beep()
    wait(3000)


main()
