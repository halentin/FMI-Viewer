"""Tests for python/validate.py. Run with: python -m unittest discover -s test -p "test_*.py"

Needs fmpy in the interpreter and the Reference FMUs in test/fixtures (npm test downloads them).
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPT = os.path.join(ROOT, "python", "validate.py")
BALL = os.path.join(ROOT, "test", "fixtures", "3.0", "BouncingBall.fmu")

try:
    import fmpy  # noqa: F401
    HAVE_FMPY = True
except ImportError:
    HAVE_FMPY = False


def run(fmu):
    proc = subprocess.run([sys.executable, SCRIPT], input=json.dumps({"fmu": fmu}), capture_output=True, text=True, timeout=120)
    lines = [l for l in proc.stdout.splitlines() if l.startswith("RESULT:")]
    assert lines, f"no RESULT line; stderr: {proc.stderr}"
    return json.loads(lines[-1][len("RESULT:"):])


def modified_copy(directory, replace):
    """Copy of BouncingBall.fmu whose modelDescription.xml has `replace` applied (old -> new)."""
    target = os.path.join(directory, "modified.fmu")
    with zipfile.ZipFile(BALL) as src, zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as dst:
        for item in src.infolist():
            data = src.read(item.filename)
            if item.filename == "modelDescription.xml":
                text = data.decode("utf-8")
                for old, new in replace.items():
                    assert old in text, old
                    text = text.replace(old, new)
                data = text.encode("utf-8")
            dst.writestr(item, data)
    return target


@unittest.skipUnless(HAVE_FMPY, "fmpy is not installed in this Python")
@unittest.skipUnless(os.path.exists(BALL), "run npm test once to download the Reference FMUs")
class ValidateTest(unittest.TestCase):
    def test_valid_reference_fmu_has_no_problems(self):
        result = run(BALL)
        self.assertEqual(result["problems"], [])
        self.assertTrue(result["fmpyVersion"])

    def test_duplicate_variable_name_is_reported(self):
        with tempfile.TemporaryDirectory() as tmp:
            # rename the velocity v to h: two variables with the same name
            fmu = modified_copy(tmp, {'name="v"': 'name="h"'})
            problems = run(fmu)["problems"]
        self.assertTrue(problems, "expected at least one problem")
        self.assertTrue(any("not unique" in p for p in problems), problems)

    def test_broken_xml_is_reported(self):
        with tempfile.TemporaryDirectory() as tmp:
            fmu = modified_copy(tmp, {"</fmiModelDescription>": ""})
            result = run(fmu)
        self.assertTrue(result.get("problems") or result.get("error"), result)

    def test_missing_fmu_is_an_error(self):
        self.assertIn("not found", run(os.path.join(ROOT, "test", "fixtures", "missing.fmu"))["error"])

    def test_file_that_is_not_a_zip_is_an_error(self):
        self.assertIn("not a zip", run(os.path.join(ROOT, "package.json"))["error"])


if __name__ == "__main__":
    unittest.main()
