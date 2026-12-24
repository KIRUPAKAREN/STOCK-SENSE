/*
 * Module 3: Production Tracking
 * - Link orders to Customer Demand or Internal Requirement
 * - Up to 3 configurable semi-finished stages (NOT every product uses all 3!)
 * - Stage-wise material consumption (from warehouse bin OR direct prior-stage WIP handoff)
 * - Output disposition:
 *     (a) Store in Warehouse -> real inventory balance + PROD_OUTPUT_STORED movement
 *     (b) Direct Handoff to Next Stage -> STAGE_HANDOFF record with NO storage event invented
 */
window.StockSense = window.StockSense || {};
StockSense.Views = StockSense.Views || {};

StockSense.Views.production = {
  title: 'Production Tracking',
  subtitle: 'Demand-linked production orders with up to 3 configurable semi-finished stages',
  selectedOrderId: null,
  statusFilter: 'ALL',

  renderActions() {
    return `<button class="btn btn-primary btn-sm" id="btn-prod-new">${StockSense.Icons.plus} New Production Order</button>`;
  },

  bindActions() {
    const btn = document.getElementById('btn-prod-new');
    if (btn) btn.onclick = () => this.openCreateOrderModal();
  },

  render(root) {
    const store = StockSense.Store;
    const state = store.getState();
    const { esc, fmtNum, fmtDate, prodStatusBadge, priorityBadge } = StockSense.UI;

    const orders = state.productionOrders.filter(o => this.statusFilter === 'ALL' || o.status === this.statusFilter);
    if (!this.selectedOrderId && orders.length) {
      this.selectedOrderId = orders[0].id;
    } else if (this.selectedOrderId && !state.productionOrders.some(o => o.id === this.selectedOrderId)) {
      this.selectedOrderId = orders[0]?.id || null;
    }
    const selectedOrder = this.selectedOrderId ? store.getProductionOrder(this.selectedOrderId) : null;

    const totalOrders = state.productionOrders.length;
    const inProgress = state.productionOrders.filter(o => o.status === 'IN_PROGRESS').length;
    const completed = state.productionOrders.filter(o => o.status === 'COMPLETED').length;
    const wipHandoffs = state.productionOrders.reduce((s, o) => s + o.stages.reduce((s2, st) => s2 + (st.pendingHandoffQty || 0), 0), 0);

    const listRows = orders.length ? orders.map(o => {
      const fg = store.getItem(o.finishedItemId);
      const enabledCount = o.stages.filter(s => s.enabled).length;
      const activeClass = selectedOrder && selectedOrder.id === o.id ? 'style="background:var(--primary-soft)"' : '';
      return `
        <tr data-select-po="${esc(o.id)}" style="cursor:pointer" ${activeClass}>
          <td>
            <div class="mono fw-700" ${selectedOrder?.id === o.id ? 'style="color:var(--primary)"' : ''}>${esc(o.id)}</div>
            <div class="text-xs text-muted">${fmtDate(o.dueDate)}</div>
          </td>
          <td>
            <div class="fw-600">${esc(fg?.sku || o.finishedItemId)}</div>
            <div class="text-xs text-muted">${enabledCount} stage${enabledCount === 1 ? '' : 's'} enabled</div>
          </td>
          <td>
            <span class="badge ${o.demandType === 'CUSTOMER' ? 'badge-blue' : 'badge-neutral'}">${o.demandType === 'CUSTOMER' ? 'Customer' : 'Internal'}</span>
            <div class="text-xs mono text-muted mt-1">${esc(o.demandRef)}</div>
          </td>
          <td class="num fw-600">${fmtNum(o.completedQty)} / ${fmtNum(o.plannedQty)}</td>
          <td>${priorityBadge(o.priority)}</td>
          <td>${prodStatusBadge(o.status)}</td>
        </tr>
      `;
    }).join('') : `<tr><td colspan="6"><div class="empty-state"><strong>No production orders match this filter</strong></div></td></tr>`;

    root.innerHTML = `
      <div class="callout callout-purple">
        ${StockSense.Icons.info}
        <div>
          <strong>Flexible Stage &amp; Inventory Rules:</strong> Products configure <strong>1, 2, or 3</strong> stages as needed—unused stages stay disabled. Stored semi-finished output updates <span class="mono">SEC-SF</span> real inventory; direct stage-to-stage handoffs log a <span class="badge badge-handoff">Direct Stage Handoff</span> with <strong>no storage event</strong>.
        </div>
      </div>

      <div class="grid-4">
        <div class="kpi-card">
          <div class="kpi-label">Total Production Orders</div>
          <div class="kpi-value">${totalOrders}</div>
          <div class="kpi-meta">Customer &amp; internal demand</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">In Progress</div>
          <div class="kpi-value">${inProgress}</div>
          <div class="kpi-meta">Active multi-stage runs</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Completed Orders</div>
          <div class="kpi-value">${completed}</div>
          <div class="kpi-meta">Finished goods stored</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Direct WIP Handoff Pool</div>
          <div class="kpi-value">${fmtNum(wipHandoffs)}</div>
          <div class="kpi-meta">Units in transit between stages (not stored)</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Production Orders</h2>
            <p class="card-subtitle">Click an order to inspect stages, consume materials, and record output</p>
          </div>
          <select class="form-control input-compact" id="prod-status-filter">
            <option value="ALL" ${this.statusFilter === 'ALL' ? 'selected' : ''}>All Statuses</option>
            <option value="PLANNED" ${this.statusFilter === 'PLANNED' ? 'selected' : ''}>Planned</option>
            <option value="IN_PROGRESS" ${this.statusFilter === 'IN_PROGRESS' ? 'selected' : ''}>In Progress</option>
            <option value="COMPLETED" ${this.statusFilter === 'COMPLETED' ? 'selected' : ''}>Completed</option>
            <option value="CANCELLED" ${this.statusFilter === 'CANCELLED' ? 'selected' : ''}>Cancelled</option>
          </select>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Order ID / Due</th>
                <th>Product &amp; Routing</th>
                <th>Demand Link</th>
                <th class="num">Completed / Planned</th>
                <th>Priority</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>${listRows}</tbody>
          </table>
        </div>
      </div>

      ${selectedOrder ? this.renderOrderDetail(selectedOrder) : ''}
    `;

    root.querySelector('#prod-status-filter').addEventListener('change', e => {
      this.statusFilter = e.target.value;
      this.render(root);
    });

    root.querySelectorAll('[data-select-po]').forEach(row => {
      row.addEventListener('click', () => {
        this.selectedOrderId = row.dataset.selectPo;
        this.render(root);
      });
    });

    root.querySelectorAll('[data-run-stage]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.openRecordStageModal(btn.dataset.orderId, Number(btn.dataset.runStage));
      });
    });

    const cancelBtn = root.querySelector('[data-cancel-order]');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        if (!confirm(`Cancel production order ${cancelBtn.dataset.cancelOrder}?`)) return;
        try {
          store.cancelProductionOrder(cancelBtn.dataset.cancelOrder);
          StockSense.UI.toast(`Cancelled ${cancelBtn.dataset.cancelOrder}`, 'warning');
        } catch (err) {
          StockSense.UI.toast(err.message, 'error');
        }
      });
    }
  },

  renderOrderDetail(order) {
    const store = StockSense.Store;
    const { esc, fmtNum, fmtDate, fmtDateTime, prodStatusBadge, priorityBadge, movementBadge } = StockSense.UI;
    const fg = store.getItem(order.finishedItemId);
    const enabledStages = order.stages.filter(s => s.enabled);

    const pipelineNodes = [];
    order.stages.forEach((st, idx) => {
      if (idx > 0) pipelineNodes.push(`<div class="stage-connector">→</div>`);
      const outItem = store.getItem(st.outputItemId);
      if (!st.enabled) {
        pipelineNodes.push(`
          <div class="stage-node disabled">
            <div class="flex items-center justify-between gap-2">
              <span class="mono text-xs fw-700">STAGE ${st.stageNumber}</span>
              <span class="badge badge-neutral">Not Used</span>
            </div>
            <div class="fw-600 text-muted">${esc(st.name)}</div>
            <div class="text-xs text-muted">Skipped for this product routing.</div>
          </div>
        `);
        return;
      }

      const enabledPos = enabledStages.findIndex(e => e.stageNumber === st.stageNumber);
      const isLast = enabledPos === enabledStages.length - 1;
      const prevEnabled = enabledPos > 0 ? enabledStages[enabledPos - 1] : null;
      const canRun = order.status !== 'CANCELLED';

      pipelineNodes.push(`
        <div class="stage-node ${st.status === 'COMPLETED' ? 'completed' : st.status === 'IN_PROGRESS' ? 'active' : ''}">
          <div class="flex items-center justify-between gap-2">
            <span class="mono text-xs fw-700">STAGE ${st.stageNumber}${isLast ? ' · FINAL' : ''}</span>
            ${prodStatusBadge(st.status)}
          </div>
          <div class="fw-700">${esc(st.name)}</div>
          <div class="text-xs text-muted">Output: <span class="mono fw-600">${esc(outItem?.sku || st.outputItemId)}</span> ${isLast ? '(Finished Good)' : '(Semi-Finished)'}</div>
          ${prevEnabled && prevEnabled.pendingHandoffQty > 0 ? `
            <div class="callout callout-indigo" style="padding:6px 8px;font-size:11px">
              <strong>${fmtNum(prevEnabled.pendingHandoffQty)} unit(s)</strong> waiting via direct handoff from Stage ${prevEnabled.stageNumber} (not stored).
            </div>
          ` : ''}
          <div class="stage-metrics">
            <div class="stage-metric-box"><span>Produced</span><strong>${fmtNum(st.producedQty)} / ${fmtNum(order.plannedQty)}</strong></div>
            <div class="stage-metric-box"><span>Stored</span><strong>${fmtNum(st.storedQty)}</strong></div>
            <div class="stage-metric-box"><span>Direct Pass</span><strong>${fmtNum(st.directHandoffQty)}</strong></div>
            <div class="stage-metric-box"><span>Scrap</span><strong>${fmtNum(st.scrapQty)}</strong></div>
          </div>
          ${canRun ? `
            <button class="btn btn-primary btn-sm mt-1" data-run-stage="${st.stageNumber}" data-order-id="${esc(order.id)}">
              ${StockSense.Icons.plus} Record Stage Run
            </button>
          ` : ''}
        </div>
      `);
    });

    // Collect all movements linked to this production order
    const orderMovs = store.getState().movements.filter(m => m.referenceId && m.referenceId.startsWith(order.id));
    const historyHTML = orderMovs.length
      ? orderMovs.map(m => {
          const item = store.getItem(m.itemId);
          const fLoc = m.fromLocationId ? store.getLocation(m.fromLocationId) : null;
          const tLoc = m.toLocationId ? store.getLocation(m.toLocationId) : null;
          let detail = '';
          if (m.type === 'STAGE_HANDOFF') {
            detail = `${esc(m.fromStage)} → ${esc(m.toStage)} · <strong>No warehouse storage event</strong>`;
          } else if (m.type === 'PROD_CONSUME') {
            detail = `Consumed from <span class="mono">${esc(fLoc?.code || '—')}</span>`;
          } else if (m.type === 'PROD_OUTPUT_STORED') {
            detail = `Stored in <span class="mono fw-600">${esc(tLoc?.code || '—')}</span> (real inventory)`;
          }
          return `
            <tr>
              <td class="mono text-xs">${esc(m.id)}</td>
              <td>${movementBadge(m.type, m.storageEvent)}</td>
              <td class="mono fw-600">${esc(item?.sku)}</td>
              <td class="num fw-700">${fmtNum(m.qty)}</td>
              <td class="text-sm">${detail}</td>
              <td class="text-xs text-muted">${esc(m.referenceId)}</td>
              <td class="text-xs text-muted">${fmtDateTime(m.timestamp)}</td>
            </tr>
          `;
        }).join('')
      : `<tr><td colspan="7"><div class="empty-state"><strong>No stage activity recorded yet</strong>Click "Record Stage Run" on an enabled stage above to consume material and log output.</div></td></tr>`;

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <div class="flex items-center gap-2 wrap">
              <h2 class="card-title mono">${esc(order.id)}</h2>
              ${prodStatusBadge(order.status)}
              ${priorityBadge(order.priority)}
              <span class="badge ${order.demandType === 'CUSTOMER' ? 'badge-blue' : 'badge-neutral'}">${order.demandType === 'CUSTOMER' ? 'Customer Demand' : 'Internal Req.'}: ${esc(order.demandRef)}</span>
            </div>
            <p class="card-subtitle">
              Target Product: <strong>${esc(fg?.sku)} — ${esc(fg?.name)}</strong> · Planned: <strong>${fmtNum(order.plannedQty)} ${esc(fg?.uom || '')}</strong> · Due: ${fmtDate(order.dueDate)}
              ${order.notes ? ` · ${esc(order.notes)}` : ''}
            </p>
          </div>
          ${order.status !== 'COMPLETED' && order.status !== 'CANCELLED' ? `<button class="btn btn-sm btn-danger-outline" data-cancel-order="${esc(order.id)}">Cancel Order</button>` : ''}
        </div>
        <div class="card-body stack">
          <div class="pipeline">${pipelineNodes.join('')}</div>
          <div class="divider"></div>
          <div>
            <h3 class="card-title mb-2">Stage-Wise Consumption, Output &amp; Movement History</h3>
            <div class="table-wrap" style="border:1px solid var(--border);border-radius:10px">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Mov ID</th>
                    <th>Event Type</th>
                    <th>Item</th>
                    <th class="num">Qty</th>
                    <th>Location / Stage Flow</th>
                    <th>Reference</th>
                    <th>Timestamp</th>
                  </tr>
                </thead>
                <tbody>${historyHTML}</tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;
  },

  openCreateOrderModal() {
    const store = StockSense.Store;
    const state = store.getState();
    const { esc, openModal, closeModal, toast } = StockSense.UI;

    const fgItems = state.items.filter(i => i.category === 'FINISHED');
    const semiItems = state.items.filter(i => i.category === 'SEMI');

    const getDefaultStages = (fgId) => {
      const tpl = store.getTemplateForItem(fgId);
      if (tpl) return tpl.stages.map(s => ({ ...s }));
      return [
        { stageNumber: 1, enabled: true, name: 'Stage 1 — Fabrication', outputItemId: semiItems[0]?.id || fgId },
        { stageNumber: 2, enabled: false, name: 'Stage 2 — Sub-Assembly', outputItemId: semiItems[1]?.id || fgId },
        { stageNumber: 3, enabled: false, name: 'Stage 3 — Final Assembly', outputItemId: fgId }
      ];
    };

    const initialFG = fgItems[0]?.id || '';
    let stagesDraft = getDefaultStages(initialFG);

    const renderStageConfigs = (container) => {
      const enabledNums = stagesDraft.filter(s => s.enabled).map(s => s.stageNumber);
      const lastEnabled = enabledNums.length ? Math.max(...enabledNums) : null;
      const fgSelId = document.getElementById('po-fg')?.value || initialFG;

      container.innerHTML = stagesDraft.map((s, idx) => {
        const isLast = s.enabled && s.stageNumber === lastEnabled;
        return `
          <div class="stage-config-card ${s.enabled ? '' : 'off'}">
            <div class="stage-config-head">
              <label class="switch-label">
                <input type="checkbox" data-st-toggle="${idx}" ${s.enabled ? 'checked' : ''} />
                Stage ${s.stageNumber} ${isLast ? '<span class="badge badge-finished">Final Output</span>' : s.enabled ? '<span class="badge badge-semi">Semi-Finished</span>' : '<span class="badge badge-neutral">Disabled / Skipped</span>'}
              </label>
            </div>
            ${s.enabled ? `
              <div class="form-grid">
                <div class="form-field">
                  <label>Stage Name</label>
                  <input class="form-control" data-st-name="${idx}" value="${esc(s.name)}" />
                </div>
                <div class="form-field">
                  <label>Stage Output Item</label>
                  ${isLast
                    ? `<input class="form-control mono" value="${esc(store.getItem(fgSelId)?.sku || '')} (Finished Good)" disabled />`
                    : `<select class="form-control" data-st-out="${idx}">
                        ${semiItems.map(si => `<option value="${esc(si.id)}" ${s.outputItemId === si.id ? 'selected' : ''}>${esc(si.sku)} — ${esc(si.name)}</option>`).join('')}
                       </select>`}
                </div>
              </div>
            ` : `<div class="text-xs text-muted">Stage ${s.stageNumber} will be skipped in this production order.</div>`}
          </div>
        `;
      }).join('');

      container.querySelectorAll('[data-st-toggle]').forEach(cb => {
        cb.addEventListener('change', e => {
          const i = Number(e.target.dataset.stToggle);
          stagesDraft[i].enabled = e.target.checked;
          renderStageConfigs(container);
        });
      });
      container.querySelectorAll('[data-st-name]').forEach(inp => {
        inp.addEventListener('input', e => {
          stagesDraft[Number(e.target.dataset.stName)].name = e.target.value;
        });
      });
      container.querySelectorAll('[data-st-out]').forEach(sel => {
        sel.addEventListener('change', e => {
          stagesDraft[Number(e.target.dataset.stOut)].outputItemId = e.target.value;
        });
      });
    };

    openModal({
      title: 'Create Production Order',
      subtitle: 'Link to customer demand or internal requirement and configure 1–3 stages',
      wide: true,
      bodyHTML: `
        <div id="prod-create-err" class="form-error hidden"></div>
        <div class="form-grid">
          <div class="form-field">
            <label for="po-fg">Finished Good Product *</label>
            <select id="po-fg" class="form-control">
              ${fgItems.map(f => `<option value="${esc(f.id)}">${esc(f.sku)} — ${esc(f.name)}</option>`).join('')}
            </select>
            <span class="form-hint" id="po-tpl-note"></span>
          </div>
          <div class="form-field">
            <label for="po-qty">Planned Quantity *</label>
            <input id="po-qty" type="number" min="1" class="form-control" value="10" />
          </div>
          <div class="form-field">
            <label for="po-demand-type">Demand Source *</label>
            <select id="po-demand-type" class="form-control">
              <option value="CUSTOMER">Customer Demand</option>
              <option value="INTERNAL">Internal Requirement</option>
            </select>
          </div>
          <div class="form-field">
            <label for="po-demand-ref">Demand Reference ID *</label>
            <input id="po-demand-ref" class="form-control mono" placeholder="e.g., CD-SAMPLE-2001 or IR-SAMPLE-015" value="CD-SAMPLE-2001" />
          </div>
          <div class="form-field">
            <label for="po-due">Due Date</label>
            <input id="po-due" type="date" class="form-control" value="2027-01-05" />
          </div>
          <div class="form-field">
            <label for="po-priority">Priority</label>
            <select id="po-priority" class="form-control">
              <option value="NORMAL">Normal</option>
              <option value="HIGH">High</option>
              <option value="LOW">Low</option>
            </select>
          </div>
          <div class="form-field span-2">
            <label for="po-notes">Production Notes</label>
            <input id="po-notes" class="form-control" placeholder="Optional notes about routing or batch…" />
          </div>
        </div>

        <div class="divider"></div>
        <div>
          <div class="fw-700">Configurable Semi-Finished Stages (up to 3)</div>
          <p class="text-xs text-muted mt-1">Toggle only the stages required for this product. The last enabled stage automatically produces the selected Finished Good.</p>
          <div id="stage-config-list" class="stack mt-2" style="gap:9px"></div>
        </div>
      `,
      footerHTML: `
        <button class="btn" id="btn-cancel-prod">Cancel</button>
        <button class="btn btn-primary" id="btn-save-prod">Create Production Order</button>
      `,
      onMount(bodyEl, footerEl) {
        const fgSel = bodyEl.querySelector('#po-fg');
        const noteEl = bodyEl.querySelector('#po-tpl-note');
        const listEl = bodyEl.querySelector('#stage-config-list');
        const demandType = bodyEl.querySelector('#po-demand-type');
        const demandRef = bodyEl.querySelector('#po-demand-ref');

        const syncTplNote = () => {
          const tpl = store.getTemplateForItem(fgSel.value);
          noteEl.textContent = tpl ? `Default routing: ${tpl.note}` : 'Custom routing — configure stages below.';
        };
        syncTplNote();
        renderStageConfigs(listEl);

        fgSel.addEventListener('change', () => {
          stagesDraft = getDefaultStages(fgSel.value);
          syncTplNote();
          renderStageConfigs(listEl);
        });

        demandType.addEventListener('change', () => {
          if (demandType.value === 'INTERNAL' && demandRef.value.startsWith('CD-')) {
            demandRef.value = 'IR-SAMPLE-015';
          } else if (demandType.value === 'CUSTOMER' && demandRef.value.startsWith('IR-')) {
            demandRef.value = 'CD-SAMPLE-2001';
          }
        });

        footerEl.querySelector('#btn-cancel-prod').onclick = closeModal;
        footerEl.querySelector('#btn-save-prod').onclick = () => {
          const errEl = bodyEl.querySelector('#prod-create-err');
          errEl.classList.add('hidden');
          try {
            const order = store.createProductionOrder({
              finishedItemId: fgSel.value,
              demandType: demandType.value,
              demandRef: demandRef.value,
              plannedQty: bodyEl.querySelector('#po-qty').value,
              dueDate: bodyEl.querySelector('#po-due').value,
              priority: bodyEl.querySelector('#po-priority').value,
              notes: bodyEl.querySelector('#po-notes').value,
              stages: stagesDraft
            });
            StockSense.Views.production.selectedOrderId = order.id;
            closeModal();
            toast(`Created ${order.id} with ${order.stages.filter(s => s.enabled).length} enabled stage(s).`, 'success');
          } catch (err) {
            errEl.textContent = err.message;
            errEl.classList.remove('hidden');
          }
        };
      }
    });
  },

  openRecordStageModal(orderId, stageNumber) {
    const store = StockSense.Store;
    const state = store.getState();
    const order = store.getProductionOrder(orderId);
    if (!order) return;

    const enabledStages = order.stages.filter(s => s.enabled);
    const stageIdx = enabledStages.findIndex(s => s.stageNumber === stageNumber);
    const stage = enabledStages[stageIdx];
    const prevStage = stageIdx > 0 ? enabledStages[stageIdx - 1] : null;
    const nextStage = stageIdx < enabledStages.length - 1 ? enabledStages[stageIdx + 1] : null;
    const outItem = store.getItem(stage.outputItemId);

    const { esc, fmtNum, openModal, closeModal, toast } = StockSense.UI;

    // Seed consumption rows sensibly
    const tpl = store.getTemplateForItem(order.finishedItemId);
    const tplStage = tpl?.stages.find(s => s.stageNumber === stageNumber);
    const remainingQty = Math.max(1, order.plannedQty - stage.producedQty);
    const defaultRunQty = prevStage && prevStage.pendingHandoffQty > 0 ? prevStage.pendingHandoffQty : Math.min(remainingQty, 5);

    const consumptionRows = [];
    if (prevStage && prevStage.pendingHandoffQty > 0) {
      consumptionRows.push({
        sourceType: 'WIP_HANDOFF',
        itemId: prevStage.outputItemId,
        locationId: '',
        qty: Math.min(prevStage.pendingHandoffQty, defaultRunQty)
      });
    } else if (prevStage) {
      const semiLocs = store.getItemLocations(prevStage.outputItemId);
      consumptionRows.push({
        sourceType: 'LOCATION',
        itemId: prevStage.outputItemId,
        locationId: semiLocs[0]?.locationId || '',
        qty: defaultRunQty
      });
    }

    if (tplStage && tplStage.defaultConsumption?.length) {
      tplStage.defaultConsumption.forEach(dc => {
        const locs = store.getItemLocations(dc.itemId);
        consumptionRows.push({
          sourceType: 'LOCATION',
          itemId: dc.itemId,
          locationId: locs[0]?.locationId || '',
          qty: dc.qtyPerUnit * defaultRunQty
        });
      });
    } else if (!consumptionRows.length) {
      const rawItem = state.items.find(i => i.category === 'RAW');
      const locs = rawItem ? store.getItemLocations(rawItem.id) : [];
      consumptionRows.push({
        sourceType: 'LOCATION',
        itemId: rawItem?.id || '',
        locationId: locs[0]?.locationId || '',
        qty: defaultRunQty
      });
    }

    const preferredDestSec = outItem?.category === 'FINISHED' ? 'FINISHED' : 'SEMI';
    const defaultDestLoc = state.locations.find(l => l.sectionId === preferredDestSec)?.id || '';

    const buildConsumptionHTML = (container) => {
      container.innerHTML = consumptionRows.map((row, idx) => {
        const isWip = row.sourceType === 'WIP_HANDOFF';
        const availLocs = row.itemId ? store.getItemLocations(row.itemId) : [];
        return `
          <div style="display:grid;grid-template-columns:1.2fr 1.6fr 0.7fr auto;gap:8px;align-items:end;padding:8px;border:1px solid var(--border);border-radius:8px;background:var(--surface-subtle)">
            <div class="form-field">
              <label>Input Source</label>
              <select class="form-control" data-c-src="${idx}">
                <option value="LOCATION" ${!isWip ? 'selected' : ''}>Warehouse Bin</option>
                ${prevStage ? `<option value="WIP_HANDOFF" ${isWip ? 'selected' : ''}>Direct WIP (Stage ${prevStage.stageNumber}: ${fmtNum(prevStage.pendingHandoffQty)} avail)</option>` : ''}
              </select>
            </div>
            <div class="form-field">
              <label>${isWip ? 'WIP Item from Prior Stage' : 'Item &amp; Source Bin'}</label>
              ${isWip ? `
                <input class="form-control mono" value="${esc(store.getItem(prevStage.outputItemId)?.sku)} (no bin)" disabled />
              ` : `
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
                  <select class="form-control" data-c-item="${idx}">
                    <option value="">Item…</option>
                    ${state.items.map(i => `<option value="${esc(i.id)}" ${row.itemId === i.id ? 'selected' : ''}>${esc(i.sku)}</option>`).join('')}
                  </select>
                  <select class="form-control" data-c-loc="${idx}">
                    <option value="">Bin…</option>
                    ${availLocs.map(al => `<option value="${esc(al.locationId)}" ${row.locationId === al.locationId ? 'selected' : ''}>${esc(al.location?.code)} (${fmtNum(al.qty)})</option>`).join('')}
                  </select>
                </div>
              `}
            </div>
            <div class="form-field">
              <label>Qty</label>
              <input type="number" min="0" step="any" class="form-control" data-c-qty="${idx}" value="${esc(row.qty)}" />
            </div>
            <button type="button" class="btn btn-sm btn-danger-outline" data-c-del="${idx}" title="Remove line">${StockSense.Icons.trash}</button>
          </div>
        `;
      }).join('') || `<div class="text-sm text-muted">No material consumption lines added. Click "+ Add Material Line" if this stage consumes stock.</div>`;

      container.querySelectorAll('[data-c-src]').forEach(el => {
        el.onchange = e => {
          const i = Number(e.target.dataset.cSrc);
          consumptionRows[i].sourceType = e.target.value;
          if (e.target.value === 'WIP_HANDOFF' && prevStage) {
            consumptionRows[i].itemId = prevStage.outputItemId;
            consumptionRows[i].locationId = '';
          }
          buildConsumptionHTML(container);
        };
      });
      container.querySelectorAll('[data-c-item]').forEach(el => {
        el.onchange = e => {
          const i = Number(e.target.dataset.cItem);
          consumptionRows[i].itemId = e.target.value;
          const locs = store.getItemLocations(e.target.value);
          consumptionRows[i].locationId = locs[0]?.locationId || '';
          buildConsumptionHTML(container);
        };
      });
      container.querySelectorAll('[data-c-loc]').forEach(el => {
        el.onchange = e => { consumptionRows[Number(e.target.dataset.cLoc)].locationId = e.target.value; };
      });
      container.querySelectorAll('[data-c-qty]').forEach(el => {
        el.oninput = e => { consumptionRows[Number(e.target.dataset.cQty)].qty = e.target.value; };
      });
      container.querySelectorAll('[data-c-del]').forEach(el => {
        el.onclick = () => {
          consumptionRows.splice(Number(el.dataset.cDel), 1);
          buildConsumptionHTML(container);
        };
      });
    };

    openModal({
      title: `Record Stage ${stage.stageNumber} Run — ${stage.name}`,
      subtitle: `${order.id} · Output SKU: ${outItem?.sku || stage.outputItemId} (${nextStage ? 'Semi-Finished' : 'Finished Good'})`,
      wide: true,
      bodyHTML: `
        <div id="stage-run-err" class="form-error hidden"></div>

        <div>
          <div class="flex items-center justify-between mb-2">
            <div>
              <strong class="text-sm">1. Material Consumption</strong>
              <div class="text-xs text-muted">Deduct inputs from warehouse bins or directly from prior stage WIP handoff.</div>
            </div>
            <button type="button" class="btn btn-sm" id="btn-add-cons">${StockSense.Icons.plus} Add Material Line</button>
          </div>
          <div id="cons-rows" class="stack" style="gap:8px"></div>
        </div>

        <div class="divider"></div>

        <div>
          <strong class="text-sm">2. Stage Output Quantity</strong>
          <div class="form-grid mt-2">
            <div class="form-field">
              <label for="sr-out-qty">Good Output Qty (${esc(outItem?.uom || 'pcs')}) *</label>
              <input id="sr-out-qty" type="number" min="0.01" step="any" class="form-control" value="${esc(defaultRunQty)}" />
            </div>
            <div class="form-field">
              <label for="sr-scrap-qty">Scrap / Reject Qty (optional)</label>
              <input id="sr-scrap-qty" type="number" min="0" step="any" class="form-control" value="0" />
            </div>
          </div>
        </div>

        <div class="divider"></div>

        <div>
          <strong class="text-sm">3. Output Routing Decision *</strong>
          <div class="radio-cards mt-2">
            <label class="radio-card">
              <input type="radio" name="sr-disp" value="STORE_INVENTORY" checked />
              <div>
                <strong>Store in Warehouse</strong>
                <span>Updates real inventory balance in ${nextStage ? 'SEC-SF (Semi-Finished)' : 'SEC-FG (Finished Goods)'} and records a storage movement.</span>
              </div>
            </label>
            ${nextStage ? `
              <label class="radio-card handoff">
                <input type="radio" name="sr-disp" value="DIRECT_HANDOFF" />
                <div>
                  <strong>Pass Directly to Stage ${nextStage.stageNumber}</strong>
                  <span>Records a stage-to-stage movement <em>without</em> inventing a warehouse storage event or bin balance.</span>
                </div>
              </label>
            ` : `
              <div class="radio-card" style="opacity:0.55;cursor:not-allowed">
                <div>
                  <strong>Direct Handoff Unavailable</strong>
                  <span>This is the final enabled stage—finished goods must be stored in the warehouse.</span>
                </div>
              </div>
            `}
          </div>

          <div id="sr-dest-wrap" class="form-field mt-2">
            <label for="sr-dest-loc">Destination Storage Location *</label>
            <select id="sr-dest-loc" class="form-control">
              ${StockSense.UI.locationOptionsHTML(defaultDestLoc, preferredDestSec)}
            </select>
          </div>

          <div id="sr-handoff-note" class="callout callout-indigo mt-2 hidden">
            ${StockSense.Icons.info}
            <div>Output will move directly to <strong>Stage ${nextStage?.stageNumber} (${esc(nextStage?.name || '')})</strong>. Zero warehouse bin balance will be created; only a <span class="badge badge-handoff">STAGE_HANDOFF</span> record is added to history.</div>
          </div>
        </div>

        <div class="form-field">
          <label for="sr-notes">Run / Operator Notes</label>
          <input id="sr-notes" class="form-control" placeholder="e.g., Batch completed cleanly on shift A" />
        </div>
      `,
      footerHTML: `
        <button class="btn" id="btn-cancel-sr">Cancel</button>
        <button class="btn btn-primary" id="btn-save-sr">${StockSense.Icons.check} Record Stage Run</button>
      `,
      onMount(bodyEl, footerEl) {
        const consContainer = bodyEl.querySelector('#cons-rows');
        buildConsumptionHTML(consContainer);

        bodyEl.querySelector('#btn-add-cons').onclick = () => {
          const defaultItem = state.items.find(i => i.category === 'RAW');
          const locs = defaultItem ? store.getItemLocations(defaultItem.id) : [];
          consumptionRows.push({
            sourceType: 'LOCATION',
            itemId: defaultItem?.id || '',
            locationId: locs[0]?.locationId || '',
            qty: 1
          });
          buildConsumptionHTML(consContainer);
        };

        const destWrap = bodyEl.querySelector('#sr-dest-wrap');
        const handoffNote = bodyEl.querySelector('#sr-handoff-note');
        bodyEl.querySelectorAll('input[name="sr-disp"]').forEach(radio => {
          radio.onchange = () => {
            const isDirect = radio.value === 'DIRECT_HANDOFF' && radio.checked;
            destWrap.classList.toggle('hidden', isDirect);
            handoffNote.classList.toggle('hidden', !isDirect);
          };
        });

        footerEl.querySelector('#btn-cancel-sr').onclick = closeModal;
        footerEl.querySelector('#btn-save-sr').onclick = () => {
          const errEl = bodyEl.querySelector('#stage-run-err');
          errEl.classList.add('hidden');
          const disp = bodyEl.querySelector('input[name="sr-disp"]:checked')?.value || 'STORE_INVENTORY';
          try {
            const run = store.recordStageRun({
              orderId,
              stageNumber,
              consumptions: consumptionRows,
              outputQty: bodyEl.querySelector('#sr-out-qty').value,
              scrapQty: bodyEl.querySelector('#sr-scrap-qty').value,
              disposition: disp,
              destLocationId: disp === 'STORE_INVENTORY' ? bodyEl.querySelector('#sr-dest-loc').value : null,
              notes: bodyEl.querySelector('#sr-notes').value
            });
            closeModal();
            if (disp === 'STORE_INVENTORY') {
              toast(`Stored ${fmtNum(run.outputQty)} units in warehouse (${run.runId}). Inventory updated!`, 'success');
            } else {
              toast(`Passed ${fmtNum(run.outputQty)} units directly to Stage ${run.nextStageNumber} (${run.runId}) — no storage event created.`, 'info');
            }
          } catch (err) {
            errEl.textContent = err.message;
            errEl.classList.remove('hidden');
          }
        };
      }
    });
  }
};
