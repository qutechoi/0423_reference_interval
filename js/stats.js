/* ============================================================
   Reference Interval Studio — Statistics Engine
   Implements CLSI EP28-A3c recommended methods.
   ============================================================ */

const Stats = (() => {

  // ---------- Basic utilities ----------
  const sum = (arr) => arr.reduce((a, b) => a + b, 0);
  const mean = (arr) => arr.length ? sum(arr) / arr.length : NaN;
  const stdev = (arr) => {
    if (arr.length < 2) return NaN;
    const m = mean(arr);
    return Math.sqrt(arr.reduce((a, b) => a + (b - m) ** 2, 0) / (arr.length - 1));
  };
  const median = (arr) => percentile(arr, 0.5);
  const sortedCopy = (arr) => [...arr].sort((a, b) => a - b);

  // Linear-interpolation percentile on a sorted array (EP28: rank position p*(n+1))
  function percentile(values, p) {
    if (!values.length) return NaN;
    const sorted = sortedCopy(values);
    const rank = p * (sorted.length + 1);
    if (rank <= 1) return sorted[0];
    if (rank >= sorted.length) return sorted[sorted.length - 1];
    const lo = Math.floor(rank) - 1;
    const hi = lo + 1;
    const frac = rank - Math.floor(rank);
    return sorted[lo] + frac * (sorted[hi] - sorted[lo]);
  }

  function quantiles(values) {
    const s = sortedCopy(values);
    return {
      min: s[0],
      q1: percentile(s, 0.25),
      median: percentile(s, 0.5),
      q3: percentile(s, 0.75),
      max: s[s.length - 1],
      mean: mean(s),
      sd: stdev(s),
      n: s.length
    };
  }

  function skewness(arr) {
    const n = arr.length;
    if (n < 3) return NaN;
    const m = mean(arr);
    const sd = stdev(arr);
    if (sd === 0) return 0;
    const s = arr.reduce((a, b) => a + ((b - m) / sd) ** 3, 0);
    return (n / ((n - 1) * (n - 2))) * s;
  }

  // Normal inverse CDF via Beasley-Springer-Moro
  function qnorm(p) {
    if (p <= 0 || p >= 1) return NaN;
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687,
               138.3577518672690, -30.66479806614716, 2.506628277459239];
    const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866,
               66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838,
               -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996,
               3.754408661907416];
    const plow = 0.02425, phigh = 1 - plow;
    let q, r;
    if (p < plow) {
      q = Math.sqrt(-2 * Math.log(p));
      return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
             ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    if (p <= phigh) {
      q = p - 0.5;
      r = q * q;
      return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
             (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
    }
    q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
           ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }

  // Normal CDF
  function pnorm(z) {
    // Abramowitz & Stegun 7.1.26
    const sign = z < 0 ? -1 : 1;
    const x = Math.abs(z) / Math.SQRT2;
    const t = 1.0 / (1.0 + 0.3275911 * x);
    const y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return 0.5 * (1 + sign * y);
  }

  // ---------- Outlier detection ----------

  // Tukey's method (1.5 * IQR)
  function outliersTukey(values, k = 1.5) {
    const q = quantiles(values);
    const iqr = q.q3 - q.q1;
    const lo = q.q1 - k * iqr;
    const hi = q.q3 + k * iqr;
    const flags = values.map(v => v < lo || v > hi);
    return {
      method: 'Tukey 1.5·IQR',
      bounds: { lo, hi },
      flags,
      removed: values.filter((_, i) => flags[i]),
      kept: values.filter((_, i) => !flags[i])
    };
  }

  // Dixon's Q test — for small n (≤ 30). Iteratively removes extremes.
  // Simplified: use 2/3 rule from Horn (i.e., remove only if > 1/3 of span from nearest neighbor).
  function outliersDixon(values) {
    let kept = sortedCopy(values);
    const removed = [];
    let iter = 0;
    while (iter < 20 && kept.length >= 4) {
      const n = kept.length;
      const range = kept[n - 1] - kept[0];
      if (range === 0) break;
      // Check both ends
      const dLow = (kept[1] - kept[0]) / range;
      const dHigh = (kept[n - 1] - kept[n - 2]) / range;
      // Dixon "2/3 rule" from CLSI EP28: extreme if gap is > 1/3 of total span
      if (dLow > 1/3 && dLow >= dHigh) {
        removed.push({ value: kept[0], side: 'low' });
        kept = kept.slice(1);
      } else if (dHigh > 1/3) {
        removed.push({ value: kept[n - 1], side: 'high' });
        kept = kept.slice(0, -1);
      } else {
        break;
      }
      iter++;
    }
    const removedVals = removed.map(r => r.value);
    const flags = values.map(v => removedVals.includes(v));
    return {
      method: "Dixon (CLSI 1/3 rule)",
      flags,
      removed: removedVals,
      kept
    };
  }

  // Horn's method: Box-Cox, then Tukey 1.5*IQR on transformed scale
  function outliersHorn(values) {
    const positive = values.every(v => v > 0);
    // Try a small lambda grid for Box-Cox; pick the one maximizing log-likelihood.
    const lambdas = positive ? [-1, -0.5, 0, 0.5, 1] : [1];
    let best = { lambda: 1, ll: -Infinity, transformed: values };
    for (const lam of lambdas) {
      const trans = positive ? values.map(v => lam === 0 ? Math.log(v) : (Math.pow(v, lam) - 1) / lam) : values;
      const m = mean(trans);
      const sd = stdev(trans);
      if (sd === 0 || !isFinite(sd)) continue;
      const n = trans.length;
      let ll = -0.5 * n * Math.log(2 * Math.PI * sd * sd) - n / 2;
      if (positive) ll += (lam - 1) * sum(values.map(v => Math.log(v)));
      if (ll > best.ll) best = { lambda: lam, ll, transformed: trans };
    }
    const q = quantiles(best.transformed);
    const iqr = q.q3 - q.q1;
    const loT = q.q1 - 1.5 * iqr;
    const hiT = q.q3 + 1.5 * iqr;
    const flags = best.transformed.map(v => v < loT || v > hiT);
    return {
      method: `Horn (Box-Cox λ=${best.lambda})`,
      flags,
      removed: values.filter((_, i) => flags[i]),
      kept: values.filter((_, i) => !flags[i])
    };
  }

  function outliersNone(values) {
    return { method: 'None', flags: values.map(() => false), removed: [], kept: [...values] };
  }

  function applyOutlierMethod(values, method) {
    switch (method) {
      case 'tukey': return outliersTukey(values);
      case 'dixon': return outliersDixon(values);
      case 'horn':  return outliersHorn(values);
      default:      return outliersNone(values);
    }
  }

  // ---------- Reference limits ----------

  // Non-parametric 2.5 / 97.5 percentile with binomial-rank 90% CI (Reed-Wu style).
  function nonparametricRI(values, pLow = 0.025, pHigh = 0.975, alpha = 0.10) {
    const s = sortedCopy(values);
    const n = s.length;
    const lower = percentile(s, pLow);
    const upper = percentile(s, pHigh);
    const z = qnorm(1 - alpha / 2);  // 90% CI: z≈1.645

    const ciRank = (p) => {
      const mu = n * p;
      const sd = Math.sqrt(n * p * (1 - p));
      const rLo = Math.max(1, Math.floor(mu - z * sd));
      const rHi = Math.min(n, Math.ceil(mu + z * sd));
      return { rLo, rHi, lo: s[rLo - 1], hi: s[rHi - 1] };
    };
    const loCI = ciRank(pLow);
    const hiCI = ciRank(pHigh);
    return {
      method: 'Nonparametric (percentile)',
      n,
      lower, upper,
      lowerCI: [loCI.lo, loCI.hi],
      upperCI: [hiCI.lo, hiCI.hi],
      lowerRanks: [loCI.rLo, loCI.rHi],
      upperRanks: [hiCI.rLo, hiCI.rHi]
    };
  }

  // Parametric: assume normal (optionally log-normal). Uses mean ± z_{α/2} * s.
  function parametricRI(values, { logTransform = false } = {}) {
    const v = logTransform ? values.map(Math.log) : values;
    const m = mean(v), s = stdev(v), n = v.length;
    const z = qnorm(0.975);
    const loT = m - z * s, hiT = m + z * s;
    const back = (x) => logTransform ? Math.exp(x) : x;

    // 90% CI on each limit: SE(limit) ≈ s * sqrt(1/n + z²/(2n))
    const se = s * Math.sqrt(1 / n + (z * z) / (2 * n));
    const zCI = qnorm(0.95);
    return {
      method: logTransform ? 'Parametric (log-normal)' : 'Parametric (normal)',
      n,
      lower: back(loT),
      upper: back(hiT),
      lowerCI: [back(loT - zCI * se), back(loT + zCI * se)],
      upperCI: [back(hiT - zCI * se), back(hiT + zCI * se)],
      mean: logTransform ? Math.exp(m) : m,
      sd: s
    };
  }

  // Robust method (CLSI EP28-A3c Appendix B): biweight-based Tukey's method.
  // Iteratively computes Tbi (center) and Sbi (scale) using biweight weights (c=7.5).
  function robustRI(values) {
    let T = median(values);
    const MAD = median(values.map(v => Math.abs(v - T))) || 1e-9;
    let S = 1.4826 * MAD;
    const c = 7.5;

    for (let iter = 0; iter < 50; iter++) {
      const u = values.map(v => (v - T) / (c * S || 1e-9));
      let num = 0, denA = 0, denB = 0;
      for (let i = 0; i < values.length; i++) {
        const ui = u[i];
        if (Math.abs(ui) >= 1) continue;
        const w = (1 - ui * ui) ** 2;
        num += w * values[i];
        denA += w;
      }
      const Tnew = denA > 0 ? num / denA : T;

      // Sbi from Lax (1985) biweight scale
      let nsum = 0, dsum = 0, n = 0;
      for (let i = 0; i < values.length; i++) {
        const ui = (values[i] - Tnew) / (c * S || 1e-9);
        if (Math.abs(ui) >= 1) continue;
        const ui2 = ui * ui;
        nsum += (values[i] - Tnew) ** 2 * (1 - ui2) ** 4;
        dsum += (1 - ui2) * (1 - 5 * ui2);
        n++;
      }
      const Snew = Math.sqrt(values.length * nsum) / Math.abs(dsum || 1);

      if (Math.abs(Tnew - T) < 1e-6 * (Math.abs(T) + 1e-9) && Math.abs(Snew - S) < 1e-6 * (Math.abs(S) + 1e-9)) {
        T = Tnew; S = Snew; break;
      }
      T = Tnew; S = Snew;
    }

    const z = qnorm(0.975);
    const n = values.length;
    const se = S * Math.sqrt(1 / n + (z * z) / (2 * n));
    const zCI = qnorm(0.95);
    const lower = T - z * S;
    const upper = T + z * S;
    return {
      method: 'Robust (biweight, EP28 App.B)',
      n,
      lower,
      upper,
      lowerCI: [lower - zCI * se, lower + zCI * se],
      upperCI: [upper - zCI * se, upper + zCI * se],
      center: T,
      scale: S
    };
  }

  // Auto method selection based on n and skewness
  function autoRI(values) {
    const n = values.length;
    if (n >= 120) {
      return nonparametricRI(values);
    }
    // Smaller n: robust; note skew for log-transform suggestion
    const sk = skewness(values);
    return { ...robustRI(values), _note: `Auto → robust (n=${n} < 120); skewness=${sk.toFixed(2)}` };
  }

  function computeRI(values, distribution = 'auto') {
    const sk = skewness(values);
    switch (distribution) {
      case 'nonparametric': return nonparametricRI(values);
      case 'robust': return robustRI(values);
      case 'parametric':
        return parametricRI(values, { logTransform: values.every(v => v > 0) && Math.abs(sk) > 1 });
      case 'auto':
      default:
        return autoRI(values);
    }
  }

  // ---------- Verification (CLSI §11) ----------

  // Binomial test: given n samples and prior RI, count outside.
  // EP28: n=20, tolerate ≤2 outside (α ≈ 0.05 one-sided per limit).
  function binomialVerify(values, priorLower, priorUpper) {
    const outside = values.filter(v => v < priorLower || v > priorUpper);
    const below = values.filter(v => v < priorLower).length;
    const above = values.filter(v => v > priorUpper).length;
    const n = values.length;
    const p = 0.05; // expected proportion outside

    // P(X >= k | n, p)
    const binomTail = (k) => {
      let tail = 0;
      for (let i = k; i <= n; i++) {
        tail += binomPMF(n, i, p);
      }
      return tail;
    };
    const pValue = binomTail(outside.length);

    let verdict, guidance;
    if (n === 20) {
      if (outside.length <= 2) {
        verdict = 'pass';
        guidance = '20명 중 RI 밖 ≤2 → 기존 참고구간 사용 가능.';
      } else if (outside.length <= 4) {
        verdict = 'caution';
        guidance = '20명 중 RI 밖 3–4명. 추가 20명 수집 후 재평가 권장.';
      } else {
        verdict = 'fail';
        guidance = '20명 중 RI 밖 ≥5명. 자체 RI 재수립 필요.';
      }
    } else {
      // Larger sample: expected ~5%, use binomial p-value
      if (pValue > 0.05) verdict = 'pass';
      else if (pValue > 0.01) verdict = 'caution';
      else verdict = 'fail';
      guidance = `n=${n}. RI 밖 비율 = ${(outside.length / n * 100).toFixed(1)}% (기대 5%).`;
    }

    return {
      n, outsideCount: outside.length, below, above,
      priorLower, priorUpper,
      verdict, guidance, pValue,
      outsideValues: outside
    };
  }

  function binomPMF(n, k, p) {
    if (k < 0 || k > n) return 0;
    // log-space binomial
    let logC = 0;
    for (let i = 1; i <= k; i++) logC += Math.log(n - i + 1) - Math.log(i);
    const logP = k * Math.log(p) + (n - k) * Math.log(1 - p);
    return Math.exp(logC + logP);
  }

  // ---------- Partitioning (Harris-Boyd 1990) ----------
  // Returns whether to split groups. Criterion:
  //   z* = |mean_1 - mean_2| / sqrt(SD1²/n1 + SD2²/n2)
  //   threshold = z_crit * sqrt(n_total / 120) * 3   (Harris-Boyd)
  //   where z_crit ≈ 1.96 for α=0.05; the factor 3 scales to clinical significance.
  function harrisBoyd(g1, g2, nTotal) {
    const m1 = mean(g1), m2 = mean(g2);
    const s1 = stdev(g1), s2 = stdev(g2);
    const n1 = g1.length, n2 = g2.length;
    if (n1 < 10 || n2 < 10) return { split: false, reason: 'n<10 in subgroup', z: NaN, zCrit: NaN };
    const se = Math.sqrt((s1*s1)/n1 + (s2*s2)/n2);
    const z = Math.abs(m1 - m2) / se;
    const zCrit = 1.96 * Math.sqrt(nTotal / 120) * 3;
    return {
      split: z > zCrit,
      z, zCrit,
      means: [m1, m2],
      sds: [s1, s2],
      ns: [n1, n2]
    };
  }

  function partitionAnalysis(records, nTotal) {
    // records: [{value, sex, age}]
    const result = { bySex: null, byAgeDecade: null };

    // By sex (M/F)
    const bySex = { M: [], F: [] };
    for (const r of records) {
      if (r.sex === 'M' || r.sex === 'F') bySex[r.sex].push(r.value);
    }
    if (bySex.M.length >= 10 && bySex.F.length >= 10) {
      result.bySex = {
        groups: { M: bySex.M, F: bySex.F },
        test: harrisBoyd(bySex.M, bySex.F, nTotal)
      };
    }

    // By age decade (20s vs 50s+, coarse)
    const young = [], old = [];
    for (const r of records) {
      if (typeof r.age !== 'number' || isNaN(r.age)) continue;
      if (r.age < 40) young.push(r.value);
      else if (r.age >= 40) old.push(r.value);
    }
    if (young.length >= 10 && old.length >= 10) {
      result.byAgeDecade = {
        groups: { '<40': young, '≥40': old },
        test: harrisBoyd(young, old, nTotal)
      };
    }
    return result;
  }

  // ---------- Indirect method (EP28 §2, Hoffmann-style iterative truncation) ----------
  // Strategy: iteratively estimate a central distribution by trimming extremes,
  // then fit normal (with optional log-transform). The final RI is the central 95%.
  function indirectRI(values, { maxIter = 30, tolerance = 1e-4 } = {}) {
    const positive = values.every(v => v > 0);
    const sk = skewness(values);
    const useLog = positive && Math.abs(sk) > 0.5;
    const work = useLog ? values.map(Math.log) : [...values];

    // Start from middle 50% (IQR), iteratively expand by Tukey trimming.
    let current = sortedCopy(work);
    let lastLo = -Infinity, lastHi = Infinity;
    let iter = 0;
    for (; iter < maxIter; iter++) {
      const q = quantiles(current);
      const iqr = q.q3 - q.q1;
      const lo = q.q1 - 1.5 * iqr;
      const hi = q.q3 + 1.5 * iqr;
      const next = current.filter(v => v >= lo && v <= hi);
      if (next.length === current.length && Math.abs(lo - lastLo) < tolerance && Math.abs(hi - lastHi) < tolerance) {
        break;
      }
      current = next;
      lastLo = lo; lastHi = hi;
      if (current.length < 30) break;
    }

    const m = mean(current);
    const s = stdev(current);
    const z = qnorm(0.975);
    const loT = m - z * s;
    const hiT = m + z * s;
    const back = (x) => useLog ? Math.exp(x) : x;
    const n = current.length;
    const se = s * Math.sqrt(1 / n + (z * z) / (2 * n));
    const zCI = qnorm(0.95);

    return {
      method: `Indirect (iterative Tukey trim${useLog ? ' + log' : ''})`,
      originalN: values.length,
      n,
      iterations: iter,
      lower: back(loT),
      upper: back(hiT),
      lowerCI: [back(loT - zCI * se), back(loT + zCI * se)],
      upperCI: [back(hiT - zCI * se), back(hiT + zCI * se)],
      keptFraction: n / values.length
    };
  }

  // ---------- Public API ----------
  return {
    mean, stdev, median, percentile, quantiles, skewness,
    qnorm, pnorm,
    outliersTukey, outliersDixon, outliersHorn, outliersNone, applyOutlierMethod,
    nonparametricRI, parametricRI, robustRI, autoRI, computeRI,
    binomialVerify, binomPMF,
    harrisBoyd, partitionAnalysis,
    indirectRI
  };
})();
