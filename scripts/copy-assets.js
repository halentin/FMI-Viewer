// Copies the Plotly bundle next to the webview assets (node_modules is not part of the packaged extension).
const fs = require("fs");
const path = require("path");
const src = path.join(__dirname, "..", "node_modules", "plotly.js-dist-min", "plotly.min.js");
const dst = path.join(__dirname, "..", "media", "plotly.min.js");
fs.mkdirSync(path.dirname(dst), { recursive: true });
fs.copyFileSync(src, dst);
