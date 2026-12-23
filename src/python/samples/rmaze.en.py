# mat: rmaze
# RoboCupJunior Rescue Maze: click '🤖 Run on the mat' above
# It drives the 30 cm tile maze one tile at a time with the right-hand rule (follow the right wall). The maze, colored tiles and victims are new every match.
# On each tile the OpenMV camera looks at the right wall. When it sees a victim the robot stops and blinks its light (0.5 s on, 0.5 s off) for 5 s,
# then drops rescue kits: 2 for a harmed victim, 1 for a stable one (one kit each time the kit motor turns 90°).
# It notices a black tile by the floor colour before entering and treats it like a wall, and it stops 5 s on a blue tile.
# After a full lap with the right-hand rule, when it would leave the start tile the same way again, it stops 5 s with the light on for the exit bonus.
# Plug in: motors B and C (wheels), A (rescue kits); sensors 1 color (floor), 2 ultrasonic (front), 3 ultrasonic (right), 4 OpenMV (looks at the right wall)
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, ColorSensor, UltrasonicSensor
from pybricks.iodevices import OpenMV
from pybricks.parameters import Port, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait

ev3 = EV3Brick()
robot = DriveBase(Motor(Port.B), Motor(Port.C), wheel_diameter=56, axle_track=120)
robot.settings(straight_speed=300, turn_rate=220)
kit = Motor(Port.A)
eye = ColorSensor(Port.S1)
front = UltrasonicSensor(Port.S2)
side = UltrasonicSensor(Port.S3)
cam = OpenMV(Port.S4)

TILE = 300          # one tile (mm)
OPEN = 200          # no wall if farther than this (mm)
SIDE = 95           # from the tile middle to the right wall (mm)
STOP = 55           # how far from the front wall to stop (mm)
DX = [0, 1, 0, -1]  # direction 0 first ahead, 1 right, 2 back, 3 left
DY = [-1, 0, 1, 0]

x = 0               # my tile and direction, counted from the start tile
y = 0
d = 0
blocked = set()     # sides with a black tile: treated as walls (tile and direction number)
found = set()       # victims already found (tile and direction number)
first = -1          # the way it first left the start tile


def key(dd):
    # this tile and direction dd as one number
    return ((y + 20) * 40 + x + 20) * 4 + dd


def blink():
    # identify: stay still, 0.5 s on and 0.5 s off for 5 s
    for i in range(5):
        ev3.light.on(Color.RED)
        wait(500)
        ev3.light.off()
        wait(500)


def look():
    # a victim on the right wall: identify it and drop kits if it is new
    if side.distance() > OPEN or key((d + 1) % 4) in found:
        return
    seen, kind, state, px = cam.victim()
    if not seen:
        return
    robot.stop()
    blink()
    for i in range(state):
        kit.run_angle(300, 90)
        wait(200)
    found.add(key((d + 1) % 4))


def floor():
    # blue tile: stop for over 5 s
    if eye.color() == Color.BLUE:
        robot.stop()
        wait(5500)


def forward():
    # one tile ahead, keeping the distance to the right wall if there is one. Back off and return 'black' on a black tile
    robot.reset()
    while robot.distance() < TILE:
        if front.distance() < STOP:
            break
        if eye.color() == Color.BLACK:
            robot.stop()
            robot.straight(-robot.distance())
            return 'black'
        steer = 0
        r = side.distance()
        if r < OPEN:
            steer = max(-25, min(25, (r - SIDE) * 0.6))
        robot.drive(300, steer)
    robot.stop()
    # with a wall ahead, stop at a set distance from it to centre on the tile
    f = front.distance()
    if f < OPEN:
        robot.straight(f - STOP)
    return 'ok'


def turn(k):
    # 90° right (+1) or left (-1)
    global d
    robot.turn(90 * k)
    d = (d + k) % 4


kit.reset_angle(0)
look()
while True:
    right_open = side.distance() > OPEN and key((d + 1) % 4) not in blocked
    front_open = front.distance() > OPEN and key(d) not in blocked
    if right_open:
        turn(1)
    elif not front_open:
        turn(-1)
        look()
        continue
    # a full lap: about to leave the start tile the same way again, so stop
    if key(d) == first:
        break
    if first < 0:
        first = key(d)
    if forward() == 'black':
        blocked.add(key(d))
        continue
    x += DX[d]
    y += DY[d]
    floor()
    look()

# exit bonus: stop 5 s on the start tile with the light on
robot.stop()
ev3.light.on(Color.RED)
wait(5500)
ev3.speaker.beep()
