# 화면 · 소리 · 불빛 — 처음 해 보는 프로그램
from pybricks.hubs import EV3Brick
from pybricks.parameters import Color
from pybricks.tools import wait

ev3 = EV3Brick()                        # 브릭을 쓸 준비


def flash(color, times=3):              # times 를 안 쓰면 3번
    for i in range(times):
        ev3.light.on(color)
        wait(200)
        ev3.light.off()
        wait(200)


# 글 쓰기 — print 는 한 줄씩 아래로 이어서 나옴
name = "EV3"
print("Hello,", name)
for i in range(3, 0, -1):               # 3, 2, 1
    print(i)
    ev3.speaker.beep(400, 100)
    wait(500)

# 불빛
flash(Color.RED)
flash(Color.GREEN, 5)

# 그림 그리기 — 화면은 가로 178, 세로 128 점
ev3.screen.clear()
ev3.screen.draw_circle(89, 60, 45)
ev3.screen.draw_circle(72, 48, 6, fill=True)
ev3.screen.draw_circle(106, 48, 6, fill=True)
ev3.screen.draw_line(70, 78, 80, 86)
ev3.screen.draw_line(80, 86, 98, 86)
ev3.screen.draw_line(98, 86, 108, 78)
ev3.screen.draw_text(60, 112, "Good job!")

# 소리
ev3.speaker.play_notes(["C4/8", "E4/8", "G4/8", "C5/4"], tempo=120)
wait(2000)
