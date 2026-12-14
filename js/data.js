/**
 * data.js
 * Modul pengolahan data Excel (SheetJS) dan penggabungan atribut GeoJSON (QGIS).
 * Dirancang modular agar file Excel/GeoJSON dapat diganti lewat DATA_CONFIG tanpa mengubah logika inti.
 */

const DATA_CONFIG = {
  // Mode pembacaan Excel: 'combined' (1 file multi-tahun) atau 'separate' (2 file: umkm_2023.xlsx & umkm_2024.xlsx)
  excelMode: 'combined',
  // Daftar kandidat sumber Excel. Sistem mendukung 1 file multi-tahun maupun 2 file terpisah (2023 & 2024).
  excelSources: {
    combinedFile: 'data/2.17-67.jumlah-usaha-menurut-kecamatan-dan-kelompok-di-kabupaten-rembang_.xlsx',
    separate2023: 'data/umkm_2023.xlsx',
    separate2024: 'data/umkm_2024.xlsx'
  },
  // Daftar kandidat file GeoJSON hasil ekspor QGIS
  geojsonSources: {
    umkmLayer: 'map/umkm_rembang.geojson',
    boundaryLayer: 'map/rembang.geojson'
  },
  // Urutan prioritas nama field kecamatan pada GeoJSON hasil ekspor QGIS
  kecamatanPropertyCandidates: [
    'NAMOBJ',
    'WADMKC',
    'KECAMATAN',
    'Kecamatan',
    'kecamatan',
    'NAMA_KEC',
    'NAME_3',
    'NAME'
  ]
};

const DataModule = (() => {
  const numberFormatter = new Intl.NumberFormat('id-ID');

  function formatNumber(value) {
    if (value === null || value === undefined || Number.isNaN(value)) return '-';
    return numberFormatter.format(Math.round(value));
  }

  function formatSignedNumber(value) {
    if (value === null || value === undefined || Number.isNaN(value)) return '-';
    const rounded = Math.round(value);
    if (rounded > 0) return `+${numberFormatter.format(rounded)}`;
    return numberFormatter.format(rounded);
  }

  function formatPercent(value, digits = 2) {
    if (value === null || value === undefined || Number.isNaN(value)) {
      return 'Tidak dapat dihitung (2023 = 0)';
    }
    const fixed = value.toFixed(digits).replace('.', ',');
    return value > 0 ? `+${fixed}%` : `${fixed}%`;
  }

  function normalizeKecamatanName(name) {
    if (!name && name !== 0) return '';
    return String(name)
      .trim()
      .toLowerCase()
      .replace(/^kecamatan\s+/i, '')
      .replace(/^kec\.?\s+/i, '')
      .replace(/\s+/g, ' ');
  }

  function toDisplayKecamatanName(name) {
    const cleaned = String(name || '').trim().replace(/\s+/g, ' ');
    return cleaned;
  }

  function parseNumericCell(val) {
    if (val === null || val === undefined || val === '') return null;
    if (typeof val === 'number') {
      return Number.isFinite(val) ? val : null;
    }
    const str = String(val).trim();
    if (!str || str === '-' || str.toLowerCase() === 'n/a' || str.toLowerCase() === 'null') {
      return null;
    }
    // Tangani angka string dengan pemisah ribuan titik atau koma
    let normalized = str.replace(/\s+/g, '');
    if (/^\d{1,3}(\.\d{3})+$/.test(normalized)) {
      normalized = normalized.replace(/\./g, '');
    } else if (/^\d{1,3}(,\d{3})+$/.test(normalized)) {
      normalized = normalized.replace(/,/g, '');
    } else {
      normalized = normalized.replace(',', '.');
    }
    const num = Number(normalized);
    return Number.isFinite(num) ? num : null;
  }

  function isIgnoredRowName(nameNorm) {
    if (!nameNorm) return true;
    // Catatan: "sumber" adalah nama Kecamatan Sumber, sehingga hanya abaikan baris sumber data ("sumber:..." / "sumber data...")
    if (nameNorm.startsWith('sumber:') || nameNorm.startsWith('sumber data') || nameNorm.startsWith('sumber :')) {
      return true;
    }
    const ignoredExactOrPrefix = [
      'kabupaten',
      'kab.',
      'total',
      'jumlah',
      'catatan',
      'kecamatan',
      'rembang,',
      'kepala',
      'pembina',
      'nip.'
    ];
    return ignoredExactOrPrefix.some((p) => nameNorm === p || nameNorm.startsWith(p));
  }

  /**
   * Mendeteksi apakah sheet memiliki blok tahun berdampingan (seperti 2022, 2023, 2024 pada row 6).
   * Mengembalikan map { '2023': { startCol, endCol }, '2024': { startCol, endCol } } atau null jika format flat.
   */
  function detectYearHeaderBlocks(rows) {
    for (let r = 0; r < Math.min(rows.length, 15); r++) {
      const row = rows[r] || [];
      const yearCols = [];
      for (let c = 0; c < row.length; c++) {
        const cell = row[c];
        if (cell === null || cell === undefined || cell === '') continue;
        const match = String(cell).trim().match(/^(20\d{2})(?:\.0+)?$/);
        if (match) {
          yearCols.push({ year: Number(match[1]), col: c });
        }
      }
      if (yearCols.length >= 2) {
        const blocks = {};
        for (let i = 0; i < yearCols.length; i++) {
          const current = yearCols[i];
          const nextCol = i + 1 < yearCols.length ? yearCols[i + 1].col - 1 : (rows[r + 1]?.length || current.col + 4) - 1;
          blocks[current.year] = {
            yearRowIndex: r,
            headerRowIndex: r + 1,
            startCol: current.col,
            endCol: nextCol
          };
        }
        return blocks;
      }
    }
    return null;
  }

  /**
   * Mencari indeks kolom berdasarkan label header pada rentang kolom tertentu.
   */
  function findColumnMapping(headerRow, startCol, endCol) {
    const map = {
      kecamatan: 0,
      mikro: -1,
      kecil: -1,
      menengah: -1,
      total: -1
    };

    for (let c = 0; c < headerRow.length; c++) {
      const text = String(headerRow[c] || '').trim().toLowerCase();
      if (text.includes('kecamatan') || text === 'wilayah' || text === 'nama kecamatan') {
        map.kecamatan = c;
        break;
      }
    }

    for (let c = startCol; c <= endCol; c++) {
      const text = String(headerRow[c] || '').trim().toLowerCase();
      if (!text) continue;
      if (text.includes('mikro') || text.includes('micro')) map.mikro = c;
      else if (text.includes('kecil')) map.kecil = c;
      else if (text.includes('menengah')) map.menengah = c;
      else if (text.includes('jumlah') || text.includes('total') || text.includes('umkm')) map.total = c;
    }

    // Fallback jika kolom jumlah tidak diberi label eksplisit pada blok 4 kolom (Mikro, Kecil, Menengah, Jumlah)
    if (map.total === -1 && endCol >= startCol) {
      map.total = endCol;
    }

    return map;
  }

  /**
   * Membaca data satu tahun tertentu secara terpisah dari workbook SheetJS.
   * Mendukung format file multi-tahun maupun file terpisah per tahun.
   */
  function extractYearDatasetFromWorkbook(workbook, targetYear) {
    if (!workbook || !workbook.SheetNames || workbook.SheetNames.length === 0) {
      throw new Error('Workbook Excel kosong atau tidak memiliki sheet.');
    }

    // Cari sheet yang relevan; prioritaskan sheet bernama tahun jika ada
    const matchingSheetName =
      workbook.SheetNames.find((s) => s.includes(String(targetYear))) ||
      workbook.SheetNames[0];

    const worksheet = workbook.Sheets[matchingSheetName];
    const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: null, raw: true });
    if (!rows || rows.length === 0) {
      return new Map();
    }

    const blocks = detectYearHeaderBlocks(rows);
    let dataStartRow = 0;
    let colMap = null;

    if (blocks && blocks[targetYear]) {
      const blk = blocks[targetYear];
      const headerRow = rows[blk.headerRowIndex] || [];
      colMap = findColumnMapping(headerRow, blk.startCol, blk.endCol);
      dataStartRow = blk.headerRowIndex + 1;
    } else {
      // Format file Excel satu tahun (header tunggal)
      let headerRowIndex = -1;
      for (let r = 0; r < Math.min(rows.length, 15); r++) {
        const row = rows[r] || [];
        const hasKec = row.some((cell) => String(cell || '').toLowerCase().includes('kecamatan'));
        if (hasKec) {
          headerRowIndex = r;
          break;
        }
      }
      if (headerRowIndex === -1) headerRowIndex = 0;
      const headerRow = rows[headerRowIndex] || [];
      colMap = findColumnMapping(headerRow, 0, headerRow.length - 1);

      // Jika file tunggal memiliki kolom eksplisit seperti "2023" / "Jumlah 2023"
      for (let c = 0; c < headerRow.length; c++) {
        const h = String(headerRow[c] || '').toLowerCase();
        if (h.includes(String(targetYear))) {
          colMap.total = c;
          break;
        }
      }
      dataStartRow = headerRowIndex + 1;
    }

    const yearMap = new Map();

    for (let r = dataStartRow; r < rows.length; r++) {
      const row = rows[r];
      if (!row) continue;

      const rawName = row[colMap.kecamatan];
      const displayName = toDisplayKecamatanName(rawName);
      const normName = normalizeKecamatanName(displayName);

      if (!displayName || isIgnoredRowName(normName)) {
        // Berhenti jika masuk bagian sumber / catatan kaki setelah data kecamatan
        if (normName.startsWith('sumber') || normName.startsWith('kabupaten')) {
          continue;
        }
        continue;
      }

      const mikro = colMap.mikro >= 0 ? parseNumericCell(row[colMap.mikro]) : null;
      const kecil = colMap.kecil >= 0 ? parseNumericCell(row[colMap.kecil]) : null;
      const menengah = colMap.menengah >= 0 ? parseNumericCell(row[colMap.menengah]) : null;
      let total = colMap.total >= 0 ? parseNumericCell(row[colMap.total]) : null;

      // Jika sel total kosong tetapi komponen Mikro/Kecil/Menengah tersedia, hitung penjumlahan komponennya
      if (total === null && (mikro !== null || kecil !== null || menengah !== null)) {
        total = (mikro || 0) + (kecil || 0) + (menengah || 0);
      }

      // Lewati baris non-data (misal baris tanda tangan atau teks tanpa nilai numerik sama sekali)
      if (total === null && mikro === null && kecil === null && menengah === null) {
        continue;
      }

      yearMap.set(normName, {
        name: displayName,
        normName,
        mikro: mikro ?? 0,
        kecil: kecil ?? 0,
        menengah: menengah ?? 0,
        total: total ?? 0,
        hasValidTotal: total !== null
      });
    }

    return yearMap;
  }

  /**
   * Menggabungkan dataset tahun 2023 dan tahun 2024 berdasarkan nama kecamatan.
   */
  function mergeYearDatasets(map2023, map2024) {
    const orderedKeys = [];
    for (const key of map2023.keys()) {
      orderedKeys.push(key);
    }
    for (const key of map2024.keys()) {
      if (!map2023.has(key)) orderedKeys.push(key);
    }

    const records = orderedKeys.map((key, idx) => {
      const r23 = map2023.get(key);
      const r24 = map2024.get(key);

      const name = (r24 && r24.name) || (r23 && r23.name) || key;
      const total2023 = r23 ? r23.total : 0;
      const total2024 = r24 ? r24.total : 0;
      const diff = total2024 - total2023;

      let growthPct = null;
      let growthNote = '';
      if (total2023 === 0) {
        growthPct = null;
        growthNote = total2024 > 0 ? 'Data 2023 bernilai 0' : '0,00%';
      } else {
        growthPct = (diff / total2023) * 100;
        growthNote = formatPercent(growthPct);
      }

      return {
        originalIndex: idx,
        normName: key,
        name,
        total2023,
        total2024,
        mikro2023: r23 ? r23.mikro : 0,
        kecil2023: r23 ? r23.kecil : 0,
        menengah2023: r23 ? r23.menengah : 0,
        mikro2024: r24 ? r24.mikro : 0,
        kecil2024: r24 ? r24.kecil : 0,
        menengah2024: r24 ? r24.menengah : 0,
        diff,
        growthPct,
        growthNote
      };
    });

    return records;
  }

  /**
   * Menghitung statistik keseluruhan dan ringkasan analisis otomatis.
   */
  function computeSummary(records) {
    if (!records || records.length === 0) {
      return {
        count: 0,
        total2023: 0,
        total2024: 0,
        totalDiff: 0,
        totalGrowthPct: null,
        avg2023: 0,
        avg2024: 0,
        highest2024: null,
        lowest2024: null,
        highest2023: null,
        lowest2023: null,
        topGrowthByDiff: null,
        topGrowthByPct: null,
        lowestGrowthOrDecline: null,
        hasDecline: false
      };
    }

    const total2023 = records.reduce((sum, r) => sum + r.total2023, 0);
    const total2024 = records.reduce((sum, r) => sum + r.total2024, 0);
    const totalDiff = total2024 - total2023;
    const totalGrowthPct = total2023 === 0 ? null : (totalDiff / total2023) * 100;

    const by2024Desc = [...records].sort((a, b) => b.total2024 - a.total2024);
    const by2023Desc = [...records].sort((a, b) => b.total2023 - a.total2023);
    const byDiffDesc = [...records].sort((a, b) => b.diff - a.diff);
    const withPct = records.filter((r) => r.growthPct !== null);
    const byPctDesc = [...withPct].sort((a, b) => b.growthPct - a.growthPct);

    const minDiffRecord = byDiffDesc[byDiffDesc.length - 1];
    const hasDecline = minDiffRecord && minDiffRecord.diff < 0;

    return {
      count: records.length,
      total2023,
      total2024,
      totalDiff,
      totalGrowthPct,
      avg2023: total2023 / records.length,
      avg2024: total2024 / records.length,
      highest2024: by2024Desc[0],
      lowest2024: by2024Desc[by2024Desc.length - 1],
      highest2023: by2023Desc[0],
      lowest2023: by2023Desc[by2023Desc.length - 1],
      topGrowthByDiff: byDiffDesc[0],
      topGrowthByPct: byPctDesc[0] || byDiffDesc[0],
      lowestGrowthOrDecline: minDiffRecord,
      hasDecline
    };
  }

  async function fetchArrayBufferSafe(url) {
    const response = await fetch(encodeURI(url));
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} saat mengakses ${url}`);
    }
    return await response.arrayBuffer();
  }

  /**
   * Memuat data Excel tahun 2023 dan 2024.
   * Mencoba file terpisah (umkm_2023.xlsx & umkm_2024.xlsx) terlebih dahulu jika tersedia,
   * atau membaca file gabungan resmi dan memproses 2023 & 2024 secara terpisah.
   */
  async function loadExcelFromServer() {
    if (typeof XLSX === 'undefined') {
      throw new Error('Library SheetJS (XLSX) belum termuat. Periksa koneksi internet / CDN.');
    }

    let map2023 = null;
    let map2024 = null;
    let sourceLabel = '';

    // 1. Jika mode 'separate', baca dua file terpisah umkm_2023.xlsx dan umkm_2024.xlsx
    if (DATA_CONFIG.excelMode === 'separate') {
      const [buf23, buf24] = await Promise.all([
        fetchArrayBufferSafe(DATA_CONFIG.excelSources.separate2023),
        fetchArrayBufferSafe(DATA_CONFIG.excelSources.separate2024)
      ]);
      const wb23 = XLSX.read(buf23, { type: 'array' });
      const wb24 = XLSX.read(buf24, { type: 'array' });
      map2023 = extractYearDatasetFromWorkbook(wb23, 2023);
      map2024 = extractYearDatasetFromWorkbook(wb24, 2024);
      sourceLabel = 'umkm_2023.xlsx & umkm_2024.xlsx';
    } else {
      // 2. Gunakan file Excel gabungan resmi di folder data/ dan baca 2023 & 2024 secara terpisah
      const candidates = [
        DATA_CONFIG.excelSources.combinedFile,
        '2.17-67.jumlah-usaha-menurut-kecamatan-dan-kelompok-di-kabupaten-rembang_.xlsx'
      ];

      let lastErr = null;
      for (const path of candidates) {
        try {
          const buf = await fetchArrayBufferSafe(path);
          const wb = XLSX.read(buf, { type: 'array' });
          // Tetap membaca data tahun 2023 dan 2024 secara terpisah lalu menggabungkannya
          map2023 = extractYearDatasetFromWorkbook(wb, 2023);
          map2024 = extractYearDatasetFromWorkbook(wb, 2024);
          sourceLabel = path.split('/').pop();
          break;
        } catch (err) {
          lastErr = err;
        }
      }

      if (!map2023 || !map2024) {
        throw lastErr || new Error('File Excel UMKM tidak ditemukan di folder data/.');
      }
    }

    const records = mergeYearDatasets(map2023, map2024);
    const summary = computeSummary(records);

    return {
      records,
      summary,
      sourceLabel
    };
  }

  /**
   * Memuat file Excel yang diunggah manual oleh pengguna melalui antarmuka web.
   */
  async function loadExcelFromFiles(fileList) {
    if (typeof XLSX === 'undefined') {
      throw new Error('Library SheetJS (XLSX) belum termuat.');
    }
    const files = Array.from(fileList || []);
    if (files.length === 0) {
      throw new Error('Tidak ada file Excel yang dipilih.');
    }

    let map2023 = null;
    let map2024 = null;
    let sourceLabel = files.map((f) => f.name).join(' & ');

    if (files.length === 1) {
      const buf = await files[0].arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      map2023 = extractYearDatasetFromWorkbook(wb, 2023);
      map2024 = extractYearDatasetFromWorkbook(wb, 2024);
    } else {
      const f23 = files.find((f) => f.name.includes('2023')) || files[0];
      const f24 = files.find((f) => f.name.includes('2024')) || files[1];
      const [buf23, buf24] = await Promise.all([f23.arrayBuffer(), f24.arrayBuffer()]);
      const wb23 = XLSX.read(buf23, { type: 'array' });
      const wb24 = XLSX.read(buf24, { type: 'array' });
      map2023 = extractYearDatasetFromWorkbook(wb23, 2023);
      map2024 = extractYearDatasetFromWorkbook(wb24, 2024);
    }

    const records = mergeYearDatasets(map2023, map2024);
    const summary = computeSummary(records);
    return { records, summary, sourceLabel };
  }

  /**
   * Memuat GeoJSON dari folder map/.
   */
  async function loadGeoJSON() {
    const fetchJson = async (url) => {
      const res = await fetch(encodeURI(url));
      if (!res.ok) throw new Error(`HTTP ${res.status} saat memuat ${url}`);
      return await res.json();
    };

    const umkmGeoJSON = await fetchJson(DATA_CONFIG.geojsonSources.umkmLayer);
    let boundaryGeoJSON = null;
    try {
      boundaryGeoJSON = await fetchJson(DATA_CONFIG.geojsonSources.boundaryLayer);
    } catch (_e) {
      boundaryGeoJSON = null;
    }

    return { umkmGeoJSON, boundaryGeoJSON };
  }

  /**
   * Mengambil nama kecamatan dari properti fitur GeoJSON secara dinamis.
   */
  function getFeatureKecamatanName(properties) {
    if (!properties) return '';
    for (const key of DATA_CONFIG.kecamatanPropertyCandidates) {
      if (properties[key] !== undefined && properties[key] !== null && String(properties[key]).trim() !== '') {
        return String(properties[key]).trim();
      }
    }
    return '';
  }

  /**
   * Melakukan Attribute Join antara fitur GeoJSON (QGIS) dan data hasil pembacaan Excel.
   */
  function joinGeoJSONWithExcel(geojson, records) {
    if (!geojson || !Array.isArray(geojson.features)) return geojson;

    const recordMap = new Map();
    (records || []).forEach((rec) => {
      recordMap.set(rec.normName, rec);
    });

    const enrichedFeatures = geojson.features.map((feature) => {
      const props = feature.properties || {};
      const geoName = getFeatureKecamatanName(props);
      const normGeoName = normalizeKecamatanName(geoName);
      const excelMatch = recordMap.get(normGeoName) || null;

      return {
        ...feature,
        properties: {
          ...props,
          _joined: excelMatch
            ? { ...excelMatch, geoName, matched: true }
            : {
                name: geoName || 'Tidak Diketahui',
                geoName,
                normName: normGeoName,
                total2023: null,
                total2024: null,
                diff: null,
                growthPct: null,
                growthNote: 'Data Excel tidak ditemukan',
                matched: false
              }
        }
      };
    });

    return {
      ...geojson,
      features: enrichedFeatures
    };
  }

  return {
    formatNumber,
    formatSignedNumber,
    formatPercent,
    normalizeKecamatanName,
    computeSummary,
    loadExcelFromServer,
    loadExcelFromFiles,
    loadGeoJSON,
    joinGeoJSONWithExcel,
    getFeatureKecamatanName
  };
})();
