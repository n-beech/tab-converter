/*
 * Optional analytics. Off unless CONFIG.code is set.
 *
 * Two separate things:
 *
 *   The badge    total site views, read from GoatCounter's public counter
 *                endpoint and shown in the footer.
 *
 *   Pairings     one event per conversion, counted as "convert/guitar-to-banjo5".
 *                These show up as paths in the GoatCounter dashboard, which is
 *                where the ranking of instrument pairs lives.
 *
 * Nothing about the tab itself is sent: not the input, not the output, not the
 * tuning or capo. The event carries two instrument ids and nothing else.
 *
 * Counting is skipped entirely when the browser asks not to be tracked. That
 * check is ours, not the service's, so it holds even if the service changes.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.TabShop = root.TabShop || {};
    root.TabShop.analytics = factory();
    if (root.document) {
      if (root.document.readyState === "loading") {
        root.document.addEventListener("DOMContentLoaded", root.TabShop.analytics.init);
      } else {
        root.TabShop.analytics.init();
      }
    }
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var CONFIG = {
    // Your GoatCounter code: the MYCODE in MYCODE.goatcounter.com.
    // Leave empty and this whole module does nothing.
    code: "",

    // Show the total view count in the footer. Needs "Allow adding visitor
    // counts on your website" enabled in the GoatCounter site settings.
    badge: true,

    // Count which instrument pairing each conversion used.
    pairings: true,

    // Also read those pairing counts back and show a ranking on the page.
    // This asks the counter endpoint for one path per pairing, so it is a
    // request per pair, and it only works if event paths resolve there.
    // Missing pairs are skipped, so the worst case is an empty ranking.
    leaderboard: false
  };

  var STORE_KEY = "tabshop:pairings";

  /* ---------- pure helpers, tested under node ---------- */

  function pairPath(from, to) {
    return "convert/" + from + "-to-" + to;
  }

  function pairTitle(fromName, toName) {
    return fromName + " to " + toName;
  }

  function doNotTrack(nav, win) {
    nav = nav || {};
    win = win || {};
    return nav.doNotTrack === "1" ||
      nav.doNotTrack === "yes" ||
      win.doNotTrack === "1" ||
      nav.msDoNotTrack === "1" ||
      nav.globalPrivacyControl === true;
  }

  // Counts arrive as formatted strings with thousands separators.
  function parseCount(value) {
    if (typeof value === "number") return value;
    var n = parseInt(String(value == null ? "" : value).replace(/[^\d]/g, ""), 10);
    return isNaN(n) ? 0 : n;
  }

  function rank(counts, limit) {
    return Object.keys(counts)
      .map(function (k) { return { pair: k, count: parseCount(counts[k]) }; })
      .filter(function (e) { return e.count > 0; })
      .sort(function (a, b) {
        return b.count - a.count || a.pair.localeCompare(b.pair);
      })
      .slice(0, limit === undefined ? 3 : limit);
  }

  function bump(store, key) {
    var next = {};
    Object.keys(store || {}).forEach(function (k) { next[k] = store[k]; });
    next[key] = (next[key] || 0) + 1;
    return next;
  }

  /* ---------- browser side ---------- */

  var enabled = false;
  var labels = {};

  function counterUrl(path) {
    return "https://" + CONFIG.code + ".goatcounter.com/counter/" + encodeURIComponent(path) + ".json";
  }

  function loadScript() {
    var s = document.createElement("script");
    s.async = true;
    s.src = "//gc.zgo.at/count.js";
    s.setAttribute("data-goatcounter", "https://" + CONFIG.code + ".goatcounter.com/count");
    document.head.appendChild(s);
  }

  function readStore() {
    try {
      return JSON.parse(window.localStorage.getItem(STORE_KEY) || "{}") || {};
    } catch (err) {
      return {};
    }
  }

  function writeStore(data) {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(data));
    } catch (err) {
      /* private browsing, storage full, or storage switched off */
    }
  }

  function fetchCount(path) {
    return fetch(counterUrl(path), { mode: "cors" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return j ? parseCount(j.count) : 0; })
      .catch(function () { return 0; });
  }

  function showBadge() {
    var host = document.getElementById("counter");
    if (!host) return;
    fetchCount("TOTAL").then(function (n) {
      if (!n) return;
      host.textContent = n.toLocaleString() + " views so far";
      host.hidden = false;
    });
  }

  function showLeaderboard(pairs) {
    var host = document.getElementById("leaderboard");
    if (!host || !pairs.length) return;
    Promise.all(pairs.map(function (p) { return fetchCount(p.path); })).then(function (counts) {
      var byPair = {};
      pairs.forEach(function (p, i) { byPair[p.label] = counts[i]; });
      var top = rank(byPair, 3);
      if (!top.length) return;
      host.textContent = "Most converted: " + top.map(function (e) {
        return e.pair + " (" + e.count.toLocaleString() + ")";
      }).join(", ");
      host.hidden = false;
    });
  }

  function showLocal() {
    var host = document.getElementById("local-count");
    if (!host) return;
    var top = rank(readStore(), 1);
    if (!top.length) return;
    host.textContent = "You convert " + (labels[top[0].pair] || top[0].pair) +
      " most: " + top[0].count + (top[0].count === 1 ? " conversion" : " conversions") + " on this device.";
    host.hidden = false;
  }

  /* ---------- api ---------- */

  function init() {
    if (!CONFIG.code) return;
    if (doNotTrack(navigator, window)) return;
    enabled = true;
    loadScript();
    if (CONFIG.badge) showBadge();
    showLocal();
  }

  // Called by the UI after each successful conversion.
  function recordConversion(from, to, fromName, toName) {
    var key = from + " to " + to;
    labels[key] = pairTitle(fromName || from, toName || to);
    writeStore(bump(readStore(), key));
    showLocal();

    if (!enabled || !CONFIG.pairings) return;
    if (window.goatcounter && window.goatcounter.count) {
      window.goatcounter.count({
        path: pairPath(from, to),
        title: pairTitle(fromName || from, toName || to),
        event: true
      });
    }
  }

  // Pairs is [{ path, label }]; the UI supplies it from the registry.
  function showRanking(pairs) {
    if (!enabled || !CONFIG.leaderboard) return;
    showLeaderboard(pairs || []);
  }

  return {
    config: CONFIG,
    init: init,
    recordConversion: recordConversion,
    showRanking: showRanking,
    pairPath: pairPath,
    pairTitle: pairTitle,
    doNotTrack: doNotTrack,
    parseCount: parseCount,
    rank: rank,
    bump: bump
  };
});
