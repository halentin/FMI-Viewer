(function () {
  var vscode = acquireVsCodeApi();
  var $ = function (id) { return document.getElementById(id); };
  var vars = [];          // signal candidates: {name, type, causality, variability, unit, description}
  var selected = {};      // name -> true
  var result = null;      // {time, series, units}
  var GROUPS = [["output", "Outputs"], ["local", "Local"], ["input", "Inputs"], ["parameter", "Parameters"], ["calculatedParameter", "Calculated parameters"]];

  function el(tag, props, children) {
    var e = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === "text") e.textContent = props[k]; else if (k === "className") e.className = props[k]; else e.setAttribute(k, props[k]);
    });
    (children || []).forEach(function (c) { e.appendChild(c); });
    return e;
  }

  function renderStartValues(list) {
    var box = $("startValues");
    box.innerHTML = "";
    list.forEach(function (v) {
      var input = el("input", { type: "text", "data-name": v.name, value: v.start || "", title: v.description || "" });
      box.appendChild(el("div", { className: "row" }, [
        el("label", { text: v.name, title: v.description || v.name }),
        input,
        el("span", { className: "unit", text: v.unit || "" })
      ]));
    });
    if (!list.length) box.appendChild(el("div", { className: "note", text: "This FMU has no parameters or inputs to set." }));
  }

  function setGroup(causality, on) {
    vars.forEach(function (v) { if (v.causality === causality) { if (on) selected[v.name] = true; else delete selected[v.name]; } });
    renderSignals();
    draw();
  }

  function renderSignals() {
    var box = $("signals");
    var filter = $("filter").value.toLowerCase();
    box.innerHTML = "";
    GROUPS.forEach(function (g) {
      var members = vars.filter(function (v) { return v.causality === g[0] && v.name.toLowerCase().indexOf(filter) >= 0; });
      if (!members.length) return;
      var all = el("button", { className: "small", text: "all" });
      var none = el("button", { className: "small", text: "none" });
      all.addEventListener("click", function () { setGroup(g[0], true); });
      none.addEventListener("click", function () { setGroup(g[0], false); });
      box.appendChild(el("div", { className: "group-head" }, [el("span", { text: g[1] + " (" + members.length + ")" }), all, none]));
      members.forEach(function (v) {
        var cb = el("input", { type: "checkbox", id: "sig-" + v.name });
        cb.checked = !!selected[v.name];
        cb.addEventListener("change", function () { if (cb.checked) selected[v.name] = true; else delete selected[v.name]; draw(); });
        box.appendChild(el("div", { className: "sig" }, [cb, el("label", { "for": "sig-" + v.name, text: v.name, title: v.description || v.name }), el("span", { className: "u", text: v.unit || "" })]));
      });
    });
  }

  function cssVar(name, fallback) { var v = getComputedStyle(document.body).getPropertyValue(name).trim(); return v || fallback; }

  function draw() {
    var plot = $("plot");
    var names = vars.map(function (v) { return v.name; }).filter(function (n) { return selected[n] && result && result.series[n]; });
    if (!result || !names.length) {
      Plotly.purge(plot);
      plot.style.height = "auto";
      plot.innerHTML = '<div id="hint">' + (result ? "Select signals on the left to plot them." : "Press Simulate, then select the signals to plot.") + "</div>";
      return;
    }
    // Remove only the hint text. Wiping the container of a drawn chart would leave Plotly with data but no DOM.
    if ($("hint")) plot.innerHTML = "";
    var byName = {};
    vars.forEach(function (v) { byName[v.name] = v; });
    var units = [], groups = {};
    names.forEach(function (n) {
      var u = (result.units && result.units[n]) || "";
      if (!(u in groups)) { groups[u] = []; units.push(u); }
      groups[u].push(n);
    });
    var traces = [], layout = {
      grid: { rows: units.length, columns: 1, pattern: "independent", roworder: "top to bottom" },
      paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)",
      font: { color: cssVar("--vscode-foreground", "#ccc"), family: cssVar("--vscode-font-family", "sans-serif") },
      margin: { l: 70, r: 20, t: 20, b: 50 }, showlegend: true,
      legend: { orientation: "h", y: 1.04 }, hovermode: "x unified"
    };
    var grid = cssVar("--vscode-widget-border", "#555");
    units.forEach(function (u, i) {
      var k = i + 1, suffix = k === 1 ? "" : String(k);
      layout["xaxis" + suffix] = { matches: "x", showticklabels: k === units.length, title: k === units.length ? { text: "time [s]" } : undefined, gridcolor: grid };
      layout["yaxis" + suffix] = { title: { text: u || "-" }, gridcolor: grid, zeroline: false };
      groups[u].forEach(function (n) {
        var v = byName[n];
        traces.push({
          x: result.time, y: result.series[n], name: n, type: "scatter", mode: "lines",
          line: { shape: v && v.variability === "discrete" ? "hv" : "linear" },
          xaxis: "x" + suffix, yaxis: "y" + suffix
        });
      });
    });
    plot.style.height = Math.max(380, units.length * 230) + "px";
    Plotly.react(plot, traces, layout, { responsive: true, displaylogo: false });
  }

  function setStatus(text, isError) {
    var s = $("status");
    s.textContent = text || "";
    s.className = isError ? "error" : "";
  }

  $("simulate").addEventListener("click", function () {
    var start = {};
    document.querySelectorAll("#startValues input[data-name]").forEach(function (i) { start[i.getAttribute("data-name")] = i.value; });
    $("simulate").disabled = true;
    setStatus("Simulating...");
    vscode.postMessage({ type: "simulate", stopTime: $("stopTime").value, outputInterval: $("interval").value, interfaceType: $("interfaceType").value, solver: $("solver").value, stepSize: $("stepSize").value, startValues: start });
  });
  $("filter").addEventListener("input", renderSignals);

  var INTERFACE_LABELS = { CoSimulation: "Co-Simulation", ModelExchange: "Model Exchange" };
  var declared = [];
  // Solver and step size only apply to Model Exchange (and the step size to Euler); for Co-Simulation the output
  // interval is the communication step.
  function updateOptions() {
    var choice = $("interfaceType").value;
    var type = choice !== "auto" ? choice : (declared.indexOf("CoSimulation") >= 0 ? "CoSimulation" : "ModelExchange");
    var me = type === "ModelExchange";
    $("solver").disabled = !me;
    $("stepSize").disabled = !me || $("solver").value !== "Euler";
    $("interval").title = me ? "Distance of the recorded points" : "Co-Simulation: communication step size";
  }
  $("interfaceType").addEventListener("change", updateOptions);
  $("solver").addEventListener("change", updateOptions);

  window.addEventListener("message", function (event) {
    var m = event.data;
    if (m.type === "init") {
      vars = m.signals;
      selected = {};
      m.defaultSelected.forEach(function (n) { selected[n] = true; });
      $("stopTime").value = m.stopTime;
      declared = m.interfaces || [];
      var sel = $("interfaceType");
      sel.innerHTML = "";
      var auto = declared.indexOf("CoSimulation") >= 0 ? "Co-Simulation" : "Model Exchange";
      sel.appendChild(el("option", { value: "auto", text: "Auto (" + auto + ")" }));
      declared.forEach(function (t) { sel.appendChild(el("option", { value: t, text: INTERFACE_LABELS[t] })); });
      updateOptions();
      $("title").textContent = m.title;
      renderStartValues(m.startValues);
      renderSignals();
      draw();
    } else if (m.type === "result") {
      result = m;
      $("simulate").disabled = false;
      setStatus(m.time.length + " points, t = " + m.time[0] + " .. " + m.time[m.time.length - 1] + " s");
      draw();
    } else if (m.type === "error") {
      $("simulate").disabled = false;
      setStatus(m.message, true);
    }
  });

  vscode.postMessage({ type: "ready" });
})();
