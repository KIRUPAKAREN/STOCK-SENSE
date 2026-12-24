/* Warehouse UI Controller (Bootstrap 5 + DRF API) */
(function () {
  const { get, post, esc, fmtNum, fmtDateTime, sectionBadge, movementBadge, toast } = window.StockSenseAPI;

  const state = {
    activeTab: 'racks',
    selectedSection: 'ALL',
    search: '',
    searchTimer: null,
  };

  let binOffcanvas = null;
  let addLocModal = null;

  async function loadSections() {
    const sections = await get('/api/core/sections/');
    const wrap = document.getElementById('whSectionCards');
    wrap.innerHTML = sections.map(sec => {
      const sel = state.selectedSection === sec.id ? 'selected' : '';
      return `
        <div class="col-12 col-sm-6 col-xl-3">
          <div class="ss-sec-card p-3 h-100 ${sel}" data-section="${esc(sec.id)}" data-pick-section="${esc(sec.id)}">
            <div class="d-flex justify-content-between align-items-start mb-1">
              <div>
                <span class="badge ss-mono mb-1" style="background:var(--sec-bg);color:var(--sec-color)">${esc(sec.code)}</span>
                <div class="fw-bold fs-6">${esc(sec.name)}</div>
              </div>
              <span class="small fw-bold">${sec.utilization_pct}%</span>
            </div>
            <div class="small text-muted mb-2">${esc(sec.description)}</div>
            <div class="d-flex justify-content-between small text-muted mb-1">
              <span>Utilization</span>
              <span>${fmtNum(sec.total_units)} / ${fmtNum(sec.total_capacity)}</span>
            </div>
            <div class="progress mb-3" style="height:6px;">
              <div class="progress-bar" style="width:${sec.utilization_pct}%;background:var(--sec-color)"></div>
            </div>
            <div class="row text-center border-top pt-2 g-1">
              <div class="col-4"><div class="fw-bold">${fmtNum(sec.total_units)}</div><div class="small text-muted">Units</div></div>
              <div class="col-4"><div class="fw-bold">${sec.sku_count}</div><div class="small text-muted">SKUs</div></div>
              <div class="col-4"><div class="fw-bold">${sec.occupied_bins}/${sec.location_count}</div><div class="small text-muted">Bins</div></div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    wrap.querySelectorAll('[data-pick-section]').forEach(el => {
      el.addEventListener('click', () => {
        const picked = el.dataset.pickSection;
        state.selectedSection = state.selectedSection === picked ? 'ALL' : picked;
        document.getElementById('whSectionFilter').value = state.selectedSection;
        refreshAll();
      });
    });
  }

  function qsParams() {
    const p = new URLSearchParams();
    if (state.selectedSection && state.selectedSection !== 'ALL') p.set('section', state.selectedSection);
    if (state.search.trim()) p.set('search', state.search.trim());
    return p.toString() ? `?${p.toString()}` : '';
  }

  async function loadRackShelfView(container) {
    const blocks = await get(`/api/warehouse/floor-map/${qsParams()}`);
    if (!blocks.length) {
      container.innerHTML = `<div class="card border-0 shadow-sm"><div class="card-body text-center py-5 text-muted"><strong>No matching racks or bins</strong><div class="small">Try adjusting your section filter or search query.</div></div></div>`;
      return;
    }

    container.innerHTML = blocks.map(sec => {
      const rackHTML = sec.racks.map(rack => {
        const shelfHTML = rack.shelves.map(sh => {
          const binsHTML = sh.bins.map(b => {
            const occ = Number(b.occupied_qty);
            const cls = occ === 0 ? 'empty' : b.utilization_pct >= 95 ? 'full' : b.utilization_pct >= 75 ? 'high' : '';
            const itemsText = b.contents.length
              ? b.contents.slice(0, 2).map(c => `<div class="text-truncate"><strong>${esc(c.sku)}</strong>: ${fmtNum(c.qty)}</div>`).join('') +
                (b.contents.length > 2 ? `<div class="text-muted">+${b.contents.length - 2} more</div>` : '')
              : `<div class="text-muted">Empty bin</div>`;
            return `
              <button type="button" class="wh-bin-tile ${cls}" data-inspect-bin="${b.id}" title="Inspect ${esc(b.code)}">
                <div class="d-flex justify-content-between align-items-center w-100">
                  <span class="ss-mono fw-bold small">${esc(b.bin)}</span>
                  <span class="fw-bold small text-primary">${fmtNum(occ)}</span>
                </div>
                <div class="small text-secondary w-100" style="min-height:30px;font-size:0.72rem;line-height:1.25;">${itemsText}</div>
                <div class="progress w-100" style="height:4px;">
                  <div class="progress-bar ${b.utilization_pct >= 95 ? 'bg-danger' : b.utilization_pct >= 75 ? 'bg-warning' : ''}" style="width:${b.utilization_pct}%"></div>
                </div>
                <div class="d-flex justify-content-between w-100 text-muted" style="font-size:0.65rem;">
                  <span class="ss-mono">${esc(b.code)}</span>
                  <span>${b.utilization_pct}%</span>
                </div>
              </button>
            `;
          }).join('');
          return `
            <div class="wh-shelf-row">
              <div class="wh-shelf-label"><span>${esc(sh.shelf)}</span><span>${sh.bins.length} bin${sh.bins.length === 1 ? '' : 's'}</span></div>
              <div class="wh-bin-grid">${binsHTML}</div>
            </div>
          `;
        }).join('');
        return `
          <div class="wh-rack-card">
            <div class="wh-rack-head">
              <span class="ss-mono">${esc(rack.rack)}</span>
              <span class="fw-normal text-secondary">${rack.shelves.length} shelf level${rack.shelves.length === 1 ? '' : 's'}</span>
            </div>
            ${shelfHTML}
          </div>
        `;
      }).join('');

      return `
        <div class="card border-0 shadow-sm mb-3">
          <div class="card-header bg-white py-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
            <div class="d-flex align-items-center gap-2">
              ${sectionBadge(sec.id)}
              <span class="fw-bold">${esc(sec.name)}</span>
              <span class="small text-muted">· ${sec.racks.length} rack${sec.racks.length === 1 ? '' : 's'}</span>
            </div>
            <span class="small text-muted">Click any bin to inspect or transfer</span>
          </div>
          <div class="card-body"><div class="wh-rack-grid">${rackHTML}</div></div>
        </div>
      `;
    }).join('');

    bindBinButtons(container);
  }

  async function loadLocationsTable(container) {
    const locs = await get(`/api/warehouse/locations/${qsParams()}`);
    document.getElementById('whLocCount').textContent = locs.length;
    if (!locs.length) {
      container.innerHTML = `<div class="card border-0 shadow-sm"><div class="card-body text-center py-5 text-muted">No storage locations match your filter.</div></div>`;
      return;
    }

    const rows = locs.map(l => {
      const itemsHTML = l.contents.length
        ? l.contents.map(c => `<div class="small"><strong class="ss-mono">${esc(c.sku)}</strong> — ${fmtNum(c.qty)} ${esc(c.uom)}</div>`).join('')
        : `<span class="text-muted small">Empty</span>`;
      const barCls = l.utilization_pct >= 95 ? 'bg-danger' : l.utilization_pct >= 75 ? 'bg-warning' : '';
      return `
        <tr>
          <td><button class="btn btn-link btn-sm p-0 ss-mono fw-semibold" data-inspect-bin="${l.id}">${esc(l.code)}</button></td>
          <td>${sectionBadge(l.section)}</td>
          <td class="ss-mono">${esc(l.rack)}</td>
          <td class="ss-mono">${esc(l.shelf)}</td>
          <td class="small text-muted">${esc(l.zone_label || '—')}</td>
          <td>${itemsHTML}</td>
          <td class="text-end ss-mono">${fmtNum(l.occupied_qty)} / ${fmtNum(l.capacity)}</td>
          <td style="min-width:105px;">
            <div class="small text-muted">${l.utilization_pct}%</div>
            <div class="progress" style="height:5px;"><div class="progress-bar ${barCls}" style="width:${l.utilization_pct}%"></div></div>
          </td>
          <td><button class="btn btn-sm btn-outline-primary" data-inspect-bin="${l.id}">Inspect</button></td>
        </tr>
      `;
    }).join('');

    container.innerHTML = `
      <div class="card border-0 shadow-sm">
        <div class="table-responsive">
          <table class="table table-hover align-middle mb-0 ss-table">
            <thead class="table-light">
              <tr>
                <th>Location Code</th>
                <th>Section</th>
                <th>Rack</th>
                <th>Shelf</th>
                <th>Zone Label</th>
                <th>Stored Items</th>
                <th class="text-end">Qty / Cap</th>
                <th>Utilization</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
    bindBinButtons(container);
  }

  async function loadBalancesTable(container) {
    const bals = await get(`/api/warehouse/balances/${qsParams()}`);
    document.getElementById('whBalCount').textContent = bals.length;
    if (!bals.length) {
      container.innerHTML = `<div class="card border-0 shadow-sm"><div class="card-body text-center py-5 text-muted">No stock balances match your filter.</div></div>`;
      return;
    }

    const rows = bals.map(b => `
      <tr>
        <td class="ss-mono fw-bold">${esc(b.item_sku)}</td>
        <td>
          <div class="fw-semibold">${esc(b.item_name)}</div>
          <div class="small text-muted">${esc(b.item_sub_category || b.item_category)}</div>
        </td>
        <td>${sectionBadge(b.item_category)}</td>
        <td class="ss-mono">${esc(b.location_code)}</td>
        <td class="ss-mono small text-muted">${esc(b.rack)} / ${esc(b.shelf)}</td>
        <td class="text-end fw-bold ss-mono">${fmtNum(b.qty)} <span class="small fw-normal text-muted">${esc(b.uom)}</span></td>
        <td>
          <a class="btn btn-sm btn-outline-primary" href="/warehouse/transfers/?item=${b.item}&src=${b.location}">
            <i class="bi bi-arrow-left-right me-1"></i> Transfer
          </a>
        </td>
      </tr>
    `).join('');

    container.innerHTML = `
      <div class="card border-0 shadow-sm">
        <div class="table-responsive">
          <table class="table table-hover align-middle mb-0 ss-table">
            <thead class="table-light">
              <tr>
                <th>SKU</th>
                <th>Item Name</th>
                <th>Section</th>
                <th>Location Bin</th>
                <th>Rack / Shelf</th>
                <th class="text-end">On-Hand</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function bindBinButtons(container) {
    container.querySelectorAll('[data-inspect-bin]').forEach(btn => {
      btn.addEventListener('click', () => openBinDrawer(btn.dataset.inspectBin));
    });
  }

  async function openBinDrawer(locationId) {
    const titleEl = document.getElementById('binDrawerTitle');
    const subEl = document.getElementById('binDrawerSubtitle');
    const bodyEl = document.getElementById('binDrawerBody');
    bodyEl.innerHTML = `<div class="text-center text-muted py-4">Loading bin details…</div>`;
    binOffcanvas.show();

    try {
      const data = await get(`/api/warehouse/locations/${locationId}/`);
      const loc = data.location;
      titleEl.textContent = loc.code;
      subEl.textContent = `${loc.rack} · ${loc.shelf} · ${loc.bin} · ${loc.zone_label || 'WH-MAIN'}`;

      const balsHTML = data.balances.length
        ? data.balances.map(b => `
            <div class="border rounded-3 p-2 d-flex justify-content-between align-items-center gap-2">
              <div>
                <div class="ss-mono fw-bold small">${esc(b.item_sku)}</div>
                <div class="small text-muted">${esc(b.item_name)}</div>
              </div>
              <div class="text-end">
                <div class="fw-bold">${fmtNum(b.qty)} <span class="small text-muted">${esc(b.uom)}</span></div>
                <a class="small text-decoration-none" href="/warehouse/transfers/?item=${b.item}&src=${loc.id}">Transfer →</a>
              </div>
            </div>
          `).join('')
        : `<div class="text-muted small text-center border rounded-3 py-3">Empty storage bin — ready to receive stock.</div>`;

      const movsHTML = data.movements.length
        ? data.movements.map(m => {
            const dir = m.to_location === loc.id ? '+ IN' : '− OUT';
            return `
              <div class="border-bottom py-2">
                <div class="d-flex justify-content-between align-items-center gap-2">
                  <span class="small fw-semibold ss-mono">${esc(m.item_sku)} (${dir} ${fmtNum(m.qty)})</span>
                  ${movementBadge(m.movement_type, m.storage_event)}
                </div>
                <div class="small text-muted">${esc(m.movement_code)} · ${esc(m.reference_id)} · ${fmtDateTime(m.created_at)}</div>
              </div>
            `;
          }).join('')
        : `<div class="text-muted small">No movements recorded for this bin yet.</div>`;

      bodyEl.innerHTML = `
        <div class="d-flex justify-content-between align-items-center">
          ${sectionBadge(loc.section)}
          <span class="small fw-semibold ss-mono">${fmtNum(loc.occupied_qty)} / ${fmtNum(loc.capacity)} (${loc.utilization_pct}%)</span>
        </div>
        <div class="progress" style="height:7px;"><div class="progress-bar" style="width:${loc.utilization_pct}%"></div></div>
        <hr class="my-1" />
        <div class="fw-bold small">Current Stock Balances</div>
        <div class="d-flex flex-column gap-2">${balsHTML}</div>
        <hr class="my-1" />
        <div class="fw-bold small">Recent Bin Movements</div>
        <div>${movsHTML}</div>
      `;
    } catch (err) {
      bodyEl.innerHTML = `<div class="alert alert-danger small">${esc(err.message)}</div>`;
    }
  }

  async function refreshTab() {
    const container = document.getElementById('whTabContent');
    try {
      if (state.activeTab === 'racks') await loadRackShelfView(container);
      else if (state.activeTab === 'locations') await loadLocationsTable(container);
      else await loadBalancesTable(container);
    } catch (err) {
      container.innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
    }
  }

  async function refreshCounts() {
    const [locs, bals] = await Promise.all([
      get(`/api/warehouse/locations/${qsParams()}`),
      get(`/api/warehouse/balances/${qsParams()}`),
    ]);
    document.getElementById('whLocCount').textContent = locs.length;
    document.getElementById('whBalCount').textContent = bals.length;
  }

  async function refreshAll() {
    await Promise.all([loadSections(), refreshCounts(), refreshTab()]);
  }

  document.addEventListener('DOMContentLoaded', () => {
    binOffcanvas = new bootstrap.Offcanvas(document.getElementById('binDrawer'));
    addLocModal = new bootstrap.Modal(document.getElementById('addLocationModal'));

    document.querySelectorAll('[data-wh-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-wh-tab]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.activeTab = btn.dataset.whTab;
        refreshTab();
      });
    });

    document.getElementById('whSectionFilter').addEventListener('change', e => {
      state.selectedSection = e.target.value;
      refreshAll();
    });

    document.getElementById('whSearch').addEventListener('input', e => {
      state.search = e.target.value;
      clearTimeout(state.searchTimer);
      state.searchTimer = setTimeout(refreshAll, 220);
    });

    document.getElementById('addLocationForm').addEventListener('submit', async e => {
      e.preventDefault();
      const errEl = document.getElementById('addLocErr');
      errEl.classList.add('d-none');
      try {
        const created = await post('/api/warehouse/locations/', {
          section: document.getElementById('locSection').value,
          code: document.getElementById('locCode').value,
          rack: document.getElementById('locRack').value,
          shelf: document.getElementById('locShelf').value,
          bin: document.getElementById('locBin').value,
          capacity: document.getElementById('locCap').value,
          zone_label: document.getElementById('locZone').value,
        });
        addLocModal.hide();
        e.target.reset();
        toast(`Added storage location ${created.code}`, 'success');
        refreshAll();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('d-none');
      }
    });

    refreshAll();
  });
})();
