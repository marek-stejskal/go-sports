/* Men vs. Women at the Olympics - multiple disciplines.
   Objective individual events, identical conditions for both sexes. Multiple chart types.
   Per discipline: kind 'time' (seconds, lower better) or 'distance' (metres, higher better). No dependencies. */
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
  var selEvent = document.getElementById("sel-event");

  var DATA = null;      // full payload
  var currentKey = null; // selected event key
  var META = null;       // current event meta

  // ---------- helpers ----------
  function el(name, attrs, text) {
    var n = document.createElementNS("http://www.w3.org/2000/svg", name);
    if (attrs) for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }
  function fmt(v) {
    var r = Math.round(v * 100) / 100;
    // field events (distance/height in metres): plain number, NEVER mm:ss
    if (!isTime()) return (Math.round(r * 100) / 100).toString();
    // timed events: seconds, or m:ss(.cc) / h:mm:ss for longer
    if (Math.abs(r) < 60) return (Math.round(r * 100) / 100).toString();
    var neg = r < 0 ? "-" : "", a = Math.abs(r), m = Math.floor(a / 60), s = a - m * 60;
    return neg + m + ":" + (s < 10 ? "0" : "") + (Math.round(s * 100) / 100);
  }
  function quantile(sorted, p) {
    if (!sorted.length) return null;
    var i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
  }
  function statsFor(arr) {
    var vals = arr.map(function (r) { return r.value; }).sort(function (a, b) { return a - b; });
    if (!vals.length) return null;
    return { n: vals.length, best: bestVal(vals), worst: worstVal(vals), median: quantile(vals, 0.5), min: vals[0], max: vals[vals.length - 1] };
  }
  function bestVal(sortedAsc) { return isTime() ? sortedAsc[0] : sortedAsc[sortedAsc.length - 1]; }
  function worstVal(sortedAsc) { return isTime() ? sortedAsc[sortedAsc.length - 1] : sortedAsc[0]; }
  function isTime() { return !META || META.kind === "time"; }
  function betterLower() { return !META || META.better === "min"; }
  function unit() { return isTime() ? "s" : (META.unit || "m"); }
  function unitLabel() { return isTime() ? "time (s)" : ("distance (" + unit() + ")"); }
  function betterWord() { return "better at bottom"; }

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
  function mergePos(attrs, cx, cy, r, color) { var o = {}; for (var k in attrs) o[k] = attrs[k]; o.cx = cx; o.cy = cy; o.r = r; o.fill = color; o["fill-opacity"] = 0.5; return o; }

  // ---------- scales / frame ----------
  function valueDomain(recs) {
    var vals = recs.map(function (r) { return r.value; });
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    var pad = (hi - lo) * 0.06 || 0.5;
    return [lo - pad, hi + pad];
  }
  // UNIFIED: "better" is always at the BOTTOM. Values stay honest (metres in metres, seconds in seconds);
  // for distance events we only reverse the direction of the axis so that 'higher metres' renders downward as 'better'.
  function makeY(yMin, yMax) {
    if (betterLower()) return function (v) { return M.top + (1 - (v - yMin) / (yMax - yMin)) * plotH; }; // smaller value -> bottom (better)
    return function (v) { return M.top + ((v - yMin) / (yMax - yMin)) * plotH; };                       // larger value -> bottom (better)
  }
  function yAxis(yMin, yMax, y) {
    var ticks = 6;
    for (var i = 0; i <= ticks; i++) {
      var val = yMin + (yMax - yMin) * i / ticks, yy = y(val);
      svg.appendChild(el("line", { x1: M.left, y1: yy, x2: W - M.right, y2: yy, class: "grid" }));
      svg.appendChild(el("text", { x: M.left - 10, y: yy + 4, "text-anchor": "end", class: "tick" }, fmt(val)));
    }
    svg.appendChild(el("line", { x1: M.left, y1: M.top + plotH, x2: W - M.right, y2: M.top + plotH, class: "axis" }));
    svg.appendChild(el("line", { x1: M.left, y1: M.top, x2: M.left, y2: M.top + plotH, class: "axis" }));
    svg.appendChild(el("text", { x: 16, y: M.top + plotH / 2, class: "axis-title", transform: "rotate(-90 16 " + (M.top + plotH / 2) + ")" }, unitLabel() + " - " + betterWord()));
  }
  function xTitle(text) { svg.appendChild(el("text", { x: M.left + plotW / 2, y: H - 8, "text-anchor": "middle", class: "axis-title" }, text)); }

  // ---------- CHART: scatter by year ----------
  function drawScatter(recs, men, women, showMedals, showTrend) {
    var years = recs.map(function (r) { return r.year; });
    var minYear = Math.min.apply(null, years), maxYear = Math.max.apply(null, years);
    if (minYear === maxYear) { minYear -= 1; maxYear += 1; }
    var yearPad = Math.max(0.5, (maxYear - minYear) * 0.06);
    var xMin = minYear - yearPad, xMax = maxYear + yearPad;
    var dom = valueDomain(recs), yMin = dom[0], yMax = dom[1];
    function x(year) { return M.left + (year - xMin) / (xMax - xMin) * plotW; }
    var y = makeY(yMin, yMax);

    var uniqYears = years.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
    uniqYears.forEach(function (yr) {
      var xx = x(yr);
      svg.appendChild(el("line", { x1: xx, y1: M.top, x2: xx, y2: M.top + plotH, class: "grid vgrid" }));
      svg.appendChild(el("text", { x: xx, y: M.top + plotH + 22, "text-anchor": "middle", class: "tick" }, String(yr)));
    });
    yAxis(yMin, yMax, y);
    xTitle("year of Olympic Games");

    function drawPts(arr, color) { var nudge = (color === MEN ? -1.2 : 1.2); arr.forEach(function (r) { svg.appendChild(el("circle", mergePos(dataAttrs(r), x(r.year) + nudge, y(r.value), 3.5, color))); }); }
    drawPts(men, MEN); drawPts(women, WOMEN);
    bestLine(men, MEN, "best man", 0, x, y); bestLine(women, WOMEN, "best woman", 13, x, y);
    if (showMedals) drawMedalRings(recs, function (r) { return x(r.year) + (r.sex === "M" ? -1.2 : 1.2); }, y);
    if (showTrend) { drawTrend(men, MEN, minYear, maxYear, x, y); drawTrend(women, WOMEN, minYear, maxYear, x, y); }
  }
  function bestLine(arr, color, label, dy, x, y) {
    if (!arr.length) return;
    var b = (arr.map(function (r) { return r.value; }).sort(function (a, b) { return a - b; }));
    var bv = bestVal(b), yy = y(bv);
    svg.appendChild(el("line", { x1: M.left, y1: yy, x2: W - M.right, y2: yy, class: "ref", stroke: color }));
    svg.appendChild(el("text", { x: W - M.right, y: yy - 5 + dy, "text-anchor": "end", class: "ref-label", fill: color }, label + " " + fmt(bv)));
  }
  function drawTrend(arr, color, minYear, maxYear, x, y) {
    var reg = regression(arr.map(function (r) { return { x: r.year, y: r.value }; })); if (!reg) return;
    svg.appendChild(el("line", { x1: x(minYear), y1: y(reg.a + reg.b * minYear), x2: x(maxYear), y2: y(reg.a + reg.b * maxYear), class: "trend", stroke: color }));
  }

  // ---------- CHART: beeswarm BY YEAR ----------
  // x = year of Olympic Games; per year two swarms (men + women) on shared unified value axis; medals ringed.
  function drawBeeswarmYear(recs, men, women, showMedals) {
    var dom = valueDomain(recs), yMin = dom[0], yMax = dom[1], y = makeY(yMin, yMax);
    yAxis(yMin, yMax, y);
    xTitle("year of Olympic Games - beeswarm per year (men + women)");

    var years = recs.map(function (r) { return r.year; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
    var n = years.length, bandW = plotW / n;
    var subW = bandW * 0.42, R = Math.max(2, Math.min(4, bandW / 9));
    var mOff = -bandW * 0.21, fOff = bandW * 0.21;

    function yearX(yr) { return M.left + (years.indexOf(yr) + 0.5) * bandW; }
    // vertical separators per year + ticks
    years.forEach(function (yr, i) {
      if (i > 0) svg.appendChild(el("line", { x1: M.left + i * bandW, y1: M.top, x2: M.left + i * bandW, y2: M.top + plotH, class: "grid vgrid" }));
      svg.appendChild(el("text", { x: yearX(yr), y: M.top + plotH + 22, "text-anchor": "middle", class: "tick" }, String(yr)));
    });
    svg.appendChild(el("line", { x1: M.left, y1: M.top + plotH, x2: W - M.right, y2: M.top + plotH, class: "axis" }));

    // group by year + sex
    function group(arr, sex) { return arr.filter(function (r) { return r.sex === sex; }); }

    years.forEach(function (yr) {
      var baseX = yearX(yr);
      swarmGroup(group(men, "M").filter(function (r) { return r.year === yr; }), baseX + mOff, MEN, showMedals);
      swarmGroup(group(women, "F").filter(function (r) { return r.year === yr; }), baseX + fOff, WOMEN, showMedals);
    });

    function swarmGroup(arr, cx, color, showMedals) {
      var pts = arr.slice().sort(function (a, b) { return a.value - b.value; }), placed = [];
      pts.forEach(function (r) {
        var yy = y(r.value), off = 0, k = 0;
        while (k < 1000) {
          var cand = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (R * 2 + 0.5), ok = true;
          for (var i = 0; i < placed.length; i++) { var dx = (cx + cand) - placed[i].cx, dy = yy - placed[i].cy; if (dx * dx + dy * dy < (R * 2 + 0.35) * (R * 2 + 0.35)) { ok = false; break; } }
          if (ok && Math.abs(cand) <= subW / 2) { off = cand; break; }
          k++;
        }
        var cxp = cx + off; placed.push({ cx: cxp, cy: yy });
        svg.appendChild(el("circle", mergePos(dataAttrs(r), cxp, yy, R, color)));
        if (showMedals && r.medal && MEDAL[r.medal]) {
          var a = dataAttrs(r), ring = {}; for (var kk in a) ring[kk] = a[kk];
          ring.cx = cxp; ring.cy = yy; ring.r = R + 3; ring.fill = "none"; ring.stroke = MEDAL[r.medal]; ring["stroke-width"] = 1.8; ring["class"] = "pt medal-ring";
          svg.appendChild(el("circle", ring));
        }
      });
    }
  }

  // ---------- CHART: beeswarm ----------
  function drawBeeswarm(recs, men, women, showMedals) {
    var dom = valueDomain(recs), yMin = dom[0], yMax = dom[1];
    var y = makeY(yMin, yMax);
    yAxis(yMin, yMax, y);
    xTitle("beeswarm swarm - men | women");
    var colW = plotW / 2, menCx = M.left + colW * 0.5, womenCx = M.left + colW * 1.5, R = 4;
    svg.appendChild(el("line", { x1: M.left + colW, y1: M.top, x2: M.left + colW, y2: M.top + plotH, class: "grid" }));
    svg.appendChild(el("text", { x: menCx, y: M.top + plotH + 22, "text-anchor": "middle", class: "col-label m" }, "men (" + men.length + ")"));
    svg.appendChild(el("text", { x: womenCx, y: M.top + plotH + 22, "text-anchor": "middle", class: "col-label f" }, "women (" + women.length + ")"));
    swarm(men, menCx, MEN, showMedals, y, colW); swarm(women, womenCx, WOMEN, showMedals, y, colW);
    function swarm(arr, cx, color, showMedals, y, colW) {
      var pts = arr.slice().sort(function (a, b) { return a.value - b.value; }), placed = [];
      pts.forEach(function (r) {
        var yy = y(r.value), off = 0, k = 0;
        while (k < 1000) {
          var cand = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (R * 2 + 0.6), ok = true;
          for (var i = 0; i < placed.length; i++) { var dx = (cx + cand) - placed[i].cx, dy = yy - placed[i].cy; if (dx * dx + dy * dy < (R * 2 + 0.4) * (R * 2 + 0.4)) { ok = false; break; } }
          if (ok && Math.abs(cand) <= colW * 0.45) { off = cand; break; }
          k++;
        }
        var cxp = cx + off; placed.push({ cx: cxp, cy: yy });
        svg.appendChild(el("circle", mergePos(dataAttrs(r), cxp, yy, R, color)));
        if (showMedals && r.medal && MEDAL[r.medal]) {
          var a = dataAttrs(r), ring = {}; for (var kk in a) ring[kk] = a[kk];
          ring.cx = cxp; ring.cy = yy; ring.r = R + 3.5; ring.fill = "none"; ring.stroke = MEDAL[r.medal]; ring["stroke-width"] = 2.2; ring["class"] = "pt medal-ring";
          svg.appendChild(el("circle", ring));
        }
      });
    }
  }

  // ---------- CHART: box ----------
  function drawBox(recs, men, women) {
    var dom = valueDomain(recs), yMin = dom[0], yMax = dom[1], y = makeY(yMin, yMax);
    yAxis(yMin, yMax, y); xTitle("box plot per sex");
    var colW = plotW / 2;
    [["men", men, MEN, M.left + colW * 0.5, "m"], ["women", women, WOMEN, M.left + colW * 1.5, "f"]].forEach(function (grp) {
      var label = grp[0], arr = grp[1], color = grp[2], cx = grp[3], cls = grp[4];
      var vals = arr.map(function (r) { return r.value; }).sort(function (a, b) { return a - b; }); if (!vals.length) return;
      var min = vals[0], max = vals[vals.length - 1], q1 = quantile(vals, 0.25), med = quantile(vals, 0.5), q3 = quantile(vals, 0.75);
      var bw = Math.min(120, colW * 0.4), yq1 = y(q1), yq3 = y(q3);
      svg.appendChild(el("line", { x1: cx, y1: y(min), x2: cx, y2: y(max), class: "axis", stroke: color }));
      svg.appendChild(el("line", { x1: cx - bw / 4, y1: y(min), x2: cx + bw / 4, y2: y(min), stroke: color }));
      svg.appendChild(el("line", { x1: cx - bw / 4, y1: y(max), x2: cx + bw / 4, y2: y(max), stroke: color }));
      svg.appendChild(el("rect", { x: cx - bw / 2, y: Math.min(yq1, yq3), width: bw, height: Math.max(1, Math.abs(yq1 - yq3)), fill: color, "fill-opacity": 0.18, stroke: color }));
      svg.appendChild(el("line", { x1: cx - bw / 2, y1: y(med), x2: cx + bw / 2, y2: y(med), stroke: color, "stroke-width": 2 }));
      arr.forEach(function (r, i) { svg.appendChild(el("circle", mergePos(dataAttrs(r), cx + ((i % 2 ? 1 : -1) * (Math.floor(i / 2) % 8) * 1.5), y(r.value), 2.6, color))); });
      svg.appendChild(el("text", { x: cx, y: M.top + plotH + 22, "text-anchor": "middle", class: "col-label " + cls }, label + " (" + arr.length + ")"));
    });
  }

  // ---------- CHART: histogram ----------
  function drawHistogram(recs, men, women) {
    var dom = valueDomain(recs), yMin = dom[0], yMax = dom[1];
    var bins = 12, span = (yMax - yMin) / bins || 1;
    function binIndex(v) { var i = Math.floor((v - yMin) / span); return Math.max(0, Math.min(bins - 1, i)); }
    function counts(arr) { var c = new Array(bins).fill(0); arr.forEach(function (r) { c[binIndex(r.value)]++; }); return c; }
    var cm = counts(men), cf = counts(women), maxC = Math.max(1, Math.max.apply(null, cm.concat(cf)));
    var bw = plotW / bins; function X(i) { return M.left + i * bw; } function Hh(c) { return c / maxC * plotH; }
    svg.appendChild(el("line", { x1: M.left, y1: M.top + plotH, x2: W - M.right, y2: M.top + plotH, class: "axis" }));
    svg.appendChild(el("line", { x1: M.left, y1: M.top, x2: M.left, y2: M.top + plotH, class: "axis" }));
    for (var t = 0; t <= bins; t += 2) svg.appendChild(el("text", { x: X(t), y: M.top + plotH + 22, "text-anchor": "middle", class: "tick" }, fmt(yMin + t * span)));
    svg.appendChild(el("text", { x: M.left + plotW / 2, y: H - 8, "text-anchor": "middle", class: "axis-title" }, unitLabel() + (betterLower() ? " (less=better)" : " (more=better)")));
    svg.appendChild(el("text", { x: 16, y: M.top + plotH / 2, class: "axis-title", transform: "rotate(-90 16 " + (M.top + plotH / 2) + ")" }, "number of athletes"));
    for (var i = 0; i < bins; i++) {
      svg.appendChild(el("rect", { x: X(i) + 1, y: M.top + plotH - Hh(cm[i]), width: bw / 2 - 1, height: Hh(cm[i]), fill: MEN, "fill-opacity": 0.55 }));
      svg.appendChild(el("rect", { x: X(i) + bw / 2, y: M.top + plotH - Hh(cf[i]), width: bw / 2 - 1, height: Hh(cf[i]), fill: WOMEN, "fill-opacity": 0.55 }));
    }
  }

  // ---------- CHART: ECDF ----------
  function drawEcdf(recs, men, women) {
    var dom = valueDomain(recs), yMin = dom[0], yMax = dom[1];
    function xf(v) { return M.left + (v - yMin) / (yMax - yMin) * plotW; }
    function yf(p) { return M.top + (1 - p) * plotH; }
    svg.appendChild(el("line", { x1: M.left, y1: M.top + plotH, x2: W - M.right, y2: M.top + plotH, class: "axis" }));
    svg.appendChild(el("line", { x1: M.left, y1: M.top, x2: M.left, y2: M.top + plotH, class: "axis" }));
    for (var i = 0; i <= 5; i++) { var p = i / 5, yy = yf(p); svg.appendChild(el("line", { x1: M.left, y1: yy, x2: W - M.right, y2: yy, class: "grid" })); svg.appendChild(el("text", { x: M.left - 10, y: yy + 4, "text-anchor": "end", class: "tick" }, Math.round(p * 100) + "%")); }
    for (var t = 0; t <= 5; t++) { var xv = yMin + (yMax - yMin) * t / 5; svg.appendChild(el("text", { x: xf(xv), y: M.top + plotH + 22, "text-anchor": "middle", class: "tick" }, fmt(xv))); }
    svg.appendChild(el("text", { x: M.left + plotW / 2, y: H - 8, "text-anchor": "middle", class: "axis-title" }, unitLabel() + (betterLower() ? " (better side: left)" : " (better side: right)")));
    svg.appendChild(el("text", { x: 16, y: M.top + plotH / 2, class: "axis-title", transform: "rotate(-90 16 " + (M.top + plotH / 2) + ")" }, "cumulative share"));
    drawLine(men, MEN); drawLine(women, WOMEN);
    function drawLine(arr, color) {
      var vals = arr.map(function (r) { return r.value; }).sort(function (a, b) { return a - b; }); if (!vals.length) return;
      var d = "M" + xf(vals[0]) + "," + yf(0);
      vals.forEach(function (v, i) { d += "L" + xf(v) + "," + yf(i / vals.length) + "L" + xf(v) + "," + yf((i + 1) / vals.length); });
      d += "L" + xf(vals[vals.length - 1]) + "," + yf(1);
      svg.appendChild(el("path", { d: d, fill: "none", stroke: color, "stroke-width": 1.8, "stroke-opacity": 0.9 }));
    }
  }

  // ---------- medal rings ----------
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
    if (sM && sF) {
      var lo = Math.min(sM.min, sF.min), hi = Math.max(sM.max, sF.max);
      var menLo = sM.min, menHi = sM.max;
      var inside = women.filter(function (r) { return r.value >= menLo && r.value <= menHi; }).length;
      overlap = women.length ? Math.round(100 * inside / women.length) : 0;
    }
    function card(label, val) { return '<div class="stat"><span class="stat-v">' + val + '</span><span class="stat-l">' + label + '</span></div>'; }
    var u = " " + unit(), html = "";
    html += card("men", sM ? sM.n : 0); html += card("women", sF ? sF.n : 0);
    html += card("years", years.length ? (years[0] + "-" + years[years.length - 1]) : "-");
    html += card("best man", sM ? fmt(sM.best) + u : "-"); html += card("best woman", sF ? fmt(sF.best) + u : "-");
    html += card("median men", sM ? fmt(sM.median) + u : "-"); html += card("median women", sF ? fmt(sF.median) + u : "-");
    html += card("overlap (women within men's range)", overlap == null ? "-" : overlap + " %");
    statsEl.innerHTML = html;
  }

  // ---------- render ----------
  function render() {
    if (!DATA || !currentKey) return;
    var recs = DATA.records.filter(function (r) { return r.event === currentKey; });
    META = (DATA.events || []).filter(function (e) { return e.key === currentKey; })[0] || { kind: "time", unit: "s", better: "min" };
    var men = recs.filter(function (r) { return r.sex === "M"; }), women = recs.filter(function (r) { return r.sex === "F"; });
    var type = selChart ? selChart.value : "scatter", showMedals = chkMedals && chkMedals.checked, showTrend = chkTrend && chkTrend.checked;
    svg.innerHTML = "";
    if (recs.length === 0) { svg.appendChild(el("text", { x: W / 2, y: H / 2, "text-anchor": "middle", class: "tick" }, "no data")); renderStats(men, women, recs); return; }
    if (type === "beeswarmYear") drawBeeswarmYear(recs, men, women, showMedals);
    else if (type === "beeswarm") drawBeeswarm(recs, men, women, showMedals);
    else if (type === "box") drawBox(recs, men, women);
    else if (type === "histogram") drawHistogram(recs, men, women);
    else if (type === "ecdf") drawEcdf(recs, men, women);
    else drawScatter(recs, men, women, showMedals, showTrend);
    renderStats(men, women, recs);
  }

  // ---------- tooltip ----------
  var tip = document.createElement("div"); tip.className = "tooltip"; tip.hidden = true; document.body.appendChild(tip);
  svg.addEventListener("mouseover", function (e) {
    var t = e.target; if (!t.classList) return;
    if (!t.classList.contains("pt") && !t.classList.contains("medal-ring")) return;
    var name = t.getAttribute("data-name") || "", noc = t.getAttribute("data-noc") || "";
    var val = parseFloat(t.getAttribute("data-value")), medal = t.getAttribute("data-medal"), yr = t.getAttribute("data-year"), games = t.getAttribute("data-games");
    var medalTxt = medal === "Gold" ? " - gold" : medal === "Silver" ? " - silver" : medal === "Bronze" ? " - bronze" : "";
    var where = games ? games : (yr ? ("Olympics " + yr) : "");
    tip.innerHTML = "<strong>" + name + "</strong>" + (noc ? " (" + noc + ")" : "") + "<br>" + (where ? where + "<br>" : "") + fmt(val) + " " + unit() + medalTxt;
    tip.hidden = false;
  });
  svg.addEventListener("mousemove", function (e) { tip.style.left = (e.pageX + 12) + "px"; tip.style.top = (e.pageY + 12) + "px"; });
  svg.addEventListener("mouseout", function () { tip.hidden = true; });

  // ---------- wire up ----------
  if (chkMedals) chkMedals.addEventListener("change", render);
  if (chkTrend) chkTrend.addEventListener("change", render);
  if (selChart) selChart.addEventListener("change", render);
  if (selEvent) selEvent.addEventListener("change", function () { currentKey = selEvent.value; render(); });

  fetch("data.json").then(function (r) { return r.json(); }).then(function (data) {
    DATA = data;
    var events = (data.events || []).slice();
    if (selEvent) {
      selEvent.innerHTML = "";
      var bySport = {};
      events.forEach(function (e) { (bySport[e.sport] || (bySport[e.sport] = [])).push(e); });
      Object.keys(bySport).sort().forEach(function (sport) {
        var og = document.createElement("optgroup"); og.label = sport;
        bySport[sport].sort(function (a, b) { return a.label.localeCompare(b.label); }).forEach(function (e) {
          var o = document.createElement("option"); o.value = e.key; o.textContent = e.label + (e.kind === "time" ? "" : " (" + e.unit + ")"); og.appendChild(o);
        });
        selEvent.appendChild(og);
      });
    }
    currentKey = events.length ? events[0].key : null;
    if (selEvent && currentKey) selEvent.value = currentKey;
    render();
  }).catch(function (err) { statsEl.innerHTML = '<p class="err">Could not load data.json: ' + err + "</p>"; });
})();
