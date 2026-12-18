"""Numerical checks that do not require a full replication."""
import json
from pathlib import Path
import unittest

import numpy as np
from simulation import clip_rows, s_delta, true_eps_of_scale


class SimulationTests(unittest.TestCase):
    def test_calibration(self):
        archived = json.loads(Path(__file__).with_name('results.json').read_text())
        rows = archived['S1_calibration']
        for row in rows:
            scale = s_delta(row['eps'])
            self.assertAlmostEqual(scale, row['s_delta'], places=7)
            self.assertAlmostEqual(true_eps_of_scale(scale), row['eps'], places=5)

    def test_clip(self):
        original = np.array([[[3., 4.], [0., 0.], [1., 1.]]])
        clipped, fraction = clip_rows(original, 3)
        self.assertAlmostEqual(fraction, 1/3)
        np.testing.assert_allclose(clipped[0], [[1.8, 2.4], [0, 0], [1, 1]])


if __name__ == '__main__':
    unittest.main()
