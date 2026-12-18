import unittest
from temp_signal_to_arduino import decide


class FanTests(unittest.TestCase):
    def test_trace(self):
        active = False
        values = []
        for reading in (27.1, 30, 30.05, 29.85, 27.49):
            active = decide(reading, active, 30, 28)
            values.append(active)
        self.assertEqual(values, [False, False, True, True, False])

    def test_invalid(self):
        with self.assertRaises(ValueError):
            decide(float('nan'), False, 30, 28)
        with self.assertRaises(ValueError):
            decide(29, False, 28, 30)
