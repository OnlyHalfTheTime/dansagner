// Homelab stats page (/stats/). Reads the public JSON the claudesrv collector pushes
// to github.com/OnlyHalfTheTime/homelab-stats and draws it with the d3 subset in
// d3.stats.min.js. Every value from the JSON goes into the DOM via textContent / d3 .text().
(() => {
  const root = document.querySelector(".hs[data-src]");
  if (!root || !window.d3) return;
  const d3 = window.d3;

  const $ = (sel) => root.querySelector(sel);
  const num = (v) => (Number.isFinite(+v) ? +v : NaN);
  const parseDay = d3.timeParse("%Y-%m-%d");
  const fmtDay = d3.timeFormat("%b %-d");
  const fmtDayLong = d3.timeFormat("%a, %b %-d");
  const fmtDate = d3.timeFormat("%b %-d, %Y");
  const fmtMonth = d3.timeFormat("%b %Y");
  const fmtInt = d3.format(",d");
  const fmtPct = d3.format(".1%");

  function bytes(b, digits = 1) {
    b = num(b);
    if (!Number.isFinite(b)) return "–";
    const u = ["B", "KB", "MB", "GB", "TB", "PB"];
    let i = 0;
    while (Math.abs(b) >= 1000 && i < u.length - 1) { b /= 1000; i++; }
    return `${b.toFixed(i >= 3 ? digits : 0)} ${u[i]}`;
  }

  function ago(date) {
    const h = (Date.now() - date) / 36e5;
    if (h < 1) return "less than an hour ago";
    if (h < 48) return `${Math.round(h)} hour${Math.round(h) === 1 ? "" : "s"} ago`;
    return `${Math.round(h / 24)} days ago`;
  }

  // Daily rows with every `fields` value numeric; `optional` fields are copied (NaN if absent).
  const days = (rows, fields, optional = []) =>
    (Array.isArray(rows) ? rows : [])
      .map((r) => {
        const o = { date: parseDay(String(r && r.date)) };
        for (const f of [...fields, ...optional]) o[f] = num(r && r[f]);
        return o;
      })
      .filter((r) => r.date && fields.every((f) => Number.isFinite(r[f])));

  // ---------------------------------------------------------- tiles

  function tile(label, value, sub, status) {
    const el = document.createElement("div");
    el.className = "hs-tile";
    const l = el.appendChild(document.createElement("p"));
    l.className = "hs-tile-label";
    l.textContent = label;
    const v = el.appendChild(document.createElement("p"));
    v.className = "hs-tile-value";
    if (status) {
      const s = v.appendChild(document.createElement("span"));
      s.className = `hs-status hs-status-${status}`;
      s.setAttribute("aria-hidden", "true");
      s.textContent = status === "good" ? "✓" : "!";
    }
    v.appendChild(document.createTextNode(value));
    if (sub) {
      const s = el.appendChild(document.createElement("p"));
      s.className = "hs-tile-sub";
      s.textContent = sub;
    }
    return el;
  }

  function drawTiles(S) {
    const box = $(":scope > .hs-tiles");
    box.replaceChildren();
    const st = S.storage, dr = S.drives, sm = S.smart, dns = S.dns, bk = S.backups, wan = S.wan;

    if (st && st.media) {
      box.append(tile("Media stored", bytes(st.media.used),
        `${fmtPct(num(st.media.used) / num(st.media.size))} of ${bytes(st.media.size, 0)} usable`));
    }
    if (dr) {
      const parts = [];
      if (num(dr.hdd)) parts.push(`${fmtInt(dr.hdd)} spinning`);
      if (num(dr.ssd)) parts.push(`${fmtInt(dr.ssd)} solid-state`);
      if (num(dr.replaced)) parts.push(`${fmtInt(dr.replaced)} replaced so far`);
      box.append(tile("Drives", fmtInt(num(dr.count)), parts.join(" · ")));
    }
    if (sm && num(sm.power_on_hours)) {
      const years = num(sm.power_on_hours) / 8766;
      const failing = num(sm.failing);
      box.append(tile("Combined drive runtime", `${fmtInt(Math.round(years))} years`,
        failing ? `${fmtInt(failing)} drive${failing === 1 ? "" : "s"} failing SMART checks`
                : `All ${fmtInt(num(sm.tracked))} drives passing SMART checks`,
        failing ? "bad" : "good"));
    }
    const w = days(wan && wan.daily, ["rx", "tx"]);
    if (w.length) {
      box.append(tile(`Uploaded, last ${w.length} days`, bytes(d3.sum(w, (d) => d.tx)),
        `${bytes(d3.sum(w, (d) => d.rx))} downloaded`));
    }
    if (dns && dns.last24h) {
      const t = num(dns.last24h.total), b = num(dns.last24h.blocked);
      if (t) box.append(tile("DNS queries blocked, 24h", fmtPct(b / t), `${fmtInt(b)} of ${fmtInt(t)}`));
    }
    if (bk) {
      const last = bk.last_success ? new Date(String(bk.last_success)) : null;
      const ok = bk.ok === true;
      box.append(tile("Nightly backups", ok ? "OK" : "Problem",
        last && !isNaN(last) ? `Last good run ${ago(last)}` : "No successful run yet",
        ok ? "good" : "bad"));
    }
  }

  // ---------------------------------------------------------- chart plumbing

  const M = { top: 8, right: 8, bottom: 26, left: 54 };
  const H = 220;

  function frame(sel, h = H) {
    const host = $(sel);
    const plot = host.querySelector(".hs-plot");
    plot.replaceChildren();
    const width = Math.max(280, plot.clientWidth);
    const svg = d3.select(plot).append("svg")
      .attr("viewBox", `0 0 ${width} ${h}`).attr("width", width).attr("height", h)
      .attr("role", "img");
    const tip = d3.select(plot).append("div").attr("class", "hs-tip").attr("hidden", "");
    return { host, plot, svg, tip, width, iw: width - M.left - M.right, ih: h - M.top - M.bottom };
  }

  function axes(f, x, y, yFmt, ticks) {
    const g = f.svg.append("g").attr("transform", `translate(${M.left},${M.top})`);
    g.append("g").attr("class", "hs-grid")
      .call(d3.axisLeft(y).ticks(4).tickSize(-f.iw).tickFormat(""))
      .call((s) => s.select(".domain").remove());
    g.append("g").attr("class", "hs-axis")
      .call(d3.axisLeft(y).ticks(4).tickSize(0).tickPadding(8).tickFormat(yFmt))
      .call((s) => s.select(".domain").remove());
    g.append("g").attr("class", "hs-axis").attr("transform", `translate(0,${f.ih})`)
      .call(d3.axisBottom(x).tickValues(ticks).tickSize(0).tickPadding(8).tickFormat(fmtDay))
      .call((s) => s.select(".domain").remove());
    return g;
  }

  function tickDates(dates, w) {
    const n = Math.max(2, Math.floor(w / 80));
    const step = Math.max(1, Math.ceil(dates.length / n));
    return dates.filter((_, i) => (dates.length - 1 - i) % step === 0);
  }

  function showTip(f, px, py, title, rows) {
    const t = f.tip.attr("hidden", null).html("");
    t.append("p").attr("class", "hs-tip-title").text(title);
    for (const r of rows) {
      const p = t.append("p").attr("class", "hs-tip-row");
      p.append("span").attr("class", `hs-key hs-key-${r.kind || "line"}`).style("--c", r.color);
      p.append("strong").text(r.value);
      p.append("span").text(` ${r.label}`);
    }
    const node = t.node(), pw = f.plot.clientWidth;
    const tw = node.offsetWidth;
    let left = px + 14;
    if (left + tw > pw) left = px - tw - 14;
    t.style("left", `${Math.max(0, left)}px`).style("top", `${Math.max(0, py - 10)}px`);
  }

  function table(sel, head, rows) {
    const tb = $(`${sel} table`);
    tb.replaceChildren();
    const tr = tb.createTHead().insertRow();
    for (const h of head) { const th = document.createElement("th"); th.textContent = h; tr.append(th); }
    const body = tb.createTBody();
    for (const r of rows) {
      const row = body.insertRow();
      for (const c of r) row.insertCell().textContent = c;
    }
  }

  const css = (name) => getComputedStyle(root).getPropertyValue(name).trim();

  // ---------------------------------------------------------- WAN: two lines

  function drawWan(S) {
    const data = days(S.wan && S.wan.daily, ["rx", "tx"]);
    const sec = $("#hs-wan");
    sec.hidden = data.length < 2;
    if (sec.hidden) return;
    const f = frame("#hs-wan");
    const C = { tx: css("--hs-s1"), rx: css("--hs-s2") };
    const x = d3.scaleTime().domain(d3.extent(data, (d) => d.date)).range([0, f.iw]);
    const y = d3.scaleLinear().domain([0, d3.max(data, (d) => Math.max(d.rx, d.tx)) * 1.08]).nice().range([f.ih, 0]);
    const g = axes(f, x, y, (v) => bytes(v, 0), tickDates(data.map((d) => d.date), f.iw));
    for (const k of ["rx", "tx"]) {
      g.append("path").datum(data).attr("class", "hs-line").attr("stroke", C[k])
        .attr("d", d3.line().x((d) => x(d.date)).y((d) => y(d[k])).curve(d3.curveMonotoneX));
    }
    const cross = g.append("line").attr("class", "hs-cross").attr("y1", 0).attr("y2", f.ih).style("display", "none");
    const dots = ["rx", "tx"].map((k) => g.append("circle").attr("r", 4.5).attr("class", "hs-dot")
      .attr("fill", C[k]).style("display", "none"));
    const bis = d3.bisector((d) => d.date).center;
    g.append("rect").attr("width", f.iw).attr("height", f.ih).attr("fill", "transparent")
      .on("pointermove", (ev) => {
        const [mx] = d3.pointer(ev);
        const d = data[bis(data, x.invert(mx))];
        const cx = x(d.date);
        cross.attr("x1", cx).attr("x2", cx).style("display", null);
        dots[0].attr("cx", cx).attr("cy", y(d.rx)).style("display", null);
        dots[1].attr("cx", cx).attr("cy", y(d.tx)).style("display", null);
        showTip(f, cx + M.left, M.top + Math.min(y(d.rx), y(d.tx)), fmtDayLong(d.date), [
          { color: C.tx, value: bytes(d.tx), label: "uploaded" },
          { color: C.rx, value: bytes(d.rx), label: "downloaded" },
        ]);
      })
      .on("pointerleave", () => { cross.style("display", "none"); dots.forEach((c) => c.style("display", "none")); f.tip.attr("hidden", ""); });
    table("#hs-wan", ["Date", "Uploaded", "Downloaded"], data.map((d) => [fmtDayLong(d.date), bytes(d.tx), bytes(d.rx)]));
  }

  // ---------------------------------------------------------- DNS: stacked bars

  function topRounded(x, y, w, h, r) {
    if (h <= 0) return "";
    r = Math.min(r, w / 2, h);
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  }

  function drawDns(S) {
    const data = days(S.dns && S.dns.daily, ["total", "blocked"]).filter((d) => d.total >= d.blocked);
    const sec = $("#hs-dns");
    sec.hidden = data.length < 2;
    if (sec.hidden) return;
    const f = frame("#hs-dns");
    const C = { allowed: css("--hs-s1"), blocked: css("--hs-s2") };
    const x = d3.scaleBand().domain(data.map((d) => +d.date)).range([0, f.iw]).paddingInner(0.25).paddingOuter(0.1);
    const y = d3.scaleLinear().domain([0, d3.max(data, (d) => d.total) * 1.08]).nice().range([f.ih, 0]);
    const g = f.svg.append("g").attr("transform", `translate(${M.left},${M.top})`);
    g.append("g").attr("class", "hs-grid")
      .call(d3.axisLeft(y).ticks(4).tickSize(-f.iw).tickFormat(""))
      .call((s) => s.select(".domain").remove());
    g.append("g").attr("class", "hs-axis")
      .call(d3.axisLeft(y).ticks(4).tickSize(0).tickPadding(8).tickFormat(d3.format("~s")))
      .call((s) => s.select(".domain").remove());
    const ticks = tickDates(data.map((d) => d.date), f.iw);
    g.append("g").attr("class", "hs-axis").attr("transform", `translate(0,${f.ih})`)
      .call(d3.axisBottom(x).tickValues(ticks.map((d) => +d)).tickSize(0).tickPadding(8)
        .tickFormat((v) => fmtDay(new Date(v))))
      .call((s) => s.select(".domain").remove());
    const bw = x.bandwidth(), GAP = 2;
    const bars = g.selectAll("g.bar").data(data).join("g").attr("class", "bar");
    // allowed on the baseline, blocked stacked on top with a 2px surface gap
    bars.append("rect").attr("x", (d) => x(+d.date)).attr("width", bw)
      .attr("y", (d) => y(d.total - d.blocked)).attr("height", (d) => f.ih - y(d.total - d.blocked))
      .attr("fill", C.allowed);
    bars.append("path").attr("fill", C.blocked).attr("d", (d) => {
      const top = y(d.total), h = y(d.total - d.blocked) - top - GAP;
      return topRounded(x(+d.date), top, bw, h, 4);
    });
    bars.append("rect").attr("x", (d) => x(+d.date) - 2).attr("width", bw + 4).attr("y", 0)
      .attr("height", f.ih).attr("fill", "transparent")
      .on("pointerenter pointermove", (ev, d) => {
        bars.attr("opacity", (o) => (o === d ? 1 : 0.55));
        showTip(f, x(+d.date) + bw / 2 + M.left, M.top + y(d.total), fmtDayLong(d.date), [
          { color: C.blocked, value: fmtInt(d.blocked), label: `blocked (${fmtPct(d.blocked / d.total)})`, kind: "box" },
          { color: C.allowed, value: fmtInt(d.total - d.blocked), label: "allowed", kind: "box" },
        ]);
      })
      .on("pointerleave", () => { bars.attr("opacity", 1); f.tip.attr("hidden", ""); });
    table("#hs-dns", ["Date", "Queries", "Blocked", "Blocked %"],
      data.map((d) => [fmtDayLong(d.date), fmtInt(d.total), fmtInt(d.blocked), fmtPct(d.blocked / d.total)]));
  }

  // ---------------------------------------------------------- storage: capacity bar + growth line

  function drawStorage(S) {
    const st = S.storage;
    const sec = $("#hs-storage");
    sec.hidden = !(st && st.media);
    if (sec.hidden) return;
    const used = num(st.media.used), size = num(st.media.size);
    const bar = $(".hs-capacity");
    bar.replaceChildren();
    const fill = bar.appendChild(document.createElement("span"));
    fill.style.width = `${Math.min(100, (used / size) * 100)}%`;
    $(".hs-capacity-label").textContent = `${bytes(used)} used of ${bytes(size, 0)} (${fmtPct(used / size)})`;

    const data = days(st.media_used_daily, ["used"]);
    const growth = $("#hs-storage .hs-growth");
    growth.hidden = data.length < 7;
    if (growth.hidden) return;
    const f = frame("#hs-storage");
    const color = css("--hs-s1");
    const x = d3.scaleTime().domain(d3.extent(data, (d) => d.date)).range([0, f.iw]);
    const [mn, mx] = d3.extent(data, (d) => d.used);
    const pad = Math.max((mx - mn) * 0.15, mx * 0.01);
    const y = d3.scaleLinear().domain([Math.max(0, mn - pad), mx + pad]).nice().range([f.ih, 0]);
    const g = axes(f, x, y, (v) => bytes(v, 0), tickDates(data.map((d) => d.date), f.iw));
    g.append("path").datum(data).attr("class", "hs-line").attr("stroke", color)
      .attr("d", d3.line().x((d) => x(d.date)).y((d) => y(d.used)));
    const dot = g.append("circle").attr("r", 4.5).attr("class", "hs-dot").attr("fill", color).style("display", "none");
    const cross = g.append("line").attr("class", "hs-cross").attr("y1", 0).attr("y2", f.ih).style("display", "none");
    const bis = d3.bisector((d) => d.date).center;
    g.append("rect").attr("width", f.iw).attr("height", f.ih).attr("fill", "transparent")
      .on("pointermove", (ev) => {
        const d = data[bis(data, x.invert(d3.pointer(ev)[0]))];
        const cx = x(d.date);
        cross.attr("x1", cx).attr("x2", cx).style("display", null);
        dot.attr("cx", cx).attr("cy", y(d.used)).style("display", null);
        showTip(f, cx + M.left, M.top + y(d.used), fmtDayLong(d.date), [{ color, value: bytes(d.used), label: "stored" }]);
      })
      .on("pointerleave", () => { cross.style("display", "none"); dot.style("display", "none"); f.tip.attr("hidden", ""); });
    table("#hs-storage", ["Date", "Stored"], data.map((d) => [fmtDayLong(d.date), bytes(d.used)]));
  }

  // ---------------------------------------------------------- per-section groups
  // Each newer public.json section gets its own block (#hs-<name>), hidden when the
  // section is missing, with a freshness line from its own as_of.

  // Hours before a section's as_of counts as stale. The docs say 12h; the speed test only
  // runs once a night (~03:30), so it would read as stale every afternoon at 12h.
  const STALE_H = { speed: 30 };

  function group(S, name, prefix) {
    const sec = $(`#hs-${name}`);
    const data = S[name];
    sec.hidden = !(data && typeof data === "object" && !Array.isArray(data));
    if (sec.hidden) return null;
    const asOf = new Date(String(data.as_of));
    const known = !isNaN(asOf);
    const stale = !known || Date.now() - asOf > (STALE_H[name] || 12) * 36e5;
    const line = sec.querySelector(".hs-updated");
    line.textContent = known
      ? `${prefix} ${ago(asOf)}${stale ? " — this source may be down, so these numbers are stale." : "."}`
      : "No update time, so treat these numbers as stale.";
    line.classList.toggle("hs-stale", stale);
    const box = sec.querySelector(".hs-tiles");
    box.replaceChildren();
    return { data, asOf: known ? asOf : null, stale, box };
  }

  const obj = (v) => (v && typeof v === "object" ? v : {});
  const plural = (n, one, many = `${one}s`) => `${fmtInt(n)} ${n === 1 ? one : many}`;

  function duration(s) {
    s = num(s);
    if (!Number.isFinite(s) || s < 0) return "–";
    const h = s / 3600;
    if (h < 1) return plural(Math.max(1, Math.round(s / 60)), "minute");
    if (h < 48) return plural(Math.round(h), "hour");
    return plural(Math.floor(h / 24), "day");
  }

  const hours = (s) => plural(Math.round(num(s) / 3600), "hour");

  // Uptime at as_of, extrapolated to now unless the section is stale (the box may have
  // rebooted since). The boot time doesn't depend on now either way.
  function uptimeTile(label, g) {
    const up = num(g.data.uptime_s);
    if (!Number.isFinite(up)) return null;
    const now = g.asOf && !g.stale ? up + (Date.now() - g.asOf) / 1000 : up;
    const boot = g.asOf ? new Date(+g.asOf - up * 1000) : null;
    return tile(label, duration(now), boot ? `Last restarted ${fmtDate(boot)}` : "");
  }

  // ---------------------------------------------------------- generic charts

  // Lines over days. series: [{key, color, label, fmt}]. Straight segments: these are
  // one-a-day samples, not a continuous signal.
  function lineChart(sel, data, series, { yFmt, domain, h = H }) {
    const f = frame(sel, h);
    const x = d3.scaleTime().domain(d3.extent(data, (d) => d.date)).range([0, f.iw]);
    const y = d3.scaleLinear().domain(domain).nice().range([f.ih, 0]);
    const g = axes(f, x, y, yFmt, tickDates(data.map((d) => d.date), f.iw));
    for (const s of series) {
      g.append("path").datum(data).attr("class", "hs-line").attr("stroke", s.color)
        .attr("d", d3.line().x((d) => x(d.date)).y((d) => y(d[s.key])));
    }
    const cross = g.append("line").attr("class", "hs-cross").attr("y1", 0).attr("y2", f.ih).style("display", "none");
    const dots = series.map((s) => g.append("circle").attr("r", 4.5).attr("class", "hs-dot")
      .attr("fill", s.color).style("display", "none"));
    const bis = d3.bisector((d) => d.date).center;
    g.append("rect").attr("width", f.iw).attr("height", f.ih).attr("fill", "transparent")
      .on("pointermove", (ev) => {
        const d = data[bis(data, x.invert(d3.pointer(ev)[0]))];
        const cx = x(d.date);
        cross.attr("x1", cx).attr("x2", cx).style("display", null);
        series.forEach((s, i) => dots[i].attr("cx", cx).attr("cy", y(d[s.key])).style("display", null));
        showTip(f, cx + M.left, M.top + Math.min(...series.map((s) => y(d[s.key]))), fmtDayLong(d.date),
          series.map((s) => ({ color: s.color, value: s.fmt(d[s.key]), label: s.label })));
      })
      .on("pointerleave", () => { cross.style("display", "none"); dots.forEach((c) => c.style("display", "none")); f.tip.attr("hidden", ""); });
  }

  // Two series stacked per day, like the DNS chart: lower on the baseline, upper on top
  // after a 2px gap; whichever segment is on top gets the rounded corners.
  // lower/upper: {key, color, label}. extra(d) adds keyless tooltip rows.
  function stackChart(sel, data, lower, upper, extra = () => []) {
    const f = frame(sel);
    const lo = (d) => d[lower.key], hi = (d) => d[upper.key];
    const x = d3.scaleBand().domain(data.map((d) => +d.date)).range([0, f.iw]).paddingInner(0.25).paddingOuter(0.1);
    const y = d3.scaleLinear().domain([0, Math.max(4, d3.max(data, (d) => lo(d) + hi(d)) * 1.08)]).nice().range([f.ih, 0]);
    const g = f.svg.append("g").attr("transform", `translate(${M.left},${M.top})`);
    g.append("g").attr("class", "hs-grid")
      .call(d3.axisLeft(y).ticks(4).tickSize(-f.iw).tickFormat(""))
      .call((s) => s.select(".domain").remove());
    g.append("g").attr("class", "hs-axis")
      .call(d3.axisLeft(y).ticks(4).tickSize(0).tickPadding(8).tickFormat((v) => (Number.isInteger(v) ? fmtInt(v) : "")))
      .call((s) => s.select(".domain").remove());
    const ticks = tickDates(data.map((d) => d.date), f.iw);
    g.append("g").attr("class", "hs-axis").attr("transform", `translate(0,${f.ih})`)
      .call(d3.axisBottom(x).tickValues(ticks.map((d) => +d)).tickSize(0).tickPadding(8)
        .tickFormat((v) => fmtDay(new Date(v))))
      .call((s) => s.select(".domain").remove());
    const bw = x.bandwidth(), GAP = 2;
    const bars = g.selectAll("g.bar").data(data).join("g").attr("class", "bar");
    bars.append("path").attr("fill", lower.color).attr("d", (d) =>
      topRounded(x(+d.date), y(lo(d)), bw, f.ih - y(lo(d)), hi(d) > 0 ? 0 : 4));
    bars.append("path").attr("fill", upper.color).attr("d", (d) => {
      const top = y(lo(d) + hi(d));
      return topRounded(x(+d.date), top, bw, y(lo(d)) - top - (lo(d) > 0 ? GAP : 0), 4);
    });
    bars.append("rect").attr("x", (d) => x(+d.date) - 2).attr("width", bw + 4).attr("y", 0)
      .attr("height", f.ih).attr("fill", "transparent")
      .on("pointerenter pointermove", (ev, d) => {
        bars.attr("opacity", (o) => (o === d ? 1 : 0.55));
        showTip(f, x(+d.date) + bw / 2 + M.left, M.top + y(lo(d) + hi(d)), fmtDayLong(d.date), [
          { color: upper.color, value: fmtInt(hi(d)), label: upper.label, kind: "box" },
          { color: lower.color, value: fmtInt(lo(d)), label: lower.label, kind: "box" },
          ...extra(d).map((r) => ({ ...r, kind: "none" })),
        ]);
      })
      .on("pointerleave", () => { bars.attr("opacity", 1); f.tip.attr("hidden", ""); });
  }

  // ---------------------------------------------------------- Plex

  function drawPlex(S) {
    const g = group(S, "plex", "Updated");
    if (!g) return;
    const lib = obj(g.data.library), all = obj(g.data.all_time), l30 = obj(g.data.last30);

    if (Number.isFinite(num(l30.plays))) {
      const v = num(l30.viewers);
      g.box.append(tile("Plays, last 30 days", fmtInt(num(l30.plays)),
        `${hours(l30.watched_s)} watched${Number.isFinite(v) ? ` by ${plural(v, "person", "people")}` : ""}`));
    }
    if (Number.isFinite(num(all.plays))) {
      const since = all.since ? parseDay(String(all.since)) : null;
      const yrs = num(all.watched_s) / (8766 * 3600);
      g.box.append(tile("Plays, all time", fmtInt(num(all.plays)),
        `${hours(all.watched_s)}${yrs >= 1 ? ` (${d3.format(".1f")(yrs)} years)` : ""} watched${since ? ` since ${fmtMonth(since)}` : ""}`));
    }
    if (Number.isFinite(num(lib.movies))) {
      const parts = [];
      if (num(lib.shows)) parts.push(`${plural(num(lib.shows), "show")} (${plural(num(lib.episodes), "episode")})`);
      if (num(lib.tracks)) parts.push(`${plural(num(lib.tracks), "song")} on ${plural(num(lib.albums), "album")}`);
      g.box.append(tile("Library", plural(num(lib.movies), "movie"), parts.join(" · ")));
    }
    const st = obj(l30.streams);
    const dp = num(st.direct_play), ds = num(st.direct_stream), tc = num(st.transcode);
    if ([dp, ds, tc].every(Number.isFinite) && dp + ds + tc > 0) {
      g.box.append(tile("Streams not transcoded, 30d", fmtPct((dp + ds) / (dp + ds + tc)),
        `${fmtInt(dp)} direct play · ${fmtInt(ds)} direct stream · ${fmtInt(tc)} transcoded`));
    }

    const data = days(g.data.daily, ["movies", "tv"], ["music", "watched_s"]);
    const chart = $("#hs-plex-daily");
    chart.hidden = data.length < 2;
    if (chart.hidden) return;
    const C = { tv: css("--hs-s1"), movies: css("--hs-s2") };
    stackChart("#hs-plex-daily", data,
      { key: "tv", color: C.tv, label: "TV episodes" },
      { key: "movies", color: C.movies, label: "movies" },
      (d) => [
        ...(d.music > 0 ? [{ value: fmtInt(d.music), label: "music" }] : []),
        ...(Number.isFinite(d.watched_s) ? [{ value: d3.format(".1f")(d.watched_s / 3600), label: "hours watched" }] : []),
      ]);
    const opt = (v, f) => (Number.isFinite(v) ? f(v) : "–");
    table("#hs-plex-daily", ["Date", "Movies", "TV episodes", "Music", "Hours watched"],
      data.map((d) => [fmtDayLong(d.date), fmtInt(d.movies), fmtInt(d.tv), opt(d.music, fmtInt),
        opt(d.watched_s, (s) => d3.format(".1f")(s / 3600))]));
  }

  // ---------------------------------------------------------- Uptime Kuma

  const fmtAvail = (v) => `${d3.format(".2f")(v)}%`;

  function drawServices(S) {
    const g = group(S, "services", "Checked");
    if (!g) return;
    const mon = num(g.data.monitors), up = num(g.data.up);
    if (Number.isFinite(mon) && Number.isFinite(up) && mon > 0) {
      const down = mon - up;
      g.box.append(tile("Services up now", `${fmtInt(up)} of ${fmtInt(mon)}`,
        down > 0 ? `${plural(down, "monitor")} not reporting up` : "Every monitor reporting up",
        down > 0 ? "bad" : "good"));
    }
    const data = days(g.data.daily, ["availability"]);
    const a30 = g.data.availability_30d == null ? NaN : num(g.data.availability_30d);
    g.box.append(tile(
      data.length && data.length < 30 ? `Availability, last ${plural(data.length, "day")}` : "Availability, 30 days",
      Number.isFinite(a30) ? fmtAvail(a30) : "–",
      Number.isFinite(a30) ? "Share of hourly checks that found a service up" : "Waiting for the first full day of checks"));

    const chart = $("#hs-services-daily");
    chart.hidden = data.length < 2;
    if (chart.hidden) return;
    const [mn] = d3.extent(data, (d) => d.availability);
    // Zoom in on the top of the scale (all-99s days would otherwise be a flat line at 100).
    const floor = Math.max(0, Math.min(99, Math.floor(mn - 0.5)));
    lineChart("#hs-services-daily", data,
      [{ key: "availability", color: css("--hs-s1"), label: "of checks up", fmt: fmtAvail }],
      { yFmt: (v) => `${d3.format("~f")(v)}%`, domain: [floor, 100] });
    table("#hs-services-daily", ["Date", "Availability"], data.map((d) => [fmtDayLong(d.date), fmtAvail(d.availability)]));
  }

  // ---------------------------------------------------------- speed test

  const fmtMbps = (v) => `${d3.format(v >= 100 ? ",.0f" : ".1f")(v)} Mbps`;
  const fmtMs = (v) => `${d3.format(".1f")(v)} ms`;

  function drawSpeed(S) {
    const g = group(S, "speed", "Last test ran");
    if (!g) return;
    const L = obj(g.data.latest);
    const data = days(g.data.daily, ["down_mbps", "up_mbps"], ["ping_ms"]);
    const avg = (k, f) => (data.length >= 2 ? `${data.length}-night average ${f(d3.sum(data, (d) => d[k]) / data.length)}` : "");
    if (Number.isFinite(num(L.down_mbps))) g.box.append(tile("Download", fmtMbps(num(L.down_mbps)), avg("down_mbps", fmtMbps)));
    if (Number.isFinite(num(L.up_mbps))) g.box.append(tile("Upload", fmtMbps(num(L.up_mbps)), avg("up_mbps", fmtMbps)));
    if (Number.isFinite(num(L.ping_ms))) {
      const p = data.filter((d) => Number.isFinite(d.ping_ms));
      g.box.append(tile("Ping", fmtMs(num(L.ping_ms)),
        p.length >= 2 ? `${p.length}-night average ${fmtMs(d3.sum(p, (d) => d.ping_ms) / p.length)}` : ""));
    }

    const chart = $("#hs-speed-daily");
    chart.hidden = data.length < 2;
    if (chart.hidden) return;
    // One shared Mbps axis: the line is close to symmetric, which separate scales would hide.
    // Colors follow the traffic chart: orange = download, blue = upload.
    lineChart("#hs-speed-daily", data, [
      { key: "down_mbps", color: css("--hs-s2"), label: "download", fmt: fmtMbps },
      { key: "up_mbps", color: css("--hs-s1"), label: "upload", fmt: fmtMbps },
    ], { yFmt: fmtInt, domain: [0, d3.max(data, (d) => Math.max(d.down_mbps, d.up_mbps)) * 1.08 || 1] });
    table("#hs-speed-daily", ["Date", "Download", "Upload", "Ping"], data.map((d) =>
      [fmtDayLong(d.date), fmtMbps(d.down_mbps), fmtMbps(d.up_mbps), Number.isFinite(d.ping_ms) ? fmtMs(d.ping_ms) : "–"]));
  }

  // ---------------------------------------------------------- NAS and router

  function drawNas(S) {
    const g = group(S, "nas", "Updated");
    if (!g) return;
    const n = g.data;
    const ut = uptimeTile("NAS uptime", g);
    if (ut) g.box.append(ut);
    const a = num(n.apps), ar = num(n.apps_running), v = num(n.vms), vr = num(n.vms_running);
    if ([a, ar, v, vr].every(Number.isFinite)) {
      g.box.append(tile("Apps and VMs running", fmtInt(ar + vr),
        `${fmtInt(ar)} of ${plural(a, "app")} · ${fmtInt(vr)} of ${plural(v, "VM")}`));
    }
    if (Number.isFinite(num(n.snapshots))) {
      g.box.append(tile("Snapshots", fmtInt(num(n.snapshots)), "Point-in-time copies kept on the pools"));
    }
    const scrub = n.last_scrub ? new Date(String(n.last_scrub)) : null;
    const errs = num(n.scrub_errors);
    if (scrub && !isNaN(scrub)) {
      g.box.append(tile("Every pool scrubbed within", ago(scrub).replace(/ ago$/, ""),
        Number.isFinite(errs) ? (errs ? `${plural(errs, "error")} found` : "No errors found") : "",
        Number.isFinite(errs) ? (errs ? "bad" : "good") : undefined));
    } else if ("last_scrub" in n) {
      g.box.append(tile("Pool scrubs", "None yet", "No completed scrub on record", "bad"));
    }
  }

  function drawRouter(S) {
    const g = group(S, "router", "Checked");
    if (!g) return;
    const ut = uptimeTile("Router uptime", g);
    if (ut) g.box.append(ut);
  }

  // ---------------------------------------------------------- load

  let S = null;
  function drawAll() {
    if (!S) return;
    for (const fn of [drawTiles, drawWan, drawDns, drawStorage, drawPlex, drawServices, drawSpeed, drawNas, drawRouter]) {
      try { fn(S); } catch (e) { console.error("stats:", fn.name, e); }
    }
  }

  const status = $(":scope > .hs-updated");
  fetch(root.dataset.src, { cache: "no-cache" })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((json) => {
      if (!json || json.schema !== 1 || typeof json.sections !== "object") throw new Error("schema");
      S = json.sections;
      const gen = new Date(String(json.generated));
      if (!isNaN(gen)) {
        const stale = Date.now() - gen > 12 * 36e5;
        status.textContent = `Updated ${ago(gen)}${stale ? " — the collector may be down, so these numbers are stale." : "."}`;
        status.classList.toggle("hs-stale", stale);
      }
      root.classList.remove("hs-loading");
      drawAll();
      let last = root.clientWidth;
      new ResizeObserver(() => {
        if (Math.abs(root.clientWidth - last) < 4) return;
        last = root.clientWidth;
        drawAll();
      }).observe(root);
    })
    .catch((e) => {
      console.error("stats:", e);
      status.textContent = "Couldn't load the stats right now.";
      root.classList.remove("hs-loading");
    });
})();
