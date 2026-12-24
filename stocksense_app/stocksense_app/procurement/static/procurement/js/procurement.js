/* Procurement & Goods Receipt UI Controller */
(function () {
  const { get, post, esc, fmtNum, fmtDateTime, sectionBadge, toast } = window.StockSenseAPI;

  let activeTab = 'pos';
  let suppliers = [];
  let pos = [];
  let grns = [];
  let items = [];
  let locations = [];
  let poDraftLines = [];
  let activeGrnPoId = null;

  let supplierModal, createPOModal, grnModal;

  function poBadge(status) {
    const map = {
      DRAFT: ['bg-secondary-subtle text-secondary-emphasis border', 'Draft'],
      ORDERED: ['bg-primary-subtle text-primary-emphasis border border-primary-subtle', 'Ordered'],
      PARTIALLY_RECEIVED: ['bg-warning-subtle text-warning-emphasis border border-warning-subtle', 'Partially Received'],
      RECEIVED: ['bg-success-subtle text-success-emphasis border border-success-subtle', 'Received'],
      CANCELLED: ['bg-danger-subtle text-danger-emphasis border border-danger-subtle', 'Cancelled'],
    };
    const [cls, label] = map[status] || ['bg-light text-dark', status];
    return `<span class="badge ${cls}">${esc(label)}</span>`;
  }

  function updateKpis() {
    const activePOs = pos.filter(p => p.status !== 'CANCELLED');
    const ord = activePOs.reduce((s, p) => s + p.lines.reduce((s2, l) => s2 + Number(l.ordered_qty), 0), 0);
    const rec = activePOs.reduce((s, p) => s + p.lines.reduce((s2, l) => s2 + Number(l.received_qty), 0), 0);
    document.getElementById('kpiSup').textContent = suppliers.length;
    document.getElementById('kpiOrd').textContent = fmtNum(ord);
    document.getElementById('kpiPoCnt').textContent = `${activePOs.length} active PO${activePOs.length === 1 ? '' : 's'}`;
    document.getElementById('kpiRec').textContent = fmtNum(rec);
    document.getElementById('kpiGrnCnt').textContent = `${grns.length} GRN${grns.length === 1 ? '' : 's'} posted`;
    document.getElementById('kpiPend').textContent = fmtNum(Math.max(0, ord - rec));
    document.getElementById('tabPoCnt').textContent = pos.length;
    document.getElementById('tabSupCnt').textContent = suppliers.length;
    document.getElementById('tabGrnCnt').textContent = grns.length;
  }

  function renderTab() {
    const wrap = document.getElementById('procTabContent');
    if (activeTab === 'pos') renderPOs(wrap);
    else if (activeTab === 'suppliers') renderSuppliers(wrap);
    else renderGRNs(wrap);
  }

  function renderPOs(wrap) {
    if (!pos.length) {
      wrap.innerHTML = `<div class="card border-0 shadow-sm"><div class="card-body text-center py-5 text-muted">No purchase orders yet. Click <strong>Create Purchase Order</strong> to start.</div></div>`;
      return;
    }

    wrap.innerHTML = pos.map(po => {
      const ordSum = po.lines.reduce((s, l) => s + Number(l.ordered_qty), 0);
      const recSum = po.lines.reduce((s, l) => s + Number(l.received_qty), 0);
      const pendSum = Math.max(0, ordSum - recSum);
      const pct = ordSum > 0 ? Math.round((recSum / ordSum) * 100) : 0;
      const canReceive = po.status === 'ORDERED' || po.status === 'PARTIALLY_RECEIVED';

      const rows = po.lines.map(l => `
        <tr>
          <td><span class="ss-mono fw-semibold">${esc(l.item_sku)}</span> · ${esc(l.item_name)} ${sectionBadge(l.item_category)}</td>
          <td class="text-end ss-mono">${fmtNum(l.ordered_qty)}</td>
          <td class="text-end ss-mono text-success fw-semibold">${fmtNum(l.received_qty)}</td>
          <td class="text-end ss-mono fw-semibold ${Number(l.pending_qty) > 0 ? 'text-warning' : 'text-muted'}">${fmtNum(l.pending_qty)}</td>
          <td class="text-end ss-mono">$${Number(l.unit_cost).toFixed(2)}</td>
        </tr>
      `).join('');

      return `
        <div class="card border-0 shadow-sm mb-3">
          <div class="card-header bg-white py-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
            <div>
              <div class="d-flex align-items-center gap-2 flex-wrap">
                <span class="fw-bold ss-mono">${esc(po.po_number)}</span>
                ${poBadge(po.status)}
                <span class="small text-muted">· ${esc(po.supplier_name)}</span>
              </div>
              <div class="small text-muted">Expected: ${esc(po.expected_date || '—')} ${po.notes ? `· ${esc(po.notes)}` : ''}</div>
            </div>
            <div class="d-flex gap-2 flex-wrap">
              ${po.status === 'DRAFT' ? `<button class="btn btn-sm btn-primary" data-issue-po="${po.id}">Issue PO</button>` : ''}
              ${canReceive ? `<button class="btn btn-sm btn-success" data-open-grn="${po.id}"><i class="bi bi-truck me-1"></i> Receive Goods (GRN)</button>` : ''}
              ${po.status !== 'RECEIVED' && po.status !== 'CANCELLED' ? `<button class="btn btn-sm btn-outline-danger" data-cancel-po="${po.id}">Cancel</button>` : ''}
            </div>
          </div>
          <div class="px-3 py-2 bg-light border-bottom">
            <div class="d-flex justify-content-between small text-muted mb-1">
              <span>Fulfillment: <strong>${fmtNum(recSum)}</strong> / <strong>${fmtNum(ordSum)}</strong> (${pct}%)</span>
              <span>Pending: <strong>${fmtNum(pendSum)}</strong></span>
            </div>
            <div class="progress" style="height:6px;"><div class="progress-bar ${pct >= 100 ? 'bg-success' : ''}" style="width:${pct}%"></div></div>
          </div>
          <div class="table-responsive">
            <table class="table table-sm align-middle mb-0 ss-table">
              <thead class="table-light">
                <tr><th>Item (SKU)</th><th class="text-end">Ordered</th><th class="text-end">Received</th><th class="text-end">Pending</th><th class="text-end">Unit Cost</th></tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>
      `;
    }).join('');

    wrap.querySelectorAll('[data-issue-po]').forEach(btn => {
      btn.onclick = async () => {
        try {
          await post(`/api/procurement/purchase-orders/${btn.dataset.issuePo}/issue/`);
          toast('PO issued — status set to Ordered.', 'success');
          await refreshAll();
        } catch (err) { toast(err.message, 'danger'); }
      };
    });
    wrap.querySelectorAll('[data-cancel-po]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Cancel this Purchase Order?')) return;
        try {
          await post(`/api/procurement/purchase-orders/${btn.dataset.cancelPo}/cancel/`);
          toast('Purchase Order cancelled.', 'warning');
          await refreshAll();
        } catch (err) { toast(err.message, 'danger'); }
      };
    });
    wrap.querySelectorAll('[data-open-grn]').forEach(btn => {
      btn.onclick = () => openGRNModal(Number(btn.dataset.openGrn));
    });
  }

  function renderSuppliers(wrap) {
    if (!suppliers.length) {
      wrap.innerHTML = `<div class="card border-0 shadow-sm"><div class="card-body text-center py-5 text-muted">No suppliers registered yet.</div></div>`;
      return;
    }
    const rows = suppliers.map(s => `
      <tr>
        <td class="ss-mono fw-bold">${esc(s.code)}</td>
        <td><div class="fw-semibold">${esc(s.name)}</div><div class="small text-muted">${esc(s.email || '—')} · ${esc(s.phone || '—')}</div></td>
        <td><span class="badge bg-light text-dark border">${esc(s.category)}</span></td>
        <td>${esc(s.contact_name || '—')}</td>
        <td class="text-end">${s.lead_time_days} d</td>
        <td class="text-end">${s.po_count}</td>
        <td class="text-end fw-semibold ss-mono">${fmtNum(s.pending_qty)}</td>
        <td><span class="badge bg-success-subtle text-success-emphasis border">${esc(s.status)}</span></td>
      </tr>
    `).join('');
    wrap.innerHTML = `
      <div class="card border-0 shadow-sm">
        <div class="table-responsive">
          <table class="table table-hover align-middle mb-0 ss-table">
            <thead class="table-light">
              <tr><th>Code</th><th>Supplier Name</th><th>Category</th><th>Contact</th><th class="text-end">Lead Time</th><th class="text-end">POs</th><th class="text-end">Pending Qty</th><th>Status</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderGRNs(wrap) {
    if (!grns.length) {
      wrap.innerHTML = `<div class="card border-0 shadow-sm"><div class="card-body text-center py-5 text-muted">No Goods Receipts posted yet.</div></div>`;
      return;
    }
    const rows = grns.map(g => {
      const linesHTML = g.lines.map(l => `
        <div class="small mb-1">
          <span class="ss-mono fw-semibold">${esc(l.item_sku)}</span>:
          <span class="text-success fw-semibold">+${fmtNum(l.accepted_qty)} acc</span>
          ${Number(l.rejected_qty) > 0 ? `<span class="text-danger ms-1">(${fmtNum(l.rejected_qty)} rej)</span>` : ''}
          ${l.destination_location_code ? `→ <span class="ss-mono">${esc(l.destination_location_code)}</span>` : ''}
          <span class="text-muted ms-1">batch: ${l.batch_ref ? `<span class="ss-mono">${esc(l.batch_ref)}</span>` : '<em>unavailable</em>'}</span>
        </div>
      `).join('');
      return `
        <tr>
          <td class="ss-mono fw-bold">${esc(g.grn_number)}</td>
          <td class="ss-mono">${esc(g.po_number)}</td>
          <td class="small">${esc(g.supplier_name)}</td>
          <td class="ss-mono small">${esc(g.delivery_ref || '—')}</td>
          <td>${linesHTML}</td>
          <td class="small text-muted">${fmtDateTime(g.received_at)}</td>
        </tr>
      `;
    }).join('');
    wrap.innerHTML = `
      <div class="card border-0 shadow-sm">
        <div class="table-responsive">
          <table class="table table-hover align-middle mb-0 ss-table">
            <thead class="table-light">
              <tr><th>GRN #</th><th>PO Ref</th><th>Supplier</th><th>Delivery Note</th><th>Accepted / Rejected &amp; Put-Away</th><th>Received At</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderPOLinesDraft() {
    const wrap = document.getElementById('poLinesWrap');
    const purchasable = items.filter(i => i.category === 'RAW' || i.category === 'TRADING');
    wrap.innerHTML = poDraftLines.map((l, idx) => `
      <div class="row g-2 align-items-end">
        <div class="col-md-6">
          <select class="form-select form-select-sm" data-po-item="${idx}">
            ${purchasable.map(i => `<option value="${i.id}" ${String(l.item) === String(i.id) ? 'selected' : ''}>${esc(i.sku)} — ${esc(i.name)} [${esc(i.category)}]</option>`).join('')}
          </select>
        </div>
        <div class="col-md-2"><input type="number" step="0.01" min="0.01" class="form-control form-control-sm" data-po-qty="${idx}" value="${esc(l.ordered_qty)}" placeholder="Qty" /></div>
        <div class="col-md-3"><input type="number" step="0.01" min="0" class="form-control form-control-sm" data-po-cost="${idx}" value="${esc(l.unit_cost)}" placeholder="Unit cost" /></div>
        <div class="col-md-1 text-end"><button type="button" class="btn btn-sm btn-outline-danger" data-po-del="${idx}" ${poDraftLines.length === 1 ? 'disabled' : ''}><i class="bi bi-trash"></i></button></div>
      </div>
    `).join('');

    wrap.querySelectorAll('[data-po-item]').forEach(el => { el.onchange = e => { poDraftLines[el.dataset.poItem].item = Number(e.target.value); }; });
    wrap.querySelectorAll('[data-po-qty]').forEach(el => { el.oninput = e => { poDraftLines[el.dataset.poQty].ordered_qty = e.target.value; }; });
    wrap.querySelectorAll('[data-po-cost]').forEach(el => { el.oninput = e => { poDraftLines[el.dataset.poCost].unit_cost = e.target.value; }; });
    wrap.querySelectorAll('[data-po-del]').forEach(el => { el.onclick = () => { poDraftLines.splice(Number(el.dataset.poDel), 1); renderPOLinesDraft(); }; });
  }

  function openGRNModal(poId) {
    activeGrnPoId = poId;
    const po = pos.find(p => p.id === poId);
    if (!po) return;
    document.getElementById('grnModalTitle').textContent = `Receive Goods (GRN) — ${po.po_number}`;
    document.getElementById('grnErr').classList.add('d-none');
    document.getElementById('grnDeliveryRef').value = '';
    document.getElementById('grnNotes').value = '';

    const tbody = document.getElementById('grnLinesBody');
    tbody.innerHTML = po.lines.map(l => {
      const pend = Number(l.pending_qty);
      const validLocs = locations.filter(loc => loc.section === l.item_category);
      const opts = validLocs.map(loc => {
        const free = Math.max(0, Number(loc.capacity) - Number(loc.occupied_qty));
        return `<option value="${loc.id}">${esc(loc.code)} (Free: ${fmtNum(free)})</option>`;
      }).join('');
      return `
        <tr data-grn-poline="${l.id}">
          <td><div class="ss-mono fw-bold small">${esc(l.item_sku)}</div><div class="small text-muted">${esc(l.item_name)}</div></td>
          <td class="text-end ss-mono fw-bold">${fmtNum(pend)}</td>
          <td><input type="number" step="0.01" min="0" max="${pend}" class="form-control form-control-sm" data-grn-acc value="${pend}" ${pend === 0 ? 'disabled' : ''} /></td>
          <td><input type="number" step="0.01" min="0" class="form-control form-control-sm" data-grn-rej value="0" /></td>
          <td><input type="text" class="form-control form-control-sm ss-mono" data-grn-batch placeholder="optional" /></td>
          <td><select class="form-select form-select-sm" data-grn-loc ${pend === 0 ? 'disabled' : ''}>${opts}</select></td>
        </tr>
      `;
    }).join('');
    grnModal.show();
  }

  async function refreshAll() {
    const [s, p, g, itms, locs] = await Promise.all([
      get('/api/procurement/suppliers/'),
      get('/api/procurement/purchase-orders/'),
      get('/api/procurement/goods-receipts/'),
      get('/api/core/items/'),
      get('/api/warehouse/locations/'),
    ]);
    suppliers = s;
    pos = p;
    grns = g;
    items = itms;
    locations = locs;

    const cpoSup = document.getElementById('cpoSupplier');
    cpoSup.innerHTML = suppliers.map(sup => `<option value="${sup.id}">${esc(sup.name)}</option>`).join('');
    if (!poDraftLines.length) {
      const first = items.find(i => i.category === 'RAW') || items[0];
      if (first) poDraftLines = [{ item: first.id, ordered_qty: 20, unit_cost: first.unit_cost || 10 }];
    }
    renderPOLinesDraft();
    updateKpis();
    renderTab();
  }

  document.addEventListener('DOMContentLoaded', () => {
    supplierModal = new bootstrap.Modal(document.getElementById('supplierModal'));
    createPOModal = new bootstrap.Modal(document.getElementById('createPOModal'));
    grnModal = new bootstrap.Modal(document.getElementById('grnModal'));

    document.querySelectorAll('[data-ptab]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-ptab]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activeTab = btn.dataset.ptab;
        renderTab();
      });
    });

    document.getElementById('btnAddPOLine').onclick = () => {
      const next = items.find(i => i.category === 'RAW' || i.category === 'TRADING') || items[0];
      if (next) {
        poDraftLines.push({ item: next.id, ordered_qty: 10, unit_cost: next.unit_cost || 10 });
        renderPOLinesDraft();
      }
    };

    document.getElementById('supplierForm').addEventListener('submit', async e => {
      e.preventDefault();
      const errEl = document.getElementById('supErr');
      errEl.classList.add('d-none');
      try {
        await post('/api/procurement/suppliers/', {
          name: document.getElementById('supName').value,
          category: document.getElementById('supCat').value,
          lead_time_days: Number(document.getElementById('supLead').value) || 0,
          contact_name: document.getElementById('supContact').value,
          phone: document.getElementById('supPhone').value,
          email: document.getElementById('supEmail').value,
          is_sample_data: true,
        });
        supplierModal.hide();
        e.target.reset();
        activeTab = 'suppliers';
        toast('Supplier registered.', 'success');
        await refreshAll();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('d-none');
      }
    });

    document.getElementById('createPOForm').addEventListener('submit', async e => {
      e.preventDefault();
      const errEl = document.getElementById('cpoErr');
      errEl.classList.add('d-none');
      try {
        const po = await post('/api/procurement/purchase-orders/', {
          supplier: Number(document.getElementById('cpoSupplier').value),
          expected_date: document.getElementById('cpoDate').value || null,
          initial_status: document.getElementById('cpoStatus').value,
          notes: document.getElementById('cpoNotes').value,
          lines: poDraftLines,
        });
        createPOModal.hide();
        poDraftLines = [];
        activeTab = 'pos';
        toast(`Created ${po.po_number}.`, 'success');
        await refreshAll();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('d-none');
      }
    });

    document.getElementById('grnForm').addEventListener('submit', async e => {
      e.preventDefault();
      const errEl = document.getElementById('grnErr');
      errEl.classList.add('d-none');
      const lines = [];
      document.querySelectorAll('[data-grn-poline]').forEach(tr => {
        lines.push({
          po_line: Number(tr.dataset.grnPoline),
          accepted_qty: Number(tr.querySelector('[data-grn-acc]').value) || 0,
          rejected_qty: Number(tr.querySelector('[data-grn-rej]').value) || 0,
          batch_ref: tr.querySelector('[data-grn-batch]').value.trim() || null,
          destination_location: Number(tr.querySelector('[data-grn-loc]').value) || null,
        });
      });
      try {
        const grn = await post('/api/procurement/goods-receipts/', {
          purchase_order: activeGrnPoId,
          delivery_ref: document.getElementById('grnDeliveryRef').value,
          notes: document.getElementById('grnNotes').value,
          lines,
        });
        grnModal.hide();
        toast(`Posted ${grn.grn_number} — accepted stock added to WH-MAIN!`, 'success');
        await refreshAll();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('d-none');
      }
    });

    refreshAll();
  });
})();
