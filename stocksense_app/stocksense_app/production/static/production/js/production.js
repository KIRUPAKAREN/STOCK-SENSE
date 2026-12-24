/* Production Tracking UI Controller (Bootstrap 5 + DRF API) */
(function () {
  const { get, post, esc, fmtNum, fmtDateTime, movementBadge, toast } = window.StockSenseAPI;

  let orders = [];
  let templates = [];
  let fgItems = [];
  let semiItems = [];
  let allBalances = [];
  let allLocations = [];
  let selectedOrderId = null;
  let draftStages = [];
  let activeRunCtx = null; // { order, stage, prevStage, nextStage }
  let consRows = [];

  let newOrderModal, stageRunModal;

  function statusBadge(st) {
    const map = {
      PLANNED: ['bg-secondary-subtle text-secondary-emphasis border', 'Planned'],
      READY: ['ss-badge-handoff', 'Ready (WIP In)'],
      IN_PROGRESS: ['bg-primary-subtle text-primary-emphasis border border-primary-subtle', 'In Progress'],
      COMPLETED: ['bg-success-subtle text-success-emphasis border border-success-subtle', 'Completed'],
      SKIPPED: ['bg-light text-muted border', 'Not Used'],
      CANCELLED: ['bg-danger-subtle text-danger-emphasis border border-danger-subtle', 'Cancelled'],
    };
    const [cls, label] = map[st] || ['bg-light text-dark', st];
    return `<span class="badge ${cls}">${esc(label)}</span>`;
  }

  function updateKpis() {
    const active = orders.filter(o => o.status === 'IN_PROGRESS').length;
    const done = orders.filter(o => o.status === 'COMPLETED').length;
    const wip = orders.reduce((s, o) => s + o.stages.reduce((s2, st) => s2 + Number(st.pending_handoff_qty || 0), 0), 0);
    document.getElementById('prodKpiTotal').textContent = orders.length;
    document.getElementById('prodKpiActive').textContent = active;
    document.getElementById('prodKpiDone').textContent = done;
    document.getElementById('prodKpiWip').textContent = fmtNum(wip);
  }

  function renderOrdersTable() {
    const filter = document.getElementById('prodStatusFilter').value;
    const filtered = orders.filter(o => filter === 'ALL' || o.status === filter);
    const tbody = document.getElementById('prodOrdersBody');
    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-muted">No production orders match this filter.</td></tr>`;
      return;
    }
    if (!selectedOrderId || !orders.some(o => o.id === selectedOrderId)) {
      selectedOrderId = filtered[0].id;
    }
    tbody.innerHTML = filtered.map(o => {
      const enabledCnt = o.stages.filter(s => s.enabled).length;
      const isSel = o.id === selectedOrderId;
      return `
        <tr data-sel-order="${o.id}" style="cursor:pointer;" class="${isSel ? 'table-primary' : ''}">
          <td><div class="ss-mono fw-bold">${esc(o.order_number)}</div><div class="small text-muted">${esc(o.due_date || 'No due date')}</div></td>
          <td><div class="fw-semibold ss-mono">${esc(o.finished_item_sku)}</div><div class="small text-muted">${enabledCnt} stage${enabledCnt === 1 ? '' : 's'} enabled</div></td>
          <td><span class="badge ${o.demand_type === 'CUSTOMER' ? 'bg-primary-subtle text-primary-emphasis' : 'bg-secondary-subtle text-secondary-emphasis'}">${o.demand_type === 'CUSTOMER' ? 'Customer' : 'Internal'}</span><div class="ss-mono small text-muted">${esc(o.demand_ref)}</div></td>
          <td class="text-end ss-mono fw-semibold">${fmtNum(o.completed_qty)} / ${fmtNum(o.planned_qty)}</td>
          <td><span class="badge ${o.priority === 'HIGH' ? 'bg-danger-subtle text-danger-emphasis' : 'bg-light text-dark border'}">${esc(o.priority)}</span></td>
          <td>${statusBadge(o.status)}</td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('[data-sel-order]').forEach(tr => {
      tr.onclick = () => {
        selectedOrderId = Number(tr.dataset.selOrder);
        renderOrdersTable();
        loadOrderDetail(selectedOrderId);
      };
    });
  }

  async function loadOrderDetail(orderId) {
    const wrap = document.getElementById('prodOrderDetail');
    if (!orderId) { wrap.innerHTML = ''; return; }
    const data = await get(`/api/production/orders/${orderId}/`);
    const o = data.order;
    const movs = data.movements;
    const enabled = o.stages.filter(s => s.enabled);

    const stageCards = o.stages.map(st => {
      if (!st.enabled) {
        return `
          <div class="col-12 col-md-4">
            <div class="border border-2 rounded-3 p-3 h-100 bg-light text-muted" style="border-style:dashed !important;">
              <div class="d-flex justify-content-between mb-1"><span class="ss-mono small fw-bold">STAGE ${st.stage_number}</span>${statusBadge('SKIPPED')}</div>
              <div class="fw-semibold">${esc(st.name)}</div>
              <div class="small mt-1">Skipped for this product routing.</div>
            </div>
          </div>
        `;
      }
      const posIdx = enabled.findIndex(e => e.stage_number === st.stage_number);
      const isLast = posIdx === enabled.length - 1;
      const prev = posIdx > 0 ? enabled[posIdx - 1] : null;
      const borderCls = st.status === 'COMPLETED' ? 'border-success bg-success bg-opacity-10' : st.status === 'IN_PROGRESS' ? 'border-primary' : '';

      return `
        <div class="col-12 col-md-4">
          <div class="border rounded-3 p-3 h-100 bg-white d-flex flex-column gap-2 ${borderCls}">
            <div class="d-flex justify-content-between align-items-center"><span class="ss-mono small fw-bold">STAGE ${st.stage_number}${isLast ? ' · FINAL' : ''}</span>${statusBadge(st.status)}</div>
            <div class="fw-bold">${esc(st.name)}</div>
            <div class="small text-muted">Output: <span class="ss-mono fw-semibold text-dark">${esc(st.output_item_sku)}</span></div>
            ${prev && Number(prev.pending_handoff_qty) > 0 ? `
              <div class="small p-2 rounded-2" style="background:#eef2ff;color:#312e81;border:1px dashed #6366f1;">
                <strong>${fmtNum(prev.pending_handoff_qty)}</strong> unit(s) waiting via direct handoff from Stage ${prev.stage_number} (not stored).
              </div>
            ` : ''}
            <div class="row g-2 text-center small mt-auto">
              <div class="col-6"><div class="bg-light border rounded p-1"><div class="text-muted" style="font-size:0.65rem;">PRODUCED</div><div class="fw-bold">${fmtNum(st.produced_qty)} / ${fmtNum(o.planned_qty)}</div></div></div>
              <div class="col-6"><div class="bg-light border rounded p-1"><div class="text-muted" style="font-size:0.65rem;">STORED</div><div class="fw-bold">${fmtNum(st.stored_qty)}</div></div></div>
              <div class="col-6"><div class="bg-light border rounded p-1"><div class="text-muted" style="font-size:0.65rem;">DIRECT PASS</div><div class="fw-bold">${fmtNum(st.direct_handoff_qty)}</div></div></div>
              <div class="col-6"><div class="bg-light border rounded p-1"><div class="text-muted" style="font-size:0.65rem;">SCRAP</div><div class="fw-bold">${fmtNum(st.scrap_qty)}</div></div></div>
            </div>
            ${o.status !== 'CANCELLED' && Number(st.produced_qty) < Number(o.planned_qty) ? `
              <button class="btn btn-sm btn-primary mt-1" data-run-stage="${st.stage_number}"><i class="bi bi-plus-lg me-1"></i> Record Stage Run</button>
            ` : ''}
          </div>
        </div>
      `;
    }).join('');

    const movRows = movs.length ? movs.map(m => {
      const flow = m.movement_type === 'STAGE_HANDOFF'
        ? `${esc(m.from_stage)} → ${esc(m.to_stage)} <strong>(no storage)</strong>`
        : m.movement_type === 'PROD_CONSUME'
          ? `Consumed from <span class="ss-mono">${esc(m.from_location_code)}</span>`
          : `Stored into <span class="ss-mono fw-semibold">${esc(m.to_location_code)}</span>`;
      return `
        <tr>
          <td class="ss-mono small">${esc(m.movement_code)}</td>
          <td>${movementBadge(m.movement_type, m.storage_event)}</td>
          <td class="ss-mono fw-semibold">${esc(m.item_sku)}</td>
          <td class="text-end ss-mono fw-bold">${fmtNum(m.qty)}</td>
          <td class="small">${flow}</td>
          <td class="ss-mono small text-muted">${esc(m.reference_id)}</td>
          <td class="small text-muted">${fmtDateTime(m.created_at)}</td>
        </tr>
      `;
    }).join('') : `<tr><td colspan="7" class="text-center py-4 text-muted">No stage runs recorded yet.</td></tr>`;

    wrap.innerHTML = `
      <div class="card border-0 shadow-sm">
        <div class="card-header bg-white py-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
          <div>
            <div class="d-flex align-items-center gap-2 flex-wrap">
              <span class="h6 fw-bold ss-mono mb-0">${esc(o.order_number)}</span>
              ${statusBadge(o.status)}
              <span class="badge bg-light text-dark border">${esc(o.demand_type)}: ${esc(o.demand_ref)}</span>
            </div>
            <div class="small text-muted">Target: <strong>${esc(o.finished_item_sku)} — ${esc(o.finished_item_name)}</strong> · Planned: <strong>${fmtNum(o.planned_qty)}</strong> ${o.notes ? `· ${esc(o.notes)}` : ''}</div>
          </div>
          ${o.status !== 'COMPLETED' && o.status !== 'CANCELLED' ? `<button class="btn btn-sm btn-outline-danger" id="btnCancelOrder">Cancel Order</button>` : ''}
        </div>
        <div class="card-body">
          <div class="row g-3 mb-4">${stageCards}</div>
          <h3 class="h6 fw-bold mb-2">Stage-Wise Consumption, Output &amp; Movement History</h3>
          <div class="table-responsive border rounded-3">
            <table class="table table-sm align-middle mb-0 ss-table">
              <thead class="table-light">
                <tr><th>Mov Code</th><th>Event Type</th><th>Item</th><th class="text-end">Qty</th><th>Location / Stage Flow</th><th>Reference</th><th>Timestamp</th></tr>
              </thead>
              <tbody>${movRows}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    wrap.querySelectorAll('[data-run-stage]').forEach(btn => {
      btn.onclick = () => openStageRunModal(o, Number(btn.dataset.runStage));
    });
    const cancelBtn = document.getElementById('btnCancelOrder');
    if (cancelBtn) {
      cancelBtn.onclick = async () => {
        if (!confirm(`Cancel ${o.order_number}? Cancelled orders block all further stage runs.`)) return;
        try {
          await post(`/api/production/orders/${o.id}/cancel/`);
          toast(`Cancelled ${o.order_number}.`, 'warning');
          await refreshAll();
        } catch (err) { toast(err.message, 'danger'); }
      };
    }
  }

  function defaultDraftStages(fgId) {
    const tpl = templates.find(t => String(t.finished_item) === String(fgId));
    document.getElementById('noTplNote').textContent = tpl ? `Template: ${tpl.note}` : 'Custom routing — toggle 1–3 stages below.';
    if (tpl) {
      return tpl.stages.map(s => ({ stage_number: s.stage_number, enabled: s.enabled, name: s.name, output_item: s.output_item }));
    }
    return [
      { stage_number: 1, enabled: true, name: 'Wound Sleeve', output_item: semiItems[0]?.id || fgId },
      { stage_number: 2, enabled: false, name: 'Bearing-Fitted Sleeve', output_item: semiItems[1]?.id || fgId },
      { stage_number: 3, enabled: false, name: 'Final Assembly & Pack', output_item: fgId },
    ];
  }

  function renderDraftStages() {
    const fgId = Number(document.getElementById('noFG').value);
    const enabledNums = draftStages.filter(s => s.enabled).map(s => s.stage_number);
    const lastNum = enabledNums.length ? Math.max(...enabledNums) : null;
    const wrap = document.getElementById('noStagesWrap');

    wrap.innerHTML = draftStages.map((s, idx) => {
      const isLast = s.enabled && s.stage_number === lastNum;
      return `
        <div class="border rounded-3 p-2 ${s.enabled ? 'bg-white' : 'bg-light text-muted'}" style="${s.enabled ? '' : 'border-style:dashed !important;'}">
          <div class="d-flex align-items-center justify-content-between mb-1">
            <label class="form-check-label fw-bold small d-flex align-items-center gap-2">
              <input type="checkbox" class="form-check-input" data-st-tgl="${idx}" ${s.enabled ? 'checked' : ''} />
              Stage ${s.stage_number} ${isLast ? '<span class="badge ss-badge-finished">Final Output</span>' : s.enabled ? '<span class="badge ss-badge-semi">Semi-Finished</span>' : '<span class="badge bg-light text-muted border">Skipped</span>'}
            </label>
          </div>
          ${s.enabled ? `
            <div class="row g-2">
              <div class="col-md-6"><input class="form-control form-control-sm" data-st-name="${idx}" value="${esc(s.name)}" /></div>
              <div class="col-md-6">
                ${isLast
                  ? `<input class="form-control form-control-sm ss-mono" value="${esc(fgItems.find(f => f.id === fgId)?.sku || '')} (Finished Good)" disabled />`
                  : `<select class="form-select form-select-sm" data-st-out="${idx}">${semiItems.map(si => `<option value="${si.id}" ${s.output_item === si.id ? 'selected' : ''}>${esc(si.sku)} — ${esc(si.name)}</option>`).join('')}</select>`}
              </div>
            </div>
          ` : ''}
        </div>
      `;
    }).join('');

    wrap.querySelectorAll('[data-st-tgl]').forEach(cb => {
      cb.onchange = e => { draftStages[Number(cb.dataset.stTgl)].enabled = e.target.checked; renderDraftStages(); };
    });
    wrap.querySelectorAll('[data-st-name]').forEach(inp => {
      inp.oninput = e => { draftStages[Number(inp.dataset.stName)].name = e.target.value; };
    });
    wrap.querySelectorAll('[data-st-out]').forEach(sel => {
      sel.onchange = e => { draftStages[Number(sel.dataset.stOut)].output_item = Number(e.target.value); };
    });
  }

  function renderConsRows() {
    const { prevStage } = activeRunCtx;
    const wrap = document.getElementById('srConsWrap');
    const stockedMap = new Map();
    allBalances.forEach(b => {
      if (!stockedMap.has(b.item)) stockedMap.set(b.item, { id: b.item, sku: b.item_sku, name: b.item_name, bins: [] });
      stockedMap.get(b.item).bins.push(b);
    });
    const stockedItems = Array.from(stockedMap.values()).sort((a, b) => a.sku.localeCompare(b.sku));

    wrap.innerHTML = consRows.map((row, idx) => {
      const isWip = row.source_type === 'WIP_HANDOFF';
      const bins = stockedMap.get(Number(row.item))?.bins || [];
      return `
        <div class="row g-2 align-items-end border rounded-3 p-2 bg-light">
          <div class="col-md-3">
            <label class="form-label small mb-1">Source</label>
            <select class="form-select form-select-sm" data-c-src="${idx}">
              <option value="LOCATION" ${!isWip ? 'selected' : ''}>Warehouse Bin</option>
              ${prevStage ? `<option value="WIP_HANDOFF" ${isWip ? 'selected' : ''}>Direct WIP (S${prevStage.stage_number}: ${fmtNum(prevStage.pending_handoff_qty)})</option>` : ''}
            </select>
          </div>
          <div class="col-md-6">
            <label class="form-label small mb-1">${isWip ? 'WIP Item (Prior Stage)' : 'Item &amp; Source Bin'}</label>
            ${isWip
              ? `<input class="form-control form-control-sm ss-mono" value="${esc(prevStage.output_item_sku)} (no bin)" disabled />`
              : `<div class="row g-1">
                   <div class="col-6"><select class="form-select form-select-sm" data-c-item="${idx}">${stockedItems.map(si => `<option value="${si.id}" ${Number(row.item) === si.id ? 'selected' : ''}>${esc(si.sku)}</option>`).join('')}</select></div>
                   <div class="col-6"><select class="form-select form-select-sm" data-c-loc="${idx}">${bins.map(b => `<option value="${b.location}" ${Number(row.source_location) === b.location ? 'selected' : ''}>${esc(b.location_code)} (${fmtNum(b.qty)})</option>`).join('')}</select></div>
                 </div>`}
          </div>
          <div class="col-md-2">
            <label class="form-label small mb-1">Qty</label>
            <input type="number" step="0.01" min="0.01" class="form-control form-control-sm" data-c-qty="${idx}" value="${esc(row.qty)}" />
          </div>
          <div class="col-md-1 text-end">
            <button type="button" class="btn btn-sm btn-outline-danger" data-c-del="${idx}" ${consRows.length === 1 ? 'disabled' : ''}><i class="bi bi-trash"></i></button>
          </div>
        </div>
      `;
    }).join('');

    wrap.querySelectorAll('[data-c-src]').forEach(el => {
      el.onchange = e => {
        const i = Number(el.dataset.cSrc);
        consRows[i].source_type = e.target.value;
        if (e.target.value === 'WIP_HANDOFF' && prevStage) {
          consRows[i].item = prevStage.output_item;
          consRows[i].source_location = null;
        }
        renderConsRows();
      };
    });
    wrap.querySelectorAll('[data-c-item]').forEach(el => {
      el.onchange = e => {
        const i = Number(el.dataset.cItem);
        const itemId = Number(e.target.value);
        consRows[i].item = itemId;
        const firstBin = allBalances.find(b => b.item === itemId);
        consRows[i].source_location = firstBin ? firstBin.location : null;
        renderConsRows();
      };
    });
    wrap.querySelectorAll('[data-c-loc]').forEach(el => { el.onchange = e => { consRows[Number(el.dataset.cLoc)].source_location = Number(e.target.value); }; });
    wrap.querySelectorAll('[data-c-qty]').forEach(el => { el.oninput = e => { consRows[Number(el.dataset.cQty)].qty = e.target.value; }; });
    wrap.querySelectorAll('[data-c-del]').forEach(el => { el.onclick = () => { consRows.splice(Number(el.dataset.cDel), 1); renderConsRows(); }; });
  }

  function openStageRunModal(order, stageNumber) {
    const enabled = order.stages.filter(s => s.enabled);
    const idx = enabled.findIndex(s => s.stage_number === stageNumber);
    const stage = enabled[idx];
    const prevStage = idx > 0 ? enabled[idx - 1] : null;
    const nextStage = idx < enabled.length - 1 ? enabled[idx + 1] : null;
    const remaining = Math.max(0, Number(order.planned_qty) - Number(stage.produced_qty));

    activeRunCtx = { order, stage, prevStage, nextStage };
    document.getElementById('srErr').classList.add('d-none');
    document.getElementById('srTitle').textContent = `Record Stage ${stage.stage_number} Run — ${stage.name}`;
    document.getElementById('srSubtitle').textContent = `${order.order_number} · Output: ${stage.output_item_sku} (${stage.output_item_category})`;
    document.getElementById('srOutQty').value = Math.min(remaining, 5) || 1;
    document.getElementById('srOutQty').max = remaining;
    document.getElementById('srRemainingHint').textContent = `Remaining allowed: ${fmtNum(remaining)} (cannot exceed planned qty ${fmtNum(order.planned_qty)}).`;
    document.getElementById('srScrapQty').value = '0';
    document.getElementById('srNotes').value = '';

    // Direct handoff radio toggle
    const directRadio = document.getElementById('srDirectRadio');
    const directWrap = document.getElementById('srDirectWrap');
    const storeRadio = document.querySelector('input[name="srDisp"][value="STORE_INVENTORY"]');
    storeRadio.checked = true;
    if (nextStage) {
      directRadio.disabled = false;
      directWrap.style.opacity = '1';
      document.getElementById('srDirectLabel').textContent = `Pass Directly to Stage ${nextStage.stage_number}`;
      document.getElementById('srDirectHelp').innerHTML = `Logs <code>STAGE_HANDOFF</code> with <strong>no storage event</strong>.`;
    } else {
      directRadio.disabled = true;
      directWrap.style.opacity = '0.5';
      document.getElementById('srDirectLabel').textContent = 'Direct Handoff Unavailable';
      document.getElementById('srDirectHelp').textContent = 'Final stage output must be stored in SEC-FG.';
    }
    document.getElementById('srDestLocWrap').classList.remove('d-none');

    // Filter destination bins strictly to matching section
    const validDest = allLocations.filter(l => l.section === stage.output_item_category);
    document.getElementById('srDestLoc').innerHTML = validDest.map(l => {
      const free = Math.max(0, Number(l.capacity) - Number(l.occupied_qty));
      return `<option value="${l.id}">${esc(l.code)} (Free: ${fmtNum(free)} / ${fmtNum(l.capacity)})</option>`;
    }).join('');

    // Seed one default consumption row
    if (prevStage && Number(prevStage.pending_handoff_qty) > 0) {
      consRows = [{ source_type: 'WIP_HANDOFF', item: prevStage.output_item, source_location: null, qty: Math.min(Number(prevStage.pending_handoff_qty), remaining) }];
    } else {
      const firstBal = allBalances.find(b => b.item_category === 'RAW') || allBalances[0];
      consRows = firstBal ? [{ source_type: 'LOCATION', item: firstBal.item, source_location: firstBal.location, qty: 1 }] : [];
    }
    renderConsRows();
    stageRunModal.show();
  }

  async function refreshAll() {
    const [ords, tpls, fgs, semis, bals, locs] = await Promise.all([
      get('/api/production/orders/'),
      get('/api/production/templates/'),
      get('/api/core/items/?category=FINISHED'),
      get('/api/core/items/?category=SEMI'),
      get('/api/warehouse/balances/'),
      get('/api/warehouse/locations/'),
    ]);
    orders = ords;
    templates = tpls;
    fgItems = fgs;
    semiItems = semis;
    allBalances = bals;
    allLocations = locs;

    const fgSel = document.getElementById('noFG');
    if (!fgSel.options.length) {
      // Put template-backed items first for quick demo
      const tplIds = new Set(templates.map(t => t.finished_item));
      const sorted = [...fgItems].sort((a, b) => (tplIds.has(b.id) ? 1 : 0) - (tplIds.has(a.id) ? 1 : 0) || a.sku.localeCompare(b.sku));
      fgSel.innerHTML = sorted.map(f => `<option value="${f.id}">${esc(f.sku)} — ${esc(f.name)}${tplIds.has(f.id) ? ' ★' : ''}</option>`).join('');
      draftStages = defaultDraftStages(fgSel.value);
      renderDraftStages();
    }

    updateKpis();
    renderOrdersTable();
    await loadOrderDetail(selectedOrderId);
  }

  document.addEventListener('DOMContentLoaded', () => {
    newOrderModal = new bootstrap.Modal(document.getElementById('newOrderModal'));
    stageRunModal = new bootstrap.Modal(document.getElementById('stageRunModal'));

    document.getElementById('prodStatusFilter').onchange = () => renderOrdersTable();
    document.getElementById('noFG').onchange = e => {
      draftStages = defaultDraftStages(e.target.value);
      renderDraftStages();
    };
    document.getElementById('noDemandType').onchange = e => {
      const ref = document.getElementById('noDemandRef');
      if (e.target.value === 'INTERNAL' && ref.value.startsWith('CD-')) ref.value = 'IR-SAMPLE-2026-01';
      else if (e.target.value === 'CUSTOMER' && ref.value.startsWith('IR-')) ref.value = 'CD-SAMPLE-2026-01';
    };

    document.getElementById('btnAddCons').onclick = () => {
      const firstBal = allBalances.find(b => b.item_category === 'RAW') || allBalances[0];
      if (firstBal) {
        consRows.push({ source_type: 'LOCATION', item: firstBal.item, source_location: firstBal.location, qty: 1 });
        renderConsRows();
      }
    };

    document.querySelectorAll('input[name="srDisp"]').forEach(r => {
      r.onchange = () => {
        const isDirect = document.querySelector('input[name="srDisp"]:checked').value === 'DIRECT_HANDOFF';
        document.getElementById('srDestLocWrap').classList.toggle('d-none', isDirect);
      };
    });

    document.getElementById('newOrderForm').addEventListener('submit', async e => {
      e.preventDefault();
      const errEl = document.getElementById('newOrderErr');
      errEl.classList.add('d-none');
      try {
        const created = await post('/api/production/orders/', {
          finished_item: Number(document.getElementById('noFG').value),
          demand_type: document.getElementById('noDemandType').value,
          demand_ref: document.getElementById('noDemandRef').value,
          planned_qty: document.getElementById('noQty').value,
          priority: document.getElementById('noPriority').value,
          due_date: document.getElementById('noDue').value || null,
          notes: document.getElementById('noNotes').value,
          stages: draftStages,
        });
        selectedOrderId = created.id;
        newOrderModal.hide();
        toast(`Created ${created.order_number}.`, 'success');
        await refreshAll();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('d-none');
      }
    });

    document.getElementById('stageRunForm').addEventListener('submit', async e => {
      e.preventDefault();
      const errEl = document.getElementById('srErr');
      errEl.classList.add('d-none');
      const disp = document.querySelector('input[name="srDisp"]:checked').value;
      try {
        const run = await post(`/api/production/orders/${activeRunCtx.order.id}/stages/${activeRunCtx.stage.stage_number}/runs/`, {
          consumptions: consRows,
          output_qty: document.getElementById('srOutQty').value,
          scrap_qty: document.getElementById('srScrapQty').value || 0,
          disposition: disp,
          dest_location: disp === 'STORE_INVENTORY' ? Number(document.getElementById('srDestLoc').value) : null,
          notes: document.getElementById('srNotes').value,
        });
        stageRunModal.hide();
        toast(
          disp === 'DIRECT_HANDOFF'
            ? `Recorded ${run.run_code} — passed directly to Stage ${run.next_stage_number} (no storage event).`
            : `Recorded ${run.run_code} — stored output updated WH-MAIN balance!`,
          disp === 'DIRECT_HANDOFF' ? 'info' : 'success'
        );
        await refreshAll();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('d-none');
      }
    });

    refreshAll();
  });
})();
