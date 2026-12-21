# 센서 그래프 — 잰 값을 목록에 모아 그리기
# 꽂는 곳: 센서 4 초음파 / 가운데 버튼 = 끝
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import UltrasonicSensor
from pybricks.parameters import Port, Button
from pybricks.tools import wait

ev3 = EV3Brick()
eyes = UltrasonicSensor(Port.S4)

POINTS = 30                             # 화면에 보일 점의 수
TOP = 24
BOTTOM = 100
LIMIT = 1000                            # 그래프 맨 위 = 1000mm


def to_y(value):
    """잰 값을 화면 높이로 바꿈"""
    value = min(value, LIMIT)
    return int(BOTTOM - value * (BOTTOM - TOP) / LIMIT)


def draw(values):
    ev3.screen.clear()
    ev3.screen.draw_text(4, 4, f"distance {values[-1]} mm")
    ev3.screen.draw_line(4, BOTTOM, 174, BOTTOM)
    for i in range(1, len(values)):
        ev3.screen.draw_line(i * 5, to_y(values[i - 1]), i * 5 + 5, to_y(values[i]))
    ev3.screen.draw_text(4, 110, f"min {min(values)}  max {max(values)}")


values = []
while Button.CENTER not in ev3.buttons.pressed():
    values.append(eyes.distance())
    if len(values) > POINTS:
        values.pop(0)                   # 가장 오래된 값을 버림
    draw(values)
    wait(100)

ev3.screen.clear()
print("count", len(values))
print(f"average {sum(values) / len(values):.1f}")
near = [v for v in values if v < 200]   # 조건에 맞는 것만 고름
print("near", len(near))
wait(3000)
