# Sensor graph - collect values in a list and draw them
# Ports: sensor 4 ultrasonic / center button = end
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import UltrasonicSensor
from pybricks.parameters import Port, Button
from pybricks.tools import wait

ev3 = EV3Brick()
eyes = UltrasonicSensor(Port.S4)

POINTS = 30                             # points on the screen
TOP = 24
BOTTOM = 100
LIMIT = 1000                            # top of the graph = 1000 mm


def to_y(value):
    """Turn a value into a height on the screen"""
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
        values.pop(0)                   # drop the oldest value
    draw(values)
    wait(100)

ev3.screen.clear()
print("count", len(values))
print(f"average {sum(values) / len(values):.1f}")
near = [v for v in values if v < 200]   # keep only the matching ones
print("near", len(near))
wait(3000)
