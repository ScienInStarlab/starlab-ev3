# mat: rescue
# RoboCup Rescue Basic — click '🤖 Run on the mat' above
# Two front color sensors follow the line through the rooms; in the last room (yellow) the
# ultrasonic sensor finds the victim can, the gripper grabs it and puts it in the green area.
# Plug in: motor A gripper (+ closes), B and C wheels, sensor 2 left color, 3 right color, 4 ultrasonic (front)
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, ColorSensor, UltrasonicSensor
from pybricks.parameters import Port, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait
import math

ev3 = EV3Brick()
grip = Motor(Port.A)
robot = DriveBase(Motor(Port.B), Motor(Port.C), wheel_diameter=56, axle_track=120)
left = ColorSensor(Port.S2)
right = ColorSensor(Port.S3)
sonar = UltrasonicSensor(Port.S4)


def dl():
    # Black line (red marks start a dead end, so they don't count)
    return left.reflection() < 30 and left.color() != Color.RED


def dr():
    return right.reflection() < 30 and right.color() != Color.RED


def find_line(side):
    # Spin on the spot toward side (1 = right, -1 = left) first, then the other way, to find the line
    for i in range(22):
        robot.turn(5 * side)
        if i > 3 and (dl() or dr()):
            return
    robot.turn(-110 * side)
    for i in range(22):
        robot.turn(-5 * side)
        if i > 3 and (dl() or dr()):
            return
    robot.turn(110 * side)


def long_bar():
    # Does the bar just crossed run far to both sides (the box tile)? Turn 50-85° left and right on the spot looking for black
    seen = 0
    for side in range(2):
        k = side * 2 - 1
        robot.turn(45 * k)
        hit = False
        for i in range(8):
            robot.turn(5 * k)
            if dl() or dr():
                hit = True
        robot.turn(-85 * k)
        if hit:
            seen += 1
    return seen == 2


def follow_line():
    # Keep the line between the two sensors: dark on the left turns left, dark on the right turns right
    # A red mark starts a dead end: don't treat it as line, and remember for a moment which side it was on
    # so the junction picks the other side (avoid: left -1, right 1)
    # On entering the last room, set the position X, Y, TH in the room and stop
    global X, Y, TH, H0
    avoid = 0
    ttl = 0
    while True:
        cl = left.color()
        cr = right.color()
        if cl == Color.YELLOW or cr == Color.YELLOW:
            # Reached yellow without seeing the black bar: the sensors are at the bar's end (Y 2.5)
            robot.stop()
            X = 30
            Y = -6
            TH = 0
            H0 = -robot.angle()
            return
        if cl == Color.RED:
            avoid = -1
            ttl = 60
        if cr == Color.RED:
            avoid = 1
            ttl = 60
        if ttl > 0:
            ttl -= 1
        else:
            avoid = 0
        vl = left.reflection()
        vr = right.reflection()
        if cl == Color.RED:
            vl = 65
        if cr == Color.RED:
            vr = 65
        if vl < 30 and vr < 30:
            # Both black = a junction, a corner or the bar at the last room's entrance
            # Creep 4 cm and note where each sensor leaves the black (gl, gr in mm)
            d0 = robot.distance()
            gl = -1
            gr = -1
            robot.drive(60, 0)
            while robot.distance() - d0 < 40:
                if left.color() == Color.RED:
                    avoid = -1
                if right.color() == Color.RED:
                    avoid = 1
                if gl < 0 and left.color() != Color.BLACK:
                    gl = robot.distance() - d0
                if gr < 0 and right.color() != Color.BLACK:
                    gr = robot.distance() - d0
                wait(2)
            robot.stop()
            if left.color() == Color.YELLOW or right.color() == Color.YELLOW:
                # It was the bar at the last room. The bar's edge runs along the entrance, so the
                # difference between the two sensors (5 cm apart) tells the angle we came in at
                if gl < 0:
                    gl = 40
                if gr < 0:
                    gr = 40
                TH = math.degrees(math.atan2((gr - gl) / 10, 5))
                g = (gl + gr) / 20
                k = math.cos(math.radians(TH))
                m = math.sin(math.radians(TH))
                # When the sensors were at the bar's edge (X 30, Y 2.5) the axle was 8 cm behind; then we went (4 - g) cm more
                X = 30 - 8 * m + (4 - g) * m
                Y = 2.5 - 8 * k + (4 - g) * k
                H0 = TH - robot.angle()
                return
            if avoid == 0 and 0 <= gl and 0 <= gr and abs(gl - gr) < 10 and not dl() and not dr() and long_bar():
                # White, not yellow: the box tile (a bottle or a ramp). Measure ahead with the ultrasonic sensor:
                # something within 15 cm is a bottle; nothing means a ramp, so drive straight over it to the far bar
                if sonar.distance() > 150:
                    d0 = robot.distance()
                    robot.drive(100, 0)
                    while not (dl() and dr()) and robot.distance() - d0 < 400:
                        wait(5)
                    robot.straight(40)
                else:
                    # A bottle: the side lines are thin and hard to follow, so take a fixed path round it
                    # (18 cm to the right, 40 cm on, back to the middle: onto the line past the far bar)
                    robot.turn(90)
                    robot.straight(180)
                    robot.turn(-90)
                    robot.straight(400)
                    robot.turn(-90)
                    robot.straight(180)
                    robot.turn(90)
                continue
            robot.straight(50)
            side = 1
            if avoid == 1:
                side = -1
            find_line(side)
            avoid = 0
            ttl = 0
            continue
        err = vl - vr
        speed = 120 - abs(err) * 2
        if speed < 40:
            speed = 40
        robot.drive(speed, err * 3)
        wait(5)


# Position in the room (cm): the middle of the entrance is X 30, Y grows going in, TH = heading (in = 0, clockwise +)
# The heading comes from how far the wheels really turned (robot.angle()), not from adding up commanded turns: many small turns drift
X = 0
Y = 0
TH = 0
H0 = 0


def heading():
    global TH
    TH = H0 + robot.angle()
    return TH


def face(deg):
    d = (deg - TH + 540) % 360 - 180
    robot.turn(d)
    heading()


def forward(cm):
    global X, Y
    a = TH
    robot.straight(cm * 10)
    heading()
    a = math.radians((a + TH) / 2)
    X += cm * math.sin(a)
    Y += cm * math.cos(a)


def goto(x, y):
    face(math.degrees(math.atan2(x - X, y - Y)))
    forward(math.sqrt((x - X) * (x - X) + (y - Y) * (y - Y)))


def inside(r, deg, lo, hi):
    x = X + r * math.sin(math.radians(deg))
    y = Y + r * math.cos(math.radians(deg))
    return lo < x < hi and lo < y < hi


def find_can(far):
    # Turn once around measuring with the ultrasonic sensor; the nearest thing within far cm inside the room is the can
    # The field is open (no walls), so the sensor can also see things outside the room (a bottle on another tile, people,
    # desks). The beam spreads about ±8°: keep only points still inside the room 8° to each side
    d = []
    ang = []
    for i in range(36):
        robot.turn(10)
        d.append(sonar.distance() / 10)
        ang.append(heading())
    # Skip places already found not to be the can (NX, NY)
    best = -1
    bx = -1
    by = -1
    for i in range(36):
        r = 9 + d[i] + 2.65
        a = ang[i]
        if d[i] < far and inside(r, a, 2, 58) and inside(r, a - 8, 0, 61) and inside(r, a + 8, 0, 61):
            px = X + r * math.sin(math.radians(a))
            py = Y + r * math.cos(math.radians(a))
            seen = False
            for j in range(len(NX)):
                if abs(px - NX[j]) < 8 and abs(py - NY[j]) < 8:
                    seen = True
            if not seen and (best < 0 or d[i] < d[best]):
                best = i
                bx = px
                by = py
    return bx, by


def aim():
    # Sweep narrowly (±30°) around the can. The beam is wide, so the can reads just as near over a
    # range of directions: face the middle of the ones within 5 mm of the nearest
    base = TH
    face(base - 30)
    v = []
    ang = []
    for i in range(21):
        v.append(sonar.distance())
        ang.append(heading())
        robot.turn(3)
    heading()
    near = 9999
    for i in range(21):
        if v[i] < near:
            near = v[i]
    tot = 0
    n = 0
    for i in range(21):
        if v[i] <= near + 5:
            tot += ang[i]
            n += 1
    face(tot / n)
    return near / 10


def edge_dist():
    # The distance from here to the room's edge (a 0-60 cm square): the nearest within the ±8° spread
    sx = X + 9 * math.sin(math.radians(TH))
    sy = Y + 9 * math.cos(math.radians(TH))
    best = 999
    for g in range(3):
        a = math.radians(TH + g * 8 - 8)
        dx = math.sin(a)
        dy = math.cos(a)
        if dx > 0.01:
            best = min(best, (60 - sx) / dx)
        if dx < -0.01:
            best = min(best, -sx / dx)
        if dy > 0.01:
            best = min(best, (60 - sy) / dy)
        if dy < -0.01:
            best = min(best, -sy / dy)
    return best


def is_can():
    # Over 4 cm nearer than the room's edge means the can inside the room; things outside read farther
    return sonar.distance() / 10 < edge_dist() - 4


def catch_can():
    global X, Y
    aim()
    # Drive until the can is between the gripper jaws
    start = robot.distance()
    robot.drive(80, 0)
    while sonar.distance() > 25:
        wait(5)
    robot.stop()
    robot.straight(15)
    cm = (robot.distance() - start) / 10
    X += cm * math.sin(math.radians(TH))
    Y += cm * math.cos(math.radians(TH))
    grip.run_angle(500, 90)


NX = []
NY = []
follow_line()
forward(10)
# From the entrance only trust near readings (within 17 cm); farther ones are checked again from the middle (this also
# filters slanted walls on fields that have them)
cx, cy = find_can(17)
found = False
for t in range(4):
    if cx < 0:
        # Go to the middle of the room and look again; after two misses, go where the far corner is easy to see (42, 42)
        if t < 2:
            goto(30, 30)
        else:
            goto(42, 42)
        cx, cy = find_can(120)
    if cx < 0:
        break
    # Go to 20 cm from it, aim, and check that it really is the can
    dx = cx - X
    dy = cy - Y
    n = math.sqrt(dx * dx + dy * dy)
    if n > 22:
        goto(cx - dx / n * 20, cy - dy / n * 20)
    else:
        face(math.degrees(math.atan2(dx, dy)))
    aim()
    if is_can():
        found = True
        break
    # Not the can: note the place and look for the next one
    NX.append(cx)
    NY.append(cy)
    cx = -1
if not found:
    ev3.screen.print("no victim")
else:
    catch_can()
    # Into the green area (far left): the can is 11 cm ahead of the robot, so stop that much short
    tx = 14
    ty = 46
    ux = tx - X
    uy = ty - Y
    n = math.sqrt(ux * ux + uy * uy)
    goto(tx - ux / n * 11, ty - uy / n * 11)
    grip.run_angle(500, -90)
    forward(-12)
robot.stop()
ev3.speaker.beep()
