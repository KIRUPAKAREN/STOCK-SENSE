/*
 * Module 4 & 5: Procurement + Inventory Connection
 * - Supplier Registration (clearly labelled POC sample suppliers)
 * - Purchase Orders (ordered / received / pending quantities & auto status)
 * - Goods Receipt (GRN) that atomically updates real WH-MAIN inventory balances & logs movement
 */
window.StockSense = window.StockSense || {};
StockSense.Views = StockSense.Views || {};

StockSense.Views.procurement = {
  title: 'Procurement',
  subtitle: 'Supplier registration, purchase orders, ordered/received/pending tracking & goods receipt',
  activeTab: 'pos', // 'pos' | 'suppliers' | 'grns'

  renderActions() {
    return `
      <button class="btn btn-sm" id="btn-proc-new-sup">${StockSense.Icons.plus} Register Supplier</button>
      <button class="btn btn-primary btn-sm" id="btn-proc-new-po">${StockSense.Icons.plus} Create Purchase Order</button>
    `;
  },

  bindActions() {
    const supBtn = document.getElementById('btn-proc-new-sup');
    if (supBtn) supBtn.onclick = () => this.openRegisterSupplierModal();
    const poBtn = document.getElementById('btn-proc-new-po');
    if (poBtn) poBtn.onclick = () => this.openCreatePOModal();
  },

  render(root) {
    const store = StockSense.Store;
    const state = store.getState();
    const { fmtNum } = StockSense.UI;

    const totalOrdered = state.purchaseOrders
      .filter(p => p.status !== 'CANCELLED')
      .reduce((s, p) => s + p.lines.reduce((s2, l) => s2 + l.orderedQty, 0), 0);
    const totalReceived = state.purchaseOrders
      .filter(p => p.status !== 'CANCELLED')
      .reduce((s, p) => s + p.lines.reduce((s2, l) => s2 + l.receivedQty, 0), 0);
    const totalPending = Math.max(0, totalOrdered - totalReceived);

    let tabHTML = '';
    if (this.activeTab === 'pos') tabHTML = this.renderPOsTab();
    else if (this.activeTab === 'suppliers') tabHTML = this.renderSuppliersTab();
    else tabHTML = this.renderGRNsTab();

    root.innerHTML = `
      <div class="grid-4">
        <div class="kpi-card">
          <div class="kpi-label">Registered Suppliers</div>
          <div class="kpi-value">${state.suppliers.length}</div>
          <div class="kpi-meta">Clearly labelled POC sample records</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Ordered Qty (Active POs)</div>
          <div class="kpi-value">${fmtNum(totalOrdered)}</div>
          <div class="kpi-meta">Across ${state.purchaseOrders.filter(p => p.status !== 'CANCELLED').length} purchase orders</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Received Qty (In WH-MAIN)</div>
          <div class="kpi-value" style="color:var(--success)">${fmtNum(totalReceived)}</div>
          <div class="kpi-meta">${state.goodsReceipts.length} Goods Receipt Notes</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Pending Receipt Qty</div>
          <div class="kpi-value" style="color:var(--warning)">${fmtNum(totalPending)}</div>
          <div class="kpi-meta">Awaiting inbound GRN</div>
        </div>
      </div>

      <div class="toolbar">
        <div class="tabs">
          <button class="tab-btn ${this.activeTab === 'pos' ? 'active' : ''}" data-ptab="pos">Purchase Orders (${state.purchaseOrders.length})</button>
          <button class="tab-btn ${this.activeTab === 'suppliers' ? 'active' : ''}" data-ptab="suppliers">Suppliers (${state.suppliers.length})</button>
          <button class="tab-btn ${this.activeTab === 'grns' ? 'active' : ''}" data-ptab="grns">Goods Receipts / GRN (${state.goodsReceipts.length})</button>
        </div>
        <span class="poc-pill">No real company data — POC sample suppliers only</span>
      </div>

      ${tabHTML}
    `;

    root.querySelectorAll('[data-ptab]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.ptab;
        this.render(root);
      });
    });

    root.querySelectorAll('[data-receive-po]').forEach(btn => {
      btn.addEventListener('click', () => this.openReceiveGoodsModal(btn.dataset.receivePo));
    });

    root.querySelectorAll('[data-issue-po]').forEach(btn => {
      btn.addEventListener('click', () => {
        try {
          store.issuePurchaseOrder(btn.dataset.issuePo);
          StockSense.UI.toast(`Issued ${btn.dataset.issuePo} — status updated to Ordered.`, 'success');
        } catch (err) {
          StockSense.UI.toast(err.message, 'error');
        }
      });
    });

    root.querySelectorAll('[data-cancel-po]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!confirm(`Cancel ${btn.dataset.cancelPo}?`)) return;
        try {
          store.cancelPurchaseOrder(btn.dataset.cancelPo);
          StockSense.UI.toast(`Cancelled ${btn.dataset.cancelPo}.`, 'warning');
        } catch (err) {
          StockSense.UI.toast(err.message, 'error');
        }
      });
    });
  },

  renderPOsTab() {
    const store = StockSense.Store;
    const state = store.getState();
    const { esc, fmtNum, fmtCurrency, fmtDate, poStatusBadge } = StockSense.UI;

    if (!state.purchaseOrders.length) {
      return `<div class="card"><div class="empty-state"><strong>No Purchase Orders yet</strong>Click "Create Purchase Order" to begin.</div></div>`;
    }

    const cards = state.purchaseOrders.map(po => {
      const sup = store.getSupplier(po.supplierId);
      const ordSum = po.lines.reduce((s, l) => s + l.orderedQty, 0);
      const recSum = po.lines.reduce((s, l) => s + l.receivedQty, 0);
      const pendSum = Math.max(0, ordSum - recSum);
      const totalValue = po.lines.reduce((s, l) => s + l.orderedQty * l.unitCost, 0);
      const pct = ordSum > 0 ? Math.round((recSum / ordSum) * 100) : 0;
      const canReceive = po.status === 'ORDERED' || po.status === 'PARTIALLY_RECEIVED';

      const lineRows = po.lines.map(l => {
        const itm = store.getItem(l.itemId);
        const pend = Math.max(0, l.orderedQty - l.receivedQty);
        return `
          <tr>
            <td><span class="mono fw-600">${esc(itm?.sku || l.itemId)}</span> · ${esc(itm?.name || '')}</td>
            <td class="num">${fmtNum(l.orderedQty)}</td>
            <td class="num" style="color:var(--success);font-weight:600">${fmtNum(l.receivedQty)}</td>
            <td class="num" style="color:${pend > 0 ? 'var(--warning)' : 'var(--text-muted)'};font-weight:600">${fmtNum(pend)}</td>
            <td class="num">${fmtCurrency(l.unitCost)}</td>
            <td class="num">${fmtCurrency(l.orderedQty * l.unitCost)}</td>
          </tr>
        `;
      }).join('');

      return `
        <div class="card">
          <div class="card-header">
            <div>
              <div class="flex items-center gap-2 wrap">
                <h3 class="card-title mono">${esc(po.id)}</h3>
                ${poStatusBadge(po.status)}
                <span class="text-sm text-muted">· ${esc(sup?.name || po.supplierId)}</span>
              </div>
              <p class="card-subtitle">
                Expected: ${fmtDate(po.expectedDate)} · Total POC Value: <strong>${fmtCurrency(totalValue)}</strong>
                ${po.notes ? ` · ${esc(po.notes)}` : ''}
              </p>
            </div>
            <div class="flex items-center gap-2 wrap">
              ${po.status === 'DRAFT' ? `<button class="btn btn-primary btn-sm" data-issue-po="${esc(po.id)}">Issue PO</button>` : ''}
              ${canReceive ? `<button class="btn btn-success btn-sm" data-receive-po="${esc(po.id)}">${StockSense.Icons.truck} Receive Goods (GRN)</button>` : ''}
              ${po.status !== 'RECEIVED' && po.status !== 'CANCELLED' ? `<button class="btn btn-sm btn-danger-outline" data-cancel-po="${esc(po.id)}">Cancel</button>` : ''}
            </div>
          </div>
          <div class="card-body flush">
            <div style="padding:10px 18px;border-bottom:1px solid var(--border);background:var(--surface-subtle)">
              <div class="progress-label">
                <span>Fulfillment: <strong>${fmtNum(recSum)}</strong> received / <strong>${fmtNum(ordSum)}</strong> ordered (${pct}%)</span>
                <span>Pending: <strong>${fmtNum(pendSum)}</strong></span>
              </div>
              <div class="progress-bar"><div class="progress-fill" style="width:${pct}%;background:${pct >= 100 ? 'var(--success)' : 'var(--primary)'}"></div></div>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Item (SKU)</th>
                    <th class="num">Ordered</th>
                    <th class="num">Received</th>
                    <th class="num">Pending</th>
                    <th class="num">Unit Cost</th>
                    <th class="num">Line Total</th>
                  </tr>
                </thead>
                <tbody>${lineRows}</tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    }).join('');

    return `<div class="stack">${cards}</div>`;
  },

  renderSuppliersTab() {
    const store = StockSense.Store;
    const state = store.getState();
    const { esc, fmtNum } = StockSense.UI;

    const rows = state.suppliers.map(sup => {
      const supPOs = state.purchaseOrders.filter(p => p.supplierId === sup.id);
      const pendingQty = supPOs
        .filter(p => p.status !== 'CANCELLED')
        .reduce((s, p) => s + p.lines.reduce((s2, l) => s2 + Math.max(0, l.orderedQty - l.receivedQty), 0), 0);

      return `
        <tr>
          <td class="mono fw-700">${esc(sup.code)}</td>
          <td>
            <div class="fw-600">${esc(sup.name)}</div>
            <div class="text-xs text-muted">${esc(sup.email || '—')} · ${esc(sup.phone || '—')}</div>
          </td>
          <td><span class="badge badge-neutral">${esc(sup.category)}</span></td>
          <td>${esc(sup.contactName)}</td>
          <td class="num">${fmtNum(sup.leadTimeDays)} days</td>
          <td class="num">${supPOs.length}</td>
          <td class="num fw-600">${fmtNum(pendingQty)}</td>
          <td><span class="badge badge-green">${esc(sup.status)}</span></td>
        </tr>
      `;
    }).join('');

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Registered Suppliers (POC Sample Directory)</h2>
            <p class="card-subtitle">No external real-world company data is fabricated; add your own records using Register Supplier</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Supplier Name &amp; Contact</th>
                <th>Category Focus</th>
                <th>Contact Person</th>
                <th class="num">Lead Time</th>
                <th class="num">Total POs</th>
                <th class="num">Pending Qty</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  },

  renderGRNsTab() {
    const store = StockSense.Store;
    const state = store.getState();
    const { esc, fmtNum, fmtDateTime } = StockSense.UI;

    if (!state.goodsReceipts.length) {
      return `<div class="card"><div class="empty-state"><strong>No Goods Receipts recorded yet</strong>Receive items against an open PO to generate a GRN and update warehouse balances.</div></div>`;
    }

    const rows = state.goodsReceipts.map(grn => {
      const sup = store.getSupplier(grn.supplierId);
      const linesHTML = grn.lines.map(l => {
        const itm = store.getItem(l.itemId);
        const loc = store.getLocation(l.locationId);
        return `<div class="text-sm"><strong class="mono">${esc(itm?.sku)}</strong>: +${fmtNum(l.qty)} → <span class="mono fw-600">${esc(loc?.code)}</span></div>`;
      }).join('');
      return `
        <tr>
          <td class="mono fw-700">${esc(grn.id)}</td>
          <td class="mono">${esc(grn.poId)}</td>
          <td>${esc(sup?.name || grn.supplierId)}</td>
          <td class="mono text-xs">${esc(grn.deliveryRef)}</td>
          <td>${linesHTML}</td>
          <td class="text-sm text-muted">${esc(grn.notes || '—')}</td>
          <td class="text-xs text-muted">${fmtDateTime(grn.receivedAt)}</td>
        </tr>
      `;
    }).join('');

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Goods Receipt History (GRN)</h2>
            <p class="card-subtitle">Every GRN directly incremented the corresponding WH-MAIN bin balance and wrote a GOODS_RECEIPT ledger entry</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>GRN ID</th>
                <th>PO Reference</th>
                <th>Supplier</th>
                <th>Delivery Note</th>
                <th>Items Received &amp; Put-Away Bin</th>
                <th>Notes</th>
                <th>Received At</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `;
  },

  openRegisterSupplierModal() {
    const { openModal, closeModal, toast } = StockSense.UI;
    openModal({
      title: 'Register Supplier',
      subtitle: 'Add a supplier record for purchase orders (clearly label sample data during POC)',
      bodyHTML: `
        <div id="sup-err" class="form-error hidden"></div>
        <div class="form-grid">
          <div class="form-field span-2">
            <label for="sup-name">Supplier Name *</label>
            <input id="sup-name" class="form-control" placeholder="e.g., [POC Sample] Supplier D — Packaging" />
          </div>
          <div class="form-field">
            <label for="sup-cat">Primary Category</label>
            <select id="sup-cat" class="form-control">
              <option value="Raw Materials">Raw Materials</option>
              <option value="Trading Goods">Trading Goods</option>
              <option value="Consumables & Packaging">Consumables &amp; Packaging</option>
            </select>
          </div>
          <div class="form-field">
            <label for="sup-lead">Typical Lead Time (days)</label>
            <input id="sup-lead" type="number" min="0" class="form-control" value="5" />
          </div>
          <div class="form-field">
            <label for="sup-contact">Contact Person</label>
            <input id="sup-contact" class="form-control" placeholder="Sample Contact Name" />
          </div>
          <div class="form-field">
            <label for="sup-phone">Phone Placeholder</label>
            <input id="sup-phone" class="form-control" placeholder="POC-000-0000" />
          </div>
          <div class="form-field span-2">
            <label for="sup-email">Email Placeholder</label>
            <input id="sup-email" type="email" class="form-control" placeholder="supplier@poc-sample.invalid" />
          </div>
        </div>
      `,
      footerHTML: `
        <button class="btn" id="btn-cancel-sup">Cancel</button>
        <button class="btn btn-primary" id="btn-save-sup">Register Supplier</button>
      `,
      onMount(bodyEl, footerEl) {
        footerEl.querySelector('#btn-cancel-sup').onclick = closeModal;
        footerEl.querySelector('#btn-save-sup').onclick = () => {
          const errEl = bodyEl.querySelector('#sup-err');
          errEl.classList.add('hidden');
          try {
            const sup = StockSense.Store.addSupplier({
              name: bodyEl.querySelector('#sup-name').value,
              category: bodyEl.querySelector('#sup-cat').value,
              leadTimeDays: bodyEl.querySelector('#sup-lead').value,
              contactName: bodyEl.querySelector('#sup-contact').value,
              phone: bodyEl.querySelector('#sup-phone').value,
              email: bodyEl.querySelector('#sup-email').value
            });
            StockSense.Views.procurement.activeTab = 'suppliers';
            closeModal();
            toast(`Registered ${sup.name}`, 'success');
          } catch (err) {
            errEl.textContent = err.message;
            errEl.classList.remove('hidden');
          }
        };
      }
    });
  },

  openCreatePOModal() {
    const store = StockSense.Store;
    const state = store.getState();
    const { esc, openModal, closeModal, toast } = StockSense.UI;

    const purchasableItems = state.items.filter(i => i.category === 'RAW' || i.category === 'TRADING');
    const lines = [{ itemId: purchasableItems[0]?.id || '', orderedQty: 20, unitCost: purchasableItems[0]?.unitCost || 0 }];

    const renderLines = (container) => {
      container.innerHTML = lines.map((l, idx) => `
        <div style="display:grid;grid-template-columns:2fr 0.8fr 0.8fr auto;gap:8px;align-items:end">
          <div class="form-field">
            <label>Item</label>
            <select class="form-control" data-po-itm="${idx}">
              ${state.items.map(i => `<option value="${esc(i.id)}" ${l.itemId === i.id ? 'selected' : ''}>${esc(i.sku)} — ${esc(i.name)} (${esc(i.category)})</option>`).join('')}
            </select>
          </div>
          <div class="form-field">
            <label>Ordered Qty</label>
            <input type="number" min="1" step="any" class="form-control" data-po-qty="${idx}" value="${esc(l.orderedQty)}" />
          </div>
          <div class="form-field">
            <label>Unit Cost</label>
            <input type="number" min="0" step="0.01" class="form-control" data-po-cost="${idx}" value="${esc(l.unitCost)}" />
          </div>
          <button type="button" class="btn btn-sm btn-danger-outline" data-po-del="${idx}" ${lines.length === 1 ? 'disabled' : ''}>${StockSense.Icons.trash}</button>
        </div>
      `).join('');

      container.querySelectorAll('[data-po-itm]').forEach(el => {
        el.onchange = e => {
          const i = Number(e.target.dataset.poItm);
          lines[i].itemId = e.target.value;
          const itm = store.getItem(e.target.value);
          if (itm) lines[i].unitCost = itm.unitCost;
          renderLines(container);
        };
      });
      container.querySelectorAll('[data-po-qty]').forEach(el => {
        el.oninput = e => { lines[Number(e.target.dataset.poQty)].orderedQty = e.target.value; };
      });
      container.querySelectorAll('[data-po-cost]').forEach(el => {
        el.oninput = e => { lines[Number(e.target.dataset.poCost)].unitCost = e.target.value; };
      });
      container.querySelectorAll('[data-po-del]').forEach(el => {
        el.onclick = () => {
          if (lines.length > 1) {
            lines.splice(Number(el.dataset.poDel), 1);
            renderLines(container);
          }
        };
      });
    };

    openModal({
      title: 'Create Purchase Order',
      subtitle: 'Order Raw Materials or Trading Goods from a registered supplier',
      wide: true,
      bodyHTML: `
        <div id="po-create-err" class="form-error hidden"></div>
        <div class="form-grid">
          <div class="form-field">
            <label for="cpo-sup">Supplier *</label>
            <select id="cpo-sup" class="form-control">
              ${state.suppliers.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-field">
            <label for="cpo-date">Expected Delivery Date</label>
            <input id="cpo-date" type="date" class="form-control" value="2027-01-04" />
          </div>
          <div class="form-field">
            <label for="cpo-status">Initial Status</label>
            <select id="cpo-status" class="form-control">
              <option value="ORDERED">Ordered (Issued Immediately)</option>
              <option value="DRAFT">Draft (Issue Later)</option>
            </select>
          </div>
          <div class="form-field">
            <label for="cpo-notes">Notes</label>
            <input id="cpo-notes" class="form-control" placeholder="e.g., Replenishment for upcoming production run" />
          </div>
        </div>
        <div class="divider"></div>
        <div class="flex items-center justify-between">
          <strong class="text-sm">Order Line Items</strong>
          <button type="button" class="btn btn-sm" id="btn-po-add-line">${StockSense.Icons.plus} Add Line</button>
        </div>
        <div id="po-lines-wrap" class="stack" style="gap:10px"></div>
      `,
      footerHTML: `
        <button class="btn" id="btn-cancel-cpo">Cancel</button>
        <button class="btn btn-primary" id="btn-save-cpo">Create Purchase Order</button>
      `,
      onMount(bodyEl, footerEl) {
        const wrap = bodyEl.querySelector('#po-lines-wrap');
        renderLines(wrap);
        bodyEl.querySelector('#btn-po-add-line').onclick = () => {
          const fallback = purchasableItems[lines.length % purchasableItems.length] || state.items[0];
          lines.push({ itemId: fallback?.id || '', orderedQty: 10, unitCost: fallback?.unitCost || 0 });
          renderLines(wrap);
        };
        footerEl.querySelector('#btn-cancel-cpo').onclick = closeModal;
        footerEl.querySelector('#btn-save-cpo').onclick = () => {
          const errEl = bodyEl.querySelector('#po-create-err');
          errEl.classList.add('hidden');
          try {
            const po = store.createPurchaseOrder({
              supplierId: bodyEl.querySelector('#cpo-sup').value,
              expectedDate: bodyEl.querySelector('#cpo-date').value,
              initialStatus: bodyEl.querySelector('#cpo-status').value,
              notes: bodyEl.querySelector('#cpo-notes').value,
              lines
            });
            StockSense.Views.procurement.activeTab = 'pos';
            closeModal();
            toast(`Created ${po.id} (${po.status}).`, 'success');
          } catch (err) {
            errEl.textContent = err.message;
            errEl.classList.remove('hidden');
          }
        };
      }
    });
  },

  openReceiveGoodsModal(poId) {
    const store = StockSense.Store;
    const state = store.getState();
    const po = store.getPO(poId);
    if (!po) return;
    const sup = store.getSupplier(po.supplierId);
    const { esc, fmtNum, openModal, closeModal, toast } = StockSense.UI;

    const lineHTML = po.lines.map(l => {
      const itm = store.getItem(l.itemId);
      const pending = Math.max(0, l.orderedQty - l.receivedQty);
      const defaultBin = state.locations.find(loc => loc.sectionId === itm?.category)?.id || '';
      return `
        <tr data-grn-line="${esc(l.lineId)}">
          <td>
            <div class="mono fw-700">${esc(itm?.sku)}</div>
            <div class="text-xs text-muted">${esc(itm?.name)}</div>
          </td>
          <td class="num">${fmtNum(l.orderedQty)}</td>
          <td class="num">${fmtNum(l.receivedQty)}</td>
          <td class="num fw-700" style="color:${pending > 0 ? 'var(--warning)' : 'var(--text-muted)'}">${fmtNum(pending)}</td>
          <td style="width:110px">
            <input type="number" min="0" max="${pending}" step="any" class="form-control" data-grn-qty value="${pending}" ${pending === 0 ? 'disabled' : ''} />
          </td>
          <td style="min-width:210px">
            <select class="form-control" data-grn-loc ${pending === 0 ? 'disabled' : ''}>
              ${StockSense.UI.locationOptionsHTML(defaultBin, itm?.category)}
            </select>
          </td>
        </tr>
      `;
    }).join('');

    openModal({
      title: `Receive Goods (GRN) — ${po.id}`,
      subtitle: `${sup?.name || po.supplierId} · Received items immediately update WH-MAIN inventory balances`,
      wide: true,
      bodyHTML: `
        <div id="grn-err" class="form-error hidden"></div>
        <div class="form-grid">
          <div class="form-field">
            <label for="grn-ref">Delivery Note / Packing Slip Ref</label>
            <input id="grn-ref" class="form-control mono" placeholder="e.g., SAMPLE-DN-501" />
          </div>
          <div class="form-field">
            <label for="grn-notes">Inspection / Receipt Notes</label>
            <input id="grn-notes" class="form-control" placeholder="e.g., Visual check passed, put away" />
          </div>
        </div>
        <div class="table-wrap" style="border:1px solid var(--border);border-radius:10px">
          <table class="data-table">
            <thead>
              <tr>
                <th>Item</th>
                <th class="num">Ordered</th>
                <th class="num">Received</th>
                <th class="num">Pending</th>
                <th>Receive Now</th>
                <th>Put-Away Location *</th>
              </tr>
            </thead>
            <tbody>${lineHTML}</tbody>
          </table>
        </div>
      `,
      footerHTML: `
        <button class="btn" id="btn-cancel-grn">Cancel</button>
        <button class="btn btn-success" id="btn-save-grn">${StockSense.Icons.check} Confirm Goods Receipt &amp; Update Inventory</button>
      `,
      onMount(bodyEl, footerEl) {
        footerEl.querySelector('#btn-cancel-grn').onclick = closeModal;
        footerEl.querySelector('#btn-save-grn').onclick = () => {
          const errEl = bodyEl.querySelector('#grn-err');
          errEl.classList.add('hidden');
          const receipts = [];
          bodyEl.querySelectorAll('[data-grn-line]').forEach(tr => {
            const lineId = tr.dataset.grnLine;
            const qty = tr.querySelector('[data-grn-qty]')?.value || 0;
            const locationId = tr.querySelector('[data-grn-loc]')?.value || '';
            if (Number(qty) > 0) {
              receipts.push({ lineId, qty: Number(qty), locationId });
            }
          });
          try {
            const grn = store.receiveGoods({
              poId: po.id,
              deliveryRef: bodyEl.querySelector('#grn-ref').value,
              notes: bodyEl.querySelector('#grn-notes').value,
              receipts
            });
            closeModal();
            toast(`Recorded ${grn.id}. Warehouse inventory balances and PO status updated!`, 'success');
          } catch (err) {
            errEl.textContent = err.message;
            errEl.classList.remove('hidden');
          }
        };
      }
    });
  }
};
