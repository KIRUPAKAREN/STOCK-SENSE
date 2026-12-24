/**
 * StockSense ERP - Procurement Management Module
 */
(function () {
  'use strict';

  const user = StockSenseNav.initLayout('procurement');
  if (!user) return;

  const supModal = new bootstrap.Modal(document.getElementById('supplierModal'));

  function populateDropdowns(state) {
    const itemOpts = state.items.map((it) => `<option value="${it.code}">${it.code} – ${it.name}</option>`).join('');
    document.getElementById('prItem').innerHTML = itemOpts;
    document.getElementById('poItem').innerHTML = itemOpts;
    document.getElementById('poSupplier').innerHTML = state.suppliers
      .filter((s) => s.status === 'Active')
      .map((s) => `<option value="${s.id}">${s.code} – ${s.name}</option>`)
      .join('');
    document.getElementById('poOrderDate').value = StockSenseApp.todayISO();
    document.getElementById('prDate').value = StockSenseApp.todayISO();
  }

  function renderAll() {
    const state = StockSenseData.loadState();
    populateDropdowns(state);

    // Purchase Orders
    const poFilter = document.getElementById('poStatusFilter').value;
    const pos = state.purchaseOrders.filter((po) => !poFilter || po.status === poFilter);
    document.getElementById('poTableBody').innerHTML = pos.map((po) => {
      const sup = state.suppliers.find((s) => s.id === po.supplierId);
      const pending = Math.max(0, po.orderQty - po.receivedQty);
      return `
        <tr>
          <td class="fw-semibold">${po.id}</td>
          <td>${sup ? StockSenseApp.escapeHtml(sup.name) : po.supplierId}</td>
          <td>${po.itemCode}</td>
          <td class="text-end">${po.orderQty}</td>
          <td class="text-end fw-bold ${pending > 0 ? 'text-primary' : 'text-success'}">${pending}</td>
          <td class="text-end">${StockSenseApp.formatNumber(po.unitPrice)}</td>
          <td>${po.orderDate}</td>
          <td class="small">${po.expectedDate} / <span class="text-danger">${po.mandatoryDate}</span></td>
          <td>${StockSenseApp.statusBadge(po.status)}</td>
          <td>
            <select class="form-select form-select-sm po-status-change" data-id="${po.id}" style="min-width: 145px;">
              ${['Draft', 'Pending Approval', 'Approved', 'Ordered', 'Partially Received', 'Fully Received', 'Cancelled']
                .map((st) => `<option value="${st}" ${po.status === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
          </td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="10" class="ss-empty-state">No purchase orders match filter.</td></tr>';

    // Requisitions
    document.getElementById('reqTableBody').innerHTML = state.requisitions.map((r) => `
      <tr>
        <td class="fw-semibold">${r.id}</td>
        <td>${r.itemCode}</td>
        <td class="text-end fw-bold">${r.qty}</td>
        <td>${r.requiredDate}</td>
        <td>${StockSenseApp.escapeHtml(r.department)}</td>
        <td class="small">${StockSenseApp.escapeHtml(r.purpose)}</td>
        <td>${StockSenseApp.statusBadge(r.status)}</td>
        <td>
          ${r.status === 'Pending Approval' ? `<button class="btn btn-sm btn-outline-success btn-approve-req" data-id="${r.id}">Approve</button>` : '<span class="text-muted small">-</span>'}
        </td>
      </tr>
    `).join('');

    // Suppliers
    const q = document.getElementById('supSearch').value.trim().toLowerCase();
    const sups = state.suppliers.filter((s) =>
      !q || s.code.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)
    );
    document.getElementById('supTableBody').innerHTML = sups.map((s) => `
      <tr>
        <td class="fw-semibold">${StockSenseApp.escapeHtml(s.code)}</td>
        <td>${StockSenseApp.escapeHtml(s.name)}</td>
        <td>${StockSenseApp.escapeHtml(s.contact)}</td>
        <td>${StockSenseApp.escapeHtml(s.phone)}</td>
        <td class="small">${StockSenseApp.escapeHtml(s.email)}</td>
        <td class="small">${StockSenseApp.escapeHtml(s.address)}</td>
        <td>${StockSenseApp.statusBadge(s.status)}</td>
        <td>
          <button class="btn btn-sm btn-outline-primary btn-edit-sup" data-id="${s.id}"><i class="bi bi-pencil"></i></button>
        </td>
      </tr>
    `).join('');
  }

  document.getElementById('poStatusFilter').addEventListener('change', renderAll);
  document.getElementById('supSearch').addEventListener('input', renderAll);

  // PO Status Inline Update
  document.getElementById('poTableBody').addEventListener('change', (e) => {
    const sel = e.target.closest('.po-status-change');
    if (!sel) return;
    const state = StockSenseData.loadState();
    const po = state.purchaseOrders.find((p) => p.id === sel.dataset.id);
    if (po) {
      po.status = sel.value;
      StockSenseData.saveState(state);
      StockSenseApp.showToast(`Updated ${po.id} status to ${po.status}`);
      renderAll();
    }
  });

  // Approve Requisition
  document.getElementById('reqTableBody').addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-approve-req');
    if (!btn) return;
    const state = StockSenseData.loadState();
    const req = state.requisitions.find((r) => r.id === btn.dataset.id);
    if (req) {
      req.status = 'Approved';
      StockSenseData.saveState(state);
      StockSenseApp.showToast(`Approved Requisition ${req.id}`);
      renderAll();
    }
  });

  // Supplier Add / Edit
  document.getElementById('newSupplierBtn').addEventListener('click', () => {
    document.getElementById('supplierForm').reset();
    document.getElementById('editSupId').value = '';
    document.getElementById('supModalTitle').textContent = 'Add Supplier';
    supModal.show();
  });

  document.getElementById('supTableBody').addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-edit-sup');
    if (!btn) return;
    const state = StockSenseData.loadState();
    const s = state.suppliers.find((x) => x.id === btn.dataset.id);
    if (!s) return;
    document.getElementById('editSupId').value = s.id;
    document.getElementById('sCode').value = s.code;
    document.getElementById('sName').value = s.name;
    document.getElementById('sContact').value = s.contact;
    document.getElementById('sPhone').value = s.phone;
    document.getElementById('sEmail').value = s.email;
    document.getElementById('sAddress').value = s.address;
    document.getElementById('sStatus').value = s.status;
    document.getElementById('supModalTitle').textContent = `Edit Supplier (${s.code})`;
    supModal.show();
  });

  document.getElementById('supplierForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) { e.target.classList.add('was-validated'); return; }
    const state = StockSenseData.loadState();
    const editId = document.getElementById('editSupId').value;
    const payload = {
      code: document.getElementById('sCode').value.trim().toUpperCase(),
      name: document.getElementById('sName').value.trim(),
      contact: document.getElementById('sContact').value.trim(),
      phone: document.getElementById('sPhone').value.trim(),
      email: document.getElementById('sEmail').value.trim(),
      address: document.getElementById('sAddress').value.trim(),
      status: document.getElementById('sStatus').value
    };
    if (editId) {
      const idx = state.suppliers.findIndex((x) => x.id === editId);
      if (idx !== -1) state.suppliers[idx] = { ...state.suppliers[idx], ...payload };
      StockSenseApp.showToast('Supplier updated.');
    } else {
      state.suppliers.push({ id: `SUP-${String(state.suppliers.length + 1).padStart(3, '0')}`, ...payload });
      StockSenseApp.showToast('Supplier added.');
    }
    StockSenseData.saveState(state);
    supModal.hide();
    renderAll();
  });

  // Create Requisition
  document.getElementById('reqForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) { e.target.classList.add('was-validated'); return; }
    const state = StockSenseData.loadState();
    state.requisitions.unshift({
      id: `PR-2026-${String(state.requisitions.length + 1).padStart(3, '0')}`,
      itemCode: document.getElementById('prItem').value,
      qty: Number(document.getElementById('prQty').value),
      requiredDate: document.getElementById('prDate').value,
      department: document.getElementById('prDept').value.trim(),
      purpose: document.getElementById('prPurpose').value.trim(),
      status: 'Pending Approval'
    });
    StockSenseData.saveState(state);
    bootstrap.Modal.getInstance(document.getElementById('reqModal')).hide();
    e.target.reset();
    StockSenseApp.showToast('Purchase Requisition submitted.');
    renderAll();
  });

  // Create PO
  document.getElementById('poForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) { e.target.classList.add('was-validated'); return; }
    const state = StockSenseData.loadState();
    const id = `PO-2026-${String(state.purchaseOrders.length + 1).padStart(3, '0')}`;
    state.purchaseOrders.unshift({
      id,
      supplierId: document.getElementById('poSupplier').value,
      itemCode: document.getElementById('poItem').value,
      orderQty: Number(document.getElementById('poQty').value),
      receivedQty: 0,
      unitPrice: Number(document.getElementById('poPrice').value),
      orderDate: document.getElementById('poOrderDate').value,
      expectedDate: document.getElementById('poExpDate').value,
      mandatoryDate: document.getElementById('poMandDate').value,
      status: document.getElementById('poStatus').value
    });
    StockSenseData.saveState(state);
    bootstrap.Modal.getInstance(document.getElementById('poModal')).hide();
    e.target.reset();
    StockSenseApp.showToast(`Created Purchase Order ${id}`);
    renderAll();
  });

  renderAll();
})();
