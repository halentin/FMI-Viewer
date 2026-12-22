#!/usr/bin/env python3
"""Validates the modelDescription.xml of an FMU with FMPy for the FMI Viewer.

FMPy checks the XML schema, the uniqueness and validity of the variable names, the model structure, required start
values, combinations of causality and variability, and units. It only reads the FMU; no binary is loaded.

Reads one JSON request from stdin:  {"fmu": path}
Writes a line "RESULT:<json>" to stdout (other output is ignored):
  {"problems": ["..."], "fmpyVersion": "0.3.x"}   or   {"error": "..."}
"""
import json
import os
import sys


def emit(obj):
    sys.stdout.write("\nRESULT:" + json.dumps(obj) + "\n")
    sys.stdout.flush()


def main():
    request = json.load(sys.stdin)
    fmu = request.get("fmu", "")
    if not os.path.isfile(fmu):
        emit({"error": f"FMU not found: {fmu}"})
        return
    try:
        import fmpy
        try:
            from fmpy.validation import validate_fmu
        except ImportError:  # older FMPy versions export it from the package
            validate_fmu = fmpy.validate_fmu
    except ImportError as e:
        emit({"error": f"FMPy is not installed in this Python ({e})"})
        return
    try:
        problems = [str(p) for p in validate_fmu(fmu)]
    except Exception as e:  # e.g. a file that is not a zip archive
        emit({"error": f"{type(e).__name__}: {e}"})
        return
    emit({"problems": problems, "fmpyVersion": getattr(fmpy, "__version__", "")})


if __name__ == "__main__":
    main()
