#!/usr/bin/env python3
"""Simulates an FMU with FMPy for the FMI Viewer and records the requested variables.

Reads one JSON request from stdin:
  {"fmu": path, "stopTime": s, "outputInterval": s | null,
   "startValues": {name: "value"}, "variables": [name, ...],
   "fmiType": "CoSimulation" | "ModelExchange" (optional), "solver": "CVode" | "Euler" (optional, Model Exchange),
   "stepSize": s (optional, fixed step of Euler)}
Writes a line "RESULT:<json>" to stdout (other output of FMPy or the FMU is ignored):
  {"time": [...], "series": {name: [...]}, "units": {name: unit}}   or   {"error": "..."}
"""
import json
import math
import sys


def emit(obj):
    sys.stdout.write("\nRESULT:" + json.dumps(obj) + "\n")
    sys.stdout.flush()


def clean(value):
    if isinstance(value, float) and not math.isfinite(value):
        return None
    if isinstance(value, bool):
        return int(value)
    return value


def convert(text, fmi_type):
    if fmi_type.startswith("Float") or fmi_type == "Real":
        return float(text)
    if fmi_type.startswith("Int") or fmi_type.startswith("UInt") or fmi_type == "Integer":
        return int(float(text))
    if fmi_type == "Boolean":
        return str(text).strip().lower() in ("1", "true", "yes")
    return text


def main():
    request = json.load(sys.stdin)
    try:
        from fmpy import read_model_description, simulate_fmu
    except ImportError as err:
        emit({"error": f"FMPy is not installed in this Python ({sys.executable}): {err}. "
                       "Install it with: pip install fmpy"})
        return

    try:
        model_description = read_model_description(request["fmu"])
        variables = {v.name: v for v in model_description.modelVariables}
        start_values = {}
        for name, text in (request.get("startValues") or {}).items():
            if name not in variables:
                raise ValueError(f"unknown variable '{name}'")
            if str(text).strip() != "":
                start_values[name] = convert(text, variables[name].type)
        names = [n for n in request["variables"] if n in variables]

        options = {}
        if request.get("fmiType"):
            options["fmi_type"] = request["fmiType"]
        if request.get("solver"):
            options["solver"] = request["solver"]
        if request.get("stepSize"):
            options["step_size"] = float(request["stepSize"])
        result = simulate_fmu(
            request["fmu"],
            stop_time=float(request["stopTime"]),
            output_interval=request.get("outputInterval") or None,
            start_values=start_values,
            output=names,
            **options,
        )
        series = {n: [clean(x) for x in result[n].tolist()] for n in result.dtype.names if n != "time"}
        units = {}
        for n in series:
            v = variables[n]
            units[n] = v.unit or (v.declaredType.unit if v.declaredType is not None else None) or ""
        emit({"time": [float(t) for t in result["time"]], "series": series, "units": units})
    except Exception as err:  # reported to the user in the panel
        emit({"error": f"{type(err).__name__}: {err}"})


if __name__ == "__main__":
    main()
