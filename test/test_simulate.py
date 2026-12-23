"""Tests for python/simulate.py. Run with: python -m unittest discover -s test -p "test_*.py"

Needs fmpy in the interpreter and the Reference FMUs in test/fixtures (npm test downloads them).
"""
import json
import os
import subprocess
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPT = os.path.join(ROOT, "python", "simulate.py")
BALL = os.path.join(ROOT, "test", "fixtures", "2.0", "BouncingBall.fmu")

try:
    import fmpy  # noqa: F401
    HAVE_FMPY = True
except ImportError:
    HAVE_FMPY = False


def run(request):
    proc = subprocess.run([sys.executable, SCRIPT], input=json.dumps(request), capture_output=True, text=True, timeout=120)
    lines = [l for l in proc.stdout.splitlines() if l.startswith("RESULT:")]
    assert lines, f"no RESULT line; stderr: {proc.stderr}"
    return json.loads(lines[-1][len("RESULT:"):])


@unittest.skipUnless(HAVE_FMPY, "fmpy is not installed in this Python")
@unittest.skipUnless(os.path.exists(BALL), "run npm test once to download the Reference FMUs")
class SimulateTest(unittest.TestCase):
    def request(self, **kw):
        base = {"fmu": BALL, "stopTime": 1.0, "outputInterval": 0.1, "startValues": {}, "variables": ["h", "v"]}
        base.update(kw)
        return base

    def test_records_requested_variables(self):
        result = run(self.request())
        self.assertNotIn("error", result)
        self.assertEqual(set(result["series"]), {"h", "v"})
        self.assertEqual(len(result["time"]), len(result["series"]["h"]))
        self.assertAlmostEqual(result["time"][-1], 1.0)
        self.assertIn("units", result)

    def test_start_value_is_applied(self):
        result = run(self.request(startValues={"h": "5"}, variables=["h"]))
        self.assertAlmostEqual(result["series"]["h"][0], 5.0)

    def test_empty_start_value_is_ignored(self):
        result = run(self.request(startValues={"h": " "}, variables=["h"]))
        self.assertNotIn("error", result)

    def test_unknown_start_variable_is_an_error(self):
        result = run(self.request(startValues={"nope": "1"}))
        self.assertIn("unknown variable", result["error"])

    def test_model_exchange_with_euler_and_step_size(self):
        result = run(self.request(fmiType="ModelExchange", solver="Euler", stepSize=0.01, outputInterval=0.1))
        self.assertNotIn("error", result)
        self.assertAlmostEqual(result["time"][1] - result["time"][0], 0.1)

    def test_euler_needs_an_output_interval_that_is_a_multiple_of_the_step(self):
        result = run(self.request(fmiType="ModelExchange", solver="Euler", stepSize=0.03, outputInterval=0.1))
        self.assertIn("multiple of step_size", result["error"])

    def test_co_simulation_and_cvode_both_run(self):
        for options in ({"fmiType": "CoSimulation"}, {"fmiType": "ModelExchange", "solver": "CVode"}):
            result = run(self.request(**options))
            self.assertNotIn("error", result, options)
            self.assertAlmostEqual(result["time"][-1], 1.0)

    def test_missing_fmu_is_an_error(self):
        result = run(self.request(fmu=os.path.join(ROOT, "does-not-exist.fmu")))
        self.assertIn("error", result)

    def test_unknown_output_variables_are_skipped(self):
        result = run(self.request(variables=["h", "nope"]))
        self.assertEqual(set(result["series"]), {"h"})


if __name__ == "__main__":
    unittest.main()
