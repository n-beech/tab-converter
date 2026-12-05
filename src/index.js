/* Node entry point: registers the built-in kernels and hands back the engine. */
const registry = require("./registry.js");

[
  require("./kernels/guitar.js"),
  require("./kernels/banjo5.js"),
  require("./kernels/tenorbanjo.js"),
  require("./kernels/plectrum.js"),
  require("./kernels/mandolin.js")
].forEach((kernel) => registry.register(kernel));

const engine = require("./engine.js");

module.exports = { registry, engine };
