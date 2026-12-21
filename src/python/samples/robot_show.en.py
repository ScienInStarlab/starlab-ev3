# Robot show - one sample that uses many features (made for the simulator)
#
# Controls: pick with the Up / Down buttons, start with the center button.
#           During an activity, the Left button (or touch sensor) goes back to the menu.
#           The Back button ends the program.
# Ports: motors B and C (wheels), A (arm) / sensors 1 touch, 3 color, 4 ultrasonic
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
go_back = False             # becomes True when Left is pressed
TUNE = [262, 330, 392, 523, 392, 330, 262]
played = {}                 # dict: menu name -> times played


# ── class and inheritance ─────────────────────────
class Score:
    def __init__(self, name):
        self.name = name
        self.points = 0

    def add(self, n):
        self.points += n

    def __str__(self):
        return self.name + ": " + str(self.points)


class BestScore(Score):     # inherits Score and also keeps the best
    def __init__(self, name):
        super().__init__(name)
        self.best = 0

    def add(self, n):
        super().add(n)
        self.best = max(self.best, n)


total = Score("Shows")
dice = BestScore("Dice")


# ── helper functions ──────────────────
def title(text, back=True):
    ev3.screen.clear()
    ev3.screen.draw_text(4, 2, text)
    if back:
        ev3.screen.draw_text(128, 2, "< menu")
    ev3.screen.draw_line(0, 16, 177, 16)


def watch_back():
    """Runs in the background and watches the Left button and touch sensor"""
    global go_back
    while True:
        if touch.pressed() or Button.LEFT in ev3.buttons.pressed():
            go_back = True
        wait(10)


def wait_button():
    """Wait for a press and release. Returns -1 for Up, 1 for Down, 0 for center"""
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
    """A function that returns a function: keeps a value within low..high"""
    def f(x):
        return max(low, min(high, x))
    return f


bar_width = limiter(0, 160)
beep_gap = limiter(80, 1000)


# ── 1. Dance: music and motion together ───────────
def music():
    for note in TUNE:
        if go_back:
            return
        ev3.speaker.beep(note, 400)


def lights():
    while True:
        for c in [Color.RED, Color.ORANGE, Color.GREEN]:
            ev3.light.on(c)
            wait(150)


def dance():
    title("1. Dance")
    steps = 0

    def step(distance, angle):      # a function inside a function
        nonlocal steps
        steps += 1
        ev3.screen.draw_box(4, 40, 170, 60, fill=True, color=Color.WHITE)
        ev3.screen.draw_text(4, 45, f"step {steps}: {distance}mm {angle}")
        robot.straight(distance)
        if not go_back:
            robot.turn(angle)

    song = Thread(target=music)
    song.start()
    robot.settings(150, 90)
    for i in range(2):
        if go_back:
            break
        arm.run_angle(500, 90, wait=False)
        step(100, 45)
        if go_back:
            break
        arm.run_angle(500, -90, wait=False)
        step(-100, -45)
    song.join()
    ev3.screen.draw_text(4, 80, f"arm {arm.angle()} deg")
    total.add(1)


# ── 2. Guard: beeps faster when closer ─────────────
def guard():
    title("2. Guard")
    nearest = 2550
    while not go_back:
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
        watch.reset()
        while watch.time() < beep_gap(mm) and not go_back:
            wait(10)
    robot.stop()
    total.add(1)


# ── 3. Collect colors: dict and set ───────────────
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
    title("3. Colors")
    goal = {"red", "green", "blue", "yellow"}
    found = set()
    count = {}
    last = ""
    watch.reset()
    while not go_back and len(found) < len(goal):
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


# ── 4. Draw a tree: recursion ────────────────────
def branch(x, y, length, angle):
    """Draw one branch, then two shorter ones from its tip"""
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


# ── 5. Dice: lists and sorting ──────────────────
def roll_dice():
    title("5. Dice")
    rolls = []
    for i in range(5):
        if go_back:
            return
        n = 0
        for j in range(6):          # looks like it is rolling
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


# ── Menu ──────────────────────────────────
def show_menu(pos):
    title("ROBOT SHOW", back=False)
    for i in range(len(MENU)):
        mark = ">" if i == pos else " "
        n = played.get(MENU[i], 0)
        ev3.screen.draw_text(4, 22 + i * 14, f"{mark} {MENU[i]}")
        if n > 0:
            ev3.screen.draw_text(120, 22 + i * 14, f"x{n}")


def main():
    global go_back
    pos = 0
    Thread(target=lights, daemon=True).start()
    Thread(target=watch_back, daemon=True).start()
    while True:
        show_menu(pos)
        move = wait_button()
        if move != 0:
            pos = (pos + move) % len(MENU)
        else:
            name = MENU[pos]
            go_back = False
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
            if not go_back:         # finished: keep the result until a press
                ev3.screen.draw_text(4, 114, "press a button")
                while not go_back and len(ev3.buttons.pressed()) == 0:
                    wait(10)
            while len(ev3.buttons.pressed()) > 0:
                wait(10)
    title("BYE!", back=False)
    ev3.screen.draw_text(4, 30, total)
    ev3.screen.draw_text(4, 46, dice)
    ev3.speaker.beep()
    wait(3000)


main()
