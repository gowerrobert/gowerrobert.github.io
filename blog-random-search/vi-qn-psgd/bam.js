(function () {
  "use strict";
  // Interactive batch and match (BaM) on a 2D target. All matrices are 2x2 arrays [[a, b], [c, d]].
  const figure = document.getElementById("bam-experiment");
  if (!figure) return;
  const canvas = figure.querySelector(".bam-plot");
  const controls = figure.querySelector(".bam-controls");
  const status = document.getElementById("bam-status");
  const lambdaInput = document.getElementById("bam-lambda");
  const batchInput = document.getElementById("bam-batch");
  const lambdaOut = document.getElementById("bam-lambda-value");
  const batchOut = document.getElementById("bam-batch-value");
  const runButton = document.getElementById("bam-run");
  const targetButtons = [...figure.querySelectorAll("[data-bam-target]")];

  // ---------- 2x2 linear algebra ----------
  const mul = (A, B) => [[A[0][0] * B[0][0] + A[0][1] * B[1][0], A[0][0] * B[0][1] + A[0][1] * B[1][1]],
    [A[1][0] * B[0][0] + A[1][1] * B[1][0], A[1][0] * B[0][1] + A[1][1] * B[1][1]]];
  const add = (...Ms) => Ms.reduce((S, M) => [[S[0][0] + M[0][0], S[0][1] + M[0][1]], [S[1][0] + M[1][0], S[1][1] + M[1][1]]]);
  const scale = (s, M) => [[s * M[0][0], s * M[0][1]], [s * M[1][0], s * M[1][1]]];
  const outer = (u, v) => [[u[0] * v[0], u[0] * v[1]], [u[1] * v[0], u[1] * v[1]]];
  const sym = (M) => { const o = (M[0][1] + M[1][0]) / 2; return [[M[0][0], o], [o, M[1][1]]]; };
  const matvec = (M, v) => [M[0][0] * v[0] + M[0][1] * v[1], M[1][0] * v[0] + M[1][1] * v[1]];
  const det = (M) => M[0][0] * M[1][1] - M[0][1] * M[1][0];
  const inv = (M) => { const dt = det(M); return [[M[1][1] / dt, -M[0][1] / dt], [-M[1][0] / dt, M[0][0] / dt]]; };
  const ZERO = [[0, 0], [0, 0]];
  function eig(M) { // symmetric: eigenvalues l1 >= l2, unit eigenvector of l1
    const a = M[0][0], b = M[0][1], c = M[1][1];
    const m = (a + c) / 2, r = Math.hypot((a - c) / 2, b);
    const l1 = m + r, l2 = m - r;
    let v = Math.abs(b) > 1e-14 ? [l1 - c, b] : (a >= c ? [1, 0] : [0, 1]);
    const n = Math.hypot(v[0], v[1]); v = [v[0] / n, v[1] / n];
    return { l1, l2, v };
  }
  function symFn(M, f) { // V diag(f(l)) V^T for symmetric M
    const { l1, l2, v } = eig(M), w = [-v[1], v[0]];
    return add(scale(f(l1), outer(v, v)), scale(f(l2), outer(w, w)));
  }

  // ---------- targets: log density and score ----------
  const gaussMean = [1, 1.2];
  const gaussCov = [[2.2, 1.5], [1.5, 1.4]];
  const gaussPrec = inv(gaussCov);
  const S = 1.4, CURVE = 0.45; // banana: x1 ~ N(0, S^2), x2 = CURVE (x1^2 - S^2) + N(0, 1)
  const targets = {
    gaussian: {
      logp(x) { const d = [x[0] - gaussMean[0], x[1] - gaussMean[1]]; const P = matvec(gaussPrec, d); return -0.5 * (d[0] * P[0] + d[1] * P[1]); },
      score(x) { const P = matvec(gaussPrec, [x[0] - gaussMean[0], x[1] - gaussMean[1]]); return [-P[0], -P[1]]; },
    },
    banana: {
      logp(x) { const u = x[1] - CURVE * (x[0] * x[0] - S * S); return -x[0] * x[0] / (2 * S * S) - u * u / 2; },
      score(x) { const u = x[1] - CURVE * (x[0] * x[0] - S * S); return [-x[0] / (S * S) + 2 * CURVE * x[0] * u, -u]; },
    },
  };

  // ---------- state ----------
  const MU0 = [-3, -2.6], SIG0 = [[0.35, 0], [0, 0.35]];
  let target = "gaussian", mu, Sig, t, batch, trail, running = false, lastTime = 0;
  function reset(message) {
    mu = MU0.slice(); Sig = SIG0.map((r) => r.slice()); t = 0; batch = []; trail = [mu.slice()];
    setRunning(false); updateStatus(message); draw();
  }
  function randn() {
    let u = 0; while (u === 0) u = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
  }
  function sample(m, C) {
    const l11 = Math.sqrt(C[0][0]), l21 = C[1][0] / l11, l22 = Math.sqrt(Math.max(C[1][1] - l21 * l21, 0));
    const e1 = randn(), e2 = randn();
    return [m[0] + l11 * e1, m[1] + l21 * e1 + l22 * e2];
  }
  const lambda = () => Math.pow(10, Number(lambdaInput.value));

  // One BaM iteration: Algorithm 1 of Cai et al. (2024), ported from bam_update in
  // https://github.com/modichirag/GSM-VI/blob/main/gsmvi/bam.py. That code computes
  // Sig = 2 solve(I + sqrtm(I + 4UV)^T, V^T); the symmetric form below gives the same matrix.
  function step() {
    const B = Number(batchInput.value), lam = lambda(), score = targets[target].score;
    const zs = [], gs = [];
    for (let i = 0; i < B; i++) { const z = sample(mu, Sig); zs.push(z); gs.push(score(z)); }
    const mean = (vs) => [vs.reduce((s, v) => s + v[0], 0) / B, vs.reduce((s, v) => s + v[1], 0) / B];
    const zbar = mean(zs), gbar = mean(gs);
    const cov = (vs, m) => scale(1 / B, vs.reduce((S0, v) => add(S0, outer([v[0] - m[0], v[1] - m[1]], [v[0] - m[0], v[1] - m[1]])), ZERO));
    const C = cov(zs, zbar), Gam = cov(gs, gbar);
    const k = lam / (1 + lam);
    const U = add(scale(lam, Gam), scale(k, outer(gbar, gbar)));
    const dmu = [mu[0] - zbar[0], mu[1] - zbar[1]];
    const V = add(Sig, scale(lam, C), scale(k, outer(dmu, dmu)));
    // Solve Sig U Sig + Sig = V via the symmetric form V^{1/2} S V^{1/2}, with S M S + S = I, M = V^{1/2} U V^{1/2}.
    const Vh = symFn(V, (l) => Math.sqrt(Math.max(l, 0)));
    const Mm = sym(mul(mul(Vh, U), Vh));
    const Sh = symFn(Mm, (m) => 2 / (1 + Math.sqrt(1 + 4 * Math.max(m, 0))));
    const newSig = sym(mul(mul(Vh, Sh), Vh));
    const Sg = matvec(newSig, gbar);
    const newMu = [mu[0] / (1 + lam) + k * (Sg[0] + zbar[0]), mu[1] / (1 + lam) + k * (Sg[1] + zbar[1])];
    const finite = [newMu[0], newMu[1], newSig[0][0], newSig[0][1], newSig[1][1]].every(Number.isFinite);
    if (!finite || det(newSig) <= 1e-12 || Math.abs(newMu[0]) > 1e3 || Math.abs(newMu[1]) > 1e3) {
      reset("The iterates blew up; reset to the start. Try a smaller λ or a larger batch.");
      return;
    }
    mu = newMu; Sig = newSig; t += 1; batch = zs; trail.push(mu.slice());
    if (trail.length > 400) trail.shift();
    updateStatus();
  }
  function klToGaussianTarget() { // KL(q || p) between Gaussians in 2D
    const d = [gaussMean[0] - mu[0], gaussMean[1] - mu[1]], Pd = matvec(gaussPrec, d);
    const tr = mul(gaussPrec, Sig);
    return 0.5 * (tr[0][0] + tr[1][1] + d[0] * Pd[0] + d[1] * Pd[1] - 2 + Math.log(det(gaussCov) / det(Sig)));
  }
  function updateStatus(message) {
    if (message) { status.textContent = message; return; }
    let text = `Iteration t = ${t}`;
    if (target === "gaussian") text += ` · KL(q_t ‖ p) = ${klToGaussianTarget().toPrecision(3)}`;
    status.textContent = text;
  }

  // ---------- drawing ----------
  const VIEW = { x0: -5, x1: 5, y0: -4, y1: 6 };
  let size = 0, density = null, densityKey = "";
  function palette() {
    const style = getComputedStyle(document.documentElement);
    const get = (name) => style.getPropertyValue(name).trim();
    return { text: get("--text"), muted: get("--muted"), rule: get("--rule"), mean: get("--math-mean"), variance: get("--math-variance") };
  }
  function rgbOf(color) {
    const c = document.createElement("canvas").getContext("2d");
    c.fillStyle = "#000"; c.fillStyle = color; const v = c.fillStyle;
    if (v.startsWith("#")) return [1, 3, 5].map((o) => parseInt(v.slice(o, o + 2), 16));
    return v.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
  }
  const toPx = (x) => [(x[0] - VIEW.x0) / (VIEW.x1 - VIEW.x0) * size, (VIEW.y1 - x[1]) / (VIEW.y1 - VIEW.y0) * size];
  function densityImage(colors) {
    const key = target + colors.text;
    if (density && densityKey === key) return density;
    const n = 140, img = new ImageData(n, n), logp = targets[target].logp, vals = [];
    let max = -Infinity;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = [VIEW.x0 + (i + 0.5) / n * (VIEW.x1 - VIEW.x0), VIEW.y1 - (j + 0.5) / n * (VIEW.y1 - VIEW.y0)];
      const v = logp(x); vals.push(v); if (v > max) max = v;
    }
    const [r, g, b] = rgbOf(colors.text);
    vals.forEach((v, k) => {
      const a = Math.exp(v - max);
      img.data[4 * k] = r; img.data[4 * k + 1] = g; img.data[4 * k + 2] = b; img.data[4 * k + 3] = Math.round(255 * 0.32 * Math.pow(a, 0.7));
    });
    const off = document.createElement("canvas"); off.width = n; off.height = n;
    off.getContext("2d").putImageData(img, 0, 0);
    density = off; densityKey = key;
    return off;
  }
  function ellipse(ctx, m, C, k, color, width, dash) {
    const { l1, l2, v } = eig(C), c = toPx(m), unit = size / (VIEW.x1 - VIEW.x0);
    ctx.beginPath();
    ctx.ellipse(c[0], c[1], k * Math.sqrt(Math.max(l1, 0)) * unit, k * Math.sqrt(Math.max(l2, 0)) * unit, -Math.atan2(v[1], v[0]), 0, 2 * Math.PI);
    ctx.setLineDash(dash || []); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); ctx.setLineDash([]);
  }
  function draw() {
    if (canvas.hidden) return;
    const css = Math.min(canvas.parentElement.clientWidth, 460);
    const dpr = window.devicePixelRatio || 1;
    size = css;
    canvas.style.width = canvas.style.height = `${css}px`;
    canvas.width = canvas.height = Math.round(css * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colors = palette();
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(densityImage(colors), 0, 0, size, size);
    // axes
    ctx.strokeStyle = colors.rule; ctx.lineWidth = 1;
    const o = toPx([0, 0]);
    ctx.beginPath(); ctx.moveTo(0, o[1]); ctx.lineTo(size, o[1]); ctx.moveTo(o[0], 0); ctx.lineTo(o[0], size); ctx.stroke();
    if (target === "gaussian") { ellipse(ctx, gaussMean, gaussCov, 1, colors.muted, 1, [4, 4]); ellipse(ctx, gaussMean, gaussCov, 2, colors.muted, 1, [4, 4]); }
    // path of the means
    ctx.strokeStyle = colors.mean; ctx.globalAlpha = 0.45; ctx.lineWidth = 1.2; ctx.beginPath();
    trail.forEach((m, i) => { const p = toPx(m); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
    ctx.stroke(); ctx.globalAlpha = 1;
    // latest batch
    ctx.fillStyle = colors.text; ctx.globalAlpha = 0.7;
    batch.forEach((z) => { const p = toPx(z); ctx.beginPath(); ctx.arc(p[0], p[1], 1.8, 0, 2 * Math.PI); ctx.fill(); });
    ctx.globalAlpha = 1;
    ellipse(ctx, mu, Sig, 1, colors.variance, 2.2);
    ellipse(ctx, mu, Sig, 2, colors.variance, 1.4);
    const c = toPx(mu);
    ctx.fillStyle = colors.mean; ctx.beginPath(); ctx.arc(c[0], c[1], 4.5, 0, 2 * Math.PI); ctx.fill();
  }

  // ---------- controls ----------
  function setRunning(on) {
    running = on;
    runButton.setAttribute("aria-pressed", String(on));
    runButton.textContent = on ? "Pause" : "Run";
    if (on) { lastTime = 0; requestAnimationFrame(tick); }
  }
  function tick(time) {
    if (!running) return;
    if (time - lastTime > 220) { lastTime = time; step(); draw(); }
    if (running) requestAnimationFrame(tick);
  }
  function syncOutputs() {
    const lam = lambda();
    lambdaOut.textContent = lam >= 10 ? lam.toFixed(0) : lam >= 1 ? lam.toFixed(1) : lam.toFixed(2);
    batchOut.textContent = batchInput.value;
  }
  lambdaInput.addEventListener("input", syncOutputs);
  batchInput.addEventListener("input", syncOutputs);
  document.getElementById("bam-step").addEventListener("click", () => { setRunning(false); step(); draw(); });
  runButton.addEventListener("click", () => setRunning(!running));
  document.getElementById("bam-reset").addEventListener("click", () => reset());
  targetButtons.forEach((button) => button.addEventListener("click", () => {
    target = button.dataset.bamTarget;
    targetButtons.forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
    reset();
  }));
  let resizeFrame = 0;
  window.addEventListener("resize", () => { cancelAnimationFrame(resizeFrame); resizeFrame = requestAnimationFrame(draw); });
  new MutationObserver(() => { density = null; draw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  if (window.matchMedia) window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => { density = null; draw(); });

  controls.hidden = false;
  canvas.hidden = false;
  const fallback = figure.querySelector(".bam-fallback");
  if (fallback) fallback.hidden = true;
  syncOutputs();
  reset();
}());
