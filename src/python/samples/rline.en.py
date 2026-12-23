# mat: rline
# RoboCupJunior Rescue Line (stages 1 to 3): follow the line with a Pixy2 camera. Click '🤖 Run on the mat' above
# The Pixy2 line tracking mode finds the line on the floor ahead and reports a 'vector'. Turning so the vector's
# head (x) stays in the middle (64) follows curves, corners and gaps. Two color sensors underneath see the green
# markers before an intersection, the crossing line and the red strip on the goal tile.
# At the crossing line just after a green marker it turns that way; green on both sides is a dead end: turn around.
# When the ultrasonic sensor in front sees an obstacle within 6 cm, it turns right and circles round it to the left until it meets the line again.
# Ramps, the seesaw, speed bumps and debris need nothing more than good line following.
# Stage 3: the silver strip at the entrance (brighter than the white floor) marks the evacuation zone. Using Pixy2 colour
# signatures it finds each ball, grabs it with the gripper, puts the two live victims (silver, signature 1) in the green
# evacuation point (signature 3) and the dead victim (black, signature 2) in the red one (signature 4), then leaves over
# the black exit strip (signature 2, flat and wide) and follows the line again.
# Ports: motors B and C drive the wheels, A the gripper, sensor 1 Pixy2 (LEGO firmware, line tracking and signatures), 2 left color, 3 right color, 4 ultrasonic (front)
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, ColorSensor, UltrasonicSensor
from pybricks.iodevices import Pixy2
from pybricks.parameters import Port, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait
import math

ev3 = EV3Brick()
robot = DriveBase(Motor(Port.B), Motor(Port.C), wheel_diameter=56, axle_track=120)
grip = Motor(Port.A)
lift = Motor(Port.D)   # the gripper arm (+ raises; 130° above the basket, 180° tips the basket)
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
tx = 0
ty = 0
nx = 0
ny = 0
SILVER = 80     # reflection of the silver strip (the white floor is about 65)


def shape_ok(sig, w, h, wide):
    # Signature 2 (black) is both the ball and the exit strip: the ball is round (w ≈ h), the strip flat and wide
    if sig == 2:
        return (w > h * 2) == wide
    return True


def find(sig, wide):
    # Turn on the spot 15° at a time; when it is seen, face it. False after more than a full turn
    for i in range(26):
        count, x, y, w, h = pixy.signature(sig)
        if count > 0 and shape_ok(sig, w, h, wide):
            robot.turn((x - 128) * 60 / 255)
            return True
        robot.turn(15)
    return False


def fetch(sig):
    # Find a ball, drive up to it and grab it; if none is seen, move and look again
    for tries in range(5):
        if find(sig, False):
            for i in range(400):
                count, x, y, w, h = pixy.signature(sig)
                if count == 0 or not shape_ok(sig, w, h, False):
                    break
                if y >= 188:
                    # The ball is between the jaws: closing grabs it
                    robot.stop()
                    grip.run_angle(300, 90)
                    return True
                robot.drive(80, (x - 128) * 0.8)
                wait(20)
            robot.stop()
        else:
            robot.straight(250)
    return False


def store():
    # Lift the ball with the arm into the basket on top, then lower the arm
    lift.run_angle(300, 130)
    grip.run_angle(300, -90)
    lift.run_angle(300, -130)


def approach(sig, dist):
    # Drive up to dist (mm) facing the middle of the evacuation point with the Pixy: first from far, then find it again and come close
    for i in range(600):
        if eyes.distance() < dist:
            break
        count, x, y, w, h = pixy.signature(sig)
        turn = 0
        if count > 0:
            turn = (x - 128) * 0.6
        robot.drive(90, turn)
        wait(20)
    robot.stop()


def dump(sig):
    # Find the evacuation point, go up to its wall, turn round, back up until it touches the wall
    # and raise the arm all the way (180°) to tip the basket out backwards
    for tries in range(5):
        if find(sig, False):
            approach(sig, 450)
            find(sig, False)
            approach(sig, 220)
            d = min(eyes.distance(), 400)
            # Back straight towards the middle of the evacuation point: pushing on the wall squares the robot up against it
            robot.turn(180)
            # It can't go past the wall, so a little extra is fine
            robot.straight(-(d + 120))
            lift.run_angle(300, 180)
            wait(300)
            lift.run_angle(300, -180)
            robot.straight(150)
            return True
        robot.straight(200)
    return False


def move(mm):
    # Drive a set distance; if it moves less than 1 cm in half a second (caught on a wall or door frame) stop and return False (robot.straight never ends when caught)
    start = robot.distance()
    last = start
    speed = 150
    if mm < 0:
        speed = -150
    for i in range(1000):
        if abs(robot.distance() - start) >= abs(mm):
            break
        if mm > 0 and eyes.distance() < 60:
            # A wall right ahead: go no further
            robot.stop()
            return False
        if i % 25 == 24:
            if abs(robot.distance() - last) < 10:
                robot.stop()
                return False
            last = robot.distance()
        robot.drive(speed, 0)
        wait(20)
    robot.stop()
    return True


def spin(deg):
    # Turn on the spot: stop and return False if it turns less than 2° in half a second (caught on a wall or door frame; robot.turn would never finish)
    start = robot.angle()
    last = start
    for i in range(1000):
        left_deg = abs(deg) - abs(robot.angle() - start)
        if left_deg <= 0:
            break
        if i % 25 == 24:
            if abs(robot.angle() - last) < 2:
                robot.stop()
                return False
            last = robot.angle()
        rate = min(90, max(20, left_deg * 3))
        if deg < 0:
            rate = -rate
        robot.drive(0, rate)
        wait(20)
    robot.stop()
    return True


def go_toward_exit(near):
    # Drive towards the exit strip: True when a color sensor sees black; with near > 0 stop when Pixy's y reaches near; False when it barely moves for a while (caught)
    last = robot.distance()
    for i in range(2000):
        if left.reflection() < DARK or right.reflection() < DARK:
            robot.stop()
            return True
        # On the final approach (near 0) read only the color sensors often: the strip is 2.5 cm wide, and reading the Pixy and ultrasonic every time lets it slip past
        if near == 0 and i % 5 != 0:
            robot.drive(50, 0)
            wait(5)
            continue
        # A wall (door frame) right ahead: through the exit the ultrasonic sees far beyond the door
        if eyes.distance() < 100:
            robot.stop()
            return False
        count = 0
        if near > 0:
            count, x, y, w, h = pixy.signature(2)
        if near > 0 and count > 0 and y >= near:
            robot.stop()
            return False
        if i % 50 == 0 and i > 0:
            if robot.distance() - last < 10:
                robot.stop()
                return False
            last = robot.distance()
        turn = 0
        if near > 0 and count > 0 and shape_ok(2, w, h, True):
            turn = (x - 128) * 0.6
        speed = 100
        if near == 0:
            # Approach slowly at the end: the strip is only 2.5 cm wide, so at speed the sensors can miss it
            speed = 50
        robot.drive(speed, turn)
        wait(20)
    robot.stop()
    return False


def door_scan():
    # Measure with the ultrasonic from 80° left to 80° right every 5° to find the door (a gap open for over 2 m); its two edges are the door frame.
    # If found, sets the spot 25 cm in front of the door (tx, ty) and the direction out through it (nx, ny), relative to the robot (x forward, y right, mm)
    global tx, ty, nx, ny
    far = []
    spin(-80)
    for i in range(33):
        far.append(eyes.distance())
        spin(5)
    spin(-85)
    if far[16] < 2000:
        return False
    lo = 16
    while lo > 0 and far[lo - 1] >= 2000:
        lo = lo - 1
    hi = 16
    while hi < 32 and far[hi + 1] >= 2000:
        hi = hi + 1
    if lo == 0 or hi == 32:
        return False
    # The door frame: just outside the open readings (the ultrasonic spreads ±8°, so widen by that)
    a1 = math.radians(-80 + 5 * lo - 8)
    a2 = math.radians(-80 + 5 * hi + 8)
    x1 = far[lo - 1] * math.cos(a1)
    y1 = far[lo - 1] * math.sin(a1)
    x2 = far[hi + 1] * math.cos(a2)
    y2 = far[hi + 1] * math.sin(a2)
    # The wall through both edges, and the direction square to it, pointing away
    ux = x2 - x1
    uy = y2 - y1
    n = math.sqrt(ux * ux + uy * uy)
    if n < 100:
        return False
    nx = -uy / n
    ny = ux / n
    mx = (x1 + x2) / 2
    my = (y1 + y2) / 2
    if nx * mx + ny * my < 0:
        nx = -nx
        ny = -ny
    # 25 cm inwards from the door's middle
    tx = mx - nx * 250
    ty = my - ny * 250
    return True


def rescue():
    # Evacuation zone: go in a little, put the two live victims in the basket and tip them into green, the dead one into red, then the exit
    lift.run_angle(300, -90)   # lower the arm
    robot.straight(220)
    for n in range(2):
        if fetch(1):
            store()
    dump(3)
    if fetch(2):
        store()
        dump(4)
    # Find the exit strip (signature 2, wide) and get to about 18 cm from it
    for tries in range(20):
        if not find(2, True):
            move(250)
            continue
        count, x, y, w, h = pixy.signature(2)
        if count > 0 and y > 150:
            # Too close: back off and look again
            move(-150)
            continue
        # Heading straight for it at a slant easily catches the door frame: get close, then look at the door
        go_toward_exit(150)
        if door_scan():
            # Go to 25 cm in front of the door and face straight through it
            ang = math.degrees(math.atan2(ty, tx))
            spin(ang)
            move(math.sqrt(tx * tx + ty * ty))
            turn = math.degrees(math.atan2(ny, nx)) - ang
            if turn > 180:
                turn = turn - 360
            if turn < -180:
                turn = turn + 360
            spin(turn)
        a_door = robot.angle()   # heading square to the door: if it gets caught on the frame, turn back to this and try again
        if go_toward_exit(0):
            # Only one sensor on black: turn towards the other side, creeping forward, until both are (square to the strip = facing the exit); at most 30° (in case it was the line beyond the door)
            a0 = robot.angle()
            for i in range(200):
                bl = left.reflection() < DARK
                br = right.reflection() < DARK
                if bl and br:
                    break
                if abs(robot.angle() - a0) > 30:
                    break
                if bl:
                    robot.drive(30, -40)
                else:
                    robot.drive(30, 40)
                wait(10)
            robot.stop()
            lift.run_angle(300, 90)   # raise the arm again
            # Past the exit onto the line: centre the camera's line first so a line that bends right away is not missed, then follow it
            for k in range(3):
                if move(100):
                    break
                # Caught on the door frame (robot.straight would never finish): back off and try again
                move(-80)
                spin(a_door - robot.angle())
            a1 = robot.angle()
            for i in range(150):
                x, code, branches, back = pixy.line()
                if x < 0 or abs(x - 64) < 6 or abs(robot.angle() - a1) > 45:
                    break
                robot.drive(0, (x - 64) * 2)
                wait(10)
            robot.stop()
            return
        # Caught on the door frame: back off, move aside and try again
        move(-200)
        if tries % 2 == 0:
            spin(90)
        else:
            spin(-90)
        move(200)
    # No exit found: raise the arm and go back to line following
    lift.run_angle(300, 90)


# Keep the gripper arm up while following the line so the gripper doesn't catch walls or the obstacle (lowered only in the zone)
lift.run_angle(300, 90)

zone_out = -1000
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
    if left.reflection() > SILVER or right.reflection() > SILVER:
        # Stage 3: the silver strip at the entrance
        rescue()
        crossed = robot.distance()
        zone_out = crossed
        last_x = 64
        continue
    # Within 15 cm of leaving the evacuation zone the door frame is not an obstacle
    if eyes.distance() < 60 and robot.distance() - zone_out > 150:
        # Obstacle: turn right, circle round it to the left until the line is found, then face along the line
        robot.stop()
        # It may still be at an angle after a turn: spin on the spot until the line in front of the obstacle is centered (64)
        for i in range(60):
            x, code, branches, back = pixy.line()
            if x < 0 or abs(x - 64) < 3:
                break
            robot.drive(0, (x - 64) * 3)
            wait(20)
        robot.stop()
        # distance to the obstacle centre = ultrasonic reading + 14 cm (9 cm from the robot centre to the sensor + half the brick, 5 cm)
        r = eyes.distance() + 140
        # turn right, then circle left round the obstacle with that radius (no sidestep, so it never strays onto the next tile).
        # Stop when a color sensor sees the line: the obstacle tile always has a straight line, so the next line is met whether it goes on straight or bends
        spin(90)
        a0 = robot.angle()
        d0 = robot.distance()
        for i in range(3000):
            turned = a0 - robot.angle()
            if turned > 30 and (left.reflection() < DARK or right.reflection() < DARK):
                break
            if turned > 240:
                break
            if i % 50 == 49:
            # Give up if it moves less than 1 cm in half a second (caught on a wall or door frame)
                if abs(robot.distance() - d0) < 10:
                    break
                d0 = robot.distance()
            robot.drive(100, -5730 // r)
            wait(10)
        robot.stop()
        # A color sensor is on the line: go 6 cm more so the wheels are near it, then turn right 90° to face away from the obstacle (where the line goes on).
        # Centre the camera's line there (if no line is seen, turn left: after circling left, the line usually goes that way)
        move(60)
        spin(90)
        for i in range(200):
            x, code, branches, back = pixy.line()
            if x >= 0 and abs(x - 64) < 6:
                break
            if x >= 0:
                robot.drive(0, (x - 64) * 2)
            else:
                robot.drive(0, -60)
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
