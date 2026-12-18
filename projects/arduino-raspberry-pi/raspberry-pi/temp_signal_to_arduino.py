"""Reconstruction of the MLX90614 signal loop shown in the fan demonstration."""
import argparse
import json
import math
import time
from pathlib import Path


def decide(temperature, active, on, off):
    if not (math.isfinite(temperature) and math.isfinite(on) and math.isfinite(off) and off < on):
        raise ValueError("Expected a finite reading and off < on")
    return temperature > off if active else temperature > on


def cpu_temperature():
    try:
        return int(Path("/sys/class/thermal/thermal_zone0/temp").read_text()) / 1000
    except (ValueError, OSError):
        return None


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--pin", type=int, help="BCM output pin wired to Arduino A5")
    cli.add_argument("--on", type=float, default=30)
    cli.add_argument("--off", type=float, default=28)
    cli.add_argument("--replay", nargs="+", type=float, help="Object readings in °C, no GPIO access")
    args = cli.parse_args()
    active = decide(args.off, False, args.on, args.off)
    if args.replay:
        for value in args.replay:
            active = decide(value, active, args.on, args.off)
            print(json.dumps(dict(object_c=value, high=active)))
        return
    if args.pin is None:
        cli.error("Choose --pin for the connected output or --replay for a saved trace")
    import board
    import adafruit_mlx90614
    from gpiozero import DigitalOutputDevice

    sensor = adafruit_mlx90614.MLX90614(board.I2C())
    with DigitalOutputDevice(args.pin, initial_value=False) as signal:
        try:
            while True:
                try:
                    ambient, obj = sensor.ambient_temperature, sensor.object_temperature
                    active = decide(obj, active, args.on, args.off)
                    signal.value = active
                    print(json.dumps(dict(t=time.time(), ambient_c=ambient, object_c=obj,
                                          cpu_c=cpu_temperature(), high=active)), flush=True)
                except (OSError, ValueError) as exc:
                    # Keep cooling requested while a failed sensor is retried.
                    signal.on()
                    active = True
                    print(json.dumps(dict(t=time.time(), error=str(exc), high=True)), flush=True)
                time.sleep(.5)
        except KeyboardInterrupt:
            pass
        finally:
            signal.off()


if __name__ == "__main__":
    main()
