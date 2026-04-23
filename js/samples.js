/* ============================================================
   Synthetic sample datasets for demonstration.
   Deterministic (seeded pseudo-random) so results are reproducible.
   ============================================================ */

const Samples = (() => {
  // Park-Miller LCG for deterministic randomness
  function mulberry32(a) {
    return function() {
      let t = a += 0x6D2B79F5;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function normal(rand, mu = 0, sd = 1) {
    const u = 1 - rand();
    const v = rand();
    return mu + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function glucose() {
    const r = mulberry32(42);
    const n = 135;
    const rows = [];
    for (let i = 0; i < n; i++) {
      const val = Math.round(normal(r, 88, 8) * 10) / 10;
      rows.push([val]);
    }
    return {
      name: 'Glucose (fasting)',
      unit: 'mg/dL',
      headers: ['Value'],
      rows
    };
  }

  function creatinine() {
    const r = mulberry32(7);
    const n = 128;
    const rows = [];
    for (let i = 0; i < n; i++) {
      const sex = r() < 0.52 ? 'F' : 'M';
      const age = Math.round(20 + r() * 55);
      // Log-normal with sex difference
      const mu = sex === 'M' ? Math.log(1.00) : Math.log(0.80);
      const val = Math.round(Math.exp(normal(r, mu, 0.14)) * 100) / 100;
      rows.push([val, sex, age]);
    }
    return {
      name: 'Creatinine',
      unit: 'mg/dL',
      headers: ['Value', 'Sex', 'Age'],
      rows
    };
  }

  // ALT — mixed population for indirect method demo
  function altMixed() {
    const r = mulberry32(99);
    const n = 800;
    const rows = [];
    for (let i = 0; i < n; i++) {
      let val;
      if (r() < 0.85) {
        // healthy: log-normal
        val = Math.exp(normal(r, Math.log(22), 0.35));
      } else {
        // elevated/pathological tail
        val = Math.exp(normal(r, Math.log(85), 0.75));
      }
      rows.push([Math.round(val * 10) / 10]);
    }
    return {
      name: 'ALT (patient database)',
      unit: 'U/L',
      headers: ['Value'],
      rows
    };
  }

  // TSH verification scenario (n=20)
  function tshVerify() {
    const r = mulberry32(3);
    const n = 20;
    const rows = [];
    for (let i = 0; i < n; i++) {
      // Most within 0.4–4.0, 1 outside
      let val = Math.exp(normal(r, Math.log(1.8), 0.40));
      if (i === 17) val = 5.2; // a single high outlier
      rows.push([Math.round(val * 100) / 100]);
    }
    return {
      name: 'TSH verification',
      unit: 'mU/L',
      headers: ['Value'],
      rows,
      priorLower: 0.4,
      priorUpper: 4.0
    };
  }

  return { glucose, creatinine, altMixed, tshVerify };
})();
