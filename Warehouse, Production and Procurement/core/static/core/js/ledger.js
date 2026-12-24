/* Movement Ledger UI Controller */
(function () {
  const { get, esc, fmtNum, fmtDateTime, movementBadge } = window.StockSenseAPI;

  let activeTab = 'movements';
  let searchTimer = null;

  function buildQuery() {
    const p = new URLSearchParams();
    const type = document.getElementById('ledType').value;
    const search = document.getElementById('ledSearch').value.trim();
    if (type && type !== 'ALL') p.set('type', type);
    if (search) p.set('search', search);
    return p.toString() ? `?${p.toString()}` : '';
  }

  async function renderMovements(wrap) {
    const qs = buildQuery();
    document.getElementById('ledCsvBtn').href = `/api/core/movements/export/${qs}`;
    const movs = await get(`/api/core/movements/${qs}${qs ? '&' : '?'}limit=300`);
    if (!movs.length) {
      wrap.innerHTML = `<div class="card border-0 shadow-sm"><div class="card-body text-center py-5 text-muted">No movements match your filter.</div></div>`;
      return;
    }

    const rows = movs.map(m => {
      const flow = m.movement_type === 'STAGE_HANDOFF'
        ? `<span class="small">${esc(m.from_stage)} → ${esc(m.to_stage)}</span>`
        : `<span class="ss-mono">${esc(m.from_location_code || 'External / Floor')}</span> → <span class="ss-mono fw-semibold">${esc(m.to_location_code || 'Production Floor')}</span>`;
      const impact = m.storage_event
        ? `<span class="badge bg-success-subtle text-success-emphasis border">Balance Updated</span>`
        : `<span class="badge ss-badge-handoff">No Storage Event</span>`;
      return `
        <tr>
          <td class="ss-mono small fw-bold">${esc(m.movement_code)}</td>
          <td>${movementBadge(m.movement_type, m.storage_event)}</td>
          <td><div class="ss-mono fw-semibold">${esc(m.item_sku)}</div><div class="small text-muted">${esc(m.item_name)}</div></td>
          <td class="text-end ss-mono fw-bold">${fmtNum(m.qty)} <span class="small fw-normal text-muted">${esc(m.uom)}</span></td>
          <td>${flow}</td>
          <td>${impact}</td>
          <td class="ss-mono small">${esc(m.reference_id)}</td>
          <td class="small text-muted">${esc(m.notes || '—')}</td>
          <td class="small text-muted">${fmtDateTime(m.created_at)}</td>
        </tr>
      `;
    }).join('');

    wrap.innerHTML = `
      <div class="card border-0 shadow-sm">
        <div class="card-header bg-white py-2 d-flex justify-content-between align-items-center small text-muted">
          <span>Showing <strong>${movs.length}</strong> movement event${movs.length === 1 ? '' : 's'}</span>
          <span>Immutable audit trail</span>
        </div>
        <div class="table-responsive">
          <table class="table table-hover align-middle mb-0 ss-table">
            <thead class="table-light">
              <tr><th>Mov Code</th><th>Event Type</th><th>Item</th><th class="text-end">Qty</th><th>From → To</th><th>Storage Impact</th><th>Reference</th><th>Notes</th><th>Timestamp</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  async function renderAnomalies(wrap) {
    const rowsData = await get('/api/core/monthly-history/?anomalies=1');
    if (!rowsData.length) {
      wrap.innerHTML = `<div class="card border-0 shadow-sm"><div class="card-body text-center py-5 text-muted">No anomalies flagged in imported monthly history.</div></div>`;
      return;
    }
    const rows = rowsData.map(h => `
      <tr>
        <td class="ss-mono fw-bold">${esc(h.sku)}</td>
        <td class="small">${esc(h.name)}</td>
        <td class="ss-mono">${esc(h.month)}</td>
        <td class="text-end ss-mono">${fmtNum(h.opening_qty)}</td>
        <td class="text-end ss-mono">${fmtNum(h.inward_qty)}</td>
        <td class="text-end ss-mono">${fmtNum(h.outward_qty)}</td>
        <td class="text-end ss-mono fw-bold ${Number(h.closing_qty) < 0 ? 'text-danger' : ''}">${fmtNum(h.closing_qty)}</td>
        <td class="small text-danger">${esc(h.anomaly_note)}</td>
      </tr>
    `).join('');

    wrap.innerHTML = `
      <div class="alert alert-warning small py-2 mb-3">
        <i class="bi bi-exclamation-triangle me-1"></i>
        These <strong>${rowsData.length}</strong> rows from <code>Mock_transaction_data.xlsx</code> had negative closing values or reconciliation differences.
        They are preserved here for data-quality audit and <strong>never</strong> corrupt live <code>StockBalance</code> (which stays strictly &ge; 0).
      </div>
      <div class="card border-0 shadow-sm">
        <div class="table-responsive">
          <table class="table table-sm table-hover align-middle mb-0 ss-table">
            <thead class="table-light">
              <tr><th>SKU</th><th>Item Name</th><th>Month</th><th class="text-end">Opening</th><th class="text-end">Inward</th><th class="text-end">Outward</th><th class="text-end">Closing</th><th>Anomaly Detail</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  async function refresh() {
    const wrap = document.getElementById('ledContent');
    document.getElementById('ledFilters').classList.toggle('d-none', activeTab !== 'movements');
    try {
      if (activeTab === 'movements') await renderMovements(wrap);
      else await renderAnomalies(wrap);
    } catch (err) {
      wrap.innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-ltab]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-ltab]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activeTab = btn.dataset.ltab;
        refresh();
      });
    });
    document.getElementById('ledType').onchange = refresh;
    document.getElementById('ledSearch').oninput = () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(refresh, 220);
    };
    refresh();
  });
})();
