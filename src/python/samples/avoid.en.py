# Avoid obstacles - ultrasonic sensor and random
# Ports: motors B and C (wheels), sensors 1 touch (to end), 4 ultrasonic
import random
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, TouchSensor, UltrasonicSensor
from pybricks.parameters import Port, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait

ev3 = EV3Brick()
robot = DriveBase(Motor(Port.B), Motor(Port.C), 56, 120)
touch = TouchSensor(Port.S1)
eyes = UltrasonicSensor(Port.S4)

NEAR = 200                              # turn away when closer than this (mm)
turns = 0


def escape():
    """Back up and turn a random way"""
    global turns
    turns += 1
    ev3.light.on(Color.RED)
    ev3.speaker.beep(300, 100)
    robot.stop()
    robot.straight(-80)
    angle = random.randint(60, 120)
    if random.randint(0, 1) == 0:
        angle = -angle
    robot.turn(angle)
    print("turn", turns, ":", angle)


print("press touch to end")
while not touch.pressed():
    if eyes.distance() < NEAR:
        escape()
    else:
        ev3.light.on(Color.GREEN)
        robot.drive(150, 0)
    wait(20)

robot.stop()
print("escaped", turns, "times")
wait(2000)
