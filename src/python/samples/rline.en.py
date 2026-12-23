# mat: rline
# RoboCupJunior Rescue Line (stages 1 and 2): follow the line with a Pixy2 camera. Click '🤖 Run on the mat' above
# The Pixy2 line tracking mode finds the line on the floor ahead and reports a 'vector'. Turning so the vector's
# head (x) stays in the middle (64) follows curves, corners and gaps. Two color sensors underneath see the green
# markers before an intersection, the crossing line and the red strip on the goal tile.
# At the crossing line just after a green marker it turns that way; green on both sides is a dead end: turn around.
# When the ultrasonic sensor in front sees an obstacle within 6 cm, it steps right, goes round it and comes back to the line.
# Ramps, the seesaw, speed bumps and debris need nothing more than good line following.
# Ports: motors B and C drive the wheels, sensor 1 Pixy2 (LEGO firmware, line tracking), 2 left color, 3 right color, 4 ultrasonic (front)
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, ColorSensor, UltrasonicSensor
from pybricks.iodevices import Pixy2
from pybricks.parameters import Port, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait

ev3 = EV3Brick()
robot = DriveBase(Motor(Port.B), Motor(Port.C), wheel_diameter=56, axle_track=120)
pixy = Pixy2(Port.S1)
left = ColorSensor(Port.S2)
right = ColorSensor(Port.S3)
eyes = UltrasonicSensor(Port.S4)

SPEED = 100     # forward speed, mm/s
GAIN = 1.6      # turn rate (deg/s) per unit the vector is off the middle
DARK = 30
# Where green was seen (distance driven, mm): if the crossing line (both sensors black) comes within 6 cm, obey it
green_l = -1000
green_r = -1000
crossed = -1000 # where it last crossed a line
last_x = 64     # the last vector head x seen

while True:
    cl = left.color()
    cr = right.color()
    if cl == Color.RED or cr == Color.RED:
        # the red strip on the goal tile
        break
    d = robot.distance()
    bl = left.reflection() < DARK and cl != Color.GREEN
    br = right.reflection() < DARK and cr != Color.GREEN
    # green within 4 cm after a crossing line (both sensors black) belongs to the far side of that intersection: ignore it
    if d - crossed > 40:
        if cl == Color.GREEN:
            green_l = d
        if cr == Color.GREEN:
            green_r = d
    seen_l = d - green_l < 60
    seen_r = d - green_r < 60
    if bl and br and (seen_l or seen_r):
        # the intersection right after a green marker: drive 7 cm more so the wheel axle is over its centre, then turn
        if seen_l and seen_r:
            robot.turn(180)
        elif seen_l:
            robot.straight(70)
            robot.turn(-90)
        else:
            robot.straight(70)
            robot.turn(90)
        green_l = -1000
        green_r = -1000
        last_x = 64
        continue
    if bl and br:
        crossed = d
    if eyes.distance() < 60:
        # Obstacle: step right, drive past it, turn left to find the line, then face the original way
        robot.stop()
        # It may still be at an angle after a turn: spin on the spot until the line in front of the obstacle is centered (64)
        for i in range(60):
            x, code, branches, back = pixy.line()
            if x < 0 or abs(x - 64) < 3:
                break
            robot.drive(0, (x - 64) * 3)
            wait(20)
        robot.stop()
        robot.turn(90)
        robot.straight(170)
        robot.turn(-90)
        robot.straight(330)
        robot.turn(-90)
        start = robot.distance()
        while left.reflection() > DARK and right.reflection() > DARK and robot.distance() - start < 300:
            robot.drive(80, 0)
            wait(10)
        # The color sensors are on the line: drive 8 cm more so the axle is on it, then turn right until the camera has the line in the middle
        robot.straight(80)
        robot.turn(60)
        for i in range(150):
            x, code, branches, back = pixy.line()
            if x >= 0 and abs(x - 64) < 6:
                break
            robot.drive(0, 60)
            wait(10)
        robot.stop()
        crossed = robot.distance()
        last_x = 64
        continue
    x, code, branches, back = pixy.line()
    if x < 0:
        # no line in view: if it was just lost at one edge (a sharp corner), spin that way; otherwise it is a gap, go straight
        if last_x < 24:
            robot.drive(0, -120)
        elif last_x > 104:
            robot.drive(0, 120)
        else:
            robot.drive(SPEED, 0)
    else:
        # the vector's head to the right of 64: turn right, slower the further it is off
        last_x = x
        err = x - 64
        robot.drive(SPEED - abs(err), err * GAIN)
    wait(10)

robot.stop()
ev3.speaker.beep()
