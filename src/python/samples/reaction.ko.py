# 반응 속도 게임 — 시간 재기와 목록
# 초록불이 켜지면 빨리 가운데 버튼!
import random
from pybricks.hubs import EV3Brick
from pybricks.parameters import Button, Color
from pybricks.tools import wait, StopWatch

ev3 = EV3Brick()
watch = StopWatch()
ROUNDS = 3
times = []                              # 기록을 모아 둘 목록


def center():
    return Button.CENTER in ev3.buttons.pressed()


def play():
    """한 판 하고 걸린 시간을 돌려줌. 너무 일찍 누르면 -1"""
    while center():
        wait(10)
    ev3.light.on(Color.RED)
    print("ready...")
    delay = random.randint(1000, 3000)
    watch.reset()
    while watch.time() < delay:
        if center():
            return -1
        wait(1)
    ev3.light.on(Color.GREEN)
    watch.reset()
    while not center():
        wait(1)
    return watch.time()


while len(times) < ROUNDS:
    t = play()
    if t < 0:
        print("too early!")
        ev3.speaker.beep(200, 400)
    else:
        times.append(t)
        print(len(times), ":", t, "ms")
        ev3.speaker.beep(800, 100)
    wait(700)

ev3.light.off()
ev3.screen.clear()
print("sorted", sorted(times))
print("best", min(times), "ms")
print(f"average {sum(times) / len(times):.0f} ms")
if min(times) < 250:
    print("Wow!")
wait(5000)
