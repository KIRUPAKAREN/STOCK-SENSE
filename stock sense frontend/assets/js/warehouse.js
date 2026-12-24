/**
 * StockSense ERP - Centralized Warehouse Management Module
 */
(function () {
  'use strict';

  const user = StockSenseNav.initLayout('warehouse');
  if (!user) return;

  const SEC_CODE_MAP = {
    'Raw Material Section': 'RM-SEC',
    'Trading Goods Section': 'TG-SEC',
    'Semi-Finished Goods Section': 'SFG-SEC',
    'Finished Goods Section': 'FG-SEC'
  };

  function getLocationStats(state) {
    return state.locations.map((loc) => {
      const mappedItems = state.items.filter((it) => it.location === loc.code);
      let currentQty = 0;
      mappedItems.forEach((it) => {
        currentQty += StockSenseData.getItemStock(it.code, state).current;
      });
      return { ...loc, mappedItems, currentQty };
    });
  }

  function renderWarehouse() {
    const state = StockSenseData.loadState();
    const locStats = getLocationStats(state);
    const totalLocs = locStats.length;
    const occupiedLocs = locStats.filter((l) => l.currentQty > 0).length;
    const totalCap = locStats.reduce((s, l) => s + (Number(l.capacity) || 0), 0);
    const totalUsed = locStats.reduce((s, l) => s + l.currentQty, 0);
    const availCap = Math.max(0, totalCap - totalUsed);

    document.getElementById('whKpiCards').innerHTML = [
      { label: 'Logical Storage Sections', val: 4, sub: 'Inside 1 Physical Warehouse', icon: 'bi-grid-1x2', color: 'navy' },
      { label: 'Total Storage Locations', val: totalLocs, sub: 'Configured Rack/Shelf/Bin', icon: 'bi-geo-alt', color: 'blue' },
      { label: 'Occupied Locations', val: occupiedLocs, sub: `${totalLocs - occupiedLocs} Empty Bins`, icon: 'bi-box2-fill', color: 'amber' },
      { label: 'Available Capacity', val: StockSenseApp.formatNumber(availCap), sub: `Of ${StockSenseApp.formatNumber(totalCap)} Total Units`, icon: 'bi-hdd-stack', color: 'green' }
    ].map((k) => `
      <div class="col-sm-6 col-xl-3">
        <div class="ss-kpi-card">
          <div>
            <div class="ss-kpi-label">${k.label}</div>
            <div class="ss-kpi-value">${k.val}</div>
            <div class="ss-kpi-sub">${k.sub}</div>
          </div>
          <div class="ss-kpi-icon ${k.color}"><i class="bi ${k.icon}"></i></div>
        </div>
      </div>
    `).join('');

    // 4 Sections Summary
    document.getElementById('whSectionsRow').innerHTML = StockSenseData.WAREHOUSE_SECTIONS.map((sec) => {
      const secLocs = locStats.filter((l) => l.section === sec.name);
      const secQty = secLocs.reduce((s, l) => s + l.currentQty, 0);
      const secCap = secLocs.reduce((s, l) => s + l.capacity, 0) || 1;
      const pct = Math.min(100, Math.round((secQty / secCap) * 100));
      return `
        <div class="col-md-6 col-xl-3">
          <div class="ss-card mb-0 h-100">
            <div class="ss-card-body">
              <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="badge bg-primary-subtle text-primary">${sec.id}</span>
                <span class="small text-muted">${secLocs.length} Bins</span>
              </div>
              <h6 class="fw-bold mb-1">${sec.name}</h6>
              <div class="small text-muted mb-2">Stock: <strong>${StockSenseApp.formatNumber(secQty)}</strong> / ${StockSenseApp.formatNumber(secCap)} cap</div>
              <div class="progress ss-progress-thin">
                <div class="progress-bar bg-primary" style="width: ${pct}%"></div>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    // Locations Table
    const secFilter = document.getElementById('whSecFilter').value;
    const filteredLocs = locStats.filter((l) => !secFilter || l.section === secFilter);
    document.getElementById('whLocationsBody').innerHTML = filteredLocs.map((l) => `
      <tr>
        <td class="fw-semibold">${l.id}</td>
        <td>${StockSenseApp.escapeHtml(l.section)}</td>
        <td>${l.rack}</td>
        <td>${l.shelf}</td>
        <td>${l.bin}</td>
        <td><code>${StockSenseApp.escapeHtml(l.code)}</code></td>
        <td class="small">${l.mappedItems.map((i) => i.code).join(', ') || '<span class="text-muted">Unassigned</span>'}</td>
        <td class="text-end fw-bold">${StockSenseApp.formatNumber(l.currentQty)}</td>
        <td class="text-end">${StockSenseApp.formatNumber(l.capacity)}</td>
        <td>${StockSenseApp.statusBadge(l.currentQty > 0 ? 'Active' : 'Empty')}</td>
      </tr>
    `).join('');

    // Transfer History
    const transfers = [...state.transactions].reverse().filter((t) => t.type === 'Internal Transfer');
    document.getElementById('whTransferHistoryBody').innerHTML = transfers.map((t) => `
      <tr>
        <td class="fw-semibold">${t.id}</td>
        <td>${t.itemCode}</td>
        <td class="text-end fw-bold">${t.qty}</td>
        <td><code>${StockSenseApp.escapeHtml(t.source)}</code></td>
        <td><code>${StockSenseApp.escapeHtml(t.destination)}</code></td>
        <td>${t.date}</td>
        <td><code>${t.reference}</code></td>
        <td>${StockSenseApp.statusBadge(t.status)}</td>
      </tr>
    `).join('') || '<tr><td colspan="8" class="ss-empty-state">No internal warehouse transfers recorded yet.</td></tr>';

    populateTransferSelectors(state);
  }

  function populateTransferSelectors(state) {
    document.getElementById('whTrItem').innerHTML = state.items.map((it) => {
      const bal = StockSenseData.getItemStock(it.code, state).current;
      return `<option value="${it.code}">${it.code} – ${it.name} (Avail: ${bal} ${it.uom})</option>`;
    }).join('');

    const secOpts = StockSenseData.WAREHOUSE_SECTIONS.map((s) => `<option value="${s.name}">${s.name}</option>`).join('');
    document.getElementById('whSrcSec').innerHTML = secOpts;
    document.getElementById('whDstSec').innerHTML = secOpts;

    updateBinSelect('whSrcSec', 'whSrcBin', state);
    updateBinSelect('whDstSec', 'whDstBin', state);
  }

  function updateBinSelect(secElId, binElId, stateObj) {
    const state = stateObj || StockSenseData.loadState();
    const sec = document.getElementById(secElId).value;
    const bins = state.locations.filter((l) => l.section === sec);
    document.getElementById(binElId).innerHTML = bins.map((b) => `<option value="${b.code}">${b.rack} / ${b.shelf} / ${b.bin} (${b.code})</option>`).join('');
  }

  document.getElementById('whSrcSec').addEventListener('change', () => updateBinSelect('whSrcSec', 'whSrcBin'));
  document.getElementById('whDstSec').addEventListener('change', () => updateBinSelect('whDstSec', 'whDstBin'));
  document.getElementById('whSecFilter').addEventListener('change', renderWarehouse);

  // Add Location Form
  document.getElementById('addLocationForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) { e.target.classList.add('was-validated'); return; }
    const state = StockSenseData.loadState();
    const section = document.getElementById('locSection').value;
    const rack = document.getElementById('locRack').value.trim().toUpperCase();
    const shelf = document.getElementById('locShelf').value.trim().toUpperCase();
    const bin = document.getElementById('locBin').value.trim().toUpperCase();
    const code = `${SEC_CODE_MAP[section]} / ${rack} / ${shelf} / ${bin}`;

    if (state.locations.some((l) => l.code === code)) {
      StockSenseApp.showToast(`Location ${code} already exists.`, 'warning');
      return;
    }

    state.locations.push({
      id: `LOC-${String(state.locations.length + 1).padStart(3, '0')}`,
      section,
      rack,
      shelf,
      bin,
      code,
      capacity: Number(document.getElementById('locCapacity').value) || 500,
      status: 'Active'
    });
    StockSenseData.saveState(state);
    bootstrap.Modal.getInstance(document.getElementById('addLocationModal')).hide();
    e.target.reset();
    StockSenseApp.showToast(`Added storage location ${code}`);
    renderWarehouse();
  });

  // Internal Transfer Form
  document.getElementById('whTransferForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) { e.target.classList.add('was-validated'); return; }
    const state = StockSenseData.loadState();
    const itemCode = document.getElementById('whTrItem').value;
    const qty = Number(document.getElementById('whTrQty').value);
    const src = document.getElementById('whSrcBin').value;
    const dst = document.getElementById('whDstBin').value;

    if (src === dst) {
      StockSenseApp.showToast('Source and destination bins must be different.', 'warning');
      return;
    }

    const avail = StockSenseData.getItemStock(itemCode, state).current;
    if (qty > avail) {
      StockSenseApp.showToast(`Insufficient stock (${avail} available).`, 'danger');
      return;
    }

    state.transactions.push({
      id: StockSenseData.generateId('TXN', state.transactions),
      itemCode,
      type: 'Internal Transfer',
      qty,
      source: src,
      destination: dst,
      date: StockSenseApp.todayISO(),
      reference: `WH-TRF-${state.transactions.length + 1}`,
      status: 'Completed',
      remarks: 'Centralized warehouse internal bin transfer'
    });

    const it = state.items.find((x) => x.code === itemCode);
    if (it) {
      it.location = dst;
      it.section = document.getElementById('whDstSec').value;
    }

    StockSenseData.saveState(state);
    bootstrap.Modal.getInstance(document.getElementById('whTransferModal')).hide();
    StockSenseApp.showToast(`Transferred ${qty} of ${itemCode} from ${src} to ${dst}`);
    renderWarehouse();
  });

  renderWarehouse();
})();
