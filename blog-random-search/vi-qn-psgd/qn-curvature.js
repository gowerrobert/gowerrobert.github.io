(function () {
  "use strict";
  // Interactive "Why curvature helps": gradient descent vs Newton on f(w) = 1/2 (w1^2 + kappa w2^2).
  const figure = document.getElementById("qn-curvature");
  if (!figure) return;
  const svg = figure.querySelector(".qn-plot");
  const controls = figure.querySelector(".qn-controls");
  const status = document.getElementById("qn-curvature-status");
  const input = (id) => document.getElementById(id);
  const kappaInput = input("qn-kappa"), stepsInput = input("qn-steps");
  const gdInput = input("qn-gd-step"), newtonInput = input("qn-newton-step");
  const out = { kappa: input("qn-kappa-value"), steps: input("qn-steps-value"), gd: input("qn-gd-step-value"), newton: input("qn-newton-step-value") };
  const NS = "http://www.w3.org/2000/svg";

  const W = 400, Hpx = 300;                     // viewBox size
  const VIEW = { x0: -5, x1: 5, y0: -3.75, y1: 3.75 };
  const W0 = [-4, 1.5];                         // starting point
  const CLAMP = 50;                             // keep diverging iterates at a drawable size
  const unit = W / (VIEW.x1 - VIEW.x0);
  const toPx = (w) => [(w[0] - VIEW.x0) * unit, (VIEW.y1 - w[1]) * unit];

  const kappa = () => Math.pow(10, Number(kappaInput.value));
  const f = (w, k) => 0.5 * (w[0] * w[0] + k * w[1] * w[1]);

  // A = diag(1, kappa), so L = kappa and the Hessian inverse is diag(1, 1/kappa).
  // Gradient descent (1): w <- w - gamma A w, with gamma = (gamma L) / L from the slider.
  // Newton, (2) with H = A^{-1}: w <- w - gamma w.
  function run(T, k, method) {
    const gamma = method === "gd" ? Number(gdInput.value) / k : Number(newtonInput.value);
    const path = [W0.slice()];
    let w = W0.slice();
    for (let t = 0; t < T; t++) {
      w = method === "gd" ? [w[0] - gamma * w[0], w[1] - gamma * k * w[1]] : [(1 - gamma) * w[0], (1 - gamma) * w[1]];
      path.push(w);
    }
    return path;
  }

  function el(name, attrs, parent) {
    const node = document.createElementNS(NS, name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (parent) parent.appendChild(node);
    return node;
  }
  const fmt = (x) => x.toFixed(1);
  const clampPx = (w) => toPx([Math.max(-CLAMP, Math.min(CLAMP, w[0])), Math.max(-CLAMP, Math.min(CLAMP, w[1]))]);
  function sci(x) {
    if (!Number.isFinite(x) || x > 1e6) return "diverged";
    if (x === 0) return "0";
    if (x >= 100) return x.toFixed(0);
    if (x >= 0.01) return x.toPrecision(2);
    const e = Math.floor(Math.log10(x)), m = x / Math.pow(10, e);
    const sup = String(e).replace(/[-0-9]/g, (d) => "⁻⁰¹²³⁴⁵⁶⁷⁸⁹"["-0123456789".indexOf(d)]);
    return `${m.toFixed(1)} × 10${sup}`;
  }

  function draw() {
    const k = kappa(), T = Number(stepsInput.value);
    svg.replaceChildren();
    svg.setAttribute("viewBox", `0 0 ${W} ${Hpx}`);
    // Level sets: ellipses w1^2 + k w2^2 = rho^2, with rho spaced geometrically.
    const c = toPx([0, 0]);
    for (let rho = 0.35; rho / Math.sqrt(k) < 6.5; rho *= 1.45) {
      el("ellipse", { class: "qn-contour", cx: fmt(c[0]), cy: fmt(c[1]), rx: fmt(rho * unit), ry: fmt(rho / Math.sqrt(k) * unit) }, svg);
    }
    const gd = run(T, k, "gd"), newton = run(T, k, "newton");
    const drawPath = (path, cls) => {
      el("polyline", { class: `qn-path ${cls}`, points: path.map((w) => clampPx(w).map(fmt).join(",")).join(" ") }, svg);
      path.slice(1).forEach((w) => { const p = clampPx(w); el("circle", { class: `qn-dot ${cls}`, cx: fmt(p[0]), cy: fmt(p[1]), r: 2.2 }, svg); });
    };
    drawPath(gd, "qn-gd");
    drawPath(newton, "qn-newton");
    const s = toPx(W0);
    el("circle", { class: "qn-start", cx: fmt(s[0]), cy: fmt(s[1]), r: 4 }, svg);
    const star = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 3 : 7, a = -Math.PI / 2 + i * Math.PI / 5;
      star.push(`${fmt(c[0] + r * Math.cos(a))},${fmt(c[1] + r * Math.sin(a))}`);
    }
    el("polygon", { class: "qn-star", points: star.join(" ") }, svg);

    const f0 = f(W0, k);
    const gdRatio = sci(f(gd[T], k) / f0), newtonRatio = sci(f(newton[T], k) / f0);
    status.textContent = `After ${T} step${T === 1 ? "" : "s"}, f(w) / f(w₀): gradient descent ${gdRatio}, Newton ${newtonRatio}.`;
    svg.setAttribute("aria-label", `Level sets with condition number ${out.kappa.textContent}, and ${T} steps of gradient descent and of Newton from the same starting point.`);
  }

  function syncOutputs() {
    const k = kappa();
    out.kappa.textContent = k >= 10 ? k.toFixed(0) : k.toFixed(1);
    out.steps.textContent = stepsInput.value;
    out.gd.textContent = Number(gdInput.value).toFixed(2);
    out.newton.textContent = Number(newtonInput.value).toFixed(2);
  }
  [kappaInput, stepsInput, gdInput, newtonInput].forEach((node) => node.addEventListener("input", () => { syncOutputs(); draw(); }));
  // Best constant step for gradient descent on a quadratic: gamma = 2 / (L + mu), so gamma L = 2 kappa / (kappa + 1).
  input("qn-gd-best").addEventListener("click", () => {
    const k = kappa();
    gdInput.value = (2 * k / (k + 1)).toFixed(2);
    syncOutputs(); draw();
  });

  controls.hidden = false;
  svg.removeAttribute("hidden");
  const fallback = figure.querySelector(".qn-fallback");
  if (fallback) fallback.hidden = true;
  syncOutputs();
  draw();
}());
