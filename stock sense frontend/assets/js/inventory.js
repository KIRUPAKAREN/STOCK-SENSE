/**
 * StockSense ERP - Inventory Management Module
 */
(function () {
  'use strict';

  const user = StockSenseNav.initLayout('inventory');
  if (!user) return;

  function populateDropdowns() {
    const state = StockSenseData.loadState();
    const itemOpts = state.items.map((it) => {
      const bal = StockSenseData.getItemStock(it.code, state).current;
      return `<option value="${it.code}">${it.code} – ${it.name} (Avail: ${bal} ${it.uom})</option>`;
    }).join('');

    ['siItem', 'soItem', 'trItem'].forEach((id) => {
      document.getElementById(id).innerHTML = itemOpts;
    });

    const locOpts = state.locations.map((l) => `<option value="${l.code}">${l.code} (${l.section})</option>`).join('');
    ['siLocation', 'trSource', 'trDest'].forEach((id) => {
      document.getElementById(id).innerHTML = locOpts;
    });

    document.getElementById('siDate').value = StockSenseApp.todayISO();
    document.getElementById('soDate').value = StockSenseApp.todayISO();
    updateSoHint();
  }

  function updateSoHint() {
    const code = document.getElementById('soItem').value;
    const state = StockSenseData.loadState();
    const it = state.items.find((x) => x.code === code);
    const bal = StockSenseData.getItemStock(code, state).current;
    document.getElementById('soAvailHint').textContent = it ? `Available Balance: ${bal} ${it.uom} (Source: ${it.location})` : '';
  }

  document.getElementById('soItem').addEventListener('change', updateSoHint);

  function renderAll() {
    const state = StockSenseData.loadState();
    const catSums = {
      'Raw Materials': { count: 0, qty: 0, color: 'navy', icon: 'bi-bricks' },
      'Trading Goods': { count: 0, qty: 0, color: 'blue', icon: 'bi-bag-check' },
      'Semi-Finished Goods': { count: 0, qty: 0, color: 'amber', icon: 'bi-tools' },
      'Finished Goods': { count: 0, qty: 0, color: 'green', icon: 'bi-check2-square' }
    };

    const balances = state.items.map((it) => {
      const bal = StockSenseData.getItemStock(it.code, state);
      if (catSums[it.category]) {
        catSums[it.category].count++;
        catSums[it.category].qty += bal.current;
      }
      const status = bal.current <= 0 ? 'Out of Stock' : bal.current <= it.minStock ? 'Low Stock' : 'In Stock';
      return { ...it, ...bal, status };
    });

    document.getElementById('invCategoryCards').innerHTML = Object.entries(catSums).map(([cat, info]) => `
      <div class="col-sm-6 col-xl-3">
        <div class="ss-kpi-card">
          <div>
            <div class="ss-kpi-label">${cat}</div>
            <div class="ss-kpi-value">${StockSenseApp.formatNumber(info.qty)}</div>
            <div class="ss-kpi-sub">${info.count} Active Material(s)</div>
          </div>
          <div class="ss-kpi-icon ${info.color}"><i class="bi ${info.icon}"></i></div>
        </div>
      </div>
    `).join('');

    // Balances table
    const catF = document.getElementById('invCatFilter').value;
    const q = document.getElementById('invSearch').value.trim().toLowerCase();
    const filteredBal = balances.filter((b) =>
      (!catF || b.category === catF) &&
      (!q || b.code.toLowerCase().includes(q) || b.name.toLowerCase().includes(q))
    );

    document.getElementById('invBalancesBody').innerHTML = filteredBal.map((b) => `
      <tr>
        <td class="fw-semibold">${StockSenseApp.escapeHtml(b.code)}</td>
        <td>${StockSenseApp.escapeHtml(b.name)}</td>
        <td>${StockSenseApp.escapeHtml(b.category)}</td>
        <td class="text-end">${StockSenseApp.formatNumber(b.opening)}</td>
        <td class="text-end text-success">+${StockSenseApp.formatNumber(b.totalIn)}</td>
        <td class="text-end text-danger">-${StockSenseApp.formatNumber(b.totalOut)}</td>
        <td class="text-end fw-bold">${StockSenseApp.formatNumber(b.current)} ${b.uom}</td>
        <td>${b.minStock} ${b.uom}</td>
        <td><code class="small">${StockSenseApp.escapeHtml(b.location)}</code></td>
        <td>${StockSenseApp.statusBadge(b.status)}</td>
      </tr>
    `).join('') || '<tr><td colspan="10" class="ss-empty-state">No matching inventory records.</td></tr>';

    // Transactions table
    const txnType = document.getElementById('txnTypeFilter').value;
    const txns = [...state.transactions].reverse().filter((t) => !txnType || t.type === txnType);
    document.getElementById('invTxnsBody').innerHTML = txns.map((t) => `
      <tr>
        <td class="fw-semibold">${StockSenseApp.escapeHtml(t.id)}</td>
        <td>${StockSenseApp.escapeHtml(t.itemCode)}</td>
        <td><span class="badge bg-light text-dark border">${StockSenseApp.escapeHtml(t.type)}</span></td>
        <td class="text-end fw-semibold">${StockSenseApp.formatNumber(t.qty)}</td>
        <td class="small">${StockSenseApp.escapeHtml(t.source)}</td>
        <td class="small">${StockSenseApp.escapeHtml(t.destination)}</td>
        <td>${StockSenseApp.escapeHtml(t.date)}</td>
        <td><code>${StockSenseApp.escapeHtml(t.reference)}</code></td>
        <td>${StockSenseApp.statusBadge(t.status)}</td>
      </tr>
    `).join('');

    populateDropdowns();
  }

  ['invCatFilter', 'invSearch', 'txnTypeFilter'].forEach((id) => {
    document.getElementById(id).addEventListener('input', renderAll);
  });

  // Stock-In Submit
  document.getElementById('stockInForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) { e.target.classList.add('was-validated'); return; }
    const state = StockSenseData.loadState();
    const itemCode = document.getElementById('siItem').value;
    const qty = Number(document.getElementById('siQty').value);
    const dest = document.getElementById('siLocation').value;
    const date = document.getElementById('siDate').value;
    const ref = document.getElementById('siRef').value.trim();
    const remarks = document.getElementById('siRemarks').value.trim();

    state.transactions.push({
      id: StockSenseData.generateId('TXN', state.transactions),
      itemCode,
      type: 'Stock-In',
      qty,
      source: 'External / Receipt',
      destination: dest,
      date,
      reference: ref,
      status: 'Completed',
      remarks
    });
    StockSenseData.saveState(state);
    bootstrap.Modal.getInstance(document.getElementById('stockInModal')).hide();
    e.target.reset();
    StockSenseApp.showToast(`Stock-In recorded: +${qty} for ${itemCode}`);
    renderAll();
  });

  // Stock-Out Submit (Prevent Negative Stock)
  document.getElementById('stockOutForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) { e.target.classList.add('was-validated'); return; }
    const state = StockSenseData.loadState();
    const itemCode = document.getElementById('soItem').value;
    const qty = Number(document.getElementById('soQty').value);
    const avail = StockSenseData.getItemStock(itemCode, state).current;

    if (qty > avail) {
      StockSenseApp.showToast(`Insufficient stock for ${itemCode}. Available: ${avail}, Requested: ${qty}. Negative stock is not allowed.`, 'danger');
      return;
    }

    const it = state.items.find((x) => x.code === itemCode);
    state.transactions.push({
      id: StockSenseData.generateId('TXN', state.transactions),
      itemCode,
      type: 'Stock-Out',
      qty,
      source: it ? it.location : 'Central Warehouse',
      destination: document.getElementById('soDest').value.trim(),
      date: document.getElementById('soDate').value,
      reference: document.getElementById('soRef').value.trim(),
      status: 'Completed',
      remarks: 'Issued via Inventory Module'
    });
    StockSenseData.saveState(state);
    bootstrap.Modal.getInstance(document.getElementById('stockOutModal')).hide();
    e.target.reset();
    StockSenseApp.showToast(`Stock-Out recorded: -${qty} for ${itemCode}`);
    renderAll();
  });

  // Stock Transfer Submit
  document.getElementById('transferForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!e.target.checkValidity()) { e.target.classList.add('was-validated'); return; }
    const state = StockSenseData.loadState();
    const itemCode = document.getElementById('trItem').value;
    const src = document.getElementById('trSource').value;
    const dst = document.getElementById('trDest').value;
    const qty = Number(document.getElementById('trQty').value);

    if (src === dst) {
      StockSenseApp.showToast('Source and destination locations must be different.', 'warning');
      return;
    }

    const avail = StockSenseData.getItemStock(itemCode, state).current;
    if (qty > avail) {
      StockSenseApp.showToast(`Transfer quantity (${qty}) exceeds available stock (${avail}).`, 'danger');
      return;
    }

    state.transactions.push({
      id: StockSenseData.generateId('TXN', state.transactions),
      itemCode,
      type: 'Internal Transfer',
      qty,
      source: src,
      destination: dst,
      date: StockSenseApp.todayISO(),
      reference: document.getElementById('trRef').value.trim(),
      status: 'Completed',
      remarks: 'Internal bin transfer'
    });

    const it = state.items.find((x) => x.code === itemCode);
    if (it) it.location = dst;

    StockSenseData.saveState(state);
    bootstrap.Modal.getInstance(document.getElementById('transferModal')).hide();
    StockSenseApp.showToast(`Transferred ${qty} of ${itemCode} to ${dst}`);
    renderAll();
  });

  renderAll();
})();
