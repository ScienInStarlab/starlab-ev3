# mat: maze
# RoboCup Maze Basic: click '🤖 Run on the mat' above
# Follows the right-hand wall one 25 cm cell at a time. The maze is new every match, so the path
# cannot be planned ahead: in every cell the ultrasonic sensors check for walls on the right and in front.
# On the black tile it shows D on the screen; on the red tile it shows F and turns the light red; it clears them on leaving.
# With both missions done it drives over the blue line (the exit) and stops. If it finds the exit first, it treats it as a dead end.
# Plug in: motors B and C (wheels), sensor 1 color (floor), 2 ultrasonic (front), 3 ultrasonic (right), 4 gyro
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, ColorSensor, UltrasonicSensor, GyroSensor
from pybricks.parameters import Port, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait

ev3 = EV3Brick()
robot = DriveBase(Motor(Port.B), Motor(Port.C), wheel_diameter=56, axle_track=120)
robot.settings(straight_speed=300, turn_rate=180)
eye = ColorSensor(Port.S1)
front = UltrasonicSensor(Port.S2)
side = UltrasonicSensor(Port.S3)
gyro = GyroSensor(Port.S4)

CELL = 250          # one cell (mm)
OPEN = 150          # farther than this means no wall (mm)
SIDE = 70           # distance to the right wall when in the middle (mm)
STOP = 30           # distance to stop in front of a wall (mm)

gyro.reset_angle(0)
T = 0               # heading to keep (degrees), held with the gyro
black = False
red = False


def turn_to(t):
    # Turn until the gyro reads t degrees (in two steps for accuracy)
    robot.turn(t - gyro.angle())
    e = t - gyro.angle()
    if abs(e) > 1:
        robot.turn(e)


def forward_cell():
    # One cell forward: straight with the gyro, keeping the distance to a right wall if there is one. Returns 'exit' on the blue line
    robot.reset()
    while robot.distance() < CELL:
        if front.distance() < STOP:
            break
        if eye.color() == Color.BLUE:
            robot.stop()
            return 'exit'
        steer = (T - gyro.angle()) * 3
        r = side.distance()
        if r < OPEN:
            steer += max(-15, min(15, (r - SIDE) * 0.4))
        robot.drive(250, steer)
    robot.stop()
    # With a wall ahead, stop a set distance from it to stay in the middle of the cell
    f = front.distance()
    if f < OPEN:
        robot.straight(f - STOP)
    return 'ok'


def missions():
    # Missions by the floor color of this cell
    global black, red
    c = eye.color()
    if c == Color.BLACK and not black:
        ev3.screen.clear()
        ev3.screen.draw_text(80, 50, 'D')
        wait(800)
        ev3.screen.clear()           # clear it when leaving the cell
        black = True
    elif c == Color.RED and not red:
        ev3.screen.clear()
        ev3.screen.draw_text(80, 50, 'F')
        ev3.light.on(Color.RED)
        wait(800)
        ev3.screen.clear()
        ev3.light.on(Color.GREEN)
        red = True


while True:
    missions()
    if side.distance() > OPEN:
        # Open on the right: go right
        T += 90
        turn_to(T)
    elif front.distance() > OPEN:
        pass
    else:
        # Blocked: turn left and look again
        T -= 90
        turn_to(T)
        continue
    if forward_cell() == 'exit':
        if black and red:
            robot.straight(250)      # drive the whole body over the blue line
            robot.stop()
            break
        # Missions left: treat the exit as a wall, back to the middle of the cell and turn round
        robot.straight(-robot.distance())
        T += 180
        turn_to(T)

ev3.speaker.beep()
