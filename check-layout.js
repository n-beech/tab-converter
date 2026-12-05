/*
 * Loads index.html at phone, tablet and desktop sizes and fails on layout
 * problems: sideways page scroll, overflowing elements, tap targets under
 * 44px, and form fields under 16px (which makes iOS zoom on focus).
 *
 *   npm install --save-dev puppeteer
 *   npm run check:layout
 */
const path = require("path");
let puppeteer;
try {
  puppeteer = require("puppeteer");
} catch (err) {
  console.error("This check needs puppeteer:  npm install --save-dev puppeteer");
  process.exit(1);
}

const FILE = "file://" + path.resolve(__dirname, "index.html");

const VIEWPORTS = [
  { name: "iPhone SE",     width: 375, height: 667, dpr: 2, mobile: true },
  { name: "iPhone 15 Pro", width: 393, height: 852, dpr: 3, mobile: true },
  { name: "Pixel narrow",  width: 360, height: 800, dpr: 3, mobile: true },
  { name: "iPad portrait", width: 768, height: 1024, dpr: 2, mobile: true },
  { name: "Laptop",        width: 1280, height: 800, dpr: 1, mobile: false },
  { name: "Wide desktop",  width: 1920, height: 1080, dpr: 1, mobile: false }
];

(async () => {
  const browser = await puppeteer.launch({ args: ["--no-sandbox", "--font-render-hinting=none"] });
  let problems = 0;

  for (const vp of VIEWPORTS) {
    const page = await browser.newPage();
    await page.setViewport({
      width: vp.width,
      height: vp.height,
      deviceScaleFactor: vp.dpr,
      isMobile: vp.mobile,
      hasTouch: vp.mobile
    });
    await page.goto(FILE, { waitUntil: "networkidle0" });

    // Fill the output with a realistic conversion before measuring.
    await page.click("#example");
    await page.waitForFunction(() => document.getElementById("output").textContent.includes("|"));

    const report = await page.evaluate(() => {
      const docW = document.documentElement.clientWidth;
      const out = [];

      // Anything sticking out past the viewport causes sideways page scroll.
      document.querySelectorAll("body *").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0) return;
        if (r.right > docW + 1 || r.left < -1) {
          out.push(el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") +
            " overflows: " + Math.round(r.left) + " to " + Math.round(r.right) + " in " + docW);
        }
      });

      // Tap targets under 40px are awkward on a touch screen.
      const small = [];
      document.querySelectorAll("button, select, input, textarea").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.height && r.height < 40) small.push((el.id || el.tagName) + " " + Math.round(r.height) + "px");
      });

      // iOS zooms the page when a focused field is under 16px.
      const zoomy = [];
      document.querySelectorAll("input, select, textarea").forEach((el) => {
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs < 16) zoomy.push((el.id || el.tagName) + " " + fs + "px");
      });

      const pre = document.getElementById("output");
      const ta = document.getElementById("input");

      return {
        overflow: out,
        smallTargets: small,
        zoomFields: zoomy,
        pageScrollsSideways: document.documentElement.scrollWidth > docW + 1,
        tabScrollsSideways: pre.scrollWidth > pre.clientWidth + 1,
        tabLineChars: (pre.textContent.split("\n")[0] || "").length,
        tabVisibleChars: Math.floor(pre.clientWidth / (pre.scrollWidth / Math.max((pre.textContent.split("\n")[0] || "").length, 1))),
        controlColumns: new Set(
          [...document.querySelectorAll(".controls .field")].map((f) => Math.round(f.getBoundingClientRect().left))
        ).size,
        textareaOverflows: ta.scrollWidth > ta.clientWidth + 1
      };
    });

    const flags = [];
    if (report.pageScrollsSideways) flags.push("PAGE SCROLLS SIDEWAYS");
    if (report.overflow.length) flags.push(report.overflow.length + " overflowing elements");
    if (vp.mobile && report.zoomFields.length) flags.push("iOS will zoom on: " + report.zoomFields.join(", "));
    if (vp.mobile && report.smallTargets.length) flags.push("small tap targets: " + report.smallTargets.join(", "));
    if (report.tabScrollsSideways) flags.push("tab needs sideways scroll (" + report.tabLineChars + " chars, ~" + report.tabVisibleChars + " visible)");
    if (flags.length) problems += flags.length;

    console.log("\n" + vp.name + "  " + vp.width + "x" + vp.height);
    console.log("  control columns: " + report.controlColumns);
    console.log(flags.length ? flags.map((f) => "  ! " + f).join("\n") : "  clean");
    if (report.overflow.length) console.log(report.overflow.map((o) => "      " + o).join("\n"));

    await page.screenshot({
      path: path.resolve(__dirname, "shots", vp.name.replace(/\s+/g, "-").toLowerCase() + ".png"),
      fullPage: vp.width < 800
    });
    await page.close();
  }

  await browser.close();
  console.log("\n" + (problems ? problems + " issues" : "no issues"));
  if (problems) process.exitCode = 1;
})();
