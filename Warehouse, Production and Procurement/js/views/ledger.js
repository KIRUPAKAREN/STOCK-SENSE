/* Unified Movement & Stage-Handoff Audit Ledger */
window.StockSense = window.StockSense || {};
StockSense.Views = StockSense.Views || {};

StockSense.Views.ledger = {
  title: 'Movement Ledger',
  subtitle: 'Complete audit trail across warehouse storage events and direct stage-to-stage handoffs',
  typeFilter: 'ALL',
  searchQuery: '',

  renderActions() {
    return `<button class="btn btn-sm" id="btn-ledger-csv">${StockSense.Icons.download} Export CSV</button>`;
  },

  bindActions() {
    const btn = document.getElementById('btn-ledger-csv');
    if (btn) btn.onclick = () => this.exportCSV();
  },

  render(root) {
    const store = StockSense.Store;
    const state = store.getState();
    const { esc, fmtNum, fmtDateTime, movementBadge } = StockSense.UI;

    const q = (this.searchQuery || '').trim().toLowerCase();
    const filtered = state.movements.filter(m => {
      if (this.typeFilter === 'STORAGE_ONLY' && m.storageEvent === false) return false;
      if (this.typeFilter !== 'ALL' && this.typeFilter !== 'STORAGE_ONLY' && m.type !== this.typeFilter) return false;
      if (!q) return true;
      const item = store.getItem(m.itemId);
      const f = m.fromLocationId ? store.getLocation(m.fromLocationId) : null;
      const t = m.toLocationId ? store.getLocation(m.toLocationId) : null;
      const hay = `${m.id} ${m.type} ${item?.sku || ''} ${item?.name || ''} ${m.referenceId} ${m.notes} ${f?.code || ''} ${t?.code || ''} ${m.fromStage || ''} ${m.toStage || ''}`.toLowerCase();
      return hay.includes(q);
    });

    const rowsHTML = filtered.length ? filtered.map(m => {
      const item = store.getItem(m.itemId);
      const f = m.fromLocationId ? store.getLocation(m.fromLocationId) : null;
      const t = m.toLocationId ? store.getLocation(m.toLocationId) : null;
      const route = m.type === 'STAGE_HANDOFF'
        ? `<span class="text-sm">${esc(m.fromStage)} → ${esc(m.toStage)}</span>`
        : `<span class="mono">${esc(f?.code || 'External / Floor')}</span> → <span class="mono fw-600">${esc(t?.code || 'Production Floor')}</span>`;

      return `
        <tr>
          <td class="mono fw-700 text-xs">${esc(m.id)}</td>
          <td>${movementBadge(m.type, m.storageEvent)}</td>
          <td><span class="mono fw-600">${esc(item?.sku)}</span><div class="text-xs text-muted">${esc(item?.name)}</div></td>
          <td class="num fw-700">${fmtNum(m.qty)} <span class="text-xs text-muted">${esc(item?.uom || '')}</span></td>
          <td>${route}</td>
          <td>${m.storageEvent === false ? '<span class="badge badge-handoff">No Storage Event</span>' : '<span class="badge badge-green">Balance Updated</span>'}</td>
          <td class="mono text-xs">${esc(m.referenceId)}</td>
          <td class="text-sm text-muted">${esc(m.notes || '—')}</td>
          <td class="text-xs text-muted">${fmtDateTime(m.timestamp)}</td>
        </tr>
      `;
    }).join('') : `<tr><td colspan="9"><div class="empty-state"><strong>No movements match your filters</strong></div></td></tr>`;

    root.innerHTML = `
      <div class="toolbar">
        <div class="toolbar-group">
          <select class="form-control input-compact" id="led-type-filter">
            <option value="ALL" ${this.typeFilter === 'ALL' ? 'selected' : ''}>All Events (${state.movements.length})</option>
            <option value="STORAGE_ONLY" ${this.typeFilter === 'STORAGE_ONLY' ? 'selected' : ''}>Storage Events Only</option>
            <option value="GOODS_RECEIPT" ${this.typeFilter === 'GOODS_RECEIPT' ? 'selected' : ''}>Goods Receipts</option>
            <option value="TRANSFER" ${this.typeFilter === 'TRANSFER' ? 'selected' : ''}>Stock Transfers</option>
            <option value="PROD_CONSUME" ${this.typeFilter === 'PROD_CONSUME' ? 'selected' : ''}>Prod. Consumption</option>
            <option value="PROD_OUTPUT_STORED" ${this.typeFilter === 'PROD_OUTPUT_STORED' ? 'selected' : ''}>Stored Prod. Output</option>
            <option value="STAGE_HANDOFF" ${this.typeFilter === 'STAGE_HANDOFF' ? 'selected' : ''}>Direct Stage Handoffs (No Storage)</option>
          </select>
          <input type="search" class="form-control input-compact" id="led-search" placeholder="Search SKU, ref, bin…" value="${esc(this.searchQuery)}" />
        </div>
        <span class="text-sm text-muted">Showing <strong>${filtered.length}</strong> of ${state.movements.length} events</span>
      </div>

      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Mov ID</th>
                <th>Event Type</th>
                <th>Item</th>
                <th class="num">Qty</th>
                <th>From → To</th>
                <th>Storage Impact</th>
                <th>Reference</th>
                <th>Notes</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>${rowsHTML}</tbody>
          </table>
        </div>
      </div>
    `;

    root.querySelector('#led-type-filter').addEventListener('change', e => {
      this.typeFilter = e.target.value;
      this.render(root);
    });
    root.querySelector('#led-search').addEventListener('input', e => {
      this.searchQuery = e.target.value;
      const pos = e.target.selectionStart;
      this.render(root);
      const re = root.querySelector('#led-search');
      if (re) { re.focus(); re.setSelectionRange(pos, pos); }
    });
  },

  exportCSV() {
    const store = StockSense.Store;
    const rows = [['MovementID', 'Type', 'StorageEvent', 'SKU', 'Qty', 'From', 'To', 'Reference', 'Notes', 'Timestamp']];
    store.getState().movements.forEach(m => {
      const item = store.getItem(m.itemId);
      const from = m.type === 'STAGE_HANDOFF' ? m.fromStage : (store.getLocation(m.fromLocationId)?.code || '');
      const to = m.type === 'STAGE_HANDOFF' ? m.toStage : (store.getLocation(m.toLocationId)?.code || '');
      rows.push([m.id, m.type, m.storageEvent !== false, item?.sku || m.itemId, m.qty, from, to, m.referenceId, m.notes || '', m.timestamp]);
    });
    const csv = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'stocksense-movement-ledger.csv';
    a.click();
    URL.revokeObjectURL(url);
    StockSense.UI.toast('Exported movement ledger CSV.', 'success');
  }
};
