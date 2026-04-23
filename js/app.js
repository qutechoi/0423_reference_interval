/* ============================================================
   Reference Interval Studio — main app
   Wires UI, parsing, stats, and charts together.
   ============================================================ */

(() => {

  // ---------- State ----------
  const state = {
    method: 'direct',         // direct | indirect | verify
    inputMode: 'file',        // file | manual | sample
    file: null,
    parsed: null,             // { headers, rows }
    mapping: { value: '', sex: '', age: '' },
    priorRI: { lower: null, upper: null },
    analyteName: '',
    analyteUnit: '',
    partitionEnabled: false,
    distribution: 'auto',
    outlier: 'tukey',
    lastResult: null
  };

  // ---------- DOM ----------
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  function toast(msg, type = 'info', ms = 2600) {
    const el = $('#toast');
    el.textContent = msg;
    el.className = 'toast ' + (type !== 'info' ? type : '');
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add('show'));
    clearTimeout(toast._t);
    toast._t = setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => { el.hidden = true; }, 300);
    }, ms);
  }

  function fmt(n, digits) {
    if (!isFinite(n) || n === null || n === undefined) return '—';
    const abs = Math.abs(n);
    const d = digits ?? (abs >= 1000 ? 0 : abs >= 10 ? 1 : 3);
    return Number(n).toFixed(d);
  }

  // ---------- Method selection ----------
  $$('input[name="method"]').forEach(r => {
    r.addEventListener('change', () => {
      state.method = r.value;
      $('#verifyConfig').hidden = state.method !== 'verify';
    });
  });

  // ---------- Tabs ----------
  $$('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
      $$('.tab-panel').forEach(p => p.classList.toggle('active', p.dataset.panel === tab));
      state.inputMode = tab;
    });
  });

  // ---------- File upload ----------
  const uploadZone = $('#uploadZone');
  const fileInput = $('#fileInput');
  const fileInfo = $('#fileInfo');
  const fileNameEl = $('#fileName');
  const fileRemove = $('#fileRemove');
  const columnMapper = $('#columnMapper');

  uploadZone.addEventListener('click', () => fileInput.click());
  uploadZone.addEventListener('dragover', (e) => { e.preventDefault(); uploadZone.classList.add('drag'); });
  uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('drag'));
  uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadZone.classList.remove('drag');
    if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
  });
  fileInput.addEventListener('change', (e) => {
    if (e.target.files.length) handleFile(e.target.files[0]);
  });
  fileRemove.addEventListener('click', (e) => {
    e.stopPropagation();
    state.file = null;
    state.parsed = null;
    fileInput.value = '';
    fileInfo.hidden = true;
    columnMapper.hidden = true;
  });

  async function handleFile(file) {
    state.file = file;
    fileNameEl.textContent = file.name;
    fileInfo.hidden = false;

    try {
      const ext = file.name.split('.').pop().toLowerCase();
      let parsed;
      if (['xlsx', 'xls', 'csv', 'txt'].includes(ext)) {
        parsed = await Parser.parseSpreadsheet(file);
      } else if (ext === 'pdf') {
        toast('PDF 텍스트 추출 중...');
        parsed = await Parser.parsePDF(file);
      } else {
        throw new Error('지원하지 않는 형식입니다.');
      }
      if (!parsed.rows.length) {
        throw new Error('파일에서 데이터를 찾지 못했습니다.');
      }
      state.parsed = parsed;
      renderColumnMapper(parsed.headers);
      toast(`${parsed.rows.length}행을 불러왔습니다.`);
    } catch (err) {
      console.error(err);
      toast('파일을 읽는 중 오류: ' + err.message, 'error');
      state.file = null;
      fileInfo.hidden = true;
    }
  }

  function renderColumnMapper(headers) {
    columnMapper.hidden = false;
    const selVal = $('#colValue');
    const selSex = $('#colSex');
    const selAge = $('#colAge');
    selVal.innerHTML = '';
    selSex.innerHTML = '<option value="">(없음)</option>';
    selAge.innerHTML = '<option value="">(없음)</option>';
    headers.forEach(h => {
      selVal.innerHTML += `<option value="${h}">${h}</option>`;
      selSex.innerHTML += `<option value="${h}">${h}</option>`;
      selAge.innerHTML += `<option value="${h}">${h}</option>`;
    });
    const guessed = Parser.guessMapping(headers);
    selVal.value = guessed.value || headers[0];
    selSex.value = guessed.sex || '';
    selAge.value = guessed.age || '';
    state.mapping.value = selVal.value;
    state.mapping.sex = selSex.value;
    state.mapping.age = selAge.value;
    [selVal, selSex, selAge].forEach(sel => {
      sel.addEventListener('change', () => {
        state.mapping.value = selVal.value;
        state.mapping.sex = selSex.value;
        state.mapping.age = selAge.value;
      });
    });
  }

  // ---------- Manual input ----------
  const manualInput = $('#manualInput');
  manualInput.addEventListener('input', () => {
    const parsed = Parser.parseManual(manualInput.value);
    state.parsed = parsed;
    $('#manualCount').textContent = `${parsed.rows.length}개 값`;
  });

  // ---------- Sample data ----------
  $$('.sample-card').forEach(card => {
    card.addEventListener('click', () => {
      const kind = card.dataset.sample;
      let data;
      if (kind === 'glucose') data = Samples.glucose();
      else if (kind === 'creatinine') data = Samples.creatinine();
      else if (kind === 'alt-mixed') data = Samples.altMixed();
      else if (kind === 'verify-20') data = Samples.tshVerify();

      state.parsed = { headers: data.headers, rows: data.rows };
      $('#analyteName').value = data.name;
      $('#analyteUnit').value = data.unit;
      state.analyteName = data.name;
      state.analyteUnit = data.unit;

      // Auto switch method for verify sample
      if (kind === 'verify-20') {
        $('input[name="method"][value="verify"]').checked = true;
        state.method = 'verify';
        $('#verifyConfig').hidden = false;
        $('#priorLower').value = data.priorLower;
        $('#priorUpper').value = data.priorUpper;
        state.priorRI = { lower: data.priorLower, upper: data.priorUpper };
      } else if (kind === 'alt-mixed') {
        $('input[name="method"][value="indirect"]').checked = true;
        state.method = 'indirect';
        $('#verifyConfig').hidden = true;
      }

      state.mapping = { value: data.headers[0], sex: data.headers[1] || '', age: data.headers[2] || '' };
      if (data.headers.length > 1) state.partitionEnabled = true, $('#partitionEnable').checked = true;

      // Switch to manual panel and show values
      $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === 'manual'));
      $$('.tab-panel').forEach(p => p.classList.toggle('active', p.dataset.panel === 'manual'));
      state.inputMode = 'manual';
      manualInput.value = data.rows.map(r => r.join(', ')).join('\n');
      $('#manualCount').textContent = `${data.rows.length}개 값`;

      toast(`"${data.name}" 예시 로드됨 (n=${data.rows.length})`);
    });
  });

  // ---------- Config inputs ----------
  $('#analyteName').addEventListener('input', e => state.analyteName = e.target.value);
  $('#analyteUnit').addEventListener('input', e => state.analyteUnit = e.target.value);
  $('#partitionEnable').addEventListener('change', e => state.partitionEnabled = e.target.checked);
  $$('input[name="distribution"]').forEach(r => r.addEventListener('change', () => state.distribution = r.value));
  $$('input[name="outlier"]').forEach(r => r.addEventListener('change', () => state.outlier = r.value));
  $('#priorLower').addEventListener('input', e => state.priorRI.lower = parseFloat(e.target.value));
  $('#priorUpper').addEventListener('input', e => state.priorRI.upper = parseFloat(e.target.value));

  // ---------- Reset ----------
  $('#btnReset').addEventListener('click', () => {
    manualInput.value = '';
    $('#manualCount').textContent = '0개 값';
    fileRemove.click();
    $('#step-results').hidden = true;
    Charts.destroy();
    state.parsed = null;
    state.lastResult = null;
    toast('초기화 완료');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // ---------- Analyze ----------
  $('#btnAnalyze').addEventListener('click', () => {
    try {
      runAnalysis();
    } catch (err) {
      console.error(err);
      toast('분석 오류: ' + err.message, 'error', 4000);
    }
  });

  function currentData() {
    if (!state.parsed || !state.parsed.rows.length) {
      throw new Error('먼저 데이터를 입력하세요.');
    }
    const { headers, rows } = state.parsed;
    const mapping = state.mapping.value ? state.mapping : { value: headers[0] };
    return Parser.toRecords(headers, rows, mapping);
  }

  function runAnalysis() {
    const { values, records } = currentData();
    if (values.length < 3) throw new Error(`값이 너무 적습니다 (n=${values.length}).`);

    // Reset result
    $('#step-results').hidden = false;
    $('#partitionBlock').hidden = true;
    $('#verifyBlock').hidden = true;

    let result;
    if (state.method === 'verify') {
      result = runVerification(values, records);
    } else if (state.method === 'indirect') {
      result = runIndirect(values, records);
    } else {
      result = runDirect(values, records);
    }
    state.lastResult = result;
    renderResult(result);

    document.getElementById('step-results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- Direct method ----------
  function runDirect(values, records) {
    // Outlier removal
    const outlier = Stats.applyOutlierMethod(values, state.outlier);
    const cleanValues = outlier.kept;
    const cleanRecords = records.filter(r => !outlier.removed.includes(r.value));

    // Distribution choice
    const ri = Stats.computeRI(cleanValues, state.distribution);

    // Partitioning
    let partition = null;
    if (state.partitionEnabled) {
      partition = Stats.partitionAnalysis(cleanRecords, cleanValues.length);
    }

    return {
      kind: 'direct',
      originalN: values.length,
      cleanN: cleanValues.length,
      values: cleanValues,
      records: cleanRecords,
      outlier,
      ri,
      partition
    };
  }

  // ---------- Indirect method ----------
  function runIndirect(values, records) {
    // For indirect, we don't pre-remove outliers (they are part of the population)
    const ri = Stats.indirectRI(values);

    return {
      kind: 'indirect',
      originalN: values.length,
      cleanN: ri.n,
      values,
      records,
      outlier: { method: '간접법: 반복적 Tukey 절단 내부 사용', flags: [], removed: values.slice().sort((a,b)=>a-b).filter(v => v < ri.lower || v > ri.upper), kept: values },
      ri
    };
  }

  // ---------- Verification ----------
  function runVerification(values, records) {
    const { lower, upper } = state.priorRI;
    if (!isFinite(lower) || !isFinite(upper) || lower >= upper) {
      throw new Error('검증용 기존 RI (하한, 상한)를 올바르게 입력하세요.');
    }
    const verify = Stats.binomialVerify(values, lower, upper);
    // For visualization, treat prior RI as the RI
    const ri = { method: 'Prior RI (for verification)', n: values.length, lower, upper, lowerCI: null, upperCI: null };

    // Build a pseudo-outlier struct: values outside the prior RI
    const outside = values.filter(v => v < lower || v > upper);
    return {
      kind: 'verify',
      originalN: values.length,
      cleanN: values.length,
      values,
      records,
      verify,
      ri,
      outlier: {
        method: '기존 RI 밖 개체 (이상치 아님, 참고 목적)',
        flags: values.map(v => v < lower || v > upper),
        removed: outside,
        kept: values.filter(v => v >= lower && v <= upper),
        bounds: { lo: lower, hi: upper }
      }
    };
  }

  // ---------- Render result ----------
  function renderResult(r) {
    const unit = state.analyteUnit || '';
    const name = state.analyteName || (r.kind === 'verify' ? '검증 데이터' : '측정값');

    // Subtitle
    const subtitleMap = {
      direct: '직접법 · 건강한 참고개체 기반 수립',
      indirect: '간접법 · 환자 결과 반복 필터링',
      verify: '검증 · 이항검정'
    };
    $('#resultSubtitle').textContent = subtitleMap[r.kind];

    // Headline
    const h = $('#resultHeadline');
    const methodTag = r.kind === 'verify' ? 'Verification · 검증' :
                      r.kind === 'indirect' ? 'Indirect · 수립' : 'Direct · 수립';
    const verdictBadge = r.verify ? verdictBadgeHtml(r.verify.verdict) : '';
    h.innerHTML = `
      <div class="headline-analyte">${methodTag}${verdictBadge}</div>
      <div class="headline-title">${name} ${unit ? `· ${unit}` : ''}</div>
      <div class="headline-range">
        <div class="headline-lower">${fmt(r.ri.lower)}</div>
        <div class="headline-dash">–</div>
        <div class="headline-upper">${fmt(r.ri.upper)}<span class="headline-unit">${unit}</span></div>
      </div>
      <div class="headline-meta">
        <div class="headline-meta-item">
          <div class="headline-meta-label">표본</div>
          <div class="headline-meta-val">n = ${r.cleanN}${r.originalN !== r.cleanN ? ` (원본 ${r.originalN})` : ''}</div>
        </div>
        ${r.ri.lowerCI ? `<div class="headline-meta-item">
          <div class="headline-meta-label">하한 90% CI</div>
          <div class="headline-meta-val">${fmt(r.ri.lowerCI[0])} – ${fmt(r.ri.lowerCI[1])}</div>
        </div>` : ''}
        ${r.ri.upperCI ? `<div class="headline-meta-item">
          <div class="headline-meta-label">상한 90% CI</div>
          <div class="headline-meta-val">${fmt(r.ri.upperCI[0])} – ${fmt(r.ri.upperCI[1])}</div>
        </div>` : ''}
        <div class="headline-meta-item">
          <div class="headline-meta-label">방법</div>
          <div class="headline-meta-val">${r.ri.method}</div>
        </div>
      </div>
    `;

    // Histogram
    Charts.drawHistogram('histChart', r.values, { lower: r.ri.lower, upper: r.ri.upper }, unit);
    $('#chartNote').textContent = `히스토그램 · 참고한계 표시 · n=${r.values.length}`;

    // Summary
    const q = Stats.quantiles(r.values);
    const sk = Stats.skewness(r.values);
    const summaryHtml = [
      ['N (분석)', r.cleanN],
      ['평균', fmt(q.mean) + (unit ? ` ${unit}` : '')],
      ['표준편차', fmt(q.sd)],
      ['중앙값', fmt(q.median) + (unit ? ` ${unit}` : '')],
      ['Q1 – Q3', `${fmt(q.q1)} – ${fmt(q.q3)}`],
      ['최소 / 최대', `${fmt(q.min)} / ${fmt(q.max)}`],
      ['왜도', fmt(sk, 2)],
      ['2.5 백분위수', fmt(Stats.percentile(r.values, 0.025))],
      ['97.5 백분위수', fmt(Stats.percentile(r.values, 0.975))]
    ].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
    $('#summaryList').innerHTML = summaryHtml;

    // Outliers
    renderOutliers(r.outlier);

    // Partition
    if (r.partition && (r.partition.bySex || r.partition.byAgeDecade)) {
      $('#partitionBlock').hidden = false;
      renderPartition(r.partition);
    }

    // Verify
    if (r.verify) {
      $('#verifyBlock').hidden = false;
      renderVerify(r.verify, unit);
    }

    // Method notes
    renderMethodNotes(r);
  }

  function verdictBadgeHtml(v) {
    const map = {
      pass: { text: 'PASS', bg: '#D6EBDA', fg: '#166534' },
      caution: { text: 'CAUTION', bg: '#FBE8D1', fg: '#B45309' },
      fail: { text: 'FAIL', bg: '#FADDE2', fg: '#9F1239' }
    };
    const m = map[v];
    return ` · <span style="background:${m.bg};color:${m.fg};padding:2px 8px;border-radius:4px;font-size:0.7rem;font-weight:600;letter-spacing:0.08em;">${m.text}</span>`;
  }

  function renderOutliers(o) {
    const el = $('#outlierBlock');
    const header = `<div style="font-size:0.82rem;color:var(--ink-mute);margin-bottom:10px;">방법: <strong style="color:var(--ink)">${o.method}</strong></div>`;
    if (!o.removed.length) {
      el.innerHTML = header + '<div class="outlier-empty">식별된 이상치 없음 ✓</div>';
      return;
    }
    const sorted = [...o.removed].sort((a, b) => a - b);
    const rows = sorted.map(v => {
      const side = v > (o.bounds?.hi ?? Infinity) ? 'hi' : 'lo';
      const tag = side === 'hi' ? 'HIGH' : 'LOW';
      const cls = side === 'hi' ? 'outlier-tag-hi' : 'outlier-tag-lo';
      return `<div class="outlier-row"><span class="outlier-val">${fmt(v)}</span><span class="outlier-tag ${cls}">${tag}</span></div>`;
    }).join('');
    el.innerHTML = header +
      `<div style="font-size:0.82rem;color:var(--ink-mute);margin-bottom:4px;">제거됨: ${o.removed.length}개</div>` +
      rows;
  }

  function renderPartition(p) {
    const rows = [];
    if (p.bySex) {
      const t = p.bySex.test;
      rows.push({
        label: '성별 (M vs F)',
        n1: t.ns[0], m1: t.means[0], s1: t.sds[0],
        n2: t.ns[1], m2: t.means[1], s2: t.sds[1],
        z: t.z, zCrit: t.zCrit, split: t.split
      });
    }
    if (p.byAgeDecade) {
      const t = p.byAgeDecade.test;
      rows.push({
        label: '연령 (<40 vs ≥40)',
        n1: t.ns[0], m1: t.means[0], s1: t.sds[0],
        n2: t.ns[1], m2: t.means[1], s2: t.sds[1],
        z: t.z, zCrit: t.zCrit, split: t.split
      });
    }
    if (!rows.length) {
      $('#partitionContent').innerHTML = '<div class="outlier-empty">분할에 필요한 데이터(성별/연령)가 부족합니다.</div>';
      return;
    }
    const tbl = `
      <table class="partition-table">
        <thead>
          <tr><th>분할 기준</th><th>그룹 1 (n, 평균±SD)</th><th>그룹 2 (n, 평균±SD)</th><th>z*</th><th>임계</th><th>판정</th></tr>
        </thead>
        <tbody>
          ${rows.map(r => `
            <tr>
              <td>${r.label}</td>
              <td class="mono">${r.n1}, ${fmt(r.m1)}±${fmt(r.s1)}</td>
              <td class="mono">${r.n2}, ${fmt(r.m2)}±${fmt(r.s2)}</td>
              <td class="mono">${fmt(r.z, 2)}</td>
              <td class="mono">${fmt(r.zCrit, 2)}</td>
              <td class="mono">${r.split ? '🟠 분할 권장' : '✓ 단일 RI'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>`;
    const anySplit = rows.some(r => r.split);
    const verdict = anySplit
      ? `<div class="partition-verdict split">하나 이상의 소집단에서 통계적 차이가 큽니다. 별도의 참고구간을 고려하세요.</div>`
      : `<div class="partition-verdict keep">소집단 간 차이가 Harris-Boyd 기준 이하. 단일 RI로 충분합니다.</div>`;
    $('#partitionContent').innerHTML = tbl + verdict;
  }

  function renderVerify(v, unit) {
    const verdictMap = {
      pass: { cls: 'pass', badge: '✓', title: '참고구간 검증 통과', desc: v.guidance },
      caution: { cls: 'caution', badge: '!', title: '경계 — 추가 검증 필요', desc: v.guidance },
      fail: { cls: 'fail', badge: '✕', title: '참고구간 검증 실패', desc: v.guidance }
    };
    const m = verdictMap[v.verdict];
    const html = `
      <div class="verify-judgment ${m.cls}">
        <div class="verify-badge">${m.badge}</div>
        <div>
          <div class="verify-text-title">${m.title}</div>
          <div class="verify-text-body">${m.desc}</div>
        </div>
      </div>
      <div class="verify-detail">
        <div class="verify-detail-item">
          <div class="verify-detail-label">표본 수</div>
          <div class="verify-detail-val">n = ${v.n}</div>
        </div>
        <div class="verify-detail-item">
          <div class="verify-detail-label">RI 밖 개체</div>
          <div class="verify-detail-val">${v.outsideCount} / ${v.n} (↓${v.below} / ↑${v.above})</div>
        </div>
        <div class="verify-detail-item">
          <div class="verify-detail-label">기존 RI</div>
          <div class="verify-detail-val">${fmt(v.priorLower)} – ${fmt(v.priorUpper)} ${unit}</div>
        </div>
      </div>
    `;
    $('#verifyContent').innerHTML = html;
  }

  function renderMethodNotes(r) {
    const notes = [];
    notes.push({
      title: '분석 방법',
      body: `${methodName(r.kind)}. 참고한계는 ${r.ri.method}로 계산되었으며, 중심 95% 구간(2.5%–97.5%)을 따릅니다.`
    });
    if (r.kind === 'direct') {
      notes.push({
        title: 'CLSI EP28-A3c 권고',
        body: r.cleanN >= 120
          ? '표본 수가 120 이상이므로 비모수 백분위수 방법이 권고됩니다. Reed-Wu 이항 근사로 각 한계에 90% 신뢰구간이 제공됩니다.'
          : `표본 수 ${r.cleanN}은 120 미만입니다. 로버스트 방법(Horn biweight, 부록 B)으로 추정되며, 가능하면 추가 표본을 수집하여 120 이상을 확보하세요.`
      });
    }
    if (r.kind === 'indirect') {
      notes.push({
        title: '간접법 주의',
        body: '환자 결과에서 건강한 분포를 추정하는 방식은 분석전 편향(질환 prevalence, 검사 패턴)에 민감합니다. 건강 참고개체에서 얻은 직접법 RI로 검증하는 것이 바람직합니다.'
      });
    }
    if (r.outlier && r.outlier.removed && r.outlier.removed.length) {
      notes.push({
        title: '이상치',
        body: `${r.outlier.method}로 ${r.outlier.removed.length}개를 제거했습니다. 제거 후 분석하였으며, 원값은 "이상치 & 필터" 블록에서 확인할 수 있습니다.`
      });
    }
    if (r.partition) {
      const anySplit = (r.partition.bySex?.test?.split) || (r.partition.byAgeDecade?.test?.split);
      notes.push({
        title: '소집단 분할',
        body: anySplit
          ? 'Harris-Boyd 기준으로 의미 있는 차이가 관찰되었습니다. 임상적 맥락을 고려해 별도의 참고구간 수립을 검토하세요.'
          : 'Harris-Boyd 기준에서 소집단 간 차이가 중요치 않았습니다. 단일 참고구간으로 운영할 수 있습니다.'
      });
    }
    if (r.kind === 'verify') {
      notes.push({
        title: '검증 기준',
        body: 'CLSI EP28-A3c §11.2 — n=20 중 RI 밖 개체가 2명 이하이면 검증 통과, 3–4명은 경계(추가 20명 후 재평가), 5명 이상은 재수립 권고.'
      });
    }
    notes.push({
      title: '한계와 책임',
      body: '이 도구는 통계적 참고구간을 제시합니다. 임상 사용 전 기관 내 정책, 질병 유병률, 분석전 변이를 고려한 전문가 검토가 필요합니다.'
    });
    $('#methodNotes').innerHTML = notes.map(n => `
      <div class="note-item">
        <strong>${n.title}</strong>
        ${n.body}
      </div>
    `).join('');
  }

  function methodName(kind) {
    return { direct: '직접법', indirect: '간접법', verify: '검증(이항검정)' }[kind] || kind;
  }

  // ---------- Download report ----------
  $('#btnDownload').addEventListener('click', () => {
    if (!state.lastResult) return;
    const r = state.lastResult;
    const name = state.analyteName || 'analyte';
    const unit = state.analyteUnit || '';
    const lines = [];
    lines.push(`Reference Interval Studio — CLSI EP28-A3c Report`);
    lines.push(`Generated: ${new Date().toISOString()}`);
    lines.push(`Analyte: ${name}${unit ? ' (' + unit + ')' : ''}`);
    lines.push(`Method: ${methodName(r.kind)}`);
    lines.push('');
    lines.push(`--- Summary ---`);
    lines.push(`N (original): ${r.originalN}`);
    lines.push(`N (analyzed): ${r.cleanN}`);
    lines.push(`Statistical method: ${r.ri.method}`);
    if (r.ri.lower != null) lines.push(`Lower limit: ${fmt(r.ri.lower)} ${unit}`);
    if (r.ri.upper != null) lines.push(`Upper limit: ${fmt(r.ri.upper)} ${unit}`);
    if (r.ri.lowerCI) lines.push(`Lower 90% CI: ${fmt(r.ri.lowerCI[0])} – ${fmt(r.ri.lowerCI[1])}`);
    if (r.ri.upperCI) lines.push(`Upper 90% CI: ${fmt(r.ri.upperCI[0])} – ${fmt(r.ri.upperCI[1])}`);
    lines.push('');
    const q = Stats.quantiles(r.values);
    lines.push(`--- Descriptive ---`);
    lines.push(`Mean ± SD: ${fmt(q.mean)} ± ${fmt(q.sd)}`);
    lines.push(`Median (Q1–Q3): ${fmt(q.median)} (${fmt(q.q1)}–${fmt(q.q3)})`);
    lines.push(`Range: ${fmt(q.min)} – ${fmt(q.max)}`);
    lines.push(`Skewness: ${fmt(Stats.skewness(r.values), 2)}`);
    lines.push('');
    lines.push(`--- Outliers ---`);
    lines.push(`Method: ${r.outlier.method}`);
    lines.push(`Removed (${r.outlier.removed.length}): ${r.outlier.removed.map(v => fmt(v)).join(', ') || '(none)'}`);
    if (r.verify) {
      lines.push('');
      lines.push(`--- Verification ---`);
      lines.push(`Prior RI: ${fmt(r.verify.priorLower)} – ${fmt(r.verify.priorUpper)}`);
      lines.push(`Outside count: ${r.verify.outsideCount} of ${r.verify.n} (below ${r.verify.below}, above ${r.verify.above})`);
      lines.push(`Verdict: ${r.verify.verdict.toUpperCase()}`);
      lines.push(`Guidance: ${r.verify.guidance}`);
    }
    if (r.partition) {
      lines.push('');
      lines.push(`--- Partitioning (Harris-Boyd) ---`);
      if (r.partition.bySex) {
        const t = r.partition.bySex.test;
        lines.push(`Sex — M: n=${t.ns[0]}, mean=${fmt(t.means[0])}; F: n=${t.ns[1]}, mean=${fmt(t.means[1])}`);
        lines.push(`  z*=${fmt(t.z,2)} vs z_crit=${fmt(t.zCrit,2)} → ${t.split ? 'split suggested' : 'single RI ok'}`);
      }
      if (r.partition.byAgeDecade) {
        const t = r.partition.byAgeDecade.test;
        lines.push(`Age — <40: n=${t.ns[0]}, mean=${fmt(t.means[0])}; ≥40: n=${t.ns[1]}, mean=${fmt(t.means[1])}`);
        lines.push(`  z*=${fmt(t.z,2)} vs z_crit=${fmt(t.zCrit,2)} → ${t.split ? 'split suggested' : 'single RI ok'}`);
      }
    }
    lines.push('');
    lines.push(`--- Values (analyzed) ---`);
    lines.push(r.values.map(v => fmt(v)).join(','));

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `RI_report_${name.replace(/\s+/g,'_')}_${new Date().toISOString().slice(0,10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast('리포트 다운로드 완료');
  });

})();
