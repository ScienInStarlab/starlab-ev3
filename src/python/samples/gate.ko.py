# 주차장 차단기 — class 로 물건 만들기
# 꽂는 곳: 모터 A (차단봉), 센서 1 터치(끝내기), 4 초음파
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
        self.motor.reset_angle(0)       # 지금 자리를 닫힘으로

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
    if eyes.distance() < 150:           # 차가 옴
        gate.open()
        while eyes.distance() < 150 and not touch.pressed():
            wait(50)                    # 지나갈 때까지
        wait(500)
        gate.close()
        parking.enter()
        parking.show()
        ev3.speaker.beep()
    wait(50)

gate.close()
wait(3000)
