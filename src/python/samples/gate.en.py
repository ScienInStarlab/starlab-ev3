# Parking gate - making things with class
# Ports: motor A (bar), sensors 1 touch (to end), 4 ultrasonic
from pybricks.hubs import EV3Brick
from pybricks.ev3devices import Motor, TouchSensor, UltrasonicSensor
from pybricks.parameters import Port, Color, Stop
from pybricks.tools import wait

ev3 = EV3Brick()


class Gate:
    def __init__(self, port, angle=90):
        self.motor = Motor(port)
        self.angle = angle
        self.is_open = False
        self.motor.reset_angle(0)       # the current position is closed

    def open(self):
        if not self.is_open:
            ev3.light.on(Color.GREEN)
            self.motor.run_target(200, self.angle, Stop.HOLD)
            self.is_open = True

    def close(self):
        if self.is_open:
            ev3.light.on(Color.RED)
            self.motor.run_target(200, 0, Stop.HOLD)
            self.is_open = False


class Parking:
    def __init__(self, spaces):
        self.spaces = spaces
        self.cars = 0

    def left(self):
        return self.spaces - self.cars

    def enter(self):
        self.cars += 1

    def show(self):
        ev3.screen.clear()
        ev3.screen.draw_text(10, 20, "PARKING")
        ev3.screen.draw_text(10, 45, f"cars {self.cars}  left {self.left()}")
        if self.left() == 0:
            ev3.screen.draw_text(10, 70, "FULL")


gate = Gate(Port.A)
parking = Parking(3)
eyes = UltrasonicSensor(Port.S4)
touch = TouchSensor(Port.S1)

ev3.light.on(Color.RED)
parking.show()
while not touch.pressed() and parking.left() > 0:
    if eyes.distance() < 150:           # a car is here
        gate.open()
        while eyes.distance() < 150 and not touch.pressed():
            wait(50)                    # until it has passed
        wait(500)
        gate.close()
        parking.enter()
        parking.show()
        ev3.speaker.beep()
    wait(50)

gate.close()
wait(3000)
