/* ============================================================
   Chart helpers (Chart.js)
   ============================================================ */

const Charts = (() => {
  let histInstance = null;

  function buildHistogram(values, bins = null) {
    const n = values.length;
    const sorted = [...values].sort((a, b) => a - b);
    const min = sorted[0];
    const max = sorted[n - 1];
    if (!bins) bins = Math.min(40, Math.max(10, Math.ceil(Math.sqrt(n))));
    const width = (max - min) / bins || 1;
    const edges = Array.from({ length: bins + 1 }, (_, i) => min + i * width);
    const counts = new Array(bins).fill(0);
    for (const v of values) {
      let idx = Math.floor((v - min) / width);
      if (idx >= bins) idx = bins - 1;
      if (idx < 0) idx = 0;
      counts[idx]++;
    }
    const labels = edges.slice(0, -1).map((e, i) => ((e + edges[i + 1]) / 2).toFixed(2));
    return { labels, counts, edges };
  }

  function drawHistogram(canvasId, values, ri, unit = '') {
    if (histInstance) {
      histInstance.destroy();
      histInstance = null;
    }
    const { labels, counts, edges } = buildHistogram(values);
    const ctx = document.getElementById(canvasId).getContext('2d');

    // Identify bars inside/outside RI
    const bgColors = labels.map((lbl, i) => {
      const mid = (edges[i] + edges[i + 1]) / 2;
      if (ri && (mid < ri.lower || mid > ri.upper)) {
        return 'rgba(159, 18, 57, 0.35)'; // outside (danger)
      }
      return 'rgba(15, 118, 110, 0.55)'; // inside (accent)
    });
    const bdColors = labels.map((lbl, i) => {
      const mid = (edges[i] + edges[i + 1]) / 2;
      return ri && (mid < ri.lower || mid > ri.upper)
        ? 'rgba(159, 18, 57, 0.8)'
        : 'rgba(15, 118, 110, 0.9)';
    });

    const verticalLines = ri ? [
      { x: ri.lower, color: 'rgba(15, 20, 25, 0.85)', label: `하한 ${fmt(ri.lower)}` },
      { x: ri.upper, color: 'rgba(15, 20, 25, 0.85)', label: `상한 ${fmt(ri.upper)}` }
    ] : [];

    histInstance = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'Count',
          data: counts,
          backgroundColor: bgColors,
          borderColor: bdColors,
          borderWidth: 1,
          borderRadius: 2,
          categoryPercentage: 1.0,
          barPercentage: 1.0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 500 },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#0F1419',
            padding: 10,
            titleFont: { family: "'Inter'", size: 12, weight: '600' },
            bodyFont: { family: "'JetBrains Mono'", size: 12 },
            callbacks: {
              title: (items) => `≈ ${items[0].label} ${unit}`,
              label: (item) => `n = ${item.parsed.y}`
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              font: { family: "'JetBrains Mono'", size: 10 },
              color: '#6B7280',
              maxRotation: 0,
              autoSkipPadding: 14
            },
            title: { display: !!unit, text: unit, color: '#6B7280', font: { family: "'Inter'", size: 11 } }
          },
          y: {
            grid: { color: 'rgba(15,20,25,0.05)' },
            ticks: { font: { family: "'JetBrains Mono'", size: 10 }, color: '#6B7280' },
            border: { display: false }
          }
        }
      },
      plugins: [{
        id: 'riLines',
        afterDatasetsDraw(chart) {
          if (!verticalLines.length) return;
          const { ctx, chartArea: { top, bottom }, scales: { x } } = chart;
          const minE = edges[0];
          const maxE = edges[edges.length - 1];
          const span = maxE - minE;
          for (const line of verticalLines) {
            const ratio = (line.x - minE) / span;
            const px = x.left + ratio * (x.right - x.left);
            ctx.save();
            ctx.strokeStyle = line.color;
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(px, top);
            ctx.lineTo(px, bottom);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = line.color;
            ctx.font = "600 11px 'JetBrains Mono'";
            ctx.textAlign = 'center';
            ctx.fillText(line.label, px, top - 4);
            ctx.restore();
          }
        }
      }]
    });
  }

  function destroy() {
    if (histInstance) { histInstance.destroy(); histInstance = null; }
  }

  function fmt(n) {
    if (!isFinite(n)) return '—';
    const abs = Math.abs(n);
    if (abs >= 1000) return n.toFixed(0);
    if (abs >= 10) return n.toFixed(1);
    return n.toFixed(2);
  }

  return { drawHistogram, destroy };
})();
