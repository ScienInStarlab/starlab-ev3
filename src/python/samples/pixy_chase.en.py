# Chase a color: the Pixy2 looks for signature 1 and drives toward it
# Plug the Pixy2 (LEGO version) into port 1 and the wheel motors into B and C.
# Virtual brick: set sensor 1 to Pixy2, pick 'Signature 1', then drag the object.
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor
from pybricks.iodevices import Pixy2
from pybricks.parameters import Port, Button
from pybricks.robotics import DriveBase
from pybricks.tools import wait

ev3 = EV3Brick()
left = Motor(Port.B)
right = Motor(Port.C)
robot = DriveBase(left, right, wheel_diameter=56, axle_track=120)
pixy = Pixy2(Port.S1)

while Button.CENTER not in ev3.buttons.pressed():
    count, x, y, w, h = pixy.signature(1)
    ev3.screen.clear()
    if count == 0:
        # Not seen: turn slowly on the spot to search
        ev3.screen.print("searching")
        robot.drive(0, 40)
    else:
        # Turn by how far it is from the middle (128); stop when it looks big (close)
        turn = (x - 128) * 0.8
        speed = 0 if w > 120 else 100
        ev3.screen.print("x", x)
        ev3.screen.print("size", w)
        robot.drive(speed, turn)
    wait(50)
robot.stop()
