/* Dashboard Overview — Executive cross-module summary */
window.StockSense = window.StockSense || {};
StockSense.Views = StockSense.Views || {};

StockSense.Views.dashboard = {
  title: 'Dashboard',
  subtitle: 'Unified overview across WH-MAIN sections, production stages, and open procurement',

  renderActions() {
    return `
      <button class="btn btn-sm" data-nav="transfer">${StockSense.Icons.transfer} Transfer Stock</button>
      <button class="btn btn-primary btn-sm" data-nav="production">${StockSense.Icons.plus} Production Order</button>
    `;
  },

  render(root) {
    const store = StockSense.Store;
    const state = store.getState();
    const { esc, fmtNum, movementBadge, fmtDateTime } = StockSense.UI;

    const totalUnits = state.balances.reduce((s, b) => s + b.qty, 0);
    const totalBins = state.locations.length;
    const occupiedBins = new Set(state.balances.filter(b => b.qty > 0).map(b => b.locationId)).size;

    const activeOrders = state.productionOrders.filter(o => o.status === 'IN_PROGRESS' || o.status === 'PLANNED').length;
    const pendingWipUnits = state.productionOrders.reduce((sum, o) => {
      return sum + o.stages.reduce((s2, st) => s2 + (st.pendingHandoffQty || 0), 0);
    }, 0);

    const openPOs = state.purchaseOrders.filter(p => p.status === 'ORDERED' || p.status === 'PARTIALLY_RECEIVED');
    const pendingReceiptQty = openPOs.reduce((sum, po) => {
      return sum + po.lines.reduce((s2, l) => s2 + Math.max(0, l.orderedQty - l.receivedQty), 0);
    }, 0);

    const storageMovements = state.movements.filter(m => m.storageEvent !== false).length;
    const handoffMovements = state.movements.filter(m => m.type === 'STAGE_HANDOFF').length;

    const sectionCardsHTML = state.sections.map(sec => {
      const sum = store.getSectionSummary(sec.id);
      return `
        <button class="section-card" data-section="${esc(sec.id)}" data-goto-section="${esc(sec.id)}">
          <div class="section-card-head">
            <div>
              <span class="section-code">${esc(sec.code)}</span>
              <h3 class="section-name">${esc(sec.name)}</h3>
            </div>
            <span class="text-sm fw-700">${sum.utilizationPct}%</span>
          </div>
          <p class="section-desc">${esc(sec.description)}</p>
          <div>
            <div class="progress-label">
              <span>Space Utilization</span>
              <span>${fmtNum(sum.totalUnits)} / ${fmtNum(sum.totalCapacity)} cap</span>
            </div>
            <div class="progress-bar"><div class="progress-fill" style="width:${sum.utilizationPct}%"></div></div>
          </div>
          <div class="section-stats">
            <div class="stat-mini"><strong>${fmtNum(sum.totalUnits)}</strong><span>Units</span></div>
            <div class="stat-mini"><strong>${sum.skuCount}</strong><span>SKUs</span></div>
            <div class="stat-mini"><strong>${sum.occupiedBins}/${sum.locationCount}</strong><span>Bins Used</span></div>
          </div>
        </button>
      `;
    }).join('');

    const recentMovementsHTML = state.movements.slice(0, 7).map(m => {
      const item = store.getItem(m.itemId);
      const fromLoc = m.fromLocationId ? store.getLocation(m.fromLocationId) : null;
      const toLoc = m.toLocationId ? store.getLocation(m.toLocationId) : null;
      let routeDesc = '';
      if (m.type === 'STAGE_HANDOFF') {
        routeDesc = `${esc(m.fromStage)} → ${esc(m.toStage)} (No storage event)`;
      } else if (m.type === 'TRANSFER') {
        routeDesc = `${esc(fromLoc?.code || '—')} → ${esc(toLoc?.code || '—')}`;
      } else if (m.type === 'GOODS_RECEIPT') {
        routeDesc = `Inbound → ${esc(toLoc?.code || '—')}`;
      } else if (m.type === 'PROD_CONSUME') {
        routeDesc = `${esc(fromLoc?.code || '—')} → Production Floor`;
      } else if (m.type === 'PROD_OUTPUT_STORED') {
        routeDesc = `Production → ${esc(toLoc?.code || '—')}`;
      }
      const dotBg = m.type === 'STAGE_HANDOFF' ? 'var(--indigo-soft);color:var(--indigo);border:1px dashed #6366f1'
        : m.type === 'GOODS_RECEIPT' ? 'var(--success-soft);color:var(--success)'
        : m.type === 'TRANSFER' ? 'var(--primary-soft);color:var(--primary)'
        : m.type === 'PROD_OUTPUT_STORED' ? 'var(--purple-soft);color:var(--purple)'
        : 'var(--warning-soft);color:var(--warning)';

      return `
        <div class="timeline-item">
          <div class="timeline-dot" style="background:${dotBg}">${m.type === 'STAGE_HANDOFF' ? '⇄' : m.type === 'GOODS_RECEIPT' ? '↓' : m.type === 'PROD_OUTPUT_STORED' ? '+' : m.type === 'PROD_CONSUME' ? '−' : '→'}</div>
          <div class="timeline-body">
            <div class="flex items-center justify-between gap-2 wrap">
              <span class="timeline-title">${esc(item ? item.sku : m.itemId)} · ${fmtNum(m.qty)} ${esc(item?.uom || '')}</span>
              ${movementBadge(m.type, m.storageEvent)}
            </div>
            <div class="timeline-meta">${routeDesc} · <span class="mono">${esc(m.referenceId)}</span> · ${fmtDateTime(m.timestamp)}</div>
          </div>
        </div>
      `;
    }).join('');

    const openPOListHTML = openPOs.length ? openPOs.map(po => {
      const sup = store.getSupplier(po.supplierId);
      const ord = po.lines.reduce((s, l) => s + l.orderedQty, 0);
      const rec = po.lines.reduce((s, l) => s + l.receivedQty, 0);
      const pend = ord - rec;
      const pct = ord > 0 ? Math.round((rec / ord) * 100) : 0;
      return `
        <div class="timeline-item">
          <div class="timeline-body">
            <div class="flex items-center justify-between gap-2 wrap">
              <span class="mono fw-700">${esc(po.id)}</span>
              ${StockSense.UI.poStatusBadge(po.status)}
            </div>
            <div class="timeline-meta">${esc(sup?.name || po.supplierId)}</div>
            <div class="progress-label mt-1">
              <span>${fmtNum(rec)} received / ${fmtNum(ord)} ordered</span>
              <span class="fw-600">${fmtNum(pend)} pending</span>
            </div>
            <div class="progress-bar"><div class="progress-fill" style="width:${pct}%;background:var(--info)"></div></div>
          </div>
        </div>
      `;
    }).join('') : `<div class="empty-state"><strong>No open Purchase Orders</strong>All POs are fully received or closed.</div>`;

    root.innerHTML = `
      <div class="callout callout-info">
        ${StockSense.Icons.info}
        <div>
          <strong>Single Centralized Warehouse (WH-MAIN):</strong> All inventory balances, stock transfers, procurement receipts (GRN), and stored production outputs update one shared ledger. Direct stage-to-stage handoffs are logged separately <strong>without</strong> inventing storage events.
        </div>
      </div>

      <div class="grid-4">
        <div class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">Total Stored Inventory</span>
            <span class="kpi-icon">${StockSense.Icons.box}</span>
          </div>
          <div class="kpi-value">${fmtNum(totalUnits)}</div>
          <div class="kpi-meta">Across ${occupiedBins} of ${totalBins} bins in 4 sections</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">Active Production Orders</span>
            <span class="kpi-icon purple">${StockSense.Icons.production}</span>
          </div>
          <div class="kpi-value">${activeOrders}</div>
          <div class="kpi-meta">${pendingWipUnits > 0 ? `${fmtNum(pendingWipUnits)} units in direct WIP handoff` : 'No direct WIP in transit'}</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">Open Purchase Orders</span>
            <span class="kpi-icon info">${StockSense.Icons.procurement}</span>
          </div>
          <div class="kpi-value">${openPOs.length}</div>
          <div class="kpi-meta">${fmtNum(pendingReceiptQty)} units pending goods receipt</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">Audit Ledger Events</span>
            <span class="kpi-icon green">${StockSense.Icons.ledger}</span>
          </div>
          <div class="kpi-value">${state.movements.length}</div>
          <div class="kpi-meta">${storageMovements} storage · ${handoffMovements} direct handoff</div>
        </div>
      </div>

      <div>
        <div class="flex items-center justify-between mb-2">
          <h2 class="card-title">Centralized Warehouse — 4 Logical Sections</h2>
          <button class="btn-link" data-nav="warehouse">Open Rack &amp; Shelf Views →</button>
        </div>
        <div class="grid-4">${sectionCardsHTML}</div>
      </div>

      <div class="grid-asymmetric">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Recent Inventory &amp; Stage Movements</h2>
              <p class="card-subtitle">Live cross-module audit feed</p>
            </div>
            <button class="btn-link" data-nav="ledger">View full ledger →</button>
          </div>
          <div class="card-body flush timeline">${recentMovementsHTML}</div>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Pending Goods Receipts</h2>
                <p class="card-subtitle">Ordered vs received PO progress</p>
              </div>
              <button class="btn-link" data-nav="procurement">Go to Procurement →</button>
            </div>
            <div class="card-body flush timeline">${openPOListHTML}</div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Quick POC Workflows</h2>
            </div>
            <div class="card-body stack" style="gap:8px">
              <button class="btn" style="justify-content:flex-start" data-nav="warehouse">${StockSense.Icons.warehouse} Inspect Rack / Shelf / Bin Floor Map</button>
              <button class="btn" style="justify-content:flex-start" data-nav="transfer">${StockSense.Icons.transfer} Move Stock Between Storage Locations</button>
              <button class="btn" style="justify-content:flex-start" data-nav="production">${StockSense.Icons.production} Run Stage Output (Store vs Direct Handoff)</button>
              <button class="btn" style="justify-content:flex-start" data-nav="procurement">${StockSense.Icons.truck} Receive Purchase Order Goods (GRN)</button>
            </div>
          </div>
        </div>
      </div>
    `;

    root.querySelectorAll('[data-goto-section]').forEach(btn => {
      btn.addEventListener('click', () => {
        StockSense.Views.warehouse.selectedSection = btn.dataset.gotoSection;
        StockSense.Views.warehouse.activeTab = 'racks';
        StockSense.App.navigate('warehouse');
      });
    });
  }
};
