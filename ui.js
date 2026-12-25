/* Shared interface helpers: theme, formatting, tooltip and the chart set. */
(function () {
  var U = window.UI = {}, NS = 'http://www.w3.org/2000/svg', MO = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
  U.$ = function (id) { return document.getElementById(id); };
  U.mon = function (m) { return MO[+m.slice(5) - 1] + ' ' + m.slice(0, 4); };
  U.pct = function (x, d) { if (x == null || isNaN(x)) return 'n/a'; var v = (x * 100).toFixed(d == null ? 1 : d); if (+v === 0) v = (0).toFixed(d == null ? 1 : d); return (+v > 0 ? '+' : '') + v.replace('-', '\u2212') + '%'; };
  U.p0 = function (x, d) { return (x * 100).toFixed(d || 0).replace('-', '\u2212') + '%'; };
  U.n = function (x, d) { var v = x.toFixed(d); if (+v === 0) v = (0).toFixed(d); return v.replace('-', '\u2212'); };
  U.money = function (x, c) { return (c === 'eur' ? '\u20ac' : '$') + Math.round(x).toLocaleString('en-US'); };
  U.cls = function (x) { return x < 0 ? 'neg' : ''; };
  U.reg = function (r) { return '<span class="rg R' + r + '"><span class="sw"></span> ' + RD.reg[r] + '</span>'; };
  U.LINKEDIN = 'https://www.linkedin.com/in/angelrabasa';
  U.agree = function (key) { var k = key === 'US' ? 'us' : 'ea'; return RD.robust.filter(function (q) { return q[k] === RD[key].now.r; }).length; };
  U.isin = function (key) { return U.agree(key) <= 3 ? ' is narrowly in ' : ' is in '; };
  U.REG_TXT = ['inflation falling, unemployment steady or falling', 'inflation rising, unemployment steady or falling', 'inflation rising, unemployment rising', 'inflation falling, unemployment rising'];

  /* theme: shared with 4 Numbers through the same storage key */
  var root = document.documentElement, redraw = [];
  U.onDraw = function (f) { redraw.push(f); f(); };
  U.draw = function () { redraw.forEach(function (f) { f(); }); };
  var tb = U.$('theme'); if (tb) tb.onclick = function () { var l = root.getAttribute('data-theme') === 'light'; root.setAttribute('data-theme', l ? 'dark' : 'light'); try { localStorage.setItem('arc-theme', l ? 'dark' : 'light'); } catch (e) { } };
  var wd = innerWidth, tm; addEventListener('resize', function () { if (innerWidth === wd) return; wd = innerWidth; clearTimeout(tm); tm = setTimeout(U.draw, 120); });

  /* tooltip */
  var tip = document.createElement('div'); tip.id = 'tip'; tip.setAttribute('role', 'status'); document.body.appendChild(tip);
  U.tip = function (html, x, y) { tip.innerHTML = html; tip.className = 'on'; var w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, x + 14 + w > innerWidth ? x - w - 14 : x + 14)) + 'px'; tip.style.top = Math.max(8, Math.min(innerHeight - h - 8, y - h - 12 < 8 ? y + 16 : y - h - 12)) + 'px'; };
  U.untip = function () { tip.className = ''; };
  addEventListener('scroll', U.untip, { passive: true });
  U.hover = function (node, html) { node.addEventListener('pointermove', function (e) { U.tip(typeof html === 'function' ? html(e) : html, e.clientX, e.clientY); }); node.addEventListener('pointerdown', function (e) { U.tip(typeof html === 'function' ? html(e) : html, e.clientX, e.clientY); }); node.addEventListener('pointerleave', U.untip); };

  U.seg = function (el, list, val, cb) {
    el.className = 'seg'; el.setAttribute('role', 'group'); el.innerHTML = list.map(function (x) { return '<button type="button" data-v="' + x[0] + '" aria-pressed="' + (x[0] === val) + '">' + x[1] + '</button>'; }).join('');
    el.onclick = function (e) { var b = e.target.closest('button'); if (!b) return; U.press(el, b.dataset.v); cb(b.dataset.v); };
  };
  U.press = function (el, v) { [].forEach.call(el.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', b.dataset.v === String(v)); }); };

  function ticks(lo, hi, n) { var s = (hi - lo) / (n || 4), p = Math.pow(10, Math.floor(Math.log10(s))), f = s / p, st = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p, o = [], v = Math.ceil(lo / st - 1e-9) * st; for (; v <= hi + st * 1e-6; v += st) o.push(Math.abs(v) < st * 1e-6 ? 0 : v); return o; }
  function logs(lo, hi) { var all = [[1, 1.5, 2, 3, 5, 7], [1, 2, 5], [1]], r = []; for (var j = 0; j < all.length; j++) { r = []; for (var p = Math.pow(10, Math.floor(Math.log10(lo))); p <= hi; p *= 10) all[j].forEach(function (k) { if (k * p >= lo && k * p <= hi) r.push(k * p); }); if (r.length <= 6) break; } return r; }
  function svg(w, h, label) { return '<svg viewBox="0 0 ' + w + ' ' + h + '" height="' + h + '" role="img" aria-label="' + label + '">'; }
  function years(ms, x, w, y, h0) { var a = +ms[0].slice(0, 4), b = +ms[ms.length - 1].slice(0, 4), max = Math.max(2, Math.floor(w / 58)), st = [1, 2, 5, 10, 20].filter(function (s) { return (b - a) / s <= max; })[0] || 20, o = ''; for (var Y = Math.ceil((a + (ms[0].slice(5) === '01' ? 0 : 1)) / st) * st; Y <= b; Y += st) { var i = ms.indexOf(Y + '-01'); if (i < 0) continue; o += '<text x="' + x(i) + '" y="' + y + '" text-anchor="middle">' + Y + '</text>'; } return o; }

  /* line chart with crosshair. o: {months, series:[{name,color,v,area}], h, fmt, tick, lo, hi, zero, log, ref:[value,label], label} */
  U.line = function (el, o) {
    var W = Math.max(280, el.clientWidth), H = o.h || 240, L = o.left || 46, Rr = o.right || 12, T = 12, B = 24, n = o.months.length, all = [];
    o.series.forEach(function (s) { s.v.forEach(function (v) { if (v != null) all.push(v); }); }); if (o.ref) all.push(o.ref[0]);
    var lo = o.lo != null ? o.lo : Math.min.apply(null, all), hi = o.hi != null ? o.hi : Math.max.apply(null, all), pad = (hi - lo) * .06 || 1; if (o.log) { lo /= 1.06; hi *= 1.06; } else { if (o.lo == null) lo -= pad; if (o.hi == null) hi += pad; }
    var f = o.log ? Math.log : function (v) { return v; }, y = function (v) { v = Math.max(lo, Math.min(hi, v)); return T + (f(hi) - f(v)) / (f(hi) - f(lo)) * (H - T - B); }, x = function (i) { return L + i / (n - 1) * (W - L - Rr); };
    var tk = o.log ? logs(lo, hi) : ticks(lo, hi, H < 170 ? 3 : 4), h = svg(W, H, o.label);
    tk.forEach(function (v) { h += '<line class="' + (v === 0 && !o.log ? 'ax' : 'gl') + '" x1="' + L + '" x2="' + (W - Rr) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + (o.tick || o.fmt)(v) + '</text>'; });
    h += years(o.months, x, W - L - Rr, H - 6);
    o.series.forEach(function (s) { var d = '', pen = 0, last = -1, first = -1; s.v.forEach(function (v, i) { if (v == null) { if (!s.join) pen = 0; return; } if (first < 0) first = i; last = i; d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1); pen = 1; }); if (last < 0) return;
      if (s.area) h += '<path d="' + d + 'L' + x(last) + ',' + y(Math.max(lo, 0)) + 'L' + x(first) + ',' + y(Math.max(lo, 0)) + 'Z" fill="' + s.color + '" fill-opacity=".12"/>';
      h += '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="' + (s.w || 2) + '" stroke-linejoin="round" stroke-linecap="round"/>'; if (s.dot !== false) h += '<circle cx="' + x(last) + '" cy="' + y(s.v[last]) + '" r="4" fill="' + s.color + '" stroke="var(--panel)" stroke-width="2"/>'; });
    if (o.ref) h += '<line class="rf" x1="' + L + '" x2="' + (W - Rr) + '" y1="' + y(o.ref[0]) + '" y2="' + y(o.ref[0]) + '"/><text class="m" style="paint-order:stroke;stroke:var(--panel);stroke-width:5px;stroke-linejoin:round" x="' + (L + .5 * (W - L - Rr)) + '" y="' + (y(o.ref[0]) - 7) + '">' + o.ref[1] + '</text>';
    h += '<line class="hair" y1="' + T + '" y2="' + (H - B) + '" style="display:none"/><rect x="' + L + '" y="0" width="' + (W - L - Rr) + '" height="' + (H - B) + '" fill="transparent"/></svg>'; el.innerHTML = h;
    var hair = el.querySelector('.hair'), hit = el.querySelector('rect:last-of-type');
    function mv(e) { var b = el.firstChild.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - b.left) * W / b.width - L) / (W - L - Rr) * (n - 1)))); hair.style.display = ''; hair.setAttribute('x1', x(i)); hair.setAttribute('x2', x(i)); var rows = o.series.filter(function (s) { return s.v[i] != null; }); U.tip('<b>' + U.mon(o.months[i]) + '</b>' + (rows.length ? rows.map(function (s) { return '<i><span><span class="sw" style="--c:' + s.color + '"></span>' + s.name + '</span><b>' + (o.tip || o.fmt)(s.v[i], i) + '</b></i>'; }).join('') : '<br>No data published') + (o.extra ? o.extra(i) : ''), e.clientX, e.clientY); }
    hit.addEventListener('pointermove', mv); hit.addEventListener('pointerdown', mv); hit.addEventListener('pointerleave', function () { hair.style.display = 'none'; U.untip(); });
  };

  /* regime strip: one coloured cell per month */
  U.strip = function (el, rows, from, to, marks, opt) {
    opt = opt || {}; var W = Math.max(280, el.clientWidth), PR = opt.right || 0, lab = opt.left != null ? opt.left : W < 620 ? 0 : 104, n = RE.monthsBetween(from, to) + 1, bh = opt.h || (W < 620 ? 40 : 52), gap = lab ? 14 : 30, T = marks ? 26 : 4, H = T + rows.length * (bh + gap) + (opt.bare ? -gap + 2 : 14), x = function (i) { return lab + i / n * (W - lab - PR); }, ms = [], h = svg(W, H, 'Macro regime by month');
    for (var k = 0, m = from; k < n; k++) { ms.push(m); var Y = +m.slice(0, 4), q = +m.slice(5); m = q === 12 ? (Y + 1) + '-01' : Y + '-' + ('0' + (q + 1)).slice(-2); }
    rows.forEach(function (r, j) { var y = T + j * (bh + gap) + (lab ? 0 : 18), o = RE.monthsBetween(from, r.first), i = 0, v = r.v;
      h += opt.bare ? '' : lab ? '<text class="s" x="0" y="' + (y + bh / 2 + 4) + '" style="font-size:14px">' + r.name + '</text>' : '<text class="s" x="0" y="' + (y - 7) + '">' + r.name + '</text>';
      while (i < v.length) { var e = i; while (e + 1 < v.length && v[e + 1] === v[i]) e++; var a = Math.max(0, i + o), b = e + o + 1; if (b > 0) h += '<rect x="' + x(a).toFixed(2) + '" y="' + y + '" width="' + Math.max(.6, x(b) - x(a)).toFixed(2) + '" height="' + bh + '" fill="var(--r' + v[i] + ')"/>'; i = e + 1; } });
    var used = -1e9; (marks || []).forEach(function (q) { var i = RE.monthsBetween(from, q[0]), half = q[1].length * 3.4; if (i < 0 || (W < 760 && !q[2]) || x(i) - half < used + 8) return; used = x(i) + half; h += '<line class="hair" x1="' + x(i) + '" x2="' + x(i) + '" y1="' + (T - 6) + '" y2="' + T + '"/><text x="' + x(i) + '" y="12" text-anchor="' + (x(i) > W - 60 ? 'end' : x(i) - half < 0 ? 'start' : 'middle') + '">' + q[1] + '</text>'; });
    h += (opt.bare ? '' : years(ms, x, W - lab, H - 2)) + '<rect x="' + lab + '" y="' + T + '" width="' + (W - lab - PR) + '" height="' + (opt.bare ? H - T : H - T - 16) + '" fill="transparent"/></svg>'; el.innerHTML = h;
    var hit = el.querySelector('rect:last-of-type'); U.hover(hit, function (e) { var b = el.firstChild.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - b.left) * W / b.width - lab) / (W - lab - PR) * n))); return '<b>' + U.mon(ms[i]) + '</b>' + rows.map(function (r) { var k = i - RE.monthsBetween(from, r.first), v = r.v[k]; return v == null ? '' : '<i><span>' + r.name + '</span><b>' + RD.reg[v] + '</b></i>'; }).join(''); });
  };

  /* growth and inflation map. pts: [{name,x,y,r,big,path,html}] */
  U.quad = function (el, o) {
    var W = Math.max(280, Math.min(o.max || 620, el.clientWidth)), H = Math.round(W * (o.ratio || .92)), L = o.bare ? 0 : 26, B = o.bare ? 0 : 26, cw = W - L, ch = H - B, X = o.x, Y = o.y, sx = function (v) { return L + (Math.max(-X, Math.min(X, v)) + X) / (2 * X) * cw; }, sy = function (v) { return (Y - Math.max(-Y, Math.min(Y, v))) / (2 * Y) * ch; }, h = svg(W, H, o.label), cx = sx(0), cy = sy(0);
    [[2, L, 0, cx - 1, cy - 1], [1, cx + 1, 0, W, cy - 1], [3, L, cy + 1, cx - 1, ch], [0, cx + 1, cy + 1, W, ch]].forEach(function (q) { h += '<rect x="' + q[1] + '" y="' + q[2] + '" width="' + (q[3] - q[1]) + '" height="' + (q[4] - q[2]) + '" rx="10" fill="var(--r' + q[0] + ')" fill-opacity=".13"/>'; var right = q[0] < 2, top = q[0] === 1 || q[0] === 2; h += '<text class="s" style="font-size:' + (W < 420 ? 13 : 15) + 'px" x="' + (right ? W - 12 : L + 12) + '" y="' + (top ? 24 : ch - 13) + '" text-anchor="' + (right ? 'end' : 'start') + '">' + RD.reg[q[0]] + '</text>'; if (o.notes) h += o.notes[q[0]].map(function (t, i) { return '<text class="m" style="font-size:' + (W < 420 ? 12 : 14) + 'px" x="' + (q[1] + q[3]) / 2 + '" y="' + ((q[2] + q[4]) / 2 + 2 + i * 20) + '" text-anchor="middle">' + t + '</text>'; }).join(''); });
    if (!o.bare) h += '<text x="' + L + '" y="' + (H - 6) + '">\u2190 Unemployment rising</text><text x="' + W + '" y="' + (H - 6) + '" text-anchor="end">Unemployment falling \u2192</text><text transform="translate(13,' + (ch / 2 - 14) + ') rotate(-90)">Inflation rising \u2192</text><text transform="translate(13,' + (ch / 2 + 14) + ') rotate(-90)" text-anchor="end">\u2190 Inflation falling</text>';
    o.pts.forEach(function (p) { if (p.path) h += '<path d="' + p.path.map(function (q, i) { return (i ? 'L' : 'M') + sx(q[0]).toFixed(1) + ',' + sy(q[1]).toFixed(1); }).join('') + '" fill="none" stroke="var(--ink-2)" stroke-opacity=".5" stroke-width="1.5" stroke-linejoin="round"/>' + p.path.slice(0, -1).map(function (q, i) { return '<circle cx="' + sx(q[0]) + '" cy="' + sy(q[1]) + '" r="1.8" fill="var(--ink-2)" fill-opacity="' + (.3 + .5 * i / p.path.length) + '"/>'; }).join(''); });
    var qf = W < 420 ? 13 : 15, boxes = [[L, 6, L + 24 + 11 * qf * .58, 30], [W - 24 - 11 * qf * .58, 6, W, 30], [L, ch - 30, L + 24 + 8 * qf * .58, ch], [W - 24 - 10 * qf * .58, ch - 30, W, ch]], order = o.pts.slice().sort(function (a, b) { return (b.big ? 1 : 0) - (a.big ? 1 : 0); }), labs = '';
    o.pts.forEach(function (p) { var r = p.big ? 9 : 5; boxes.push([sx(p.x) - r, sy(p.y) - r, sx(p.x) + r, sy(p.y) + r]); });
    order.forEach(function (p) { if (!p.name) return; var r = p.big ? 9 : 5, fs = p.big ? 14 : 12, w = p.name.length * fs * .58, px = sx(p.x), py = sy(p.y), c = [[px + r + 5, py + 4, 'start'], [px - r - 5, py + 4, 'end'], [px, py - r - 6, 'middle'], [px, py + r + 14, 'middle'], [px + r + 3, py - r - 3, 'start'], [px - r - 3, py - r - 3, 'end'], [px + r + 3, py + r + 11, 'start'], [px - r - 3, py + r + 11, 'end']];
      for (var i = 0; i < c.length; i++) { var a = c[i][2] === 'start' ? c[i][0] : c[i][2] === 'end' ? c[i][0] - w : c[i][0] - w / 2, bx = [a - 1, c[i][1] - fs + 2, a + w + 1, c[i][1] + 3]; if (bx[0] < L + 2 || bx[2] > W - 2 || bx[1] < 0 || bx[3] > ch) continue; if (boxes.some(function (b) { return !(b[2] < bx[0] || b[0] > bx[2] || b[3] < bx[1] || b[1] > bx[3]); })) continue; boxes.push(bx); labs += '<text class="' + (p.big ? 's' : 'm') + '" style="font-size:' + fs + 'px" x="' + c[i][0] + '" y="' + c[i][1] + '" text-anchor="' + c[i][2] + '">' + p.name + '</text>'; break; } });
    o.pts.forEach(function (p, i) { h += '<circle cx="' + sx(p.x) + '" cy="' + sy(p.y) + '" r="' + (p.big ? 9 : 5) + '" fill="var(--r' + p.r + ')" stroke="var(--panel)" stroke-width="2"/>'; });
    h += labs; o.pts.forEach(function (p, i) { h += '<circle data-i="' + i + '" cx="' + sx(p.x) + '" cy="' + sy(p.y) + '" r="15" fill="transparent"/>'; });
    el.innerHTML = h + '</svg>'; el.firstChild.style.width = W + 'px'; el.firstChild.style.maxWidth = '100%'; [].forEach.call(el.querySelectorAll('[data-i]'), function (c) { U.hover(c, o.pts[+c.dataset.i].html); });
  };

  /* bars with a 90% interval. rows: [{name,sub,v,lo,hi,color,html}] */
  U.iv = function (el, rows, o) {
    o = o || {}; var W = Math.max(280, el.clientWidth), nar = W < 560, lab = nar ? 0 : (o.lab || 210), rh = nar ? 58 : (o.rh || 46), T = 6, H = T + rows.length * rh + 24, a = []; rows.forEach(function (r) { a.push(r.v, r.lo == null ? r.v : r.lo, r.hi == null ? r.v : r.hi, r.ref == null ? r.v : r.ref); }); a.push(0);
    var lo = o.lo != null ? o.lo : Math.min.apply(null, a), hi = o.hi != null ? o.hi : Math.max.apply(null, a), p = (hi - lo) * .05; if (lo < 0) lo -= p; hi += p; var R = 58, x = function (v) { return lab + (v - lo) / (hi - lo) * (W - lab - R); }, h = svg(W, H, o.label || 'Bars with intervals');
    ticks(lo, hi, nar ? 3 : 5).forEach(function (v) { h += '<line class="' + (v === 0 ? 'ax' : 'gl') + '" x1="' + x(v) + '" x2="' + x(v) + '" y1="' + T + '" y2="' + (H - 22) + '"/><text x="' + x(v) + '" y="' + (H - 6) + '" text-anchor="' + (x(v) < 18 ? 'start' : 'middle') + '">' + U.p0(v) + '</text>'; });
    rows.forEach(function (r, i) { var y = T + i * rh, cy = y + (nar ? 36 : rh / 2), bh = 14, x0 = x(0), x1 = x(r.v), L = Math.min(x0, x1), w = Math.max(1, Math.abs(x1 - x0)), rr = Math.min(4, w), neg = r.v < 0;
      h += '<text class="s" x="0" y="' + (nar ? y + 17 : cy + (r.sub ? -2 : 4)) + '" style="font-size:14px;paint-order:stroke;stroke:var(--panel);stroke-width:5px;stroke-linejoin:round">' + r.name + '</text>'; if (r.sub) h += nar ? '<text x="' + (W) + '" y="' + (y + 17) + '" text-anchor="end">' + r.sub + '</text>' : '<text x="0" y="' + (cy + 15) + '">' + r.sub + '</text>';
      h += '<path d="' + (neg ? 'M' + x0 + ',' + (cy - bh / 2) + 'H' + (L + rr) + 'q-' + rr + ',0 -' + rr + ',' + rr + 'v' + (bh - 2 * rr) + 'q0,' + rr + ' ' + rr + ',' + rr + 'H' + x0 : 'M' + x0 + ',' + (cy - bh / 2) + 'H' + (L + w - rr) + 'q' + rr + ',0 ' + rr + ',' + rr + 'v' + (bh - 2 * rr) + 'q0,' + rr + ' -' + rr + ',' + rr + 'H' + x0) + 'Z" fill="' + (r.color || 'var(--acc)') + '"/>';
      if (r.lo != null) h += '<path d="M' + x(r.lo) + ',' + cy + 'H' + x(r.hi) + 'M' + x(r.lo) + ',' + (cy - 5) + 'v10M' + x(r.hi) + ',' + (cy - 5) + 'v10" stroke="var(--ink)" stroke-width="1.5" fill="none"/>';
      if (r.ref != null) h += '<line x1="' + x(r.ref) + '" x2="' + x(r.ref) + '" y1="' + (cy - 13) + '" y2="' + (cy + 13) + '" stroke="var(--acc)" stroke-width="2"/>';
      h += '<text class="s" x="' + W + '" y="' + (cy + 4) + '" text-anchor="end" style="font-size:14px">' + U.pct(r.v) + '</text><rect data-i="' + i + '" x="0" y="' + y + '" width="' + W + '" height="' + rh + '" fill="transparent"/>'; });
    el.innerHTML = h + '</svg>'; [].forEach.call(el.querySelectorAll('[data-i]'), function (c) { if (rows[+c.dataset.i].html) U.hover(c, rows[+c.dataset.i].html); });
  };

  /* paired horizontal bars in HTML */
  U.pair = function (el, rows, o) { var mx = o.max || Math.max.apply(null, rows.map(function (r) { return Math.max(Math.abs(r.a), Math.abs(r.b == null ? 0 : r.b)); })), sgn = rows.some(function (r) { return r.a < 0 || r.b < 0; }), po = rows.some(function (r) { return r.a > 0 || r.b > 0; }), z = sgn ? (po ? 50 : 100) : 0, sc = sgn && po ? 50 : 100; function bar(v, c) { var w = Math.min(sc, Math.abs(v) / mx * sc); return '<i class="' + c + (v < 0 ? ' l' : '') + '" style="' + (v < 0 ? 'right:' + (100 - z) + '%' : 'left:' + z + '%') + ';width:' + w + '%"></i>'; }
    el.className = 'bars'; el.innerHTML = rows.map(function (r) { return '<div class="r"><span>' + r.name + (r.sub ? '<small>' + r.sub + '</small>' : '') + '</span><div class="tr"><u style="left:' + z + '%"></u>' + bar(r.a, '') + (r.b == null ? '' : bar(r.b, 'b2')) + '</div><b class="' + (o.color === false ? '' : U.cls(r.a)) + '">' + (o.fmt || U.pct)(r.a) + '</b></div>'; }).join(''); [].forEach.call(el.children, function (n, i) { if (rows[i].html) U.hover(n, rows[i].html); }); };


  /* a small "i" that keeps the specialist explanation one tap away */
  U.i = function (t, l) { return ' <button type="button" class="i" aria-label="' + (l || 'More detail') + '" data-i="' + t.replace(/"/g, '&quot;') + '">i</button>'; };
  (function () {
    var open = null; function show(b) { var r = b.getBoundingClientRect(); U.tip(b.dataset.i, r.left + r.width / 2, r.top); tip.classList.add('wide'); U.tip(b.dataset.i, r.left + r.width / 2, r.top); tip.className = 'on wide'; }
    document.addEventListener('pointerover', function (e) { var b = e.target.closest && e.target.closest('.i'); if (b && e.pointerType === 'mouse') show(b); });
    document.addEventListener('pointerout', function (e) { var b = e.target.closest && e.target.closest('.i'); if (b && e.pointerType === 'mouse' && open !== b) U.untip(); });
    document.addEventListener('click', function (e) { var b = e.target.closest('.i'); if (b) { e.preventDefault(); if (open === b) { open = null; U.untip(); } else { open = b; show(b); } } else if (open) { open = null; U.untip(); } });
    document.addEventListener('focusin', function (e) { if (e.target.classList && e.target.classList.contains('i') && e.target.matches(':focus-visible')) show(e.target); });
    document.addEventListener('focusout', function (e) { if (e.target.classList && e.target.classList.contains('i')) { open = null; U.untip(); } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { open = null; U.untip(); } });
  })();

  /* the two readings behind a regime, drawn: last months, the comparison month and today */
  function ma3(u) { return u.map(function (_, i) { var a = [u[i], u[i - 1], u[i - 2]].filter(function (x) { return x != null; }); return i > 1 && a.length > 1 ? a.reduce(function (p, q) { return p + q; }, 0) / a.length : null; }); }
  function spark(v, back, a, b, up) {
    var n = v.length, W = 190, H = 64, ok = v.filter(function (x) { return x != null; }), lo = Math.min.apply(null, ok), hi = Math.max.apply(null, ok), pad = 8, x = function (i) { return pad + i / (n - 1) * (W - 2 * pad); }, y = function (q) { return 12 + (hi - q) / ((hi - lo) || 1) * (H - 24); }, d = '', pen = 0, c = up ? 'var(--r1)' : 'var(--r0)', k = n - 1 - back, m;
    v.forEach(function (q, i) { if (q == null) return; d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(q).toFixed(1); pen = 1; }); m = v[n - 1];
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><path d="' + d + '" fill="none" stroke="var(--ink-3)" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M' + x(k) + ',' + y(v[k]) + 'L' + x(n - 1) + ',' + y(m) + '" stroke="' + c + '" stroke-width="2.5" stroke-linecap="round"/><circle cx="' + x(k) + '" cy="' + y(v[k]) + '" r="4.5" fill="var(--panel)" stroke="' + c + '" stroke-width="2"/><circle cx="' + x(n - 1) + '" cy="' + y(m) + '" r="5" fill="' + c + '" stroke="var(--panel)" stroke-width="2"/></svg>';
  }
  U.arrow = function (up, c) { return '<svg class="ar" viewBox="0 0 16 16" aria-hidden="true"><path d="' + (up ? 'M8 13V3M3.5 7.5 8 3l4.5 4.5' : 'M8 3v10M3.5 8.5 8 13l4.5-4.5') + '" fill="none" stroke="' + (c || 'currentColor') + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'; };
  U.reading = function (key, full) {
    var R = RD[key], n = R.now, u = ma3(R.u), iu = R.months.indexOf(R.mu), ip = R.months.indexOf(R.mp), us = u.slice(iu - 18, iu + 1), ps = R.p.slice(ip - 18, ip + 1), ur = n.r > 1, pr = n.r === 1 || n.r === 2, k = key === 'US' ? 'us' : 'ea', ag = RD.robust.filter(function (q) { return q[k] === n.r; }).length, dots = ''; for (var i = 0; i < 6; i++) dots += '<span' + (i < ag ? ' class="on"' : '') + '></span>';
    var lev = function (v, x) { v = v.filter(function (z) { return z != null; }); var q = v.filter(function (z) { return z < x; }).length / v.length, hi = v.filter(function (z) { return z > x; }).length / v.length; return '<div class="lv"><i style="left:' + (q * 100).toFixed(0) + '%"></i></div><small>' + (q < .5 ? 'Lower than ' + Math.round(hi * 100) : 'Higher than ' + Math.round(q * 100)) + '% of months since ' + R.first.slice(0, 4) + '</small>'; }, cell = function (t, sp, a, b, w, up, q, lv) { return '<div><small>' + t + '</small>' + sp + '<p><span>' + a.toFixed(1) + '%<em>' + w + '</em></span><b>' + b.toFixed(1) + '%<em>now</em></b></p><strong>' + U.arrow(up, up ? 'var(--r1)' : 'var(--r0)') + q + '</strong>' + lv + '</div>'; };
    return '<div class="rd R' + n.r + '"><header><b>' + (key === 'US' ? 'United States' : 'Euro area') + '</b><span><span class="sw"></span>' + RD.reg[n.r] + '</span></header><div class="two">' + cell('Unemployment', spark(us, 12, 0, 0, ur), n.u12, n.u, 'a year ago', ur, ur ? 'Rising' : n.u < n.u12 - .05 ? 'Falling' : 'Steady', lev(u, n.u)) + cell('Inflation', spark(ps, 6, 0, 0, pr), n.p6, n.p, 'in ' + MO[(+R.mp.slice(5) + 5) % 12], pr, pr ? 'Rising' : 'Falling', lev(R.p, n.p)) + '</div>' + (full ? U.key4(n.r) : '') + '<footer><span class="dots" role="img" aria-label="' + ag + ' of 6 rule versions agree">' + dots + '</span>' + (ag === 6 ? 'Clear call' : ag > 3 ? 'Fairly clear call' : 'Close call') + U.i('<b>' + ag + ' of 6 versions of the rule agree</b><br>The label is recalculated with six different comparison periods. The more filled dots, the less it depends on that choice.<br><br><b>Direction, not level</b><br>A phase says where jobs and prices are heading, not how good or bad they are. The small track shows the level: where today sits among all months on record.', 'How sure is this label') + '</footer></div>';
  };

  /* regime key as a 2 by 2 grid */
  U.key4 = function (on) { var c = function (r, a, b) { return '<div class="R' + r + (on == null || on === r ? '' : ' off') + '"><i></i><b>' + RD.reg[r] + '</b><small>Inflation ' + U.arrow(a) + ' Unemployment ' + (b ? U.arrow(1) : U.arrow(0)) + '</small></div>'; }; return '<div class="k4">' + c(2, 1, 1) + c(1, 1, 0) + c(3, 0, 1) + c(0, 0, 0) + '</div>'; };

  /* columns in pairs. groups: [{title, sub, bars:[{name,v,color,html}]}] */
  U.cols = function (el, groups, o) {
    o = o || {}; var W = Math.max(280, el.clientWidth), H = o.h || 280, n = groups.length, gw = W / n, T = 34, B = 58, hi = Math.max.apply(null, [].concat.apply([], groups.map(function (g) { return g.bars.map(function (b) { return b.v; }); }))), y = function (v) { return T + (1 - v / hi) * (H - T - B); }, h = svg(W, H, o.label || 'Columns'), bw = Math.min(78, gw * .32), k = 0, all = [];
    h += '<line class="ax" x1="0" x2="' + W + '" y1="' + y(0) + '" y2="' + y(0) + '"/>';
    groups.forEach(function (g, i) { var m = gw * i + gw / 2, gap = Math.min(18, gw * .06); g.bars.forEach(function (b, j) { var x = j ? m + gap / 2 : m - gap / 2 - bw, t = y(b.v); all.push(b); h += '<path d="M' + x + ',' + y(0) + 'V' + (t + 5) + 'q0,-5 5,-5H' + (x + bw - 5) + 'q5,0 5,5V' + y(0) + 'Z" fill="' + b.color + '"/><text class="s" x="' + (x + bw / 2) + '" y="' + (t - 10) + '" text-anchor="middle" style="font:700 ' + (W < 420 ? 17 : 22) + 'px var(--disp)">' + U.p0(b.v, 1) + '</text><text class="m" x="' + (x + bw / 2) + '" y="' + (y(0) + 19) + '" text-anchor="middle">' + b.name + '</text><rect data-i="' + (k++) + '" x="' + (x - 4) + '" y="' + T + '" width="' + (bw + 8) + '" height="' + (H - T - 30) + '" fill="transparent"/>'; }); h += '<text class="s" x="' + m + '" y="' + (H - 10) + '" text-anchor="middle" style="font-size:14px">' + g.title + '</text>'; });
    el.innerHTML = h + '</svg>'; [].forEach.call(el.querySelectorAll('[data-i]'), function (c) { if (all[+c.dataset.i].html) U.hover(c, all[+c.dataset.i].html); });
  };

  /* a year per column, with the comparison as a tick. rows: [{y,a,b,html}] */
  U.years = function (el, rows) {
    var W = Math.max(280, el.clientWidth), H = 236, L = 46, T = 10, B = 24, n = rows.length, cw = (W - L) / n, bw = Math.min(24, cw * .62), v = [0]; rows.forEach(function (r) { v.push(r.a, r.b); }); var lo = Math.min.apply(null, v) * 1.05, hi = Math.max.apply(null, v) * 1.05, y = function (q) { return T + (hi - q) / (hi - lo) * (H - T - B); }, h = svg(W, H, 'Return by calendar year');
    ticks(lo, hi, 4).forEach(function (q) { h += '<line class="' + (q ? 'gl' : 'ax') + '" x1="' + L + '" x2="' + W + '" y1="' + y(q) + '" y2="' + y(q) + '"/><text x="' + (L - 8) + '" y="' + (y(q) + 4) + '" text-anchor="end">' + U.p0(q) + '</text>'; });
    rows.forEach(function (r, i) { var x = L + i * cw + (cw - bw) / 2, a = Math.min(y(r.a), y(0)), z = Math.max(1, Math.abs(y(r.a) - y(0))); h += '<rect x="' + x + '" y="' + a + '" width="' + bw + '" height="' + z + '" rx="' + Math.min(3, z / 2) + '" fill="var(--' + (r.a < 0 ? 'bad' : 'acc') + ')"/><line x1="' + (x - 2) + '" x2="' + (x + bw + 2) + '" y1="' + y(r.b) + '" y2="' + y(r.b) + '" stroke="var(--ink)" stroke-width="2"/>' + (i % Math.ceil(32 / cw) === 0 ? '<text x="' + (x + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + (cw < 40 ? "'" + r.y.slice(2) : r.y) + '</text>' : '') + '<rect data-i="' + i + '" x="' + (L + i * cw) + '" y="0" width="' + cw + '" height="' + (H - B) + '" fill="transparent"/>'; });
    el.innerHTML = h + '</svg>'; [].forEach.call(el.querySelectorAll('[data-i]'), function (c) { U.hover(c, rows[+c.dataset.i].html); });
  };

  /* the same measures for two choices. rows: [{name, a, b, fmt, html}]; a is gold, b is grey */
  U.duel = function (el, rows) { el.className = 'duel'; el.innerHTML = rows.map(function (r) { var m = Math.max(Math.abs(r.a), Math.abs(r.b), Math.abs(r.c || 0)) || 1, bar = function (v, c) { return '<div><i style="width:' + Math.max(1, Math.abs(v) / m * 100) + '%;background:' + c + '"></i><b>' + r.fmt(v) + '</b></div>'; }; return '<div><span>' + r.name + '</span>' + bar(r.a, 'var(--acc)') + bar(r.b, 'var(--ref)') + (r.c == null ? '' : bar(r.c, 'var(--mix)')) + '</div>'; }).join(''); [].forEach.call(el.children, function (n, i) { if (rows[i].html) U.hover(n, rows[i].html); }); };
  /* plain words for the result of following the signal */
  U.verdict = function (a, b, da, db) { var more = a > b + .0005, less = a < b - .0005; return (more ? 'More money' : less ? 'Less money' : 'About the same money') + (Math.abs(da) < Math.abs(db) - .01 ? (less ? ', but smaller falls.' : ' and smaller falls.') : Math.abs(da) > Math.abs(db) + .01 ? ' and bigger falls.' : ', with similar falls.'); };

  /* what the timing added over the same share invested all the time */
  U.timing = function (sig, mix, share) { var d = (sig - mix) * 100; return 'Keeping ' + U.p0(share) + ' invested all the time earned ' + U.p0(mix, 1) + ' a year, so the timing ' + (Math.abs(d) < .05 ? 'added nothing' : (d > 0 ? 'added about ' : 'cost about ') + Math.abs(d).toFixed(1) + ' points') + '.'; };

  /* say so when the weekly update has stopped or a source has fallen behind */
  (function () {
    if (!window.RD || !document.getElementById('main')) return; var now = Date.now(), age = function (d) { return (now - Date.parse(d)) / 864e5; }, end = function (m) { return new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString(); }, w = [], last = RD.months[RD.months.length - 1], mac = [RD.US.mu, RD.US.mp, RD.EA.mu, RD.EA.mp].sort()[0];
    if (age(RD.built) > 16) w.push('the last update ran on ' + RD.built); if (age(end(last)) > 40) w.push('prices stop in ' + U.mon(last)); if (age(end(mac)) > 100) w.push('some macro data stops in ' + U.mon(mac));
    if (w.length) document.getElementById('main').insertAdjacentHTML('afterbegin', '<p class="wrap alert" role="status"><b>These figures may be out of date:</b> ' + w.join(', ') + '.</p>');
  })();

  /* one whole split in parts. parts: [{name,v,color,html}] */
  U.stack = function (el, rows) { el.innerHTML = rows.map(function (r) { var t = r.parts.reduce(function (s, p) { return s + Math.max(0, p.v); }, 0) || 1; return '<div class="sg">' + (r.name ? '<span>' + r.name + '</span>' : '') + '<div>' + r.parts.filter(function (p) { return p.v / t > .004; }).map(function (p) { return '<i style="flex:' + (p.v / t).toFixed(4) + ' 1 0;background:' + p.color + ';color:' + p.color.replace('--', '--on-') + '" data-t="' + (p.html || '').replace(/"/g, '&quot;') + '">' + (p.v / t > .085 ? (p.label != null ? p.label : U.p0(p.v / t)) : '') + '</i>'; }).join('') + '</div></div>'; }).join(''); [].forEach.call(el.querySelectorAll('i'), function (n) { if (n.dataset.t) U.hover(n, n.dataset.t); }); };

  /* running total: each row moves the result from where the previous one left it */
  U.fall = function (el, rows, total) {
    var a = 0, lo = 0, hi = 0; rows.forEach(function (r) { r.a = a; a += r.v; r.b = a; lo = Math.min(lo, a); hi = Math.max(hi, a); }); var sp = (hi - lo) || 1, X = function (v) { return (v - lo) / sp * 100; }, bar = function (p, q, c) { return '<i style="left:' + X(Math.min(p, q)) + '%;width:' + Math.max(.4, Math.abs(X(q) - X(p))) + '%;background:' + c + ';height:16px;top:3px;border-radius:3px"></i>'; };
    el.className = 'bars'; el.innerHTML = rows.map(function (r) { return '<div class="r"><span>' + r.name + '</span><div class="tr"><u style="left:' + X(0) + '%"></u>' + bar(r.a, r.b, r.v < 0 ? 'var(--bad)' : 'var(--good)') + '</div><b>' + U.pct(r.v) + '</b></div>'; }).join('') + '<div class="r tot"><span>' + total + '</span><div class="tr"><u style="left:' + X(0) + '%"></u>' + bar(0, a, 'var(--acc)') + '</div><b>' + U.pct(a) + '</b></div>'; rows.forEach(function (r, i) { U.hover(el.children[i], r.html); });
  };

  /* a share as filled dots out of one hundred */
  U.dots = function (x, c) { var n = Math.round(x * 100), s = ''; if (x > 0 && !n) n = 1; for (var i = 0; i < 100; i++) s += '<rect x="' + (i % 20) * 9 + '" y="' + Math.floor(i / 20) * 9 + '" width="7" height="7" rx="2" fill="' + (i < n ? c : 'var(--raise)') + '"/>'; return '<svg class="hun" viewBox="0 0 178 43" role="img" aria-label="' + n + ' in 100">' + s + '</svg>'; };

  /* table cell with a bar from zero; faded when the difference could be chance */
  U.bcell = function (v, mx, sig) { var w = Math.min(50, Math.abs(v) / mx * 50); return '<td class="bc' + (sig ? ' sig' : '') + '"><div><i style="' + (v < 0 ? 'right:50%' : 'left:50%') + ';width:' + w + '%;background:var(--' + (v < 0 ? 'bad' : 'good') + ')"></i></div><span>' + U.pct(v) + '</span></td>'; };

  U.heat = function (v, mx, sig, txt) { return '<td class="h' + (sig ? ' sig' : '') + '"><span style="--b:var(--' + (v < 0 ? 'bad' : 'good') + '-bg);--al:' + (Math.min(1, Math.abs(v) / mx) * .58).toFixed(3) + '">' + (txt || U.pct(v)) + '</span></td>'; };
  U.yrs = function (c) { var a = +c.from.slice(0, 4) + (c.from.slice(5) === '12' ? 1 : 0), b = +c.to.slice(0, 4); return a === b ? '' + b : a + '\u2013' + String(b).slice(2); };
  /* a fade on the right edge of anything that still scrolls sideways */
  U.more = function () { [].forEach.call(document.querySelectorAll('.scroll,.tabs'), function (e) { if (!e.dataset.m) { e.dataset.m = 1; e.addEventListener('scroll', function () { e.classList.toggle('more', e.scrollLeft + e.clientWidth < e.scrollWidth - 6); }, { passive: true }); } e.classList.toggle('more', e.scrollLeft + e.clientWidth < e.scrollWidth - 6); }); };
  if (window.ResizeObserver) { var ro = new ResizeObserver(U.more); addEventListener('load', function () { ro.observe(document.body); U.more(); }); } document.addEventListener('click', function () { setTimeout(U.more, 60); });
  U.copy = function (t, done) { function fb() { var a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e) { } a.remove(); done(ok); } try { navigator.clipboard.writeText(t).then(function () { done(true); }, fb); } catch (e) { fb(); } };
})();
