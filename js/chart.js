/**
 * chart.js
 * Modul visualisasi grafik perbandingan dan ringkasan analisis menggunakan Chart.js.
 */

const ChartModule = (() => {
  let barChart = null;
  let growthChart = null;
  let doughnutChart = null;
  let currentRecords = [];
  let currentSummary = null;
  let activePieYear = 2024;

  const DOUGHNUT_COLORS = [
    '#0f294a', '#1d4ed8', '#2563eb', '#3b82f6', '#60a5fa',
    '#0284c7', '#0ea5e9', '#38bdf8', '#059669', '#10b981',
    '#34d399', '#14b8a6', '#6366f1', '#8b5cf6', '#f59e0b'
  ];

  function destroyCharts() {
    if (barChart) {
      barChart.destroy();
      barChart = null;
    }
    if (growthChart) {
      growthChart.destroy();
      growthChart = null;
    }
    if (doughnutChart) {
      doughnutChart.destroy();
      doughnutChart = null;
    }
  }

  function renderAnalysisSummary(summary) {
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    if (!summary || summary.count === 0) {
      ['an-highest-kec', 'an-highest-val', 'an-lowest-kec', 'an-lowest-val',
       'an-top-growth-kec', 'an-top-growth-val', 'an-low-growth-kec', 'an-low-growth-val',
       'an-total-growth', 'an-total-growth-detail'].forEach((id) => setText(id, '-'));
      return;
    }

    if (summary.highest2024) {
      setText('an-highest-kec', summary.highest2024.name);
      setText(
        'an-highest-val',
        `${DataModule.formatNumber(summary.highest2024.total2024)} UMKM (2023: ${DataModule.formatNumber(summary.highest2024.total2023)})`
      );
    }

    if (summary.lowest2024) {
      setText('an-lowest-kec', summary.lowest2024.name);
      setText(
        'an-lowest-val',
        `${DataModule.formatNumber(summary.lowest2024.total2024)} UMKM (2023: ${DataModule.formatNumber(summary.lowest2024.total2023)})`
      );
    }

    if (summary.topGrowthByDiff) {
      const tg = summary.topGrowthByDiff;
      setText('an-top-growth-kec', tg.name);
      setText(
        'an-top-growth-val',
        `${DataModule.formatSignedNumber(tg.diff)} UMKM (${DataModule.formatPercent(tg.growthPct)})`
      );
    }

    if (summary.lowestGrowthOrDecline) {
      const lg = summary.lowestGrowthOrDecline;
      setText(
        'an-decline-label',
        summary.hasDecline ? 'Penurunan Terbesar' : 'Pertumbuhan Terendah (Tidak Ada Penurunan)'
      );
      setText('an-low-growth-kec', lg.name);
      setText(
        'an-low-growth-val',
        `${DataModule.formatSignedNumber(lg.diff)} UMKM (${DataModule.formatPercent(lg.growthPct)})`
      );
    }

    setText(
      'an-total-growth',
      `${DataModule.formatSignedNumber(summary.totalDiff)} UMKM (${DataModule.formatPercent(summary.totalGrowthPct)})`
    );
    setText(
      'an-total-growth-detail',
      `Dari ${DataModule.formatNumber(summary.total2023)} UMKM (2023) menjadi ${DataModule.formatNumber(summary.total2024)} UMKM (2024) di ${summary.count} kecamatan.`
    );
  }

  function renderBarChart(records) {
    const canvas = document.getElementById('chart-bar-comparison');
    if (!canvas || typeof Chart === 'undefined') return;

    const labels = records.map((r) => r.name);
    const data2023 = records.map((r) => r.total2023);
    const data2024 = records.map((r) => r.total2024);

    if (barChart) barChart.destroy();
    barChart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Tahun 2023',
            data: data2023,
            backgroundColor: '#2563eb',
            borderRadius: 5,
            barPercentage: 0.78,
            categoryPercentage: 0.72
          },
          {
            label: 'Tahun 2024',
            data: data2024,
            backgroundColor: '#10b981',
            borderRadius: 5,
            barPercentage: 0.78,
            categoryPercentage: 0.72
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: {
            position: 'top',
            labels: {
              usePointStyle: true,
              font: { family: 'Inter', weight: '600' }
            }
          },
          tooltip: {
            callbacks: {
              label: (ctx) => `${ctx.dataset.label}: ${DataModule.formatNumber(ctx.raw)} UMKM`
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              autoSkip: false,
              maxRotation: 40,
              minRotation: 20,
              font: { family: 'Inter', size: 11, weight: '600' }
            }
          },
          y: {
            beginAtZero: true,
            ticks: {
              callback: (v) => DataModule.formatNumber(v)
            },
            grid: {
              color: '#e2e8f0'
            }
          }
        }
      }
    });
  }

  function renderGrowthChart(records, summary) {
    const canvas = document.getElementById('chart-growth-diff');
    if (!canvas || typeof Chart === 'undefined') return;

    const sorted = [...records].sort((a, b) => b.diff - a.diff);
    const labels = sorted.map((r) => r.name);
    const diffs = sorted.map((r) => r.diff);

    const topName = summary?.topGrowthByDiff?.normName;
    const lowName = summary?.lowestGrowthOrDecline?.normName;

    const bgColors = sorted.map((r) => {
      if (r.diff < 0) return '#dc2626';
      if (r.normName === topName) return '#10b981';
      if (r.normName === lowName) return '#f59e0b';
      return '#3b82f6';
    });

    const stripEl = document.getElementById('growth-highlights-strip');
    if (stripEl && summary?.topGrowthByDiff && summary?.lowestGrowthOrDecline) {
      stripEl.innerHTML = `
        <span class="mini-pill mini-pill-green">
          <i class="fa-solid fa-arrow-up"></i>
          Tertinggi: ${summary.topGrowthByDiff.name} (${DataModule.formatSignedNumber(summary.topGrowthByDiff.diff)})
        </span>
        <span class="mini-pill mini-pill-amber">
          <i class="fa-solid fa-arrow-down"></i>
          ${summary.hasDecline ? 'Penurunan Terbesar' : 'Terendah'}: ${summary.lowestGrowthOrDecline.name} (${DataModule.formatSignedNumber(summary.lowestGrowthOrDecline.diff)})
        </span>
      `;
    }

    if (growthChart) growthChart.destroy();
    growthChart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Selisih UMKM (2024 − 2023)',
            data: diffs,
            backgroundColor: bgColors,
            borderRadius: 5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: 'y',
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const item = sorted[ctx.dataIndex];
                return `Selisih: ${DataModule.formatSignedNumber(item.diff)} UMKM (${DataModule.formatPercent(item.growthPct)})`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { color: '#e2e8f0' },
            ticks: {
              callback: (v) => DataModule.formatSignedNumber(v)
            }
          },
          y: {
            grid: { display: false },
            ticks: {
              autoSkip: false,
              font: { family: 'Inter', size: 11, weight: '600' }
            }
          }
        }
      }
    });
  }

  function renderDoughnutChart(records, year) {
    const canvas = document.getElementById('chart-distribution-doughnut');
    if (!canvas || typeof Chart === 'undefined') return;

    const sorted = [...records].sort((a, b) => {
      const va = year === 2023 ? a.total2023 : a.total2024;
      const vb = year === 2023 ? b.total2023 : b.total2024;
      return vb - va;
    });

    const labels = sorted.map((r) => r.name);
    const values = sorted.map((r) => (year === 2023 ? r.total2023 : r.total2024));
    const total = values.reduce((a, b) => a + b, 0);

    if (doughnutChart) doughnutChart.destroy();
    doughnutChart = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          {
            label: `UMKM ${year}`,
            data: values,
            backgroundColor: sorted.map((_, idx) => DOUGHNUT_COLORS[idx % DOUGHNUT_COLORS.length]),
            borderColor: '#ffffff',
            borderWidth: 2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '56%',
        plugins: {
          legend: {
            position: 'right',
            labels: {
              boxWidth: 12,
              padding: 10,
              font: { family: 'Inter', size: 11 }
            }
          },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const val = ctx.raw;
                const pct = total > 0 ? ((val / total) * 100).toFixed(2).replace('.', ',') : '0,00';
                return `${ctx.label} (${year}): ${DataModule.formatNumber(val)} UMKM (${pct}%)`;
              }
            }
          }
        }
      }
    });
  }

  function setData(records, summary) {
    currentRecords = records || [];
    currentSummary = summary || DataModule.computeSummary(currentRecords);

    renderAnalysisSummary(currentSummary);

    if (currentRecords.length === 0) {
      destroyCharts();
      return;
    }

    renderBarChart(currentRecords);
    renderGrowthChart(currentRecords, currentSummary);
    renderDoughnutChart(currentRecords, activePieYear);
  }

  function setPieYear(year) {
    activePieYear = Number(year) === 2023 ? 2023 : 2024;
    document.querySelectorAll('[data-pie-year]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.pieYear) === activePieYear);
    });
    if (currentRecords.length > 0) {
      renderDoughnutChart(currentRecords, activePieYear);
    }
  }

  function bindEvents() {
    document.querySelectorAll('[data-pie-year]').forEach((btn) => {
      btn.addEventListener('click', () => setPieYear(btn.dataset.pieYear));
    });
  }

  return {
    setData,
    setPieYear,
    bindEvents
  };
})();
