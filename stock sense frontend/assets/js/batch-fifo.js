/**
 * StockSense ERP - Batch Management & FIFO Allocation Module
 */
(function () {
  'use strict';

  const user = StockSenseNav.initLayout('batch-fifo');
  if (!user) return;

  let currentAllocation = [];

  function calcAgeDays(dateStr) {
    if (!dateStr) return null;
    const d = new Date(dateStr);
    const now = new Date('2026-12-24');
    return Math.max(0, Math.floor((now - d) / (1000 * 60 * 60 * 24)));
  }

  function populateSelectors() {
    const state = StockSenseData.loadState();
    const itemOpts = state.items.map((it) => `<option value="${it.code}">${it.code} – ${it.name}</option>`).join('');
    document.getElementById('fifoItemSelect').innerHTML = itemOpts;
    document.getElementById('bItem').innerHTML = itemOpts;
    document.getElementById('bLocation').innerHTML = state.locations.map((l) => `<option value="${l.code}">${l.code}</option>`).join('');
    document.getElementById('bDate').value = StockSenseApp.todayISO();
  }

  function renderBatches() {
    const state = StockSenseData.loadState();
    const q = document.getElementById('batchSearch').value.trim().toLowerCase();
    const list = state.batches.filter((b) =>
      !q || b.batchNumber.toLowerCase().includes(q) || b.itemCode.toLowerCase().includes(q)
    );

    document.getElementById('batchesTableBody').innerHTML = list.map((b) => {
      const age = calcAgeDays(b.receiptDate);
      return `
        <tr>
          <td class="fw-semibold">${StockSenseApp.escapeHtml(b.batchNumber)}</td>
          <td>${StockSenseApp.escapeHtml(b.itemCode)}</td>
          <td>${b.receiptDate ? StockSenseApp.escapeHtml(b.receiptDate) : '<span class="text-muted fst-italic">Unavailable (Legacy)</span>'}</td>
          <td class="text-end">${age !== null ? `${age} d` : '-'}</td>
          <td class="text-end">${StockSenseApp.formatNumber(b.initialQty)}</td>
          <td class="text-end fw-bold">${StockSenseApp.formatNumber(b.availableQty)}</td>
          <td><code class="small">${StockSenseApp.escapeHtml(b.location)}</code></td>
          <td>${b.isLegacy ? '<span class="ss-verify-tag">Batch Information Unavailable – Verification Required</span>' : StockSenseApp.statusBadge(b.status)}</td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="8" class="ss-empty-state">No batch records found.</td></tr>';
  }

  function previewFifo() {
    const state = StockSenseData.loadState();
    const itemCode = document.getElementById('fifoItemSelect').value;
    const reqQty = Number(document.getElementById('fifoIssueQty').value) || 0;
    const container = document.getElementById('fifoPreviewContainer');
    const execBtn = document.getElementById('executeFifoBtn');

    if (reqQty <= 0) {
      container.innerHTML = '<div class="alert alert-warning small mb-0">Enter a positive quantity to preview FIFO allocation.</div>';
      execBtn.disabled = true;
      return;
    }

    // Eligible batches sorted by oldest verified receiptDate first; legacy batches last if needed
    const eligible = state.batches
      .filter((b) => b.itemCode === itemCode && b.availableQty > 0)
      .sort((a, b) => {
        if (a.receiptDate && b.receiptDate) return a.receiptDate.localeCompare(b.receiptDate);
        if (a.receiptDate) return -1;
        if (b.receiptDate) return 1;
        return 0;
      });

    let remaining = reqQty;
    currentAllocation = [];

    eligible.forEach((b) => {
      if (remaining <= 0) return;
      const take = Math.min(remaining, b.availableQty);
      currentAllocation.push({
        batchId: b.id,
        batchNumber: b.batchNumber,
        receiptDate: b.receiptDate || 'Unverified Legacy',
        availableBefore: b.availableQty,
        allocatedQty: take,
        remainingAfter: b.availableQty - take,
        isLegacy: b.isLegacy
      });
      remaining -= take;
    });

    if (currentAllocation.length === 0) {
      container.innerHTML = `<div class="alert alert-danger small mb-0">No available batches for ${itemCode}.</div>`;
      execBtn.disabled = true;
      return;
    }

    const totalAllocated = currentAllocation.reduce((s, a) => s + a.allocatedQty, 0);
    const shortage = reqQty - totalAllocated;

    container.innerHTML = `
      <div class="table-responsive">
        <table class="table table-sm ss-table border">
          <thead>
            <tr>
              <th>Allocation Order</th>
              <th>Batch Number</th>
              <th>Receipt Date (FIFO Key)</th>
              <th class="text-end">Batch Avail</th>
              <th class="text-end">Allocated Qty</th>
              <th class="text-end">Balance After</th>
            </tr>
          </thead>
          <tbody>
            ${currentAllocation.map((a, idx) => `
              <tr>
                <td><span class="badge bg-primary">#${idx + 1} ${idx === 0 ? '(Oldest Eligible)' : ''}</span></td>
                <td class="fw-semibold">${StockSenseApp.escapeHtml(a.batchNumber)}</td>
                <td>${a.isLegacy ? '<span class="ss-verify-tag">Verification Required</span>' : a.receiptDate}</td>
                <td class="text-end">${a.availableBefore}</td>
                <td class="text-end fw-bold text-primary">${a.allocatedQty}</td>
                <td class="text-end">${a.remainingAfter}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      ${shortage > 0
        ? `<div class="alert alert-danger py-2 small mt-2 mb-0">Shortage of <strong>${shortage}</strong> units across all batches. Cannot confirm full FIFO issue.</div>`
        : `<div class="alert alert-success py-2 small mt-2 mb-0">Full quantity (<strong>${reqQty}</strong>) allocated across ${currentAllocation.length} batch(es).</div>`}
    `;

    execBtn.disabled = shortage > 0;
  }

  document.getElementById('previewFifoBtn').addEventListener('click', previewFifo);

  document.getElementById('executeFifoBtn').addEventListener('click', () => {
    if (currentAllocation.length === 0) return;
    const state = StockSenseData.loadState();
    const itemCode = document.getElementById('fifoItemSelect').value;
    const totalQty = currentAllocation.reduce((s, a) => s + a.allocatedQty, 0);

    currentAllocation.forEach((alloc) => {
      const b = state.batches.find((x) => x.id === alloc.batchId);
      if (b) {
        b.availableQty -= alloc.allocatedQty;
        if (b.availableQty <= 0) b.status = 'Depleted';
      }
    });

    const it = state.items.find((x) => x.code === itemCode);
    state.transactions.push({
      id: StockSenseData.generateId('TXN', state.transactions),
      itemCode,
      type: 'Stock-Out',
      qty: totalQty,
      source: it ? it.location : 'Central Warehouse',
      destination: 'FIFO Issue Allocation',
      date: StockSenseApp.todayISO(),
      reference: `FIFO-${state.transactions.length + 1}`,
      status: 'Completed',
      remarks: `Batches: ${currentAllocation.map((a) => `${a.batchNumber}(${a.allocatedQty})`).join(', ')}`
    });

    StockSenseData.saveState(state);
    document.getElementById('executeFifoBtn').disabled = true;
    StockSenseApp.showToast(`Confirmed FIFO issue of ${totalQty} for ${itemCode}.`);
    renderBatches();
    previewFifo();
  });

  document.getElementById('newBatchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) { e.target.classList.add('was-validated'); return; }
    const state = StockSenseData.loadState();
    const batchNumber = document.getElementById('bNumber').value.trim();
    const itemCode = document.getElementById('bItem').value;
    const receiptDate = document.getElementById('bDate').value;
    const qty = Number(document.getElementById('bQty').value);
    const location = document.getElementById('bLocation').value;

    state.batches.push({
      id: `BAT-${String(state.batches.length + 1).padStart(3, '0')}`,
      batchNumber,
      itemCode,
      receiptDate,
      initialQty: qty,
      availableQty: qty,
      location,
      status: 'Verified Active',
      isLegacy: false
    });

    state.transactions.push({
      id: StockSenseData.generateId('TXN', state.transactions),
      itemCode,
      type: 'Stock-In',
      qty,
      source: 'Verified Batch Receipt',
      destination: location,
      date: receiptDate,
      reference: batchNumber,
      status: 'Completed',
      remarks: 'New verified batch registered'
    });

    StockSenseData.saveState(state);
    bootstrap.Modal.getInstance(document.getElementById('newBatchModal')).hide();
    e.target.reset();
    StockSenseApp.showToast(`Registered verified batch ${batchNumber}`);
    renderBatches();
  });

  document.getElementById('batchSearch').addEventListener('input', renderBatches);

  populateSelectors();
  renderBatches();
  previewFifo();
})();
