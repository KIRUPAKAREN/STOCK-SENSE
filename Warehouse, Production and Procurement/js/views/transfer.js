/* Module 2: Stock Transfer with live availability preview, validation & movement logging */
window.StockSense = window.StockSense || {};
StockSense.Views = StockSense.Views || {};

StockSense.Views.transfer = {
  title: 'Stock Transfer',
  subtitle: 'Move real inventory between storage locations with quantity validation and audit trail',
  draft: { itemId: '', sourceLocationId: '', destLocationId: '', qty: '', notes: '' },

  prefill({ itemId, sourceLocationId }) {
    this.draft.itemId = itemId || '';
    this.draft.sourceLocationId = sourceLocationId || '';
    this.draft.destLocationId = '';
    this.draft.qty = '';
  },

  renderActions() {
    return `<button class="btn btn-sm" data-nav="warehouse">${StockSense.Icons.warehouse} View Bins</button>`;
  },

  render(root) {
    const store = StockSense.Store;
    const state = store.getState();
    const { esc, fmtNum, fmtDateTime, sectionBadge, toast } = StockSense.UI;

    const itemOptions = state.items.map(i => {
      const total = store.getItemTotalQty(i.id);
      return `<option value="${esc(i.id)}" ${this.draft.itemId === i.id ? 'selected' : ''}>${esc(i.sku)} — ${esc(i.name)} (On-hand: ${fmtNum(total)} ${esc(i.uom)})</option>`;
    }).join('');

    const sourceLocs = this.draft.itemId ? store.getItemLocations(this.draft.itemId) : [];
    const sourceOptions = sourceLocs.length
      ? sourceLocs.map(sl => `<option value="${esc(sl.locationId)}" ${this.draft.sourceLocationId === sl.locationId ? 'selected' : ''}>${esc(sl.location?.code)} (${esc(sl.location?.rack)} / ${esc(sl.location?.shelf)}) — Avail: ${fmtNum(sl.qty)}</option>`).join('')
      : `<option value="">${this.draft.itemId ? 'No stock on hand in any bin' : 'Select an item first…'}</option>`;

    const selectedItem = this.draft.itemId ? store.getItem(this.draft.itemId) : null;
    const destOptions = StockSense.UI.locationOptionsHTML(this.draft.destLocationId, selectedItem?.category);

    const srcAvail = (this.draft.itemId && this.draft.sourceLocationId)
      ? store.getBalance(this.draft.itemId, this.draft.sourceLocationId) : 0;
    const dstCurr = (this.draft.itemId && this.draft.destLocationId)
      ? store.getBalance(this.draft.itemId, this.draft.destLocationId) : 0;
    const srcLoc = this.draft.sourceLocationId ? store.getLocation(this.draft.sourceLocationId) : null;
    const dstLoc = this.draft.destLocationId ? store.getLocation(this.draft.destLocationId) : null;
    const qtyNum = Number(this.draft.qty) || 0;
    const crossSection = srcLoc && dstLoc && srcLoc.sectionId !== dstLoc.sectionId;
    const dstAfterTotal = dstLoc ? store.getLocationTotalQty(dstLoc.id) + qtyNum : 0;
    const capWarn = dstLoc && qtyNum > 0 && dstAfterTotal > dstLoc.capacity;

    const transfers = state.movements.filter(m => m.type === 'TRANSFER');
    const historyHTML = transfers.length
      ? transfers.map(m => {
          const item = store.getItem(m.itemId);
          const f = store.getLocation(m.fromLocationId);
          const t = store.getLocation(m.toLocationId);
          return `
            <tr>
              <td class="mono fw-700">${esc(m.referenceId)}</td>
              <td><div class="fw-600 mono">${esc(item?.sku)}</div><div class="text-xs text-muted">${esc(item?.name)}</div></td>
              <td>${item ? sectionBadge(item.category) : ''}</td>
              <td class="mono">${esc(f?.code || '—')}</td>
              <td class="mono fw-600">${esc(t?.code || '—')}</td>
              <td class="num fw-700">${fmtNum(m.qty)} <span class="text-xs text-muted">${esc(item?.uom || '')}</span></td>
              <td class="text-sm text-muted">${esc(m.notes || '—')}</td>
              <td class="text-sm text-muted">${fmtDateTime(m.timestamp)}</td>
            </tr>
          `;
        }).join('')
      : `<tr><td colspan="8"><div class="empty-state"><strong>No transfers recorded yet</strong>Submit the form above to record your first stock movement.</div></td></tr>`;

    root.innerHTML = `
      <div class="grid-asymmetric">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Create Stock Transfer</h2>
              <p class="card-subtitle">Validates available stock at the source location before committing</p>
            </div>
          </div>
          <div class="card-body">
            <div id="trf-err" class="form-error hidden mb-2"></div>
            <form id="transfer-form" class="form-grid">
              <div class="form-field span-2">
                <label for="trf-item">Item (SKU) *</label>
                <select id="trf-item" class="form-control" required>
                  <option value="">Select an item to transfer…</option>
                  ${itemOptions}
                </select>
                <span class="form-hint">Includes Raw Materials, Trading Goods, stored Semi-Finished Goods, and Finished Goods.</span>
              </div>

              <div class="form-field">
                <label for="trf-src">Source Location *</label>
                <select id="trf-src" class="form-control" required>
                  ${sourceLocs.length ? '<option value="">Select source bin…</option>' : ''}
                  ${sourceOptions}
                </select>
                ${this.draft.sourceLocationId ? `<span class="form-hint">Available: <strong>${fmtNum(srcAvail)} ${esc(selectedItem?.uom || '')}</strong></span>` : ''}
              </div>

              <div class="form-field">
                <label for="trf-dst">Destination Location *</label>
                <select id="trf-dst" class="form-control" required>
                  ${destOptions}
                </select>
              </div>

              <div class="form-field">
                <label for="trf-qty">Transfer Quantity *</label>
                <input id="trf-qty" type="number" min="0.01" step="any" class="form-control" placeholder="Enter quantity…" value="${esc(this.draft.qty)}" required />
                ${srcAvail > 0 ? `<button type="button" class="btn-link text-xs" id="trf-use-max" style="align-self:flex-start">Use max available (${fmtNum(srcAvail)})</button>` : ''}
              </div>

              <div class="form-field">
                <label for="trf-notes">Reason / Reference Note</label>
                <input id="trf-notes" class="form-control" placeholder="e.g., Re-slotting, line staging" value="${esc(this.draft.notes)}" />
              </div>

              ${crossSection ? `
                <div class="form-field span-2">
                  <div class="callout callout-amber">
                    ${StockSense.Icons.alert}
                    <div>Cross-section transfer: moving from <strong>${esc(store.getSection(srcLoc.sectionId)?.name)}</strong> to <strong>${esc(store.getSection(dstLoc.sectionId)?.name)}</strong>. This is allowed and will be recorded in the movement ledger.</div>
                  </div>
                </div>
              ` : ''}

              ${capWarn ? `
                <div class="form-field span-2">
                  <div class="callout callout-amber">
                    ${StockSense.Icons.alert}
                    <div>Capacity warning: destination bin ${esc(dstLoc.code)} will hold ${fmtNum(dstAfterTotal)} / ${fmtNum(dstLoc.capacity)} nominal capacity.</div>
                  </div>
                </div>
              ` : ''}

              <div class="form-field span-2 flex items-center justify-between wrap" style="flex-direction:row;margin-top:4px">
                <button type="button" class="btn" id="trf-clear">Clear Form</button>
                <button type="submit" class="btn btn-primary">${StockSense.Icons.transfer} Execute Stock Transfer</button>
              </div>
            </form>
          </div>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Live Balance Impact Preview</h2>
            </div>
            <div class="card-body">
              ${(srcLoc || dstLoc) ? `
                <div class="preview-box">
                  <div class="preview-node">
                    <div class="label">Source</div>
                    <div class="loc">${esc(srcLoc?.code || 'Not selected')}</div>
                    <div class="qty-delta" style="color:${qtyNum > srcAvail ? 'var(--danger)' : 'var(--text-secondary)'}">
                      ${srcLoc ? `${fmtNum(srcAvail)} → ${fmtNum(srcAvail - qtyNum)} ${esc(selectedItem?.uom || '')}` : '—'}
                    </div>
                  </div>
                  <div class="preview-arrow">→</div>
                  <div class="preview-node">
                    <div class="label">Destination</div>
                    <div class="loc">${esc(dstLoc?.code || 'Not selected')}</div>
                    <div class="qty-delta" style="color:var(--success)">
                      ${dstLoc ? `${fmtNum(dstCurr)} → ${fmtNum(dstCurr + qtyNum)} ${esc(selectedItem?.uom || '')}` : '—'}
                    </div>
                  </div>
                </div>
                ${qtyNum > srcAvail && srcLoc ? `<div class="form-error mt-2">Quantity (${fmtNum(qtyNum)}) exceeds available stock (${fmtNum(srcAvail)}) at ${esc(srcLoc.code)}.</div>` : ''}
              ` : `<div class="empty-state" style="padding:20px"><strong>Select item, source &amp; destination</strong>Preview will show exact before/after balances.</div>`}
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Transfer Rules</h2>
            </div>
            <div class="card-body stack text-sm text-muted" style="gap:8px">
              <div>• Source and destination locations must be different.</div>
              <div>• Quantities greater than the source bin balance are strictly blocked.</div>
              <div>• <strong>Semi-finished goods</strong> stored in <span class="mono">SEC-SF</span> are real inventory and can be freely transferred like any other item.</div>
              <div>• Every transfer writes an immutable <span class="badge badge-blue">TRANSFER</span> record in the Movement Ledger.</div>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Stock Transfer History</h2>
            <p class="card-subtitle">${transfers.length} recorded location-to-location movement${transfers.length === 1 ? '' : 's'}</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Transfer Ref</th>
                <th>Item</th>
                <th>Type</th>
                <th>From Location</th>
                <th>To Location</th>
                <th class="num">Qty</th>
                <th>Notes</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>${historyHTML}</tbody>
          </table>
        </div>
      </div>
    `;

    const itemSel = root.querySelector('#trf-item');
    const srcSel = root.querySelector('#trf-src');
    const dstSel = root.querySelector('#trf-dst');
    const qtyEl = root.querySelector('#trf-qty');
    const notesEl = root.querySelector('#trf-notes');

    itemSel.addEventListener('change', e => {
      this.draft.itemId = e.target.value;
      const locs = store.getItemLocations(this.draft.itemId);
      this.draft.sourceLocationId = locs.length === 1 ? locs[0].locationId : '';
      this.draft.destLocationId = '';
      this.render(root);
    });
    srcSel.addEventListener('change', e => {
      this.draft.sourceLocationId = e.target.value;
      this.render(root);
    });
    dstSel.addEventListener('change', e => {
      this.draft.destLocationId = e.target.value;
      this.render(root);
    });
    qtyEl.addEventListener('input', e => {
      this.draft.qty = e.target.value;
    });
    qtyEl.addEventListener('change', () => this.render(root));
    notesEl.addEventListener('input', e => {
      this.draft.notes = e.target.value;
    });

    const maxBtn = root.querySelector('#trf-use-max');
    if (maxBtn) {
      maxBtn.addEventListener('click', () => {
        this.draft.qty = String(srcAvail);
        this.render(root);
      });
    }

    root.querySelector('#trf-clear').addEventListener('click', () => {
      this.draft = { itemId: '', sourceLocationId: '', destLocationId: '', qty: '', notes: '' };
      this.render(root);
    });

    root.querySelector('#transfer-form').addEventListener('submit', e => {
      e.preventDefault();
      const errEl = root.querySelector('#trf-err');
      errEl.classList.add('hidden');
      try {
        const mov = store.executeTransfer({
          itemId: this.draft.itemId,
          sourceLocationId: this.draft.sourceLocationId,
          destLocationId: this.draft.destLocationId,
          qty: qtyEl.value,
          notes: notesEl.value
        });
        toast(`Transferred ${fmtNum(mov.qty)} units (${mov.referenceId}). Ledger updated!`, 'success');
        this.draft = { itemId: '', sourceLocationId: '', destLocationId: '', qty: '', notes: '' };
        this.render(root);
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      }
    });
  }
};
