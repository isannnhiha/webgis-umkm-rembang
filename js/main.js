/**
 * main.js
 * Pengendali utama navigasi WebGIS, statistik beranda, tabel data UMKM, dan orkestrasi modul.
 */

(() => {
  const state = {
    records: [],
    summary: null,
    sourceLabel: '',
    umkmGeoJSON: null,
    boundaryGeoJSON: null,
    activePage: 'beranda',
    table: {
      search: '',
      yearFilter: 'all',
      sortBy: 'default',
      pageSize: 'all',
      currentPage: 1
    }
  };

  /* ========================================================================
     Alert Banner
     ======================================================================== */

  function showAlert(message, type = 'warning') {
    const alertEl = document.getElementById('global-alert');
    const msgEl = document.getElementById('global-alert-message');
    const iconEl = document.getElementById('global-alert-icon');
    if (!alertEl || !msgEl) return;

    alertEl.classList.remove('hidden', 'alert-error', 'alert-success');
    if (type === 'error') {
      alertEl.classList.add('alert-error');
      if (iconEl) iconEl.className = 'fa-solid fa-triangle-exclamation';
    } else if (type === 'success') {
      alertEl.classList.add('alert-success');
      if (iconEl) iconEl.className = 'fa-solid fa-circle-check';
    } else {
      if (iconEl) iconEl.className = 'fa-solid fa-circle-exclamation';
    }

    msgEl.textContent = message;
  }

  function hideAlert() {
    const alertEl = document.getElementById('global-alert');
    if (alertEl) alertEl.classList.add('hidden');
  }

  /* ========================================================================
     Navigasi Halaman (5 Menu Utama)
     ======================================================================== */

  function navigateTo(pageKey, updateHash = true) {
    const validPages = ['beranda', 'peta', 'data', 'perbandingan', 'tentang'];
    const target = validPages.includes(pageKey) ? pageKey : 'beranda';
    state.activePage = target;

    document.querySelectorAll('.page-section').forEach((sec) => {
      sec.classList.toggle('active', sec.dataset.section === target);
    });

    document.querySelectorAll('.nav-link').forEach((link) => {
      link.classList.toggle('active', link.dataset.page === target);
    });

    // Tutup menu mobile jika sedang terbuka
    const navMenu = document.getElementById('nav-menu');
    const navToggle = document.getElementById('nav-toggle');
    if (navMenu && navMenu.classList.contains('open')) {
      navMenu.classList.remove('open');
      if (navToggle) navToggle.setAttribute('aria-expanded', 'false');
    }

    if (updateHash && window.location.hash !== `#${target}`) {
      history.replaceState(null, '', `#${target}`);
    }

    if (target === 'peta') {
      MapModule.refreshSize();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ========================================================================
     Halaman Beranda (Statistik & Sorotan Otomatis)
     ======================================================================== */

  function renderBeranda() {
    const { summary, records } = state;
    const kecCountEl = document.getElementById('home-kecamatan-count');

    if (!summary || records.length === 0) {
      if (kecCountEl) kecCountEl.textContent = '0';
      document.getElementById('stat-total-2023').textContent = '-';
      document.getElementById('stat-total-2024').textContent = '-';
      document.getElementById('stat-diff').textContent = '-';
      document.getElementById('stat-growth').textContent = '-';
      const hl = document.getElementById('home-highlights');
      if (hl) hl.innerHTML = '<div class="empty-placeholder">Data Excel belum dimuat.</div>';
      return;
    }

    if (kecCountEl) kecCountEl.textContent = String(summary.count);

    document.getElementById('stat-total-2023').textContent = DataModule.formatNumber(summary.total2023);
    document.getElementById('stat-foot-2023').textContent = `Rata-rata ${DataModule.formatNumber(summary.avg2023)} / kecamatan`;

    document.getElementById('stat-total-2024').textContent = DataModule.formatNumber(summary.total2024);
    document.getElementById('stat-foot-2024').textContent = `Rata-rata ${DataModule.formatNumber(summary.avg2024)} / kecamatan`;

    document.getElementById('stat-diff').textContent = DataModule.formatSignedNumber(summary.totalDiff);
    document.getElementById('stat-foot-diff').textContent =
      summary.totalDiff >= 0 ? 'Penambahan unit usaha (2023–2024)' : 'Penurunan unit usaha (2023–2024)';

    document.getElementById('stat-growth').textContent = DataModule.formatPercent(summary.totalGrowthPct);
    document.getElementById('stat-foot-growth').textContent = 'Laju pertumbuhan Kabupaten Rembang';

    // Sorotan Wilayah
    const hlEl = document.getElementById('home-highlights');
    if (hlEl) {
      const items = [];
      if (summary.highest2024) {
        items.push(`
          <div class="highlight-item">
            <div class="highlight-left">
              <span class="highlight-badge hb-blue"><i class="fa-solid fa-crown"></i></span>
              <div>
                <span class="highlight-title">Jumlah UMKM Terbanyak (2024)</span>
                <span class="highlight-name">Kecamatan ${summary.highest2024.name}</span>
              </div>
            </div>
            <div class="highlight-val">${DataModule.formatNumber(summary.highest2024.total2024)}</div>
          </div>
        `);
      }
      if (summary.topGrowthByDiff) {
        items.push(`
          <div class="highlight-item">
            <div class="highlight-left">
              <span class="highlight-badge hb-green"><i class="fa-solid fa-arrow-trend-up"></i></span>
              <div>
                <span class="highlight-title">Pertumbuhan Jumlah Tertinggi</span>
                <span class="highlight-name">Kecamatan ${summary.topGrowthByDiff.name}</span>
              </div>
            </div>
            <div class="highlight-val">${DataModule.formatSignedNumber(summary.topGrowthByDiff.diff)} (${DataModule.formatPercent(summary.topGrowthByDiff.growthPct)})</div>
          </div>
        `);
      }
      if (summary.topGrowthByPct && summary.topGrowthByPct.normName !== summary.topGrowthByDiff?.normName) {
        items.push(`
          <div class="highlight-item">
            <div class="highlight-left">
              <span class="highlight-badge hb-green"><i class="fa-solid fa-bolt"></i></span>
              <div>
                <span class="highlight-title">Persentase Pertumbuhan Tertinggi</span>
                <span class="highlight-name">Kecamatan ${summary.topGrowthByPct.name}</span>
              </div>
            </div>
            <div class="highlight-val">${DataModule.formatPercent(summary.topGrowthByPct.growthPct)} (${DataModule.formatSignedNumber(summary.topGrowthByPct.diff)})</div>
          </div>
        `);
      }
      if (summary.lowest2024) {
        items.push(`
          <div class="highlight-item">
            <div class="highlight-left">
              <span class="highlight-badge hb-navy"><i class="fa-solid fa-layer-group"></i></span>
              <div>
                <span class="highlight-title">Jumlah UMKM Terendah (2024)</span>
                <span class="highlight-name">Kecamatan ${summary.lowest2024.name}</span>
              </div>
            </div>
            <div class="highlight-val">${DataModule.formatNumber(summary.lowest2024.total2024)}</div>
          </div>
        `);
      }
      hlEl.innerHTML = items.join('');
    }
  }

  /* ========================================================================
     Halaman Data UMKM (Pencarian, Pengurutan, Filter Tahun, Pagination, Total)
     ======================================================================== */

  function getFilteredAndSortedRecords() {
    const query = state.table.search.trim().toLowerCase();
    let list = state.records.filter((r) => r.name.toLowerCase().includes(query));

    const sortBy = state.table.sortBy;
    const compare = (a, b) => {
      switch (sortBy) {
        case 'total2024-desc': return b.total2024 - a.total2024;
        case 'total2024-asc': return a.total2024 - b.total2024;
        case 'total2023-desc': return b.total2023 - a.total2023;
        case 'total2023-asc': return a.total2023 - b.total2023;
        case 'diff-desc': return b.diff - a.diff;
        case 'diff-asc': return a.diff - b.diff;
        case 'growth-desc': return (b.growthPct ?? -Infinity) - (a.growthPct ?? -Infinity);
        case 'growth-asc': return (a.growthPct ?? Infinity) - (b.growthPct ?? Infinity);
        case 'name-asc': return a.name.localeCompare(b.name, 'id');
        case 'name-desc': return b.name.localeCompare(a.name, 'id');
        default: return a.originalIndex - b.originalIndex;
      }
    };

    list = [...list].sort(compare);
    return list;
  }

  function applyYearColumnVisibility() {
    const filter = state.table.yearFilter;
    const tableEl = document.getElementById('umkm-table');
    if (!tableEl) return;

    const show2023 = filter === 'all' || filter === '2023';
    const show2024 = filter === 'all' || filter === '2024';
    const showComp = filter === 'all';

    tableEl.querySelectorAll('.col-year-2023').forEach((el) => el.classList.toggle('hidden', !show2023));
    tableEl.querySelectorAll('.col-year-2024').forEach((el) => el.classList.toggle('hidden', !show2024));
    tableEl.querySelectorAll('.col-comparison').forEach((el) => el.classList.toggle('hidden', !showComp));
  }

  function renderTable() {
    const emptyNotice = document.getElementById('table-empty-notice');
    const tablePanel = document.getElementById('table-panel');
    const tbody = document.getElementById('umkm-table-body');
    const tfoot = document.getElementById('umkm-table-foot');
    const metaEl = document.getElementById('table-meta-info');
    const pagEl = document.getElementById('table-pagination');

    if (!tbody || !tfoot) return;

    if (!state.records || state.records.length === 0) {
      if (emptyNotice) emptyNotice.classList.remove('hidden');
      if (tablePanel) tablePanel.classList.add('hidden');
      return;
    }

    if (emptyNotice) emptyNotice.classList.add('hidden');
    if (tablePanel) tablePanel.classList.remove('hidden');

    const filtered = getFilteredAndSortedRecords();
    const totalCount = filtered.length;
    const pageSize = state.table.pageSize === 'all' ? Math.max(totalCount, 1) : Number(state.table.pageSize);
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    if (state.table.currentPage > totalPages) state.table.currentPage = totalPages;

    const startIdx = (state.table.currentPage - 1) * pageSize;
    const pageRows = filtered.slice(startIdx, startIdx + pageSize);
    const yearFilter = state.table.yearFilter;

    if (pageRows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-center" style="padding:2rem;color:#64748b;">Tidak ada kecamatan yang sesuai dengan pencarian.</td></tr>';
    } else {
      tbody.innerHTML = pageRows
        .map((row, idx) => {
          const rowNum = startIdx + idx + 1;
          const diffClass = row.diff > 0 ? 'badge-up' : row.diff < 0 ? 'badge-down' : 'badge-flat';
          const subDetail =
            yearFilter === '2023'
              ? `Mikro ${DataModule.formatNumber(row.mikro2023)} &bull; Kecil ${DataModule.formatNumber(row.kecil2023)} &bull; Menengah ${DataModule.formatNumber(row.menengah2023)}`
              : yearFilter === '2024'
                ? `Mikro ${DataModule.formatNumber(row.mikro2024)} &bull; Kecil ${DataModule.formatNumber(row.kecil2024)} &bull; Menengah ${DataModule.formatNumber(row.menengah2024)}`
                : '';

          return `
            <tr>
              <td class="col-no">${rowNum}</td>
              <td>
                <div class="kec-cell">
                  <span class="kec-name">${row.name}</span>
                  ${subDetail ? `<span class="kec-sub">${subDetail}</span>` : ''}
                </div>
              </td>
              <td class="text-right col-year-2023">${DataModule.formatNumber(row.total2023)}</td>
              <td class="text-right col-year-2024"><strong>${DataModule.formatNumber(row.total2024)}</strong></td>
              <td class="text-right col-comparison">
                <span class="badge-diff ${diffClass}">${DataModule.formatSignedNumber(row.diff)}</span>
              </td>
              <td class="text-right col-comparison">
                <span class="badge-diff ${diffClass}">${DataModule.formatPercent(row.growthPct)}</span>
              </td>
            </tr>
          `;
        })
        .join('');
    }

    // Total Keseluruhan (dihitung dari seluruh baris yang cocok filter)
    const sum2023 = filtered.reduce((acc, r) => acc + r.total2023, 0);
    const sum2024 = filtered.reduce((acc, r) => acc + r.total2024, 0);
    const sumDiff = sum2024 - sum2023;
    const sumGrowth = sum2023 === 0 ? null : (sumDiff / sum2023) * 100;
    const totalLabel = state.table.search.trim() ? 'Total Hasil Pencarian' : 'Total Keseluruhan Kabupaten Rembang';

    tfoot.innerHTML = `
      <tr>
        <td colspan="2">${totalLabel} (${totalCount} kecamatan)</td>
        <td class="text-right col-year-2023">${DataModule.formatNumber(sum2023)}</td>
        <td class="text-right col-year-2024">${DataModule.formatNumber(sum2024)}</td>
        <td class="text-right col-comparison">${DataModule.formatSignedNumber(sumDiff)}</td>
        <td class="text-right col-comparison">${DataModule.formatPercent(sumGrowth)}</td>
      </tr>
    `;

    applyYearColumnVisibility();

    // Info meta & pagination
    if (metaEl) {
      const from = totalCount === 0 ? 0 : startIdx + 1;
      const to = Math.min(startIdx + pageSize, totalCount);
      metaEl.textContent = `Menampilkan ${from}–${to} dari ${totalCount} kecamatan`;
    }

    if (pagEl) {
      if (totalPages <= 1) {
        pagEl.innerHTML = '';
      } else {
        let html = `<button class="page-btn" data-page="${state.table.currentPage - 1}" ${state.table.currentPage === 1 ? 'disabled' : ''}>&laquo;</button>`;
        for (let p = 1; p <= totalPages; p++) {
          html += `<button class="page-btn ${p === state.table.currentPage ? 'active' : ''}" data-page="${p}">${p}</button>`;
        }
        html += `<button class="page-btn" data-page="${state.table.currentPage + 1}" ${state.table.currentPage === totalPages ? 'disabled' : ''}>&raquo;</button>`;
        pagEl.innerHTML = html;

        pagEl.querySelectorAll('.page-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            const next = Number(btn.dataset.page);
            if (next >= 1 && next <= totalPages) {
              state.table.currentPage = next;
              renderTable();
            }
          });
        });
      }
    }
  }

  function exportTableToCsv() {
    if (!state.records || state.records.length === 0) {
      showAlert('Tidak ada data UMKM untuk diunduh.', 'warning');
      return;
    }
    const rows = getFilteredAndSortedRecords();
    const header = ['No', 'Nama Kecamatan', 'Jumlah UMKM 2023', 'Jumlah UMKM 2024', 'Selisih', 'Persentase Pertumbuhan (%)'];
    const lines = [header.join(',')];

    rows.forEach((r, i) => {
      const pct = r.growthPct === null ? 'N/A' : r.growthPct.toFixed(2);
      lines.push([i + 1, `"${r.name}"`, r.total2023, r.total2024, r.diff, pct].join(','));
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'umkm_kabupaten_rembang_2023_2024.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /* ========================================================================
     Sinkronisasi Seluruh Modul setelah Data Dimuat
     ======================================================================== */

  function syncAllViews() {
    renderBeranda();
    renderTable();
    ChartModule.setData(state.records, state.summary);

    if (state.umkmGeoJSON) {
      const enriched = DataModule.joinGeoJSONWithExcel(state.umkmGeoJSON, state.records);
      MapModule.setData(enriched, state.boundaryGeoJSON);
    }
  }

  async function loadInitialData() {
    let excelError = null;
    let geoError = null;

    const [excelResult, geoResult] = await Promise.allSettled([
      DataModule.loadExcelFromServer(),
      DataModule.loadGeoJSON()
    ]);

    if (excelResult.status === 'fulfilled') {
      state.records = excelResult.value.records;
      state.summary = excelResult.value.summary;
      state.sourceLabel = excelResult.value.sourceLabel;
    } else {
      excelError = excelResult.reason;
      state.records = [];
      state.summary = DataModule.computeSummary([]);
    }

    if (geoResult.status === 'fulfilled') {
      state.umkmGeoJSON = geoResult.value.umkmGeoJSON;
      state.boundaryGeoJSON = geoResult.value.boundaryGeoJSON;
    } else {
      geoError = geoResult.reason;
    }

    syncAllViews();

    if (geoError) {
      const msg = window.location.protocol === 'file:'
        ? 'Website dibuka langsung via file:// sehingga browser memblokir pembacaan GeoJSON/Excel. Jalankan proyek menggunakan Live Server atau server statis lokal.'
        : `File GeoJSON gagal dimuat: ${geoError.message}`;
      MapModule.showError(msg);
    }

    if (excelError) {
      const reasonEl = document.getElementById('table-empty-reason');
      if (reasonEl) {
        reasonEl.textContent = window.location.protocol === 'file:'
          ? 'Browser memblokir pembacaan file lokal melalui protokol file://. Jalankan website menggunakan Live Server atau server statis lokal, atau unggah file Excel secara manual melalui tombol Ganti File Excel.'
          : `Gagal membaca file Excel: ${excelError.message}`;
      }
      showAlert(
        window.location.protocol === 'file:'
          ? 'Jalankan website ini melalui Live Server / server statis lokal agar file Excel dan GeoJSON dapat dibaca otomatis.'
          : `Peringatan data Excel: ${excelError.message}`,
        'error'
      );
    }
  }

  /* ========================================================================
     Binding Event & Inisialisasi
     ======================================================================== */

  function bindEvents() {
    // Navbar links
    document.querySelectorAll('[data-page]').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        navigateTo(link.dataset.page);
      });
    });

    // Brand link
    document.querySelectorAll('[data-nav]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        navigateTo(el.dataset.nav);
      });
    });

    // CTA buttons across pages
    document.querySelectorAll('[data-go]').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.go));
    });

    // Mobile navbar toggle
    const navToggle = document.getElementById('nav-toggle');
    const navMenu = document.getElementById('nav-menu');
    if (navToggle && navMenu) {
      navToggle.addEventListener('click', () => {
        const isOpen = navMenu.classList.toggle('open');
        navToggle.setAttribute('aria-expanded', String(isOpen));
      });
    }

    // Close global alert
    const closeAlertBtn = document.getElementById('global-alert-close');
    if (closeAlertBtn) closeAlertBtn.addEventListener('click', hideAlert);

    // Table controls
    const searchInput = document.getElementById('table-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        state.table.search = e.target.value;
        state.table.currentPage = 1;
        renderTable();
      });
    }

    const yearFilterSelect = document.getElementById('table-year-filter');
    if (yearFilterSelect) {
      yearFilterSelect.addEventListener('change', (e) => {
        state.table.yearFilter = e.target.value;
        renderTable();
      });
    }

    const sortSelect = document.getElementById('table-sort');
    if (sortSelect) {
      sortSelect.addEventListener('change', (e) => {
        state.table.sortBy = e.target.value;
        state.table.currentPage = 1;
        renderTable();
      });
    }

    const pageSizeSelect = document.getElementById('table-page-size');
    if (pageSizeSelect) {
      pageSizeSelect.addEventListener('change', (e) => {
        state.table.pageSize = e.target.value;
        state.table.currentPage = 1;
        renderTable();
      });
    }

    // Header column click sorting
    document.querySelectorAll('#umkm-table thead th.sortable').forEach((th) => {
      th.addEventListener('click', () => {
        const col = th.dataset.sortCol;
        const descKey = `${col}-desc`;
        const ascKey = `${col}-asc`;
        if (col === 'name') {
          state.table.sortBy = state.table.sortBy === ascKey ? descKey : ascKey;
        } else {
          state.table.sortBy = state.table.sortBy === descKey ? ascKey : descKey;
        }
        if (sortSelect) {
          const hasOption = Array.from(sortSelect.options).some((o) => o.value === state.table.sortBy);
          if (hasOption) sortSelect.value = state.table.sortBy;
        }
        renderTable();
      });
    });

    // Export CSV
    const exportBtn = document.getElementById('btn-export-csv');
    if (exportBtn) exportBtn.addEventListener('click', exportTableToCsv);

    // Custom Excel upload & reset
    const uploadInput = document.getElementById('excel-upload-input');
    const resetExcelBtn = document.getElementById('btn-reset-excel');

    if (uploadInput) {
      uploadInput.addEventListener('change', async (e) => {
        if (!e.target.files || e.target.files.length === 0) return;
        try {
          const result = await DataModule.loadExcelFromFiles(e.target.files);
          if (!result.records || result.records.length === 0) {
            showAlert('File Excel yang dipilih tidak mengandung baris data kecamatan yang valid.', 'error');
            return;
          }
          state.records = result.records;
          state.summary = result.summary;
          state.sourceLabel = result.sourceLabel;
          state.table.currentPage = 1;
          syncAllViews();
          if (resetExcelBtn) resetExcelBtn.classList.remove('hidden');
          showAlert(`Berhasil memuat data dari: ${result.sourceLabel} (${result.records.length} kecamatan).`, 'success');
        } catch (err) {
          showAlert(`Gagal membaca file Excel: ${err.message}`, 'error');
        } finally {
          uploadInput.value = '';
        }
      });
    }

    if (resetExcelBtn) {
      resetExcelBtn.addEventListener('click', async () => {
        try {
          const result = await DataModule.loadExcelFromServer();
          state.records = result.records;
          state.summary = result.summary;
          state.sourceLabel = result.sourceLabel;
          state.table.currentPage = 1;
          syncAllViews();
          resetExcelBtn.classList.add('hidden');
          showAlert('Data dikembalikan ke file Excel bawaan proyek.', 'success');
        } catch (err) {
          showAlert(`Gagal memuat ulang data bawaan: ${err.message}`, 'error');
        }
      });
    }

    MapModule.bindEvents();
    ChartModule.bindEvents();

    window.addEventListener('hashchange', () => {
      const hashPage = window.location.hash.replace('#', '');
      if (hashPage) navigateTo(hashPage, false);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    const params = new URLSearchParams(window.location.search);
    const reqYear = Number(params.get('year'));
    if (reqYear === 2023 || reqYear === 2024) {
      MapModule.setYear(reqYear);
    }
    const initialPage = window.location.hash.replace('#', '') || 'beranda';
    navigateTo(initialPage, false);
    loadInitialData();
  });
})();
