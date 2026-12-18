# Arduino and Raspberry Pi

## Temperature-controlled cooling

[Watch the fan controller and temperature trace · 1 min 18 s](videos/fan-controller.mp4)

The left side shows the circuit and the two fans. On the right, a Raspberry Pi reads ambient and object temperatures from an MLX90614 infrared sensor. A high signal on Arduino input A5 turns on both fans. The enclosure demonstration follows the bench test.

The [original Arduino sketch](sketch_nov26a/sketch_nov26a.ino) samples A5 every 500 ms. The [Pi controller](raspberry-pi/temp_signal_to_arduino.py) is a reconstruction from the recorded terminal output. It uses the demonstrated 30 °C switch-on point and a configurable 28 °C switch-off point to avoid rapid cycling. Object temperature and CPU temperature are logged separately. The experiment demonstrates active cooling. Measuring throttling also requires processor frequency or throttle flags under a controlled workload.

Replay the switching logic on any computer with Python 3.

```sh
cd raspberry-pi
python3 temp_signal_to_arduino.py --replay 27.1 30.05 29.85 27.49
python3 -m unittest
```

For the hardware version, install the packages in [requirements.txt](raspberry-pi/requirements.txt), enable I²C and supply the wired BCM pin with `--pin`. The Arduino drives the motor controller through pins 2–5. The [timed fan sketch](sketch_apr28a/sketch_apr28a.ino) provides a separate bench test.

## Keypad and servo lock

[Watch the keypad, LCD and servo demo · 46 s](videos/keypad-lock.mp4)

The [lock firmware](sketch_nov24a/sketch_nov24a.ino) combines RFID input, a keypad, an I²C display and a servo. Follow the state transitions from card detection to PIN entry and the timed unlock. Both video files are silent, full-length recordings cropped to focus on the hardware and readings.

## Earlier sketches

[Keypad and LCD interface](IR_decode) · [Digital input](day3) · [Analog input](abc)
