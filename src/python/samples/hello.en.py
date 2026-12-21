# Screen, sound and light - a first program
from pybricks.hubs import EV3Brick
from pybricks.parameters import Color
from pybricks.tools import wait

ev3 = EV3Brick()                        # get the brick ready


def flash(color, times=3):              # 3 times if not given
    for i in range(times):
        ev3.light.on(color)
        wait(200)
        ev3.light.off()
        wait(200)


# Text - print adds one line at a time
name = "EV3"
print("Hello,", name)
for i in range(3, 0, -1):               # 3, 2, 1
    print(i)
    ev3.speaker.beep(400, 100)
    wait(500)

# Light
flash(Color.RED)
flash(Color.GREEN, 5)

# Drawing - the screen is 178 by 128 dots
ev3.screen.clear()
ev3.screen.draw_circle(89, 60, 45)
ev3.screen.draw_circle(72, 48, 6, fill=True)
ev3.screen.draw_circle(106, 48, 6, fill=True)
ev3.screen.draw_line(70, 78, 80, 86)
ev3.screen.draw_line(80, 86, 98, 86)
ev3.screen.draw_line(98, 86, 108, 78)
ev3.screen.draw_text(60, 112, "Good job!")

# Sound
ev3.speaker.play_notes(["C4/8", "E4/8", "G4/8", "C5/4"], tempo=120)
wait(2000)
