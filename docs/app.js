/* Men vs. Women at the Olympics - 100 m.
   Multiple chart types (scatter by year / beeswarm / box / histogram / ECDF), men & women together, medals, optional trends.
   No dependencies, plain SVG. */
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
  var selChart = document.getElementById("sel-chart");

  // ---------- helpers ----------
  function el(name, attrs, text) {
    var n = document.createElementNS("http://www.w3.org/2000/svg", name);
    if (attrs) for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }
  function fmt(v) {
    var r = Math.round(v * 100) / 100;
    if (r < 60) return (Math.round(r * 100) / 100).toString();
    var m = Math.floor(r / 60), s = r - m * 60;
    return m + ":" + (s < 10 ? "0" : "") + (Math.round(s * 100) / 100);
  }
  function quantile(sorted, p) {
    if (!sorted.length) return null;
    var i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
  }
  function statsFor(arr) {
    var vals = arr.map(function (r) { return r.value; }).sort(function (a, b) { return a - b; });
    if (!vals.length) return null;
    return { n: vals.length, best: vals[0], worst: vals[vals.length - 1], median: quantile(vals, 0.5) };
  }
  function regression(pts) {
    var n = pts.length; if (n < 2) return null;
    var sx = 0, sy = 0, sxx = 0, sxy = 0;
    pts.forEach(function (p) { sx += p.x; sy += p.y; sxx += p.x * p.x; sxy += p.x * p.y; });
    var denom = n * sxx - sx * sx; if (Math.abs(denom) < 1e-9) return null;
    var b = (n * sxy - sx * sy) / denom; return { a: (sy - b * sx) / n, b: b };
  }
  function dataAttrs(r) {
    return { class: "pt", "data-name": r.athlete, "data-noc": r.noc, "data-value": r.value,
      "data-medal": r.medal || "", "data-year": r.year, "data-games": r.games || "" };
  }
  function withClass(base, extra) { var o = {}; for (var k in base) o[k] = base[k]; o["class"] = (base["class"] ? base["class"] + " " : "") + extra; return o; }

  // ---------- shared scales / frame ----------
  function valueDomain(recs) {
    var vals = recs.map(function (r) { return r.value; });
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    var pad = (hi - lo) * 0.06 || 0.5;
    return [lo - pad, hi + pad];
  }
  function yAxis(yMin, yMax, y, title) {
    var ticks = 6;
    for (var i = 0; i <= ticks; i++) {
      var val = yMin + (yMax - yMin) * i / ticks, yy = y(val);
      svg.appendChild(el("line", { x1: M.left, y1: yy, x2: W - M.right, y2: yy, class: "grid" }));
      svg.appendChild(el("text", { x: M.left - 10, y: yy + 4, "text-anchor": "end", class: "tick" }, fmt(val)));
    }
    svg.appendChild(el("line", { x1: M.left, y1: M.top + plotH, x2: W - M.right, y2: M.top + plotH, class: "axis" }));
    svg.appendChild(el("line", { x1: M.left, y1: M.top, x2: M.left, y2: M.top + plotH, class: "axis" }));
    svg.appendChild(el("text", { x: 16, y: M.top + plotH / 2, class: "axis-title", transform: "rotate(-90 16 " + (M.top + plotH / 2) + ")" }, title));
  }
  function xTitle(text) { svg.appendChild(el("text", { x: M.left + plotW / 2, y: H - 8, "text-anchor": "middle", class: "axis-title" }, text)); }

  // ---------- CHART TYPE: scatter by year ----------
  function drawScatter(recs, men, women, showMedals, showTrend) {
    var years = recs.map(function (r) { return r.year; });
    var minYear = Math.min.apply(null, years), maxYear = Math.max.apply(null, years);
    if (minYear === maxYear) { minYear -= 1; maxYear += 1; }
    var yearPad = Math.max(0.5, (maxYear - minYear) * 0.06);
    var xMin = minYear - yearPad, xMax = maxYear + yearPad;
    var dom = valueDomain(recs), yMin = dom[0], yMax = dom[1];
    function x(year) { return M.left + (year - xMin) / (xMax - xMin) * plotW; }
    function y(v) { return M.top + (1 - (v - yMin) / (yMax - yMin)) * plotH; }

    var uniqYears = years.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
    uniqYears.forEach(function (yr) {
      var xx = x(yr);
      svg.appendChild(el("line", { x1: xx, y1: M.top, x2: xx, y2: M.top + plotH, class: "grid vgrid" }));
      svg.appendChild(el("text", { x: xx, y: M.top + plotH + 22, "text-anchor": "middle", class: "tick" }, String(yr)));
    });
    yAxis(yMin, yMax, y, "time (s) - lower is better");
    xTitle("year of Olympic Games");

    function drawPts(arr, color) {
      var nudge = (color === MEN ? -1.2 : 1.2);
      arr.forEach(function (r) { svg.appendChild(el("circle", mergePos(dataAttrs(r), x(r.year) + nudge, y(r.value), 3.5, color))); });
    }
    drawPts(men, MEN); drawPts(women, WOMEN);

    bestLine(men, MEN, "best man", 0, x, y);
    bestLine(women, WOMEN, "best woman", 13, x, y);

    if (showMedals) drawMedalRings(recs, function (r) { return x(r.year) + (r.sex === "M" ? -1.2 : 1.2); }, y);
    if (showTrend) { drawTrend(men, MEN, minYear, maxYear, x, y); drawTrend(women, WOMEN, minYear, maxYear, x, y); }
  }
  function mergePos(attrs, cx, cy, r, color) { var o = {}; for (var k in attrs) o[k] = attrs[k]; o.cx = cx; o.cy = cy; o.r = r; o.fill = color; o["fill-opacity"] = 0.5; return o; }
  function bestLine(arr, color, label, dy, x, y) {
    if (!arr.length) return;
    var b = Math.min.apply(null, arr.map(function (r) { return r.value; })), yy = y(b);
    svg.appendChild(el("line", { x1: M.left, y1: yy, x2: W - M.right, y2: yy, class: "ref", stroke: color }));
    svg.appendChild(el("text", { x: W - M.right, y: yy - 5 + dy, "text-anchor": "end", class: "ref-label", fill: color }, label + " " + fmt(b)));
  }
  function drawTrend(arr, color, minYear, maxYear, x, y) {
    var reg = regression(arr.map(function (r) { return { x: r.year, y: r.value }; })); if (!reg) return;
    svg.appendChild(el("line", { x1: x(minYear), y1: y(reg.a + reg.b * minYear), x2: x(maxYear), y2: y(reg.a + reg.b * maxYear), class: "trend", stroke: color }));
  }

  // ---------- CHART TYPE: beeswarm ----------
  function drawBeeswarm(recs, men, women, showMedals) {
    var dom = valueDomain(recs), yMin = dom[0], yMax = dom[1];
    function y(v) { return M.top + (1 - (v - yMin) / (yMax - yMin)) * plotH; }
    yAxis(yMin, yMax, y, "time (s) - lower is better");
    xTitle("beeswarm swarm - men | women");

    var colW = plotW / 2, menCx = M.left + colW * 0.5, womenCx = M.left + colW * 1.5, R = 4;
    svg.appendChild(el("line", { x1: M.left + colW, y1: M.top, x2: M.left + colW, y2: M.top + plotH, class: "grid" }));
    svg.appendChild(el("text", { x: menCx, y: M.top + plotH + 22, "text-anchor": "middle", class: "col-label m" }, "men (" + men.length + ")"));
    svg.appendChild(el("text", { x: womenCx, y: M.top + plotH + 22, "text-anchor": "middle", class: "col-label f" }, "women (" + women.length + ")"));

    function swarm(arr, cx, color, showMedals) {
      var pts = arr.slice().sort(function (a, b) { return a.value - b.value; });
      var placed = [];
      pts.forEach(function (r) {
        var yy = y(r.value), off = 0, k = 0;
        while (k < 1000) {
          var cand = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (R * 2 + 0.6);
          var ok = true;
          for (var i = 0; i < placed.length; i++) {
            var dx = (cx + cand) - placed[i].cx, dy = yy - placed[i].cy;
            if (dx * dx + dy * dy < (R * 2 + 0.4) * (R * 2 + 0.4)) { ok = false; break; }
          }
          if (ok && Math.abs(cand) <= colW * 0.45) { off = cand; break; }
          k++;
        }
        var cxp = cx + off; placed.push({ cx: cxp, cy: yy });
        svg.appendChild(el("circle", mergePos(dataAttrs(r), cxp, yy, R, color)));
        if (showMedals && r.medal && MEDAL[r.medal]) {
          var a = dataAttrs(r); var ring = {}; for (var kk in a) ring[kk] = a[kk];
          ring.cx = cxp; ring.cy = yy; ring.r = R + 3.5; ring.fill = "none"; ring.stroke = MEDAL[r.medal]; ring["stroke-width"] = 2.2; ring["class"] = "pt medal-ring";
          svg.appendChild(el("circle", ring));
        }
      });
    }
    swarm(men, menCx, MEN, showMedals); swarm(women, womenCx, WOMEN, showMedals);
  }

  // ---------- CHART TYPE: box plot ----------
  function drawBox(recs, men, women) {
    var dom = valueDomain(recs), yMin = dom[0], yMax = dom[1];
    function y(v) { return M.top + (1 - (v - yMin) / (yMax - yMin)) * plotH; }
    yAxis(yMin, yMax, y, "time (s) - lower is better");
    xTitle("box plot per sex");

    var colW = plotW / 2;
    [["men", men, MEN, M.left + colW * 0.5, "m"], ["women", women, WOMEN, M.left + colW * 1.5, "f"]].forEach(function (grp) {
      var label = grp[0], arr = grp[1], color = grp[2], cx = grp[3], cls = grp[4];
      var vals = arr.map(function (r) { return r.value; }).sort(function (a, b) { return a - b; });
      if (!vals.length) return;
      var min = vals[0], max = vals[vals.length - 1], q1 = quantile(vals, 0.25), med = quantile(vals, 0.5), q3 = quantile(vals, 0.75);
      var bw = Math.min(120, colW * 0.4);
      // whisker
      svg.appendChild(el("line", { x1: cx, y1: y(min), x2: cx, y2: y(max), class: "axis", stroke: color }));
      svg.appendChild(el("line", { x1: cx - bw / 4, y1: y(min), x2: cx + bw / 4, y2: y(min), stroke: color }));
      svg.appendChild(el("line", { x1: cx - bw / 4, y1: y(max), x2: cx + bw / 4, y2: y(max), stroke: color }));
      // box
      svg.appendChild(el("rect", { x: cx - bw / 2, y: y(q3), width: bw, height: Math.max(1, y(q1) - y(q3)), fill: color, "fill-opacity": 0.18, stroke: color }));
      // median
      svg.appendChild(el("line", { x1: cx - bw / 2, y1: y(med), x2: cx + bw / 2, y2: y(med), stroke: color, "stroke-width": 2 }));
      // individual points (faint)
      arr.forEach(function (r, i) {
        var off = ((i % 2 ? 1 : -1) * (Math.floor(i / 2) % 8) * 1.5);
        svg.appendChild(el("circle", mergePos(dataAttrs(r), cx + off, y(r.value), 2.6, color)));
      });
      svg.appendChild(el("text", { x: cx, y: M.top + plotH + 22, "text-anchor": "middle", class: "col-label " + cls }, label + " (" + arr.length + ")"));
    });
  }

  // ---------- CHART TYPE: histogram ----------
  function drawHistogram(recs, men, women) {
    var dom = valueDomain(recs); var yMin = dom[0], yMax = dom[1];
    var bins = 12, span = (yMax - yMin) / bins || 1;
    function binIndex(v) { var i = Math.floor((v - yMin) / span); return Math.max(0, Math.min(bins - 1, i)); }
    function counts(arr) { var c = new Array(bins).fill(0); arr.forEach(function (r) { c[binIndex(r.value)]++; }); return c; }
    var cm = counts(men), cf = counts(women);
    var maxC = Math.max(1, Math.max.apply(null, cm.concat(cf)));
    var bw = plotW / bins;
    function X(i) { return M.left + i * bw; }
    function Hh(c) { return c / maxC * plotH; }
    // axes
    svg.appendChild(el("line", { x1: M.left, y1: M.top + plotH, x2: W - M.right, y2: M.top + plotH, class: "axis" }));
    svg.appendChild(el("line", { x1: M.left, y1: M.top, x2: M.left, y2: M.top + plotH, class: "axis" }));
    // x ticks at bin edges
    for (var t = 0; t <= bins; t += 2) {
      var xv = yMin + t * span;
      svg.appendChild(el("text", { x: X(t), y: M.top + plotH + 22, "text-anchor": "middle", class: "tick" }, fmt(xv)));
    }
    svg.appendChild(el("text", { x: M.left + plotW / 2, y: H - 8, "text-anchor": "middle", class: "axis-title" }, "time (s) - lower is better"));
    svg.appendChild(el("text", { x: 16, y: M.top + plotH / 2, class: "axis-title", transform: "rotate(-90 16 " + (M.top + plotH / 2) + ")" }, "number of athletes"));
    // bars
    for (var i = 0; i < bins; i++) {
      svg.appendChild(el("rect", { x: X(i) + 1, y: M.top + plotH - Hh(cm[i]), width: bw / 2 - 1, height: Hh(cm[i]), fill: MEN, "fill-opacity": 0.55 }));
      svg.appendChild(el("rect", { x: X(i) + bw / 2, y: M.top + plotH - Hh(cf[i]), width: bw / 2 - 1, height: Hh(cf[i]), fill: WOMEN, "fill-opacity": 0.55 }));
    }
  }

  // ---------- CHART TYPE: ECDF ----------
  function drawEcdf(recs, men, women) {
    var dom = valueDomain(recs); var yMin = dom[0], yMax = dom[1];
    function xf(v) { return M.left + (v - yMin) / (yMax - yMin) * plotW; }
    function yf(p) { return M.top + (1 - p) * plotH; }
    // x axis = value (time, lower better), y axis = cumulative share
    svg.appendChild(el("line", { x1: M.left, y1: M.top + plotH, x2: W - M.right, y2: M.top + plotH, class: "axis" }));
    svg.appendChild(el("line", { x1: M.left, y1: M.top, x2: M.left, y2: M.top + plotH, class: "axis" }));
    // y ticks 0..100
    for (var i = 0; i <= 5; i++) {
      var p = i / 5, yy = yf(p);
      svg.appendChild(el("line", { x1: M.left, y1: yy, x2: W - M.right, y2: yy, class: "grid" }));
      svg.appendChild(el("text", { x: M.left - 10, y: yy + 4, "text-anchor": "end", class: "tick" }, Math.round(p * 100) + "%"));
    }
    // x ticks
    for (var t = 0; t <= 5; t++) { var xv = yMin + (yMax - yMin) * t / 5; svg.appendChild(el("text", { x: xf(xv), y: M.top + plotH + 22, "text-anchor": "middle", class: "tick" }, fmt(xv))); }
    svg.appendChild(el("text", { x: M.left + plotW / 2, y: H - 8, "text-anchor": "middle", class: "axis-title" }, "time (s) - lower is better"));
    svg.appendChild(el("text", { x: 16, y: M.top + plotH / 2, class: "axis-title", transform: "rotate(-90 16 " + (M.top + plotH / 2) + ")" }, "cumulative share"));
    function drawEcdfLine(arr, color) {
      var vals = arr.map(function (r) { return r.value; }).sort(function (a, b) { return a - b; });
      if (!vals.length) return;
      var d = "M" + xf(vals[0]) + "," + yf(0);
      vals.forEach(function (v, i) { d += "L" + xf(v) + "," + yf(i / vals.length) + "L" + xf(v) + "," + yf((i + 1) / vals.length); });
      d += "L" + xf(vals[vals.length - 1]) + "," + yf(1);
      svg.appendChild(el("path", { d: d, fill: "none", stroke: color, "stroke-width": 1.8, "stroke-opacity": 0.9 }));
    }
    drawEcdfLine(men, MEN); drawEcdfLine(women, WOMEN);
  }

  // ---------- medal rings (scatter) ----------
  function drawMedalRings(recs, xf, yf) {
    recs.forEach(function (r) {
      if (!r.medal || !MEDAL[r.medal]) return;
      svg.appendChild(el("circle", { cx: xf(r), cy: yf(r.value), r: 7.5, fill: "none", stroke: MEDAL[r.medal], "stroke-width": 2.2, class: "pt medal-ring",
        "data-name": r.athlete, "data-noc": r.noc, "data-value": r.value, "data-medal": r.medal, "data-year": r.year, "data-games": r.games || "" }));
    });
  }

  // ---------- stats ----------
  function renderStats(men, women, recs) {
    var sM = statsFor(men), sF = statsFor(women);
    var years = recs.map(function (r) { return r.year; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
    var overlap = null;
    if (sM && sF) { var inside = women.filter(function (r) { return r.value >= sM.best && r.value <= sM.worst; }).length; overlap = women.length ? Math.round(100 * inside / women.length) : 0; }
    function card(label, val) { return '<div class="stat"><span class="stat-v">' + val + '</span><span class="stat-l">' + label + '</span></div>'; }
    var html = "";
    html += card("men", sM ? sM.n : 0);
    html += card("women", sF ? sF.n : 0);
    html += card("years", years.length ? (years[0] + "-" + years[years.length - 1]) : "-");
    html += card("best man", sM ? fmt(sM.best) + " s" : "-");
    html += card("best woman", sF ? fmt(sF.best) + " s" : "-");
    html += card("median men", sM ? fmt(sM.median) + " s" : "-");
    html += card("median women", sF ? fmt(sF.median) + " s" : "-");
    html += card("overlap (women within men's range)", overlap == null ? "-" : overlap + " %");
    statsEl.innerHTML = html;
  }

  // ---------- render ----------
  function render(data) {
    var recs = data.records.slice();
    var men = recs.filter(function (r) { return r.sex === "M"; });
    var women = recs.filter(function (r) { return r.sex === "F"; });
    var type = selChart ? selChart.value : "scatter";
    var showMedals = chkMedals && chkMedals.checked;
    var showTrend = chkTrend && chkTrend.checked;

    svg.innerHTML = "";

    if (type === "beeswarm") drawBeeswarm(recs, men, women, showMedals);
    else if (type === "box") drawBox(recs, men, women);
    else if (type === "histogram") drawHistogram(recs, men, women);
    else if (type === "ecdf") drawEcdf(recs, men, women);
    else drawScatter(recs, men, women, showMedals, showTrend);

    renderStats(men, women, recs);
  }

  // ---------- tooltip ----------
  var tip = document.createElement("div");
  tip.className = "tooltip"; tip.hidden = true; document.body.appendChild(tip);
  svg.addEventListener("mouseover", function (e) {
    var t = e.target; if (!t.classList) return;
    var isPt = t.classList.contains("pt"), isRing = t.classList.contains("medal-ring-static") || t.classList.contains("medal-ring");
    if (!isPt && !isRing) return;
    var name = t.getAttribute("data-name") || "", noc = t.getAttribute("data-noc") || "";
    var val = parseFloat(t.getAttribute("data-value")), medal = t.getAttribute("data-medal");
    var yr = t.getAttribute("data-year"), games = t.getAttribute("data-games");
    var medalTxt = medal === "Gold" ? " - gold" : medal === "Silver" ? " - silver" : medal === "Bronze" ? " - bronze" : "";
    var where = games ? games : (yr ? ("Olympics " + yr) : "");
    tip.innerHTML = "<strong>" + name + "</strong>" + (noc ? " (" + noc + ")" : "") + "<br>" + (where ? where + "<br>" : "") + fmt(val) + " s" + medalTxt;
    tip.hidden = false;
  });
  svg.addEventListener("mousemove", function (e) { tip.style.left = (e.pageX + 12) + "px"; tip.style.top = (e.pageY + 12) + "px"; });
  svg.addEventListener("mouseout", function () { tip.hidden = true; });

  // ---------- wire up ----------
  function rerender() { if (window.__data) render(window.__data); }
  if (chkMedals) chkMedals.addEventListener("change", rerender);
  if (chkTrend) chkTrend.addEventListener("change", rerender);
  if (selChart) selChart.addEventListener("change", rerender);

  fetch("data.json").then(function (r) { return r.json(); }).then(function (data) {
    window.__data = data; render(data);
  }).catch(function (err) { statsEl.innerHTML = '<p class="err">Could not load data.json: ' + err + "</p>"; });
})();
