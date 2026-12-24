/**
 * StockSense ERP - Goods Receipt (GRN) Module
 */
(function () {
  'use strict';

  const user = StockSenseNav.initLayout('goods-receipt');
  if (!user) return;

  function populateForm() {
    const state = StockSenseData.loadState();
    const eligiblePOs = state.purchaseOrders.filter((po) =>
      ['Approved', 'Ordered', 'Partially Received'].includes(po.status) && po.receivedQty < po.orderQty
    );

    const poSel = document.getElementById('grnPoSelect');
    poSel.innerHTML = eligiblePOs.map((po) =>
      `<option value="${po.id}">${po.id} – ${po.itemCode} (Pending: ${po.orderQty - po.receivedQty})</option>`
    ).join('') || '<option value="">No pending Purchase Orders available</option>';

    document.getElementById('grnLocation').innerHTML = state.locations.map((l) => `<option value="${l.code}">${l.code}</option>`).join('');
    document.getElementById('grnDate').value = StockSenseApp.todayISO();
    updatePoDetails();
  }

  function updatePoDetails() {
    const state = StockSenseData.loadState();
    const poId = document.getElementById('grnPoSelect').value;
    const po = state.purchaseOrders.find((p) => p.id === poId);
    if (!po) {
      document.getElementById('grnSupplier').textContent = '-';
      document.getElementById('grnItem').textContent = '-';
      document.getElementById('grnOrdered').textContent = '0';
      document.getElementById('grnPrevRec').textContent = '0';
      document.getElementById('grnPending').textContent = '0';
      return;
    }
    const sup = state.suppliers.find((s) => s.id === po.supplierId);
    const pending = po.orderQty - po.receivedQty;
    document.getElementById('grnSupplier').textContent = sup ? sup.name : po.supplierId;
    document.getElementById('grnItem').textContent = po.itemCode;
    document.getElementById('grnOrdered').textContent = po.orderQty;
    document.getElementById('grnPrevRec').textContent = po.receivedQty;
    document.getElementById('grnPending').textContent = pending;
    document.getElementById('grnNewRec').value = pending;
    document.getElementById('grnAccepted').value = pending;
    document.getElementById('grnRejected').value = 0;
    document.getElementById('grnBatch').value = `B-${po.itemCode.replace('-', '')}-${StockSenseApp.todayISO().slice(2, 7).replace('-', '')}`;
  }

  function syncRejected() {
    const rec = Number(document.getElementById('grnNewRec').value) || 0;
    const acc = Number(document.getElementById('grnAccepted').value) || 0;
    document.getElementById('grnRejected').value = Math.max(0, rec - acc);
  }

  document.getElementById('grnPoSelect').addEventListener('change', updatePoDetails);
  document.getElementById('grnNewRec').addEventListener('input', syncRejected);
  document.getElementById('grnAccepted').addEventListener('input', syncRejected);

  function renderHistory() {
    const state = StockSenseData.loadState();
    document.getElementById('grnHistoryBody').innerHTML = [...state.goodsReceipts].reverse().map((g) => `
      <tr>
        <td class="fw-semibold">${g.id}</td>
        <td><code>${g.poId}</code></td>
        <td>${g.itemCode}</td>
        <td class="text-end text-success fw-bold">${g.acceptedQty}</td>
        <td class="text-end text-danger">${g.rejectedQty}</td>
        <td><code>${StockSenseApp.escapeHtml(g.batchNumber)}</code></td>
        <td><code class="small">${StockSenseApp.escapeHtml(g.location)}</code></td>
        <td>${g.receivedDate}</td>
      </tr>
    `).join('');
  }

  document.getElementById('grnForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) { e.target.classList.add('was-validated'); return; }
    const state = StockSenseData.loadState();
    const po = state.purchaseOrders.find((p) => p.id === document.getElementById('grnPoSelect').value);
    if (!po) {
      StockSenseApp.showToast('Please select a valid Purchase Order.', 'warning');
      return;
    }

    const newRec = Number(document.getElementById('grnNewRec').value);
    const accepted = Number(document.getElementById('grnAccepted').value);
    const rejected = Math.max(0, newRec - accepted);
    if (accepted > newRec) {
      StockSenseApp.showToast('Accepted quantity cannot exceed newly received quantity.', 'danger');
      return;
    }

    const pending = po.orderQty - po.receivedQty;
    if (accepted > pending) {
      StockSenseApp.showToast(`Accepted quantity (${accepted}) exceeds PO pending quantity (${pending}).`, 'danger');
      return;
    }

    const grnId = `GRN-2026-${String(state.goodsReceipts.length + 1).padStart(3, '0')}`;
    const recDate = document.getElementById('grnDate').value;
    const batchNumber = document.getElementById('grnBatch').value.trim();
    const location = document.getElementById('grnLocation').value;
    const remarks = document.getElementById('grnRemarks').value.trim();

    // 1. Record GRN
    state.goodsReceipts.push({
      id: grnId,
      poId: po.id,
      supplierId: po.supplierId,
      itemCode: po.itemCode,
      receivedDate: recDate,
      receivedQty: newRec,
      acceptedQty: accepted,
      rejectedQty: rejected,
      location,
      batchNumber,
      remarks
    });

    // 2. Update PO receivedQty & status
    po.receivedQty += accepted;
    po.status = po.receivedQty >= po.orderQty ? 'Fully Received' : 'Partially Received';

    // 3. Update Inventory & Verified Batch ONLY after confirmation (for accepted quantity)
    if (accepted > 0) {
      state.transactions.push({
        id: StockSenseData.generateId('TXN', state.transactions),
        itemCode: po.itemCode,
        type: 'Goods Receipt',
        qty: accepted,
        source: po.supplierId,
        destination: location,
        date: recDate,
        reference: grnId,
        status: 'Completed',
        remarks: `PO ${po.id} | Batch ${batchNumber}`
      });

      state.batches.push({
        id: `BAT-${String(state.batches.length + 1).padStart(3, '0')}`,
        batchNumber,
        itemCode: po.itemCode,
        receiptDate: recDate,
        initialQty: accepted,
        availableQty: accepted,
        location,
        status: 'Verified Active',
        isLegacy: false
      });
    }

    StockSenseData.saveState(state);
    StockSenseApp.showToast(`Confirmed ${grnId}: +${accepted} accepted (${rejected} rejected). Stock & PO updated.`);
    populateForm();
    renderHistory();
  });

  populateForm();
  renderHistory();
})();
