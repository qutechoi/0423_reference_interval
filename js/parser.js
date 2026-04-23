/* ============================================================
   File parsers: Excel / CSV / PDF / manual text
   Each returns { headers: string[], rows: any[][] } or numeric[]
   ============================================================ */

const Parser = (() => {

  // ---------- Excel / CSV ----------
  async function parseSpreadsheet(file) {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const sheetName = wb.SheetNames[0];
    const ws = wb.Sheets[sheetName];
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, blankrows: false });
    if (!aoa.length) return { headers: [], rows: [] };

    // Detect header row
    const looksHeader = aoa[0].some(c => typeof c === 'string' && isNaN(parseFloat(c)));
    let headers, rows;
    if (looksHeader) {
      headers = aoa[0].map(h => h == null ? '' : String(h).trim());
      rows = aoa.slice(1);
    } else {
      headers = aoa[0].map((_, i) => `Column ${i + 1}`);
      rows = aoa;
    }
    return { headers, rows };
  }

  // ---------- PDF ----------
  // Strategy: extract text, then pull out numeric tokens grouped by page/line.
  async function parsePDF(file) {
    if (typeof pdfjsLib === 'undefined') {
      throw new Error('PDF.js library not loaded');
    }
    const buf = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;

    const lines = [];
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      // Group items into lines by approximate y position
      const byY = new Map();
      for (const item of content.items) {
        const y = Math.round(item.transform[5]);
        if (!byY.has(y)) byY.set(y, []);
        byY.get(y).push({ x: item.transform[4], str: item.str });
      }
      // Sort by y desc (top first), x asc
      const ys = [...byY.keys()].sort((a, b) => b - a);
      for (const y of ys) {
        const line = byY.get(y).sort((a, b) => a.x - b.x).map(i => i.str).join(' ').trim();
        if (line) lines.push(line);
      }
    }

    // Extract numeric tokens — try to preserve row structure if we see tabular lines.
    const rows = [];
    const numberRegex = /-?\d+(?:[.,]\d+)?/g;
    for (const line of lines) {
      const matches = line.match(numberRegex);
      if (matches) {
        // Single-number-per-line case: flatten
        const nums = matches
          .map(s => parseFloat(s.replace(/,/g, '.')))
          .filter(n => isFinite(n));
        if (nums.length) rows.push(nums);
      }
    }

    // If most rows have a single number → flatten to a column
    const singleCount = rows.filter(r => r.length === 1).length;
    if (singleCount / Math.max(rows.length, 1) > 0.7) {
      const flat = rows.map(r => r[0]);
      return { headers: ['Value (from PDF)'], rows: flat.map(v => [v]) };
    }
    // Else: assume first column is the value
    const maxCols = Math.max(...rows.map(r => r.length));
    const headers = Array.from({ length: maxCols }, (_, i) => `Col ${i + 1}`);
    const padded = rows.map(r => {
      const out = [...r];
      while (out.length < maxCols) out.push(null);
      return out;
    });
    return { headers, rows: padded };
  }

  // ---------- Manual text ----------
  // Accepts: one value per line, comma/space separated, or CSV-like with sex/age.
  function parseManual(text) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const rows = [];
    const maxColsSeen = { v: 1 };
    for (const line of lines) {
      const parts = line.split(/[,\t]|\s{2,}/).map(p => p.trim()).filter(Boolean);
      if (!parts.length) continue;
      const row = parts.map(p => {
        const f = parseFloat(p.replace(/,/g, '.'));
        if (isFinite(f) && /^-?\d+(?:[.,]\d+)?$/.test(p.trim())) return f;
        return p;
      });
      rows.push(row);
      maxColsSeen.v = Math.max(maxColsSeen.v, row.length);
    }

    const headers = [];
    if (maxColsSeen.v === 1) headers.push('Value');
    else {
      headers.push('Value');
      if (maxColsSeen.v >= 2) headers.push('Sex');
      if (maxColsSeen.v >= 3) headers.push('Age');
      for (let i = headers.length; i < maxColsSeen.v; i++) headers.push(`Col ${i + 1}`);
    }
    return { headers, rows };
  }

  // ---------- Coerce into records ----------
  // Given headers, rows, and a column mapping, produce { values:number[], records:[{value,sex,age}] }
  function toRecords(headers, rows, mapping) {
    const idxVal = headers.indexOf(mapping.value);
    const idxSex = mapping.sex ? headers.indexOf(mapping.sex) : -1;
    const idxAge = mapping.age ? headers.indexOf(mapping.age) : -1;
    if (idxVal < 0) throw new Error('측정값 컬럼을 찾을 수 없습니다.');

    const records = [];
    const values = [];
    for (const row of rows) {
      const raw = row[idxVal];
      const v = typeof raw === 'number' ? raw : parseFloat(String(raw ?? '').replace(/,/g, '.'));
      if (!isFinite(v)) continue;
      const rec = { value: v };
      if (idxSex >= 0) {
        const s = String(row[idxSex] ?? '').trim().toUpperCase();
        if (s === 'M' || s === '남' || s === 'MALE') rec.sex = 'M';
        else if (s === 'F' || s === '여' || s === 'FEMALE') rec.sex = 'F';
      }
      if (idxAge >= 0) {
        const a = parseFloat(String(row[idxAge] ?? ''));
        if (isFinite(a)) rec.age = a;
      }
      records.push(rec);
      values.push(v);
    }
    return { values, records };
  }

  // Best-guess default column mapping
  function guessMapping(headers) {
    const mapping = { value: '', sex: '', age: '' };
    const lower = headers.map(h => String(h).toLowerCase());

    const findBy = (patterns) => {
      for (const p of patterns) {
        const i = lower.findIndex(h => h.includes(p));
        if (i >= 0) return headers[i];
      }
      return '';
    };

    mapping.value = findBy(['value', 'result', 'conc', 'measure', '결과', '측정', '농도']) ||
                    headers.find(h => typeof h === 'string') || headers[0] || '';
    mapping.sex = findBy(['sex', 'gender', '성별']);
    mapping.age = findBy(['age', '연령', '나이']);
    return mapping;
  }

  return { parseSpreadsheet, parsePDF, parseManual, toRecords, guessMapping };
})();
