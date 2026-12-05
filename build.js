/* Inlines the stylesheet and every script into dist/index.html. No dependencies. */
const fs = require("fs");
const path = require("path");

const root = __dirname;
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

let html = read("index.html");

html = html.replace(
  /<link rel="stylesheet" href="([^"]+)">/g,
  (_, href) => "<style>\n" + read(href).trim() + "\n</style>"
);

html = html.replace(
  /<script src="([^"]+)"><\/script>/g,
  (_, src) => "<script>\n" + read(src).trim() + "\n</script>"
);

if (/href="[^"]*\.css"/.test(html) || /<script src=/.test(html)) {
  console.error("build failed: a reference was not replaced");
  process.exit(1);
}

fs.mkdirSync(path.join(root, "dist"), { recursive: true });
fs.writeFileSync(path.join(root, "dist", "index.html"), html);
console.log("dist/index.html  " + (Buffer.byteLength(html) / 1024).toFixed(1) + " kB");
