(function () {
  "use strict";
  const figure = document.getElementById("langevin-experiment");
  if (!figure) return;
  const svg = figure.querySelector("svg");
  const meanInput = figure.querySelector("#langevin-mean");
  const varianceInput = figure.querySelector("#langevin-variance");
  const meanOutput = figure.querySelector("#langevin-mean-value");
  const varianceOutput = figure.querySelector("#langevin-variance-value");
  const densityGroup = svg.querySelector("[data-langevin-density]");
  const samplesGroup = svg.querySelector("[data-langevin-samples]");
  const arrow = svg.querySelector("[data-langevin-arrow]");
  const uniformLabel = svg.querySelector("[data-langevin-uniform]");
  const status = figure.querySelector("#langevin-status");
  const TAU = 2 * Math.PI;
  const BINS = 1024;
  const SEGMENTS = 288;
  const CENTER = 180;
  const RADIUS = 126;
  const step = TAU / BINS;
  const cosines = Array.from({ length: BINS }, (_, i) => Math.cos(-Math.PI + (i + .5) * step));
  let lastVariance;
  let concentration;
  let offsets;
  let pending = false;

  function element(tag, attributes) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
    return node;
  }
  function point(theta) {
    return [CENTER + RADIUS * Math.cos(theta), CENTER - RADIUS * Math.sin(theta)];
  }
  // Reuse uniform draws, so changes show movement of the same samples.
  let seed = 7;
  const uniforms = Array.from({ length: 32 }, () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return (seed + .5) / 4294967296;
  });

  // Circular variance = 1 - I1(kappa)/I0(kappa). Quadrature in a shifted
  // exponential avoids large Bessel values; bisection inverts the relation.
  function circularVariance(kappa) {
    let mass = 0;
    let resultant = 0;
    cosines.forEach((cosine) => {
      const weight = Math.exp(kappa * (cosine - 1));
      mass += weight;
      resultant += cosine * weight;
    });
    return 1 - resultant / mass;
  }
  function fitConcentration(variance) {
    if (variance === 1) return 0;
    let low = 0;
    let high = 64;
    for (let i = 0; i < 36; i += 1) {
      const mid = (low + high) / 2;
      if (circularVariance(mid) > variance) low = mid;
      else high = mid;
    }
    return (low + high) / 2;
  }
  function sampleOffsets(kappa) {
    const weights = cosines.map((cosine) => Math.exp(kappa * (cosine - 1)));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    const cumulative = [0];
    weights.forEach((weight) => cumulative.push(cumulative[cumulative.length - 1] + weight / total));
    return uniforms.map((u) => {
      let low = 0;
      let high = BINS;
      while (high - low > 1) {
        const mid = Math.floor((low + high) / 2);
        if (cumulative[mid] <= u) low = mid;
        else high = mid;
      }
      const fraction = (u - cumulative[low]) / (cumulative[low + 1] - cumulative[low]);
      return -Math.PI + (low + fraction) * step;
    });
  }

  densityGroup.replaceChildren();
  const segments = Array.from({ length: SEGMENTS }, (_, i) => {
    const start = point(i * TAU / SEGMENTS);
    const end = point((i + 1) * TAU / SEGMENTS);
    const segment = element("path", { d: `M ${start} A ${RADIUS} ${RADIUS} 0 0 0 ${end}` });
    densityGroup.appendChild(segment);
    return segment;
  });
  samplesGroup.replaceChildren();
  const samples = uniforms.map(() => {
    const sample = element("circle", { r: 3.4 });
    samplesGroup.appendChild(sample);
    return sample;
  });

  function render() {
    pending = false;
    const variance = Number(varianceInput.value);
    const degrees = Number(meanInput.value);
    const uniform = variance === 1;
    const angle = uniform ? 0 : degrees * Math.PI / 180;
    if (variance !== lastVariance) {
      concentration = fitConcentration(variance);
      offsets = sampleOffsets(concentration);
      lastVariance = variance;
    }
    segments.forEach((segment, i) => {
      const theta = (i + .5) * TAU / SEGMENTS;
      segment.setAttribute("stroke-opacity", Math.exp(concentration * (Math.cos(theta - angle) - 1)));
    });
    samples.forEach((sample, i) => {
      const [x, y] = point(offsets[i] + angle);
      sample.setAttribute("cx", x);
      sample.setAttribute("cy", y);
    });
    const [x, y] = point(angle);
    arrow.setAttribute("x2", x);
    arrow.setAttribute("y2", y);
    arrow.setAttribute("visibility", uniform ? "hidden" : "visible");
    uniformLabel.setAttribute("visibility", uniform ? "visible" : "hidden");
    meanInput.disabled = uniform;
    meanOutput.value = uniform ? "—" : `${degrees}°`;
    varianceOutput.value = variance.toFixed(3);
    meanInput.setAttribute("aria-valuetext", `${degrees} degrees`);
    varianceInput.setAttribute("aria-valuetext", `${variance.toFixed(3)} circular variance${uniform ? ", uniform distribution" : ""}`);
    status.textContent = uniform ? "Uniform distribution: no preferred direction (κ = 0)."
      : `Mean direction ${degrees}° · concentration κ = ${concentration.toFixed(2)}`;
    svg.querySelector("desc").textContent = uniform
      ? "Uniform density and 32 samples on the unit circle; no preferred mean direction."
      : `Matrix Langevin density on the unit circle, centered at ${degrees} degrees with circular variance ${variance.toFixed(3)}. The green arrow marks the mean direction and mode; 32 dots are samples.`;
  }
  function scheduleRender() {
    if (!pending) { pending = true; requestAnimationFrame(render); }
  }
  [meanInput, varianceInput].forEach((input) => input.addEventListener("input", scheduleRender));
  figure.querySelector("#langevin-reset").addEventListener("click", () => {
    meanInput.value = "45";
    varianceInput.value = "0.065";
    render();
  });
  render();
  figure.querySelector(".langevin-controls").hidden = false;
}());
