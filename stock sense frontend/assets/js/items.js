/**
 * StockSense ERP - Common Item Master Module
 */
(function () {
  'use strict';

  const user = StockSenseNav.initLayout('items');
  if (!user) return;

  const itemModal = new bootstrap.Modal(document.getElementById('itemModal'));
  const viewModal = new bootstrap.Modal(document.getElementById('itemViewModal'));

  let currentPage = 1;
  const pageSize = 6;
  let sortKey = 'code';
  let sortAsc = true;

  const SECTION_PREFIX = {
    'Raw Material Section': 'RM-SEC',
    'Trading Goods Section': 'TG-SEC',
    'Semi-Finished Goods Section': 'SFG-SEC',
    'Finished Goods Section': 'FG-SEC'
  };

  function getFilteredItems() {
    const state = StockSenseData.loadState();
    const q = document.getElementById('itemSearch').value.trim().toLowerCase();
    const cat = document.getElementById('filterCategory').value;
    const sec = document.getElementById('filterSection').value;

    let list = state.items.map((it) => {
      const bal = StockSenseData.getItemStock(it.code, state);
      const stockStatus = bal.current <= 0 ? 'Out of Stock' : bal.current <= it.minStock ? 'Low Stock' : 'In Stock';
      return { ...it, openingStock: bal.opening, currentStock: bal.current, stockStatus };
    });

    if (q) {
      list = list.filter((it) =>
        it.code.toLowerCase().includes(q) ||
        it.name.toLowerCase().includes(q) ||
        it.description.toLowerCase().includes(q)
      );
    }
    if (cat) list = list.filter((it) => it.category === cat);
    if (sec) list = list.filter((it) => it.section === sec);

    list.sort((a, b) => {
      const va = String(a[sortKey] || '').toLowerCase();
      const vb = String(b[sortKey] || '').toLowerCase();
      return sortAsc ? va.localeCompare(vb) : vb.localeCompare(va);
    });

    return list;
  }

  function renderTable() {
    const list = getFilteredItems();
    const start = (currentPage - 1) * pageSize;
    const paged = list.slice(start, start + pageSize);
    const tbody = document.getElementById('itemsTableBody');

    if (paged.length === 0) {
      tbody.innerHTML = `<tr><td colspan="11" class="ss-empty-state"><i class="bi bi-inbox"></i>No items match your search criteria.</td></tr>`;
    } else {
      tbody.innerHTML = paged.map((it) => `
        <tr>
          <td class="fw-semibold">${StockSenseApp.escapeHtml(it.code)}</td>
          <td>${StockSenseApp.escapeHtml(it.name)}</td>
          <td><span class="badge bg-light text-dark border">${StockSenseApp.escapeHtml(it.category)}</span></td>
          <td class="text-muted small" style="max-width: 200px;">${StockSenseApp.escapeHtml(it.description)}</td>
          <td>${StockSenseApp.escapeHtml(it.uom)}</td>
          <td class="text-end">${StockSenseApp.formatNumber(it.openingStock)}</td>
          <td class="text-end fw-bold">${StockSenseApp.formatNumber(it.currentStock)}</td>
          <td class="small">${StockSenseApp.escapeHtml(it.section)}</td>
          <td class="small"><code>${StockSenseApp.escapeHtml(it.location)}</code></td>
          <td>${StockSenseApp.statusBadge(it.stockStatus)}</td>
          <td>
            <div class="btn-group btn-group-sm">
              <button class="btn btn-outline-secondary btn-view-item" data-id="${it.id}" title="View"><i class="bi bi-eye"></i></button>
              <button class="btn btn-outline-primary btn-edit-item" data-id="${it.id}" title="Edit"><i class="bi bi-pencil"></i></button>
              <button class="btn btn-outline-danger btn-del-item" data-id="${it.id}" title="Delete"><i class="bi bi-trash"></i></button>
            </div>
          </td>
        </tr>
      `).join('');
    }

    StockSenseApp.renderPagination('itemsPagination', list.length, currentPage, pageSize, (p) => {
      currentPage = p;
      renderTable();
    });
  }

  // Filters & Sorting
  ['itemSearch', 'filterCategory', 'filterSection'].forEach((id) => {
    document.getElementById(id).addEventListener('input', () => {
      currentPage = 1;
      renderTable();
    });
  });

  document.getElementById('clearItemFilters').addEventListener('click', () => {
    document.getElementById('itemSearch').value = '';
    document.getElementById('filterCategory').value = '';
    document.getElementById('filterSection').value = '';
    currentPage = 1;
    renderTable();
  });

  document.querySelectorAll('.ss-sortable').forEach((th) => {
    th.addEventListener('click', () => {
      const key = th.dataset.sort;
      if (sortKey === key) sortAsc = !sortAsc;
      else { sortKey = key; sortAsc = true; }
      renderTable();
    });
  });

  // Add Item
  document.getElementById('addItemBtn').addEventListener('click', () => {
    const form = document.getElementById('itemForm');
    form.reset();
    form.classList.remove('was-validated');
    document.getElementById('editItemId').value = '';
    document.getElementById('iCode').readOnly = false;
    document.getElementById('itemModalTitle').textContent = 'Register New Item';
    itemModal.show();
  });

  // Table Row Actions
  document.getElementById('itemsTableBody').addEventListener('click', (e) => {
    const viewBtn = e.target.closest('.btn-view-item');
    const editBtn = e.target.closest('.btn-edit-item');
    const delBtn = e.target.closest('.btn-del-item');
    const state = StockSenseData.loadState();

    if (viewBtn) {
      const it = state.items.find((x) => x.id === viewBtn.dataset.id);
      if (!it) return;
      const bal = StockSenseData.getItemStock(it.code, state);
      document.getElementById('itemViewBody').innerHTML = `
        <dl class="row mb-0 small">
          <dt class="col-4">Item Code</dt><dd class="col-8 fw-bold">${StockSenseApp.escapeHtml(it.code)}</dd>
          <dt class="col-4">Name</dt><dd class="col-8">${StockSenseApp.escapeHtml(it.name)}</dd>
          <dt class="col-4">Category</dt><dd class="col-8">${StockSenseApp.escapeHtml(it.category)}</dd>
          <dt class="col-4">Description</dt><dd class="col-8">${StockSenseApp.escapeHtml(it.description)}</dd>
          <dt class="col-4">UoM</dt><dd class="col-8">${StockSenseApp.escapeHtml(it.uom)}</dd>
          <dt class="col-4">Opening Stock</dt><dd class="col-8">${bal.opening} ${it.uom}</dd>
          <dt class="col-4">Current Stock</dt><dd class="col-8 fw-bold">${bal.current} ${it.uom}</dd>
          <dt class="col-4">Min Stock Level</dt><dd class="col-8">${it.minStock} ${it.uom}</dd>
          <dt class="col-4">Section</dt><dd class="col-8">${StockSenseApp.escapeHtml(it.section)}</dd>
          <dt class="col-4">Storage Location</dt><dd class="col-8"><code>${StockSenseApp.escapeHtml(it.location)}</code></dd>
        </dl>
      `;
      viewModal.show();
    } else if (editBtn) {
      const it = state.items.find((x) => x.id === editBtn.dataset.id);
      if (!it) return;
      document.getElementById('editItemId').value = it.id;
      document.getElementById('iCode').value = it.code;
      document.getElementById('iCode').readOnly = true;
      document.getElementById('iName').value = it.name;
      document.getElementById('iCategory').value = it.category;
      document.getElementById('iUom').value = it.uom;
      document.getElementById('iMinStock').value = it.minStock;
      document.getElementById('iDesc').value = it.description;
      document.getElementById('iSection').value = it.section;
      const parts = (it.location || '').split('/').map((s) => s.trim());
      document.getElementById('iRack').value = parts[1] || 'R1';
      document.getElementById('iShelf').value = parts[2] || 'S1';
      document.getElementById('iBin').value = parts[3] || 'B1';
      document.getElementById('itemModalTitle').textContent = `Edit Item (${it.code})`;
      itemModal.show();
    } else if (delBtn) {
      const it = state.items.find((x) => x.id === delBtn.dataset.id);
      if (!it) return;
      StockSenseApp.confirmAction(
        'Delete Item',
        `Are you sure you want to remove ${it.code} (${it.name}) from the Item Master?`,
        () => {
          state.items = state.items.filter((x) => x.id !== it.id);
          StockSenseData.saveState(state);
          StockSenseApp.showToast(`Deleted item ${it.code}.`, 'warning');
          renderTable();
        },
        'Delete Item'
      );
    }
  });

  // Save Item Form
  document.getElementById('itemForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    if (!form.checkValidity()) {
      form.classList.add('was-validated');
      return;
    }

    const state = StockSenseData.loadState();
    const editId = document.getElementById('editItemId').value;
    const code = document.getElementById('iCode').value.trim().toUpperCase();
    const section = document.getElementById('iSection').value;
    const rack = document.getElementById('iRack').value.trim().toUpperCase();
    const shelf = document.getElementById('iShelf').value.trim().toUpperCase();
    const bin = document.getElementById('iBin').value.trim().toUpperCase();
    const secPrefix = SECTION_PREFIX[section] || 'SEC';
    const location = `${secPrefix} / ${rack} / ${shelf} / ${bin}`;

    if (!editId && state.items.some((x) => x.code.toUpperCase() === code)) {
      StockSenseApp.showToast(`Item code ${code} already exists.`, 'danger');
      return;
    }

    const payload = {
      code,
      name: document.getElementById('iName').value.trim(),
      category: document.getElementById('iCategory').value,
      uom: document.getElementById('iUom').value,
      minStock: Number(document.getElementById('iMinStock').value) || 0,
      description: document.getElementById('iDesc').value.trim(),
      section,
      location,
      status: 'Active'
    };

    if (editId) {
      const idx = state.items.findIndex((x) => x.id === editId);
      if (idx !== -1) state.items[idx] = { ...state.items[idx], ...payload };
      StockSenseApp.showToast(`Updated item ${code}.`);
    } else {
      const id = `ITM-${String(state.items.length + 1).padStart(3, '0')}`;
      state.items.push({ id, ...payload });
      StockSenseApp.showToast(`Registered item ${code}.`);
    }

    StockSenseData.saveState(state);
    itemModal.hide();
    renderTable();
  });

  // Export CSV
  document.getElementById('exportItemsBtn').addEventListener('click', () => {
    const list = getFilteredItems();
    StockSenseApp.exportCsv(
      'stocksense_item_master.csv',
      ['Code', 'Name', 'Category', 'UoM', 'Opening Stock', 'Current Stock', 'Section', 'Location', 'Status'],
      list.map((it) => [it.code, it.name, it.category, it.uom, it.openingStock, it.currentStock, it.section, it.location, it.stockStatus])
    );
  });

  renderTable();
})();
