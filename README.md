# FMI Viewer

A VS Code extension for quick inspection of FMU files (Functional Mock-up Interface 2.0 & 3.0).

![FMI Viewer screenshot](https://raw.githubusercontent.com/halentin/FMI-Viewer/main/images/screenshot.png)

## Features

- **Open any `.fmu` file** directly in VS Code as a custom editor
- **Model metadata** — name, FMI version, generation tool, timestamp, GUID/token
- **Interface types & capabilities** — Model Exchange, Co-Simulation, Scheduled Execution with all capability flags
- **Platform detection** — shows which binaries are included (e.g. `x86_64-linux`, `aarch64-darwin`)
- **Variable browser** — filterable, sortable table with virtual scrolling for large models (400k+ variables)

  ![Variable browser](https://raw.githubusercontent.com/halentin/FMI-Viewer/main/images/variable_browser.png)

  - Filter by name or value reference
  - Filter by causality (input, output, parameter, local, independent)
  - Filter by variability (constant, fixed, tunable, discrete, continuous)
  - Click-to-copy on variable names and value references
- **Simulation** — click **▶ Open Simulation** in the FMU view (or the play button in the editor title bar, or the command *FMI-Viewer: Open Simulation*) to simulate the FMU with [FMPy](https://github.com/CATIA-Systems/FMPy) and plot the results with Plotly
  - Set stop time, output interval and start values (parameters, inputs and variables with `initial` exact/approx)
  - Signals are grouped by unit in subplots with linked time axes; tick or untick signals without simulating again
  - Needs Python with `fmpy`, see [Simulation setup](#simulation-setup)

  ![Simulation panel](images/simulation.png)

- **Contents tree** — ASCII folder tree of the FMU archive contents
- **Theme integration** — follows your VS Code color theme

## Limitations and scope

- The FMU view only displays data from the FMU archive structure and `modelDescription.xml`; binaries are executed only when you click **Open Simulation**
- Simulation runs the FMU through the plain FMI API with start values only; no bus frames (e.g. FMI-LS-BUS) are injected
- Only local `.fmu` files can be simulated
- The simulation records every numeric variable; Binary, Clock, String and Enumeration variables are not plotted

## Simulation setup

The simulation runs `python/simulate.py` with the interpreter from the setting `fmiviewer.pythonPath` (default `python3`). That Python needs [FMPy](https://github.com/CATIA-Systems/FMPy):

```sh
python3 -m venv ~/fmpy-venv
~/fmpy-venv/bin/pip install fmpy
```

Then set `fmiviewer.pythonPath` to `~/fmpy-venv/bin/python` (absolute path). On Debian/Ubuntu the system Python is externally managed (PEP 668), so `pip install` into it fails; use a virtual environment.

## Developing

```sh
npm install
npm run build
```

The bundle is written to `build/extension.js`. `npm run build` also copies Plotly into `media/`.

Press `F5` in VS Code to launch the Extension Development Host.

## Testing

Tests download the [Reference FMUs](https://github.com/modelica/Reference-FMUs) automatically on first run.

```sh
npm test
```

The simulation script `python/simulate.py` has its own tests. They need `fmpy` in the Python used and the Reference FMUs from `npm test`; otherwise they are skipped:

```sh
npm run test:python
```

GitHub Actions (`.github/workflows/test.yml`, ubuntu-latest) runs the build, `npm test` and `npm run test:python` with `fmpy` on every push and pull request. The job fails if a test fails or if the Python tests are skipped.

### Release

Raise `version` in `package.json`, commit, then push a tag with that version:

```sh
git tag v0.2.0 && git push origin v0.2.0
```

`.github/workflows/release.yml` runs all tests, checks that the tag matches `package.json`, builds the extension, packages `fmiviewer-<version>.vsix` and creates a GitHub release with the `.vsix` attached. Versions with a suffix (`0.2.0-rc.1`) become pre-releases. The release does not publish to the VS Code Marketplace.

## AI Disclosure
Parts of this codebase were generated or co-authored with the assistance of AI tools (Claude Code).
