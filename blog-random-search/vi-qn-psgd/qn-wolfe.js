(function () {
  "use strict";
  // Interactive Wolfe line search on phi(alpha) = f(w_t + alpha p_t) = -alpha + 1.5 alpha^2 - 0.5 alpha^3.
  // phi'(0) = -1 < 0, so p_t is a descent direction. The average curvature along the step,
  // (phi'(alpha) - phi'(0)) / alpha = 3 - 1.5 alpha, is positive for alpha < 2 and negative beyond.
  const figure = document.getElementById("qn-wolfe");
  if (!figure) return;
  const svg = figure.querySelector(".qn-wolfe");
  const controls = figure.querySelector(".qn-wolfe-controls");
  const slider = document.getElementById("qn-wolfe-alpha");
  const alphaOut = document.getElementById("qn-wolfe-alpha-value");
  const status = document.getElementById("qn-wolfe-status");
  const checks = {
    armijo: document.getElementById("qn-wolfe-armijo"),
    curvature: document.getElementById("qn-wolfe-curvature"),
    sty: document.getElementById("qn-wolfe-sty"),
  };
  const NS = "http://www.w3.org/2000/svg";

  const C1 = 0.1, C2 = 0.5;
  const phi = (a) => -a + 1.5 * a * a - 0.5 * a * a * a;
  const dphi = (a) => -1 + 3 * a - 1.5 * a * a;
  const D0 = dphi(0);
  const armijo = (a) => phi(a) <= phi(0) + C1 * a * D0;
  const curvature = (a) => dphi(a) >= C2 * D0;
  const sty = (a) => a * (dphi(a) - D0);         // s^T y with s = alpha p, y = grad change, |p| scaled out

  // Plot geometry
  const W = 560, H = 300, L = 58, R = 542, T = 26, B = 254;
  const A0 = 0, A1 = 2.5, Y0 = -1.0, Y1 = 0.45;
  const X = (a) => L + (a - A0) / (A1 - A0) * (R - L);
  const Y = (v) => B - (v - Y0) / (Y1 - Y0) * (B - T);
  const fmt = (x) => x.toFixed(1);

  function el(name, attrs, parent, text) {
    const node = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text !== undefined) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }
  // Intervals of alpha where a predicate holds, on a fine grid.
  function intervals(pred) {
    const out = []; let start = null; const n = 1000;
    for (let i = 0; i <= n; i++) {
      const a = A0 + (A1 - A0) * i / n, on = pred(a);
      if (on && start === null) start = a;
      if ((!on || i === n) && start !== null) { out.push([start, on ? a : a - (A1 - A0) / n]); start = null; }
    }
    return out;
  }
  function curvePath(a0, a1) {
    const pts = [];
    for (let i = 0; i <= 200; i++) {
      const a = a0 + (a1 - a0) * i / 200;
      pts.push(`${i ? "L" : "M"}${fmt(X(a))},${fmt(Y(Math.max(phi(a), Y0 - 0.2)))}`);
    }
    return pts.join(" ");
  }

  // Static layer
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const clip = el("clipPath", { id: "qn-wolfe-clip" }, el("defs", {}, svg));
  el("rect", { x: L, y: T, width: R - L, height: B - T }, clip);
  const wolfeBands = intervals((a) => armijo(a) && curvature(a));
  const negBands = intervals((a) => sty(a) < 0);
  const wolfeRects = wolfeBands.map(([a, b]) => el("rect", { class: "qn-band-wolfe", x: fmt(X(a)), y: T, width: fmt(X(b) - X(a)), height: B - T }, svg));
  negBands.forEach(([a, b]) => el("rect", { class: "qn-band-neg", x: fmt(X(a)), y: T, width: fmt(X(b) - X(a)), height: B - T }, svg));
  wolfeBands.forEach(([a, b]) => el("text", { class: "qn-band-label", x: fmt((X(a) + X(b)) / 2), y: T + 16, "text-anchor": "middle" }, svg, "Wolfe steps"));
  negBands.forEach(([a, b]) => el("text", { class: "qn-neg-label", x: fmt((X(a) + X(b)) / 2), y: T + 16, "text-anchor": "middle" }, svg, "sᵀy < 0"));
  el("line", { class: "qn-axis", x1: L, y1: B, x2: R, y2: B }, svg);
  el("line", { class: "qn-axis", x1: L, y1: T, x2: L, y2: B }, svg);
  el("line", { class: "qn-zero", x1: L, y1: fmt(Y(0)), x2: R, y2: fmt(Y(0)) }, svg);
  [0, 0.5, 1, 1.5, 2, 2.5].forEach((a) => el("text", { x: fmt(X(a)), y: B + 18, "text-anchor": "middle" }, svg, String(a)));
  [-1, -0.5, 0].forEach((v) => el("text", { x: L - 8, y: fmt(Y(v) + 4), "text-anchor": "end" }, svg, String(v)));
  el("text", { x: (L + R) / 2, y: H - 4, "text-anchor": "middle" }, svg, "step size α");
  el("text", { x: 14, y: (T + B) / 2, "text-anchor": "middle", transform: `rotate(-90 14 ${(T + B) / 2})` }, svg, "loss along the line");
  const plot = el("g", { "clip-path": "url(#qn-wolfe-clip)" }, svg);
  // Sufficient-decrease line phi(0) + c1 alpha phi'(0)
  el("line", { class: "qn-armijo", x1: fmt(X(A0)), y1: fmt(Y(phi(0))), x2: fmt(X(A1)), y2: fmt(Y(phi(0) + C1 * A1 * D0)) }, plot);
  const split = negBands.length ? negBands[0][0] : A1;
  el("path", { class: "qn-curve", d: curvePath(A0, split) }, plot);
  if (split < A1) el("path", { class: "qn-curve-neg", d: curvePath(split, A1) }, plot);
  // Dynamic layer
  const guide = el("line", { class: "qn-guide", y1: T, y2: B }, plot);
  const tangent = el("line", { class: "qn-tangent" }, plot);
  const dot = el("circle", { class: "qn-alpha-dot", r: 5.5 }, plot);

  function update() {
    const a = Number(slider.value);
    const okA = armijo(a), okC = curvature(a), s = sty(a), wolfe = okA && okC;
    alphaOut.textContent = a.toFixed(2);
    const px = X(a), py = Y(phi(a));
    guide.setAttribute("x1", fmt(px)); guide.setAttribute("x2", fmt(px));
    dot.setAttribute("cx", fmt(px)); dot.setAttribute("cy", fmt(Math.min(py, B)));
    const h = 0.28, sl = dphi(a);                  // tangent segment of half-width h in alpha
    tangent.setAttribute("x1", fmt(X(a - h))); tangent.setAttribute("y1", fmt(Y(phi(a) - h * sl)));
    tangent.setAttribute("x2", fmt(X(a + h))); tangent.setAttribute("y2", fmt(Y(phi(a) + h * sl)));
    tangent.classList.toggle("is-ok", okC);
    checks.armijo.classList.toggle("is-ok", okA);
    checks.curvature.classList.toggle("is-ok", okC);
    checks.sty.classList.toggle("is-ok", s > 0);
    checks.sty.classList.toggle("is-bad", s < 0);
    figure.classList.toggle("is-wolfe", wolfe);
    wolfeRects.forEach((r) => r.classList.toggle("is-lit", wolfe));
    dot.classList.toggle("is-wolfe", wolfe);
    let text = `α = ${a.toFixed(2)}: `;
    if (wolfe) text += "both Wolfe conditions hold, so sᵀy > 0 and BFGS can update.";
    else if (s < 0) text += okA ? "the loss went down, but sᵀy < 0: the curvature condition rejects this step." : "sᵀy < 0, and neither condition holds.";
    else if (!okA && !okC) text += "neither condition holds.";
    else if (!okA) text += "not enough decrease: the step overshot the dip.";
    else text += "the slope is still too steep: the step is too short.";
    status.textContent = text;
  }

  // Drag on the plot to choose alpha.
  function fromPointer(event) {
    const box = svg.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width * W;
    const a = Math.min(A1, Math.max(Number(slider.min), A0 + (x - L) / (R - L) * (A1 - A0)));
    slider.value = a.toFixed(2);
    update();
  }
  let dragging = false;
  svg.addEventListener("pointerdown", (e) => { dragging = true; svg.setPointerCapture(e.pointerId); fromPointer(e); });
  svg.addEventListener("pointermove", (e) => { if (dragging) fromPointer(e); });
  svg.addEventListener("pointerup", () => { dragging = false; });
  slider.addEventListener("input", update);

  controls.hidden = false;
  svg.removeAttribute("hidden");
  const fallback = figure.querySelector(".qn-fallback");
  if (fallback) fallback.hidden = true;
  update();
}());
