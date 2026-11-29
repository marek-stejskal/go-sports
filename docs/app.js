/* Men vs. Women at the Olympics - 100 m. Clean scatter: year (X) x time (Y), men & women together, medals, optional trends. No dependencies. */
(function () {
  "use strict";

  var W = 900, H = 470;
  var M = { top: 30, right: 24, bottom: 64, left: 64 };
  var plotW = W - M.left - M.right;
  var plotH = H - M.top - M.bottom;

  var MEN = "#2b6cb0", WOMEN = "#c5305a";
  var MEDAL = { Gold: "#d4af37", Silver: "#aab2bd", Bronze: "#cd7f32" };

  var svg = document.getElementById("chart");
  var statsEl = document.getElementById("stats");
  var chkMedals = document.getElementById("chk-medals");
  var chkTrend = document.getElementById("chk-trend");

  function el(name, attrs, text) {
    var n = document.createElementNS("http://www.w3.org/2000/svg", name);
    if (attrs) for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }

  function fmt(v) {
    // seconds -> "9.85" or "1:23.45"
    var r = Math.round(v * 100) / 100;
    if (r < 60) return (Math.round(r * 100) / 100).toString();
    var m = Math.floor(r / 60), s = r - m * 60;
    return m + ":" + (s < 10 ? "0" : "") + (Math.round(s * 100) / 100);
  }

  function statsFor(arr) {
    var vals = arr.map(function (r) { return r.value; }).sort(function (a, b) { return a - b; });
    if (!vals.length) return null;
    function q(p) { var i = (vals.length - 1) * p; var lo = Math.floor(i), hi = Math.ceil(i); return vals[lo] + (vals[hi] - vals[lo]) * (i - lo); }
    return { n: vals.length, best: vals[0], worst: vals[vals.length - 1], median: q(0.5) };
  }

  // simple linear regression y = a + b*x
  function regression(pts) {
    var n = pts.length;
    if (n < 2) return null;
    var sx = 0, sy = 0, sxx = 0, sxy = 0;
    pts.forEach(function (p) { sx += p.x; sy += p.y; sxx += p.x * p.x; sxy += p.x * p.y; });
    var denom = n * sxx - sx * sx;
    if (Math.abs(denom) < 1e-9) return null;
    var b = (n * sxy - sx * sy) / denom;
    var a = (sy - b * sx) / n;
    return { a: a, b: b };
  }

  function render(data) {
    var recs = data.records.slice();
    var showMedals = chkMedals && chkMedals.checked;
    var showTrend = chkTrend && chkTrend.checked;

    var men = recs.filter(function (r) { return r.sex === "M"; });
    var women = recs.filter(function (r) { return r.sex === "F"; });

    // domains
    var years = recs.map(function (r) { return r.year; });
    var minYear = Math.min.apply(null, years), maxYear = Math.max.apply(null, years);
    if (minYear === maxYear) { minYear -= 1; maxYear += 1; }
    var yearPad = Math.max(0.5, (maxYear - minYear) * 0.06);
    var xMin = minYear - yearPad, xMax = maxYear + yearPad;

    var allVals = recs.map(function (r) { return r.value; });
    var lo = Math.min.apply(null, allVals), hi = Math.max.apply(null, allVals);
    var pad = (hi - lo) * 0.06 || 0.5;
    var yMin = lo - pad, yMax = hi + pad;

    function x(year) { return M.left + (year - xMin) / (xMax - xMin) * plotW; }
    function y(v) { return M.top + (1 - (v - yMin) / (yMax - yMin)) * plotH; } // lower time = better, lower on chart

    svg.innerHTML = "";

    // horizontal grid + y ticks
    var yticks = 6;
    for (var i = 0; i <= yticks; i++) {
      var val = yMin + (yMax - yMin) * i / yticks;
      var yy = y(val);
      svg.appendChild(el("line", { x1: M.left, y1: yy, x2: W - M.right, y2: yy, class: "grid" }));
      svg.appendChild(el("text", { x: M.left - 10, y: yy + 4, "text-anchor": "end", class: "tick" }, fmt(val)));
    }

    // year columns + ticks
    var uniqYears = recs.map(function (r) { return r.year; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
    uniqYears.forEach(function (yr) {
      var xx = x(yr);
      svg.appendChild(el("line", { x1: xx, y1: M.top, x2: xx, y2: M.top + plotH, class: "grid vgrid" }));
      svg.appendChild(el("text", { x: xx, y: M.top + plotH + 22, "text-anchor": "middle", class: "tick" }, String(yr)));
    });

    // axes
    svg.appendChild(el("line", { x1: M.left, y1: M.top + plotH, x2: W - M.right, y2: M.top + plotH, class: "axis" }));
    svg.appendChild(el("line", { x1: M.left, y1: M.top, x2: M.left, y2: M.top + plotH, class: "axis" }));

    // axis titles
    svg.appendChild(el("text", { x: M.left + plotW / 2, y: H - 8, "text-anchor": "middle", class: "axis-title" }, "year of Olympic Games"));
    svg.appendChild(el("text", { x: 16, y: M.top + plotH / 2, class: "axis-title", transform: "rotate(-90 16 " + (M.top + plotH / 2) + ")" }, "time (s) - lower is better"));

    // points (no jitter; true value position; slight per-sex horizontal nudge for readability when overlapping exactly)
    function drawPoints(arr, color) {
      var nudge = (color === MEN ? -1.2 : 1.2);
      arr.forEach(function (r) {
        svg.appendChild(el("circle", {
          cx: x(r.year) + nudge, cy: y(r.value), r: 3.5, fill: color, "fill-opacity": 0.5, class: "pt",
          "data-name": r.athlete, "data-noc": r.noc, "data-value": r.value, "data-medal": r.medal || "",
          "data-year": r.year, "data-games": r.games || ""
        }));
      });
    }
    drawPoints(men, MEN);
    drawPoints(women, WOMEN);

    // reference lines: best overall per sex (dashed)
    function bestLine(arr, color, label, dy) {
      if (!arr.length) return;
      var b = Math.min.apply(null, arr.map(function (r) { return r.value; }));
      var yy = y(b);
      svg.appendChild(el("line", { x1: M.left, y1: yy, x2: W - M.right, y2: yy, class: "ref", stroke: color }));
      svg.appendChild(el("text", { x: W - M.right, y: yy - 5 + dy, "text-anchor": "end", class: "ref-label", fill: color }, label + " " + fmt(b)));
    }
    bestLine(men, MEN, "best man", 0);
    bestLine(women, WOMEN, "best woman", 13);

    // medals on top
    if (showMedals) {
      recs.forEach(function (r) {
        if (!r.medal || !MEDAL[r.medal]) return;
        var nudge = (r.sex === "M" ? -1.2 : 1.2);
        svg.appendChild(el("circle", {
          cx: x(r.year) + nudge, cy: y(r.value), r: 7.5, fill: "none", stroke: MEDAL[r.medal], "stroke-width": 2.2, class: "pt medal-ring",
          "data-name": r.athlete, "data-noc": r.noc, "data-value": r.value, "data-medal": r.medal,
          "data-year": r.year, "data-games": r.games || ""
        }));
      });
    }

    // trend lines per sex
    if (showTrend) {
      drawTrend(men, MEN);
      drawTrend(women, WOMEN);
    }
    function drawTrend(arr, color) {
      var pts = arr.map(function (r) { return { x: r.year, y: r.value }; });
      var reg = regression(pts);
      if (!reg) return;
      var x1 = minYear, x2 = maxYear;
      svg.appendChild(el("line", {
        x1: x(x1), y1: y(reg.a + reg.b * x1), x2: x(x2), y2: y(reg.a + reg.b * x2),
        class: "trend", stroke: color
      }));
    }

    // ---- stats ----
    var sM = statsFor(men), sF = statsFor(women);
    var overlap = null;
    if (sM && sF) {
      var inside = women.filter(function (r) { return r.value >= sM.best && r.value <= sM.worst; }).length;
      overlap = women.length ? Math.round(100 * inside / women.length) : 0;
    }
    function card(label, val) { return '<div class="stat"><span class="stat-v">' + val + '</span><span class="stat-l">' + label + '</span></div>'; }
    var html = "";
    html += card("men", sM ? sM.n : 0);
    html += card("women", sF ? sF.n : 0);
    html += card("years", uniqYears.length ? (uniqYears[0] + "-" + uniqYears[uniqYears.length - 1]) : "-");
    html += card("best man", sM ? fmt(sM.best) + " s" : "-");
    html += card("best woman", sF ? fmt(sF.best) + " s" : "-");
    html += card("median men", sM ? fmt(sM.median) + " s" : "-");
    html += card("median women", sF ? fmt(sF.median) + " s" : "-");
    html += card("overlap (women within men's range)", overlap == null ? "-" : overlap + " %");
    statsEl.innerHTML = html;
  }

  // tooltip
  var tip = document.createElement("div");
  tip.className = "tooltip"; tip.hidden = true; document.body.appendChild(tip);
  svg.addEventListener("mouseover", function (e) {
    var t = e.target;
    if (!t.classList || !t.classList.contains("pt")) return;
    var name = t.getAttribute("data-name") || "";
    var noc = t.getAttribute("data-noc") || "";
    var val = parseFloat(t.getAttribute("data-value"));
    var medal = t.getAttribute("data-medal");
    var yr = t.getAttribute("data-year");
    var games = t.getAttribute("data-games");
    var medalTxt = medal === "Gold" ? " - gold" : medal === "Silver" ? " - silver" : medal === "Bronze" ? " - bronze" : "";
    var where = games ? (games + (yr ? "" : "")) : (yr ? ("Olympics " + yr) : "");
    tip.innerHTML = "<strong>" + name + "</strong>" + (noc ? " (" + noc + ")" : "") + "<br>" +
      (where ? where + "<br>" : "") + fmt(val) + " s" + medalTxt;
    tip.hidden = false;
  });
  svg.addEventListener("mousemove", function (e) { tip.style.left = (e.pageX + 12) + "px"; tip.style.top = (e.pageY + 12) + "px"; });
  svg.addEventListener("mouseout", function () { tip.hidden = true; });

  function rerender() { if (window.__data) render(window.__data); }
  if (chkMedals) chkMedals.addEventListener("change", rerender);
  if (chkTrend) chkTrend.addEventListener("change", rerender);

  fetch("data.json").then(function (r) { return r.json(); }).then(function (data) {
    window.__data = data;
    render(data);
  }).catch(function (err) {
    statsEl.innerHTML = '<p class="err">Could not load data.json: ' + err + "</p>";
  });
})();
