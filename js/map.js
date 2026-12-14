/**
 * map.js
 * Modul peta interaktif WebGIS menggunakan Leaflet.js dan GeoJSON hasil ekspor QGIS.
 */

const MapModule = (() => {
  let mapInstance = null;
  let umkmLayer = null;
  let boundaryLayer = null;
  let legendControl = null;
  let activeBasemap = null;
  let joinedGeoJSON = null;
  let boundaryGeoJSON = null;
  let activeYear = 2024;
  let selectedNormName = null;
  let layerByNormName = new Map();
  let needsInitialFit = false;

  // Gradasi biru 5 kelas (sesuai ketentuan warna gradasi biru untuk tingkat persebaran UMKM)
  const BLUE_PALETTE = [
    '#dbeafe', // Kelas 1 (Terendah)
    '#93c5fd', // Kelas 2
    '#3b82f6', // Kelas 3
    '#1d4ed8', // Kelas 4
    '#0f294a'  // Kelas 5 (Tertinggi)
  ];

  const BASEMAPS = {
    osm: {
      url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '&copy; OpenStreetMap contributors'
    },
    light: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      attribution: '&copy; Esri World Light Gray'
    },
    satellite: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      attribution: '&copy; Esri World Imagery'
    }
  };

  function getActiveValue(joinedData, year) {
    if (!joinedData || !joinedData.matched) return null;
    return year === 2023 ? joinedData.total2023 : joinedData.total2024;
  }

  /**
   * Menentukan 5 kelas gradasi biru secara adaptif (mendukung skala bawaan Rembang maupun file Excel pengganti).
   */
  function computeClassBreaks(year) {
    if (!joinedGeoJSON || !joinedGeoJSON.features) return [];

    const values = joinedGeoJSON.features
      .map((f) => getActiveValue(f.properties?._joined, year))
      .filter((v) => v !== null && v !== undefined && Number.isFinite(v));

    if (values.length === 0) return [];

    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);

    // Gunakan kelas rapi seperti konfigurasi QGIS asli bila rentang sesuai data Kab. Rembang
    if (minVal >= 0 && maxVal > 12000 && maxVal <= 60000) {
      return [
        { min: 0, max: 4000, color: BLUE_PALETTE[0], label: '≤ 4.000' },
        { min: 4001, max: 8000, color: BLUE_PALETTE[1], label: '4.001 – 8.000' },
        { min: 8001, max: 12000, color: BLUE_PALETTE[2], label: '8.001 – 12.000' },
        { min: 12001, max: 16000, color: BLUE_PALETTE[3], label: '12.001 – 16.000' },
        { min: 16001, max: Infinity, color: BLUE_PALETTE[4], label: '> 16.000' }
      ];
    }

    // Dinamis untuk dataset pengganti dengan rentang berbeda
    if (maxVal === minVal) {
      return [
        { min: 0, max: Infinity, color: BLUE_PALETTE[2], label: DataModule.formatNumber(maxVal) }
      ];
    }

    const step = (maxVal - minVal) / 5;
    const classes = [];
    for (let i = 0; i < 5; i++) {
      const low = i === 0 ? Math.floor(minVal) : Math.floor(minVal + step * i) + 1;
      const high = i === 4 ? Infinity : Math.floor(minVal + step * (i + 1));
      const label = i === 4
        ? `> ${DataModule.formatNumber(low - 1)}`
        : `${DataModule.formatNumber(low)} – ${DataModule.formatNumber(high)}`;
      classes.push({ min: low, max: high, color: BLUE_PALETTE[i], label });
    }
    return classes;
  }

  function getColorForValue(val, breaks) {
    if (val === null || val === undefined || Number.isNaN(val)) {
      return '#cbd5e1';
    }
    for (const cls of breaks) {
      if (val >= cls.min && val <= cls.max) {
        return cls.color;
      }
    }
    return BLUE_PALETTE[BLUE_PALETTE.length - 1];
  }

  function initMap() {
    if (mapInstance) return mapInstance;

    mapInstance = L.map('map', {
      center: [-6.75, 111.42],
      zoom: 11,
      minZoom: 9,
      maxZoom: 16,
      zoomControl: true
    });

    setBasemap('osm');
    addLegendControl();
    return mapInstance;
  }

  function setBasemap(key) {
    if (!mapInstance) return;
    const cfg = BASEMAPS[key] || BASEMAPS.light;
    if (activeBasemap) {
      mapInstance.removeLayer(activeBasemap);
    }
    activeBasemap = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 18
    }).addTo(mapInstance);
  }

  function addLegendControl() {
    if (legendControl) {
      mapInstance.removeControl(legendControl);
    }
    legendControl = L.control({ position: 'bottomright' });
    legendControl.onAdd = () => {
      const div = L.DomUtil.create('div', 'leaflet-control-legend');
      div.id = 'leaflet-map-legend';
      return div;
    };
    legendControl.addTo(mapInstance);
  }

  function buildPopupHtml(joined) {
    if (!joined || !joined.matched) {
      return `
        <div class="popup-card">
          <div class="popup-header">
            <small>Kecamatan</small>
            <strong>${joined?.geoName || 'Tidak Diketahui'}</strong>
          </div>
          <p style="font-size:0.84rem;color:#64748b;">Data UMKM dari Excel belum tersedia untuk kecamatan ini.</p>
        </div>
      `;
    }

    const diffClass = joined.diff > 0 ? 'badge-up' : joined.diff < 0 ? 'badge-down' : 'badge-flat';
    const mikroActive = activeYear === 2023 ? joined.mikro2023 : joined.mikro2024;
    const kecilActive = activeYear === 2023 ? joined.kecil2023 : joined.kecil2024;
    const menengahActive = activeYear === 2023 ? joined.menengah2023 : joined.menengah2024;

    return `
      <div class="popup-card">
        <div class="popup-header">
          <small>Kecamatan &bull; Kab. Rembang</small>
          <strong>${joined.name}</strong>
        </div>
        <table class="popup-table">
          <tr>
            <td>UMKM Tahun 2023</td>
            <td>${DataModule.formatNumber(joined.total2023)}</td>
          </tr>
          <tr>
            <td>UMKM Tahun 2024</td>
            <td>${DataModule.formatNumber(joined.total2024)}</td>
          </tr>
          <tr>
            <td>Selisih (2024 &minus; 2023)</td>
            <td><span class="badge-diff ${diffClass}">${DataModule.formatSignedNumber(joined.diff)}</span></td>
          </tr>
          <tr>
            <td>Pertumbuhan</td>
            <td><span class="badge-diff ${diffClass}">${DataModule.formatPercent(joined.growthPct)}</span></td>
          </tr>
          <tr>
            <td colspan="2" style="padding-top:0.5rem;font-size:0.75rem;color:#475569;text-align:left;font-weight:500;">
              Rincian ${activeYear}: Mikro ${DataModule.formatNumber(mikroActive)} &bull; Kecil ${DataModule.formatNumber(kecilActive)} &bull; Menengah ${DataModule.formatNumber(menengahActive)}
            </td>
          </tr>
        </table>
      </div>
    `;
  }

  function updateSelectedSidebar(joined) {
    const container = document.getElementById('map-selected-content');
    if (!container) return;

    if (!joined) {
      container.className = 'selected-empty';
      container.innerHTML = 'Belum ada kecamatan dipilih. Klik poligon kecamatan di peta.';
      return;
    }

    const diffClass = joined.diff > 0 ? 'badge-up' : joined.diff < 0 ? 'badge-down' : 'badge-flat';
    container.className = 'selected-kec-card';
    container.innerHTML = `
      <div class="selected-kec-name">${joined.name}</div>
      <div class="selected-row">
        <span>UMKM Tahun 2023</span>
        <strong>${DataModule.formatNumber(joined.total2023)}</strong>
      </div>
      <div class="selected-row">
        <span>UMKM Tahun 2024</span>
        <strong>${DataModule.formatNumber(joined.total2024)}</strong>
      </div>
      <div class="selected-row">
        <span>Selisih</span>
        <span class="badge-diff ${diffClass}">${DataModule.formatSignedNumber(joined.diff)}</span>
      </div>
      <div class="selected-row">
        <span>Pertumbuhan</span>
        <span class="badge-diff ${diffClass}">${DataModule.formatPercent(joined.growthPct)}</span>
      </div>
    `;
  }

  function renderLegends(breaks) {
    // 1. Kontrol legenda di atas peta Leaflet
    const mapLegendEl = document.getElementById('leaflet-map-legend');
    if (mapLegendEl) {
      const rowsHtml = breaks
        .map((cls) => `
          <div class="lc-row">
            <span class="lc-box" style="background:${cls.color}"></span>
            <span>${cls.label}</span>
          </div>
        `)
        .join('');
      mapLegendEl.innerHTML = `
        <h4>Jumlah UMKM (${activeYear})</h4>
        ${rowsHtml}
      `;
    }

    // 2. Legenda di sidebar dengan jumlah kecamatan pada tiap kelas
    const sideLegendEl = document.getElementById('map-legend-list');
    const subEl = document.getElementById('legend-subtitle');
    if (subEl) subEl.textContent = `Klasifikasi Jumlah UMKM Tahun ${activeYear}`;

    if (sideLegendEl && joinedGeoJSON) {
      const values = joinedGeoJSON.features.map((f) => getActiveValue(f.properties?._joined, activeYear));
      sideLegendEl.innerHTML = breaks
        .map((cls) => {
          const count = values.filter((v) => v !== null && v >= cls.min && v <= cls.max).length;
          return `
            <div class="legend-item">
              <div class="legend-left">
                <span class="legend-swatch" style="background:${cls.color}"></span>
                <span>${cls.label}</span>
              </div>
              <strong>${count} kec.</strong>
            </div>
          `;
        })
        .join('');
    }
  }

  function updateSidebarStats() {
    const badgeEl = document.getElementById('map-active-year-badge');
    const yearEl = document.getElementById('map-kpi-year');
    const totalEl = document.getElementById('map-kpi-total');
    const avgEl = document.getElementById('map-kpi-avg');

    if (badgeEl) badgeEl.textContent = `Menampilkan Data Tahun ${activeYear}`;
    if (yearEl) yearEl.textContent = String(activeYear);

    if (!joinedGeoJSON) return;
    const vals = joinedGeoJSON.features
      .map((f) => getActiveValue(f.properties?._joined, activeYear))
      .filter((v) => v !== null);

    if (vals.length === 0) {
      if (totalEl) totalEl.textContent = '-';
      if (avgEl) avgEl.textContent = '-';
      return;
    }

    const total = vals.reduce((a, b) => a + b, 0);
    const avg = total / vals.length;
    if (totalEl) totalEl.textContent = DataModule.formatNumber(total);
    if (avgEl) avgEl.textContent = DataModule.formatNumber(avg);
  }

  function populateKecamatanDropdown() {
    const select = document.getElementById('map-kecamatan-select');
    if (!select || !joinedGeoJSON) return;

    const current = select.value;
    const names = joinedGeoJSON.features
      .map((f) => f.properties?._joined?.name || DataModule.getFeatureKecamatanName(f.properties))
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, 'id'));

    select.innerHTML = '<option value="">-- Seluruh Kabupaten Rembang --</option>';
    names.forEach((name) => {
      const opt = document.createElement('option');
      opt.value = DataModule.normalizeKecamatanName(name);
      opt.textContent = name;
      select.appendChild(opt);
    });
    if (current) select.value = current;
  }

  function renderLayers(fitToBounds = false) {
    if (!mapInstance || !joinedGeoJSON) return;

    const breaks = computeClassBreaks(activeYear);
    const showLabels = document.getElementById('toggle-map-labels')?.checked ?? true;
    const showAdmin = document.getElementById('toggle-admin-boundary')?.checked ?? true;

    if (umkmLayer) {
      mapInstance.removeLayer(umkmLayer);
    }
    if (boundaryLayer) {
      mapInstance.removeLayer(boundaryLayer);
    }

    layerByNormName.clear();

    umkmLayer = L.geoJSON(joinedGeoJSON, {
      style: (feature) => {
        const joined = feature.properties?._joined;
        const val = getActiveValue(joined, activeYear);
        const isSelected = selectedNormName && joined?.normName === selectedNormName;
        return {
          fillColor: getColorForValue(val, breaks),
          weight: isSelected ? 3 : 1.4,
          opacity: 1,
          color: isSelected ? '#10b981' : '#ffffff',
          fillOpacity: 0.84
        };
      },
      onEachFeature: (feature, layer) => {
        const joined = feature.properties?._joined;
        if (joined?.normName) {
          layerByNormName.set(joined.normName, layer);
        }

        layer.bindPopup(() => buildPopupHtml(feature.properties?._joined), {
          maxWidth: 300
        });

        if (showLabels && joined?.name) {
          layer.bindTooltip(joined.name, {
            permanent: true,
            direction: 'center',
            className: 'kecamatan-label-tooltip'
          });
        }

        layer.on({
          mouseover: (e) => {
            const target = e.target;
            target.setStyle({
              weight: 3,
              color: '#10b981',
              fillOpacity: 0.94
            });
            target.bringToFront();
          },
          mouseout: (e) => {
            if (umkmLayer) {
              umkmLayer.resetStyle(e.target);
            }
          },
          click: (e) => {
            const j = e.target.feature.properties?._joined;
            selectedNormName = j?.normName || null;
            updateSelectedSidebar(j);
            const selectEl = document.getElementById('map-kecamatan-select');
            if (selectEl && j?.normName) selectEl.value = j.normName;
            umkmLayer.setStyle((f) => {
              const fj = f.properties?._joined;
              const val = getActiveValue(fj, activeYear);
              const isSel = selectedNormName && fj?.normName === selectedNormName;
              return {
                fillColor: getColorForValue(val, breaks),
                weight: isSel ? 3 : 1.4,
                opacity: 1,
                color: isSel ? '#10b981' : '#ffffff',
                fillOpacity: 0.84
              };
            });
          }
        });
      }
    }).addTo(mapInstance);

    if (showAdmin && boundaryGeoJSON) {
      boundaryLayer = L.geoJSON(boundaryGeoJSON, {
        interactive: false,
        style: {
          fill: false,
          color: '#0f294a',
          weight: 1.1,
          opacity: 0.65,
          dashArray: '4 3'
        }
      }).addTo(mapInstance);
    }

    if (fitToBounds && umkmLayer.getBounds().isValid()) {
      const container = mapInstance.getContainer();
      if (container && container.clientWidth > 0 && container.clientHeight > 0) {
        mapInstance.fitBounds(umkmLayer.getBounds(), { padding: [20, 20] });
        needsInitialFit = false;
      } else {
        needsInitialFit = true;
      }
    }

    renderLegends(breaks);
    updateSidebarStats();

    if (selectedNormName && layerByNormName.has(selectedNormName)) {
      const selLayer = layerByNormName.get(selectedNormName);
      updateSelectedSidebar(selLayer.feature.properties?._joined);
    }
  }

  function setData(enrichedUmkmGeoJSON, adminGeoJSON) {
    joinedGeoJSON = enrichedUmkmGeoJSON;
    boundaryGeoJSON = adminGeoJSON;

    initMap();
    populateKecamatanDropdown();
    renderLayers(true);

    const overlay = document.getElementById('map-empty-overlay');
    if (overlay) overlay.classList.add('hidden');
  }

  function setYear(year) {
    activeYear = Number(year) === 2023 ? 2023 : 2024;
    document.querySelectorAll('[data-map-year]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.mapYear) === activeYear);
    });
    if (joinedGeoJSON) {
      renderLayers(false);
      // Segarkan popup yang sedang terbuka
      layerByNormName.forEach((layer) => {
        if (layer.isPopupOpen()) {
          layer.setPopupContent(buildPopupHtml(layer.feature.properties?._joined));
        }
      });
    }
  }

  function focusKecamatan(normName) {
    if (!mapInstance || !umkmLayer) return;
    if (!normName) {
      selectedNormName = null;
      updateSelectedSidebar(null);
      resetView();
      return;
    }

    const targetLayer = layerByNormName.get(normName);
    if (targetLayer) {
      selectedNormName = normName;
      renderLayers(false);
      const updatedLayer = layerByNormName.get(normName);
      if (updatedLayer) {
        mapInstance.fitBounds(updatedLayer.getBounds(), { padding: [45, 45] });
        updatedLayer.openPopup();
        updateSelectedSidebar(updatedLayer.feature.properties?._joined);
      }
    }
  }

  function resetView() {
    if (mapInstance && umkmLayer && umkmLayer.getBounds().isValid()) {
      mapInstance.fitBounds(umkmLayer.getBounds(), { padding: [20, 20] });
    }
  }

  function showError(message) {
    const overlay = document.getElementById('map-empty-overlay');
    const textEl = document.getElementById('map-error-text');
    if (textEl) textEl.textContent = message;
    if (overlay) overlay.classList.remove('hidden');
  }

  function refreshSize() {
    if (mapInstance) {
      setTimeout(() => {
        mapInstance.invalidateSize();
        if (needsInitialFit && umkmLayer && umkmLayer.getBounds().isValid()) {
          mapInstance.fitBounds(umkmLayer.getBounds(), { padding: [20, 20] });
          needsInitialFit = false;
        }
      }, 120);
    }
  }

  function bindEvents() {
    document.querySelectorAll('[data-map-year]').forEach((btn) => {
      btn.addEventListener('click', () => setYear(btn.dataset.mapYear));
    });

    const basemapSelect = document.getElementById('map-basemap-select');
    if (basemapSelect) {
      basemapSelect.addEventListener('change', (e) => setBasemap(e.target.value));
    }

    const kecSelect = document.getElementById('map-kecamatan-select');
    if (kecSelect) {
      kecSelect.addEventListener('change', (e) => focusKecamatan(e.target.value));
    }

    const adminToggle = document.getElementById('toggle-admin-boundary');
    if (adminToggle) {
      adminToggle.addEventListener('change', () => renderLayers(false));
    }

    const labelToggle = document.getElementById('toggle-map-labels');
    if (labelToggle) {
      labelToggle.addEventListener('change', () => renderLayers(false));
    }

    const resetBtn = document.getElementById('btn-reset-map');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        const kecEl = document.getElementById('map-kecamatan-select');
        if (kecEl) kecEl.value = '';
        selectedNormName = null;
        updateSelectedSidebar(null);
        renderLayers(false);
        resetView();
      });
    }
  }

  return {
    initMap,
    setData,
    setYear,
    showError,
    refreshSize,
    bindEvents
  };
})();
