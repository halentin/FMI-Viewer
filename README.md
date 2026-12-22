# FMI Viewer

A VS Code extension for quick inspection of FMU files (Functional Mock-up Interface 2.0 & 3.0).

![FMI Viewer screenshot](https://raw.githubusercontent.com/halentin/FMI-Viewer/main/images/screenshot.png)

## Features

- **Open any `.fmu` file** directly in VS Code as a custom editor
- **Model metadata** — name, FMI version, generation tool, timestamp, GUID/token
- **Interface types & capabilities** — Model Exchange, Co-Simulation, Scheduled Execution with all capability flags
- **Platform detection** — shows which binaries are included (e.g. `x86_64-linux`, `aarch64-darwin`)
- **Variable browser** — filterable, sortable table with virtual scrolling for large models (400k+ variables)
- **Types & units** — the *Type Definitions* (FMI 2.0 `SimpleType`, FMI 3.0 `Float64Type`, `EnumerationType`, ... with quantity, unit, min, max, nominal and enumeration items) and *Units* (base unit in SI exponents, display units with their conversion) of the FMU. In the variable table the new column *Declared Type* shows the `declaredType`, and a variable without its own unit shows the unit of its declared type (in italics)
- **More variable columns** — *Initial* (`exact`, `approx` or `calculated`: how the FMU initializes the variable), *Range* (`min … max`; a bound that is not set on the variable is taken from its declared type, in italics) and, for FMI 3.0 arrays, the shape in the Type column (`Float64[3×3]`; a size given by a structural parameter is resolved to its start value, the tooltip names the parameters)
- **Log categories** — the `LogCategories` of the FMU with their descriptions, the names an importer can enable for debug logging
- **Clocks (FMI 3.0)** — each `Clock` variable with its interval variability, interval, shift, priority, related clocks (`clocks` attribute of a clock) and the variables it clocks
- **Source files and resources** — the files of `sources/` and `resources/` are listed with their size; a click opens one read-only in an editor tab (text only, binary files are not shown, files over 5 MB are refused). The file is read from the FMU by its exact name; nothing is extracted or executed
- **Validate** — click **✓ Validate** in the FMU view to check the `modelDescription.xml` with [FMPy](https://github.com/CATIA-Systems/FMPy) (XML schema, unique variable names, model structure, start values, causality/variability, units). The problems are listed in the page. It needs `fmpy` in the Python of `fmiviewer.pythonPath` (see *Simulation setup*) and does not load or run any binary of the FMU

  ![Variable browser](https://raw.githubusercontent.com/halentin/FMI-Viewer/main/images/variable_browser.png)

  - Filter by name or value reference
  - Filter by causality (input, output, parameter, local, independent)
  - Filter by variability (constant, fixed, tunable, discrete, continuous)
  - Click-to-copy on variable names and value references
- **Documentation** — click **🌐 Open Documentation** in the FMU view (shown if the FMU has `documentation/index.html`, or use the command *FMI-Viewer: Open Documentation*) to show the documentation of the FMU as a website. It opens in the Simple Browser of VS Code; if that is not available it opens in the default browser of the operating system. The files are read from the FMU into memory and served by a small local server on `127.0.0.1` (random port, only reachable with the host name `127.0.0.1` or `localhost`); scripts in the documentation run in the browser like in any web page, so open documentation of FMUs you trust
- **Simulation** — click **▶ Open Simulation** in the FMU view (or the play button in the editor title bar, or the command *FMI-Viewer: Open Simulation*) to simulate the FMU with [FMPy](https://github.com/CATIA-Systems/FMPy) and plot the results with Plotly
  - Set stop time, output interval and start values (parameters, inputs and variables with `initial` exact/approx)
  - Signals are grouped by unit in subplots with linked time axes; tick or untick signals without simulating again
  - Needs Python with `fmpy`, see [Simulation setup](#simulation-setup)

  ![Simulation panel](images/simulation.png)

- **Images** — shows every image in the FMU archive (PNG, SVG, JPEG, GIF, WebP, BMP, ICO), including a PNG and an SVG of the same name. A drop-down filters by group: *Documentation* (`documentation/`), *Icon* (`terminalsAndIcons/`, FMI 2.0 `model.png`) and *Other* (images anywhere else). Images are rendered as plain `<img>` elements, so an SVG cannot run scripts; files over 2 MB are skipped and at most 100 images are loaded
- **Contents tree** — ASCII folder tree of the FMU archive contents
- **Theme integration** — follows your VS Code color theme

## Limitations and scope

- The FMU view only displays data from the FMU archive structure and `modelDescription.xml`; binaries are executed only when you click **Open Simulation**; **Validate** only reads the FMU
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

## Release

A release is a GitHub release with the installable `fmiviewer-<version>.vsix` attached. It is created by `.github/workflows/release.yml` when a version tag is pushed:

1. Raise `version` in `package.json` (for example `npm version minor --no-git-tag-version`) and commit it.
2. Create a tag `v<version>` on that commit and push it. The tag must match `package.json`, otherwise the workflow stops:

   ```sh
   git tag v0.2.0
   git push origin v0.2.0
   ```

3. The workflow runs all unit tests (TypeScript and the Python tests with `fmpy`), builds the extension, packages the `.vsix` and creates the release with generated release notes. If a test fails there is no release. A version with a suffix (`0.2.0-rc.1`) becomes a pre-release.
4. Download `fmiviewer-<version>.vsix` from the release page and install it with `code --install-extension fmiviewer-<version>.vsix`.

The `.vsix` can also be built locally: `npm run build && npx @vscode/vsce package`. The release workflow does not publish to the VS Code Marketplace; the publisher uploads the `.vsix` there separately (on the Marketplace management page or with `vsce publish`).

## AI Disclosure
Parts of this codebase were generated or co-authored with the assistance of AI tools (Claude Code).
