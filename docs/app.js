/* Muži vs. ženy na olympiádě 2024 — 100 m. Jednoduchý statický scatter, žádné závislosti. */
(function () {
  "use strict";

  var W = 900, H = 460;
  var M = { top: 30, right: 24, bottom: 70, left: 64 };
  var plotW = W - M.left - M.right;
  var plotH = H - M.top - M.bottom;

  var MEN = "#2b6cb0", WOMEN = "#c5305a";
  var MEDAL = { Gold: "#d4af37", Silver: "#aab2bd", Bronze: "#cd7f32" };

  var svg = document.getElementById("chart");
  var statsEl = document.getElementById("stats");
  var chkMedals = document.getElementById("chk-medals");

  function el(name, attrs, text) {
    var n = document.createElementNS("http://www.w3.org/2000/svg", name);
    if (attrs) for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }

  function fmt(v) {
    // čas v sekundách -> "9.85" nebo "1:23.45"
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

  function render(data) {
    var recs = data.records.slice();
    var showMedals = chkMedals.checked;

    var men = recs.filter(function (r) { return r.sex === "M"; });
    var women = recs.filter(function (r) { return r.sex === "F"; });

    // value axis
    var all = recs.map(function (r) { return r.value; });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
    var pad = (hi - lo) * 0.06 || 0.5;
    var yMin = lo - pad, yMax = hi + pad;

    // better = lower time -> we draw natural axis (lower at bottom). "Lepší níže".
    function y(v) { return M.top + (1 - (v - yMin) / (yMax - yMin)) * plotH; }

    svg.innerHTML = "";

    // two columns
    var colW = plotW / 2;
    var menCx = M.left + colW * 0.5;
    var womenCx = M.left + colW * 1.5;

    // gridlines + y ticks
    var ticks = 6;
    for (var i = 0; i <= ticks; i++) {
      var val = yMin + (yMax - yMin) * i / ticks;
      var yy = y(val);
      svg.appendChild(el("line", { x1: M.left, y1: yy, x2: W - M.right, y2: yy, class: "grid" }));
      svg.appendChild(el("text", { x: M.left - 10, y: yy + 4, "text-anchor": "end", class: "tick" }, fmt(val)));
    }

    // column divider
    svg.appendChild(el("line", { x1: M.left + colW, y1: M.top, x2: M.left + colW, y2: M.top + plotH, class: "grid" }));

    // axis frame
    svg.appendChild(el("line", { x1: M.left, y1: M.top + plotH, x2: W - M.right, y2: M.top + plotH, class: "axis" }));

    // y axis title
    var yt = el("text", { x: 16, y: M.top + plotH / 2, class: "axis-title", transform: "rotate(-90 16 " + (M.top + plotH / 2) + ")" }, "čas (s) — níž je lépe");
    svg.appendChild(yt);

    // column labels
    svg.appendChild(el("text", { x: menCx, y: M.top + plotH + 28, "text-anchor": "middle", class: "col-label m" }, "muži (" + men.length + ")"));
    svg.appendChild(el("text", { x: womenCx, y: M.top + plotH + 28, "text-anchor": "middle", class: "col-label f" }, "ženy (" + women.length + ")"));

    // reference lines: best overall per sex
    function bestLine(arr, color, label, dy) {
      if (!arr.length) return;
      var b = Math.min.apply(null, arr.map(function (r) { return r.value; }));
      var yy = y(b);
      svg.appendChild(el("line", { x1: M.left, y1: yy, x2: W - M.right, y2: yy, class: "ref", stroke: color }));
      svg.appendChild(el("text", { x: W - M.right, y: yy - 5 + dy, "text-anchor": "end", class: "ref-label", fill: color }, label + " " + fmt(b)));
    }
    bestLine(men, MEN, "nejlepší muž", 0);
    bestLine(women, WOMEN, "nejlepší žena", 13);

    // points with deterministic jitter within each column; medalists drawn on top
    drawPointsSex(men, menCx, MEN, colW);
    drawPointsSex(women, womenCx, WOMEN, colW);

    function drawPointsSex(arr, cx, color, width) {
      var n = arr.length;
      var sorted = arr.slice().sort(function (a, b) { return a.value - b.value; });
      var maxOff = width * 0.42 * 0.9;
      sorted.forEach(function (r, idx) {
        var yy = y(r.value);
        var off = n > 1 ? ((idx % 2 ? 1 : -1) * (Math.floor(idx / 2) / Math.ceil(n / 2)) * maxOff) : 0;
        svg.appendChild(el("circle", {
          cx: cx + off, cy: yy, r: 4, fill: color, "fill-opacity": 0.55, class: "pt",
          "data-name": r.athlete, "data-noc": r.noc, "data-value": r.value, "data-medal": r.medal || ""
        }));
      });
      if (showMedals) {
        sorted.forEach(function (r, idx) {
          if (!r.medal || !MEDAL[r.medal]) return;
          var yy = y(r.value);
          var off = n > 1 ? ((idx % 2 ? 1 : -1) * (Math.floor(idx / 2) / Math.ceil(n / 2)) * maxOff) : 0;
          svg.appendChild(el("circle", {
            cx: cx + off, cy: yy, r: 7.5, fill: "none", stroke: MEDAL[r.medal], "stroke-width": 2.4, class: "pt medal-ring",
            "data-name": r.athlete, "data-noc": r.noc, "data-value": r.value, "data-medal": r.medal
          }));
        });
      }
    }

    // stats
    var sM = statsFor(men), sF = statsFor(women);
    var overlap = null;
    if (sM && sF) {
      // kolik žen spadne do rozmezí mužů
      var worstMen = sM.worst, bestMen = sM.best;
      var inside = women.filter(function (r) { return r.value >= bestMen && r.value <= worstMen; }).length;
      overlap = women.length ? Math.round(100 * inside / women.length) : 0;
    }

    function card(label, val) { return '<div class="stat"><span class="stat-v">' + val + '</span><span class="stat-l">' + label + '</span></div>'; }
    var html = "";
    html += card("mužů", sM ? sM.n : 0);
    html += card("žen", sF ? sF.n : 0);
    html += card("nejlepší muž", sM ? fmt(sM.best) + " s" : "–");
    html += card("nejlepší žena", sF ? fmt(sF.best) + " s" : "–");
    html += card("medián mužů", sM ? fmt(sM.median) + " s" : "–");
    html += card("medián žen", sF ? fmt(sF.median) + " s" : "–");
    html += card("překryv (ženy v rozmezí mužů)", overlap == null ? "–" : overlap + " %");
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
    var medalTxt = medal === "Gold" ? " · zlato" : medal === "Silver" ? " · stříbro" : medal === "Bronze" ? " · bronz" : "";
    tip.innerHTML = "<strong>" + name + "</strong>" + (noc ? " (" + noc + ")" : "") + "<br>" + fmt(val) + " s" + medalTxt;
    tip.hidden = false;
  });
  svg.addEventListener("mousemove", function (e) { tip.style.left = (e.pageX + 12) + "px"; tip.style.top = (e.pageY + 12) + "px"; });
  svg.addEventListener("mouseout", function () { tip.hidden = true; });

  chkMedals.addEventListener("change", function () { if (window.__data) render(window.__data); });

  fetch("data.json").then(function (r) { return r.json(); }).then(function (data) {
    window.__data = data;
    render(data);
  }).catch(function (err) {
    statsEl.innerHTML = '<p class="err">Nepodařilo se načíst data.json: ' + err + "</p>";
  });
})();
