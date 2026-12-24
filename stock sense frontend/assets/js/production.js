/**
 * StockSense ERP - Demand-Based Production Management Module
 */
(function () {
  'use strict';

  const user = StockSenseNav.initLayout('production');
  if (!user) return;

  const completeModal = new bootstrap.Modal(document.getElementById('completeProdModal'));

  function renderAll() {
    const state = StockSenseData.loadState();

    // KPIs
    const total = state.productionOrders.length;
    const pending = state.productionOrders.filter((p) => p.status === 'Planned').length;
    const inProg = state.productionOrders.filter((p) => p.status === 'In Progress').length;
    const completed = state.productionOrders.filter((p) => p.status === 'Completed').length;
    const totalOut = state.productionOrders.reduce((s, p) => s + (p.acceptedQty || 0), 0);
    const totalRej = state.productionOrders.reduce((s, p) => s + (p.rejectedQty || 0), 0);

    document.getElementById('prodKpiCards').innerHTML = [
      { label: 'Total Orders', val: total, icon: 'bi-clipboard-data', color: 'navy' },
      { label: 'Planned / Pending', val: pending, icon: 'bi-hourglass-split', color: 'sky' },
      { label: 'In Progress', val: inProg, icon: 'bi-gear-wide-connected', color: 'amber' },
      { label: 'Completed', val: completed, icon: 'bi-check2-circle', color: 'green' },
      { label: 'Finished Output', val: totalOut, icon: 'bi-box-seam', color: 'blue' },
      { label: 'Rejected Qty', val: totalRej, icon: 'bi-x-octagon', color: 'red' }
    ].map((k) => `
      <div class="col-6 col-md-4 col-xl-2">
        <div class="ss-kpi-card">
          <div>
            <div class="ss-kpi-label">${k.label}</div>
            <div class="ss-kpi-value">${k.val}</div>
          </div>
          <div class="ss-kpi-icon ${k.color}"><i class="bi ${k.icon}"></i></div>
        </div>
      </div>
    `).join('');

    // Orders Table
    document.getElementById('prodOrdersBody').innerHTML = state.productionOrders.map((p) => `
      <tr>
        <td class="fw-semibold">${p.id}</td>
        <td>${p.productCode}</td>
        <td class="small">${StockSenseApp.escapeHtml(p.demandRef)}</td>
        <td class="text-end fw-bold">${p.requiredQty}</td>
        <td class="small">${(p.stagesEnabled || []).join(' → ')}</td>
        <td>${StockSenseApp.statusBadge(p.status)}</td>
        <td>
          <div class="btn-group btn-group-sm">
            <button class="btn btn-outline-info btn-bom-view" data-id="${p.id}" title="View BOM & Allocation"><i class="bi bi-diagram-3"></i></button>
            ${p.status !== 'Completed' ? `<button class="btn btn-outline-success btn-complete-prod" data-id="${p.id}" title="Complete Production"><i class="bi bi-check-lg"></i></button>` : ''}
          </div>
        </td>
      </tr>
    `).join('');

    // Stage Movements
    document.getElementById('stageMovesBody').innerHTML = [...state.stageMovements].reverse().map((m) => `
      <tr>
        <td class="fw-semibold">${m.id}</td>
        <td><code>${m.orderId}</code></td>
        <td>${m.stage}</td>
        <td>${StockSenseApp.escapeHtml(m.outputItem)}</td>
        <td class="text-end fw-bold">${m.qty}</td>
        <td>${m.storedToInventory ? StockSenseApp.statusBadge('Stored (SFG Stock)') : StockSenseApp.statusBadge('Direct Flow')}</td>
        <td class="small"><code>${StockSenseApp.escapeHtml(m.destination)}</code></td>
        <td>${m.date}</td>
      </tr>
    `).join('');

    // Populate Form Selectors
    const fgItems = state.items.filter((i) => i.category === 'Finished Goods');
    document.getElementById('pProduct').innerHTML = fgItems.map((i) => `<option value="${i.code}">${i.code} – ${i.name}</option>`).join('');
    document.getElementById('pStart').value = StockSenseApp.todayISO();
    document.getElementById('pEnd').value = StockSenseApp.todayISO();
    document.getElementById('smOrder').innerHTML = state.productionOrders.map((p) => `<option value="${p.id}">${p.id} (${p.productCode})</option>`).join('');
    document.getElementById('cpLocation').innerHTML = state.locations
      .filter((l) => l.section === 'Finished Goods Section')
      .map((l) => `<option value="${l.code}">${l.code}</option>`).join('');

    if (state.productionOrders.length > 0) {
      showBomForOrder(state.productionOrders[0].id);
    }
  }

  function showBomForOrder(orderId) {
    const state = StockSenseData.loadState();
    const order = state.productionOrders.find((p) => p.id === orderId);
    if (!order) return;
    const bom = state.boms[order.productCode] || [];

    if (bom.length === 0) {
      document.getElementById('bomPreviewContainer').innerHTML = `<p class="text-muted small">No BOM configured for ${order.productCode}.</p>`;
      return;
    }

    document.getElementById('bomPreviewContainer').innerHTML = `
      <div class="mb-2 small"><strong>Order:</strong> ${order.id} (${order.productCode}) &bull; <strong>Required Qty:</strong> ${order.requiredQty}</div>
      <div class="table-responsive">
        <table class="table table-sm ss-table border mb-0">
          <thead>
            <tr>
              <th>Material</th>
              <th class="text-end">Req Total</th>
              <th class="text-end">Available</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${bom.map((b) => {
              const req = b.qtyPerUnit * order.requiredQty;
              const avail = StockSenseData.getItemStock(b.itemCode, state).current;
              const ok = avail >= req;
              return `
                <tr>
                  <td class="small fw-semibold">${b.itemCode}<div class="text-muted fw-normal" style="font-size:11px;">${b.stage}</div></td>
                  <td class="text-end fw-bold">${req}</td>
                  <td class="text-end">${avail}</td>
                  <td>${ok ? StockSenseApp.statusBadge('OK') : StockSenseApp.statusBadge('Shortage')}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  document.getElementById('prodOrdersBody').addEventListener('click', (e) => {
    const bomBtn = e.target.closest('.btn-bom-view');
    const compBtn = e.target.closest('.btn-complete-prod');
    if (bomBtn) {
      showBomForOrder(bomBtn.dataset.id);
    } else if (compBtn) {
      const state = StockSenseData.loadState();
      const ord = state.productionOrders.find((p) => p.id === compBtn.dataset.id);
      if (!ord) return;
      document.getElementById('cpOrderId').value = ord.id;
      document.getElementById('cpAccepted').value = ord.requiredQty;
      document.getElementById('cpRejected').value = 0;
      completeModal.show();
    }
  });

  // New Production Order
  document.getElementById('newProdForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) { e.target.classList.add('was-validated'); return; }
    const stages = ['chkStage1', 'chkStage2', 'chkStage3']
      .filter((id) => document.getElementById(id).checked)
      .map((id) => document.getElementById(id).value);
    if (stages.length === 0) {
      StockSenseApp.showToast('Select at least one production stage.', 'warning');
      return;
    }

    const state = StockSenseData.loadState();
    const id = `PRD-2026-${String(state.productionOrders.length + 1).padStart(3, '0')}`;
    state.productionOrders.unshift({
      id,
      productCode: document.getElementById('pProduct').value,
      demandRef: document.getElementById('pDemand').value.trim(),
      requiredQty: Number(document.getElementById('pQty').value),
      acceptedQty: 0,
      rejectedQty: 0,
      startDate: document.getElementById('pStart').value,
      expectedDate: document.getElementById('pEnd').value,
      completionDate: null,
      status: 'In Progress',
      stagesEnabled: stages,
      currentStage: stages[0],
      sfgPolicy: `${stages.length}-stage configurable workflow`
    });
    StockSenseData.saveState(state);
    bootstrap.Modal.getInstance(document.getElementById('newProdModal')).hide();
    e.target.reset();
    StockSenseApp.showToast(`Created demand-based production order ${id}`);
    renderAll();
  });

  // Record Stage Movement (Rule: only record SFG stock if storedToInventory)
  document.getElementById('stageMoveForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) { e.target.classList.add('was-validated'); return; }
    const state = StockSenseData.loadState();
    const orderId = document.getElementById('smOrder').value;
    const stage = document.getElementById('smStage').value;
    const qty = Number(document.getElementById('smQty').value);
    const outputItem = document.getElementById('smOutputItem').value.trim();
    const mode = document.getElementById('smMode').value;
    const stored = mode === 'store';
    const dest = stored ? 'SFG-SEC / R1 / S1 / B1' : 'Next Production Stage (Direct Flow)';

    state.stageMovements.push({
      id: `STG-${String(state.stageMovements.length + 1).padStart(3, '0')}`,
      orderId,
      stage,
      outputItem,
      qty,
      storedToInventory: stored,
      destination: dest,
      date: StockSenseApp.todayISO()
    });

    if (stored) {
      state.transactions.push({
        id: StockSenseData.generateId('TXN', state.transactions),
        itemCode: outputItem,
        type: 'Production Output',
        qty,
        source: `${orderId} (${stage})`,
        destination: dest,
        date: StockSenseApp.todayISO(),
        reference: orderId,
        status: 'Completed',
        remarks: 'Semi-finished output stored to SFG-SEC'
      });
    }

    StockSenseData.saveState(state);
    bootstrap.Modal.getInstance(document.getElementById('stageMoveModal')).hide();
    StockSenseApp.showToast(stored ? `Recorded SFG output +${qty} to inventory.` : `Recorded direct stage movement (no artificial storage stock).`);
    renderAll();
  });

  // Complete Production Order -> FG Inventory + Batch
  document.getElementById('completeProdForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) { e.target.classList.add('was-validated'); return; }
    const state = StockSenseData.loadState();
    const ord = state.productionOrders.find((p) => p.id === document.getElementById('cpOrderId').value);
    if (!ord) return;

    const accepted = Number(document.getElementById('cpAccepted').value);
    const rejected = Number(document.getElementById('cpRejected').value);
    const fgLoc = document.getElementById('cpLocation').value;
    const today = StockSenseApp.todayISO();

    ord.acceptedQty = accepted;
    ord.rejectedQty = rejected;
    ord.completionDate = today;
    ord.status = 'Completed';
    ord.currentStage = 'Completed';

    state.transactions.push({
      id: StockSenseData.generateId('TXN', state.transactions),
      itemCode: ord.productCode,
      type: 'Production Output',
      qty: accepted,
      source: 'Production Floor',
      destination: fgLoc,
      date: today,
      reference: ord.id,
      status: 'Completed',
      remarks: `Accepted: ${accepted}, Rejected: ${rejected}`
    });

    state.batches.push({
      id: `BAT-${String(state.batches.length + 1).padStart(3, '0')}`,
      batchNumber: `B-${ord.productCode.replace('-', '')}-${today.slice(2, 7).replace('-', '')}`,
      itemCode: ord.productCode,
      receiptDate: today,
      initialQty: accepted,
      availableQty: accepted,
      location: fgLoc,
      status: 'Verified Active',
      isLegacy: false
    });

    StockSenseData.saveState(state);
    completeModal.hide();
    StockSenseApp.showToast(`Completed ${ord.id}: +${accepted} ${ord.productCode} added to Finished Goods.`);
    renderAll();
  });

  renderAll();
})();
