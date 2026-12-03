(function () {
  "use strict";
  const figure = document.getElementById("geometric-mean-experiment");
  if (!figure) return;
  const controls = figure.querySelector(".geometric-controls");
  const surface = figure.querySelector(".geometric-surface");
  const profile = figure.querySelector(".geometric-profile");
  const cInput = figure.querySelector("#geometric-start-c");
  const rInput = figure.querySelector("#geometric-start-r");
  const end = [4, .25];
  const cLimits = [.2, 4.4];
  const rLimits = [.2, 8.5];
  const objective = (c, r) => Math.log(c * r) + 1 / (c * r);
  const fMax = objective(cLimits[0], rLimits[0]);
  let yaw = -.75;
  let pitch = .65;
  let pending = false;
  let drag;

  const mix = (a, b, s) => a * (1 - s) + b * s;
  function number(value) { return Number(value.toPrecision(3)).toString(); }
  function context(canvas) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = "14px Inter, system-ui, sans-serif";
    ctx.lineJoin = "round";
    return { ctx, width, height };
  }
  function palette() {
    const style = getComputedStyle(document.documentElement);
    const get = (name) => style.getPropertyValue(name).trim();
    return { text: get("--text"), muted: get("--muted"), rule: get("--rule"),
      panel: get("--panel"), arithmetic: get("--accent-2"), geometric: get("--accent"),
      variance: get("--math-variance") };
  }
  function rgb(hex) {
    return [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
  }
  function stroke(ctx, points, color, width = 2, dash = []) {
    if (!points.length) return;
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function marker(ctx, point, color, star = false) {
    const [x, y] = point;
    ctx.beginPath();
    if (star) {
      for (let i = 0; i < 10; i += 1) {
        const angle = -Math.PI / 2 + i * Math.PI / 5;
        const radius = i % 2 ? 3.5 : 8;
        const px = x + radius * Math.cos(angle), py = y + radius * Math.sin(angle);
        if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      }
      ctx.closePath();
    } else ctx.arc(x, y, 5, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
  }

  const mesh = [];
  // A linear c,r grid: the surface is not made convex by a log-coordinate plot.
  for (let i = 0; i < 44; i += 1) for (let j = 0; j < 48; j += 1) {
    const points = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => {
      const c = mix(...cLimits, a / 44), r = mix(...rLimits, b / 48);
      return [c, r, Math.log(objective(c, r)) / Math.log(fMax)];
    });
    mesh.push(points);
  }

  function drawSurface(paths, colors) {
    const { ctx, width, height } = context(surface);
    const scale = Math.min((width - 65) / 2.85, (height - 90) / 2.35);
    const project = ([c, r, z]) => {
      const x = 2 * (c - cLimits[0]) / (cLimits[1] - cLimits[0]) - 1;
      const y = 2 * (r - rLimits[0]) / (rLimits[1] - rLimits[0]) - 1;
      const right = Math.cos(yaw) * x - Math.sin(yaw) * y;
      const depth = Math.sin(yaw) * x + Math.cos(yaw) * y;
      return [width / 2 + scale * right,
        height * .57 + scale * (Math.sin(pitch) * depth - 1.35 * Math.cos(pitch) * z),
        Math.cos(pitch) * depth + 1.35 * Math.sin(pitch) * z];
    };
    const position = ([c, r]) => project([c, r, Math.log(objective(c, r)) / Math.log(fMax)]);
    ctx.fillStyle = colors.muted;
    ctx.fillText("f(c,r) · log scale", 8, 18);
    const base = [cLimits[0], rLimits[0], 0];
    stroke(ctx, [project(base), project([cLimits[1], rLimits[0], 0]),
      project([cLimits[1], rLimits[1], 0]), project([cLimits[0], rLimits[1], 0]), project(base)], colors.rule, 1);

    const low = rgb(colors.geometric), high = rgb(colors.variance);
    const cells = mesh.map((points) => {
      const projected = points.map(project);
      return { points: projected, depth: projected.reduce((sum, p) => sum + p[2], 0) / 4,
        height: points.reduce((sum, p) => sum + p[2], 0) / 4 };
    }).sort((a, b) => a.depth - b.depth);
    cells.forEach((cell) => {
      ctx.beginPath();
      cell.points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
      const color = low.map((value, i) => Math.round(mix(value, high[i], Math.sqrt(cell.height))));
      ctx.fillStyle = `rgba(${color.join(",")},.64)`;
      ctx.fill();
      ctx.strokeStyle = `rgba(${color.join(",")},.18)`;
      ctx.lineWidth = .45;
      ctx.stroke();
    });
    // The entire set cr=1 is a minimum: a covariance is unique, its factors are not.
    const minima = Array.from({ length: 160 }, (_, i) => {
      const c = mix(...cLimits, i / 159);
      return [c, 1 / c];
    });
    stroke(ctx, minima.map(position), colors.text, 1.5, [2, 4]);
    stroke(ctx, paths.arithmetic.map(position), colors.panel, 5.5);
    stroke(ctx, paths.arithmetic.map(position), colors.arithmetic, 3, [7, 4]);
    stroke(ctx, paths.geometric.map(position), colors.panel, 5.5);
    stroke(ctx, paths.geometric.map(position), colors.geometric, 3);
    marker(ctx, position(paths.arithmetic[0]), colors.text);
    marker(ctx, position(end), colors.text, true);

    ctx.fillStyle = colors.text;
    ctx.textAlign = "center";
    [1, 2, 3, 4].forEach((c) => {
      const [x, y] = project([c, rLimits[0], 0]);
      ctx.fillText(String(c), x, y + 20);
    });
    [2, 4, 6, 8].forEach((r) => {
      const [x, y] = project([cLimits[0], r, 0]);
      ctx.fillText(String(r), x - 17, y + 5);
    });
    const cLabel = project([cLimits[1] + .25, rLimits[0], 0]);
    const rLabel = project([cLimits[0], rLimits[1] + .45, 0]);
    ctx.fillText("c", cLabel[0], cLabel[1] + 18);
    ctx.fillText("r", rLabel[0] - 18, rLabel[1] + 4);
    stroke(ctx, [project(base), project([base[0], base[1], 1])], colors.muted, 1);
    ctx.textAlign = "right";
    [1, 2, 5, 10, 20].forEach((f) => {
      const [x, y] = project([base[0], base[1], Math.log(f) / Math.log(fMax)]);
      stroke(ctx, [[x - 3, y], [x + 3, y]], colors.muted, 1);
      ctx.fillText(String(f), x - 7, y + 4);
    });
  }

  function drawProfile(paths, colors) {
    const { ctx, width, height } = context(profile);
    const left = 48, right = width - 12, top = 20, bottom = height - 40;
    const values = Object.fromEntries(Object.entries(paths).map(([key, points]) =>
      [key, points.map(([c, r]) => objective(c, r))]));
    const high = 1 + Math.max(.15, Math.max(...values.arithmetic, ...values.geometric) - 1) * 1.1;
    const x = (s) => mix(left, right, s);
    const y = (f) => mix(bottom, top, (f - 1) / (high - 1));
    ctx.textAlign = "right";
    ctx.fillStyle = colors.muted;
    for (let i = 0; i <= 4; i += 1) {
      const f = mix(1, high, i / 4);
      stroke(ctx, [[left, y(f)], [right, y(f)]], colors.rule, 1);
      ctx.fillText(number(f), left - 7, y(f) + 4);
    }
    stroke(ctx, [[left, top], [left, bottom], [right, bottom]], colors.muted, 1);
    ctx.textAlign = "center";
    [0, .25, .5, .75, 1].forEach((s) => ctx.fillText(String(s), x(s), bottom + 21));
    ctx.fillText("Path parameter s", (left + right) / 2, height - 1);
    ctx.textAlign = "left";
    ctx.fillText("f", 8, 15);
    stroke(ctx, [[left, y(values.arithmetic[0])], [right, y(1)]], colors.muted, 1.5, [2, 4]);
    ["arithmetic", "geometric"].forEach((key) => stroke(ctx,
      values[key].map((f, i) => [x(i / (values[key].length - 1)), y(f)]), colors[key], 2.5,
      key === "arithmetic" ? [7, 4] : []));
    return values;
  }

  function render() {
    pending = false;
    if (figure.clientWidth < 100 || !figure.getClientRects().length) return;
    const c0 = Number(cInput.value), r0 = Number(rInput.value);
    const paths = { arithmetic: [], geometric: [] };
    for (let i = 0; i <= 200; i += 1) {
      const s = i / 200;
      paths.arithmetic.push([mix(c0, end[0], s), mix(r0, end[1], s)]);
      paths.geometric.push([Math.exp(mix(Math.log(c0), Math.log(end[0]), s)),
        Math.exp(mix(Math.log(r0), Math.log(end[1]), s))]);
    }
    // Make the canvases measurable before the first draw inside closed details.
    figure.querySelector(".geometric-live").hidden = false;
    controls.hidden = false;
    const colors = palette();
    drawSurface(paths, colors);
    const values = drawProfile(paths, colors);
    figure.querySelector("#geometric-c-value").value = c0.toFixed(2);
    figure.querySelector("#geometric-r-value").value = r0.toFixed(2);
    const excess = Math.max(...values.arithmetic.map((f, i) =>
      f - mix(values.arithmetic[0], 1, i / 200)));
    figure.querySelector("#geometric-status").textContent =
      `Start (${number(c0)}, ${number(r0)}), f = ${number(values.arithmetic[0])}. `
      + (excess > 1e-7 ? "The arithmetic path rises above the endpoint chord."
        : "Both paths stay below the endpoint chord for this start.");
    surface.setAttribute("aria-label", `Surface of log(c r) + 1/(c r), with starting point (${c0}, ${r0}) and endpoint (4, 0.25). The dotted valley cr=1 contains all minimizers. Drag or use arrow keys to rotate.`);
    profile.setAttribute("aria-label", `Objective along both paths from (${c0}, ${r0}) to (4, 0.25), with a dotted endpoint chord. The geometric path stays below the chord.`);
    figure.querySelector(".geometric-fallback").hidden = true;
  }
  function schedule() {
    if (!pending) { pending = true; requestAnimationFrame(render); }
  }
  [cInput, rInput].forEach((input) => input.addEventListener("input", schedule));
  figure.querySelector("#geometric-reset").addEventListener("click", () => {
    cInput.value = ".25"; rInput.value = "8"; yaw = -.75; pitch = .65; render();
  });
  surface.addEventListener("pointerdown", (event) => {
    drag = { x: event.clientX, y: event.clientY, yaw, pitch };
    surface.setPointerCapture(event.pointerId);
  });
  surface.addEventListener("pointermove", (event) => {
    if (!drag) return;
    yaw = drag.yaw + (event.clientX - drag.x) * .01;
    pitch = Math.max(.25, Math.min(1.1, drag.pitch + (event.clientY - drag.y) * .006));
    schedule();
  });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((type) =>
    surface.addEventListener(type, () => { drag = undefined; }));
  surface.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "ArrowLeft") yaw -= .1;
    if (event.key === "ArrowRight") yaw += .1;
    if (event.key === "ArrowUp") pitch = Math.min(1.1, pitch + .05);
    if (event.key === "ArrowDown") pitch = Math.max(.25, pitch - .05);
    schedule();
  });
  new ResizeObserver(schedule).observe(figure);
  new MutationObserver(schedule).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  figure.closest("details").addEventListener("toggle", schedule);
  window.addEventListener("math-rendered", schedule);
  schedule();
}());
