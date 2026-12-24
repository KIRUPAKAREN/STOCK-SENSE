/**
 * StockSense ERP - Dashboard Module
 */
(function () {
  'use strict';

  const user = StockSenseNav.initLayout('dashboard');
  if (!user) return;

  const state = StockSenseData.loadState();

  // Compute Category & Global Totals from Transactions
  let totalOpening = 0;
  let totalCurrent = 0;
  let lowStockCount = 0;
  const catTotals = {
    'Raw Materials': 0,
    'Trading Goods': 0,
    'Semi-Finished Goods': 0,
    'Finished Goods': 0
  };
  const lowStockItems = [];

  state.items.forEach((it) => {
    const bal = StockSenseData.getItemStock(it.code, state);
    totalOpening += bal.opening;
    totalCurrent += bal.current;
    if (catTotals[it.category] !== undefined) {
      catTotals[it.category] += bal.current;
    }
    if (bal.current <= it.minStock) {
      lowStockCount++;
      lowStockItems.push({ ...it, currentStock: bal.current });
    }
  });

  // 1. Render 8 Summary KPI Cards
  const kpis = [
    { label: 'Total Materials', value: state.items.length, sub: 'Active Item Master SKUs', icon: 'bi-box-seam', color: 'navy' },
    { label: 'Total Opening Stock', value: StockSenseApp.formatNumber(totalOpening), sub: 'Legacy Dataset Baseline', icon: 'bi-file-earmark-spreadsheet', color: 'sky' },
    { label: 'Current Available Stock', value: StockSenseApp.formatNumber(totalCurrent), sub: 'Transaction-Calculated', icon: 'bi-layers', color: 'blue' },
    { label: 'Raw Materials Stock', value: StockSenseApp.formatNumber(catTotals['Raw Materials']), sub: 'RM-SEC Central Warehouse', icon: 'bi-bricks', color: 'navy' },
    { label: 'Trading Goods Stock', value: StockSenseApp.formatNumber(catTotals['Trading Goods']), sub: 'TG-SEC Central Warehouse', icon: 'bi-bag-check', color: 'blue' },
    { label: 'Semi-Finished Goods', value: StockSenseApp.formatNumber(catTotals['Semi-Finished Goods']), sub: 'SFG-SEC Central Warehouse', icon: 'bi-tools', color: 'amber' },
    { label: 'Finished Goods Stock', value: StockSenseApp.formatNumber(catTotals['Finished Goods']), sub: 'FG-SEC Ready for Dispatch', icon: 'bi-check2-square', color: 'green' },
    { label: 'Low Stock Items', value: lowStockCount, sub: 'At or Below Minimum Level', icon: 'bi-exclamation-triangle', color: 'red' }
  ];

  const kpiGrid = document.getElementById('kpiCardsGrid');
  kpiGrid.innerHTML = kpis.map((k) => `
    <div class="col-6 col-md-4 col-xl-3">
      <div class="ss-kpi-card">
        <div>
          <div class="ss-kpi-label">${k.label}</div>
          <div class="ss-kpi-value">${k.value}</div>
          <div class="ss-kpi-sub">${k.sub}</div>
        </div>
        <div class="ss-kpi-icon ${k.color}">
          <i class="bi ${k.icon}"></i>
        </div>
      </div>
    </div>
  `).join('');

  // 2. Charts (Chart.js)
  // Chart 1: Category-wise inventory distribution
  new Chart(document.getElementById('chartCategoryDist'), {
    type: 'doughnut',
    data: {
      labels: Object.keys(catTotals),
      datasets: [{
        data: Object.values(catTotals),
        backgroundColor: ['#0f2942', '#2563eb', '#d97706', '#059669'],
        borderWidth: 2,
        borderColor: '#ffffff'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } } }
    }
  });

  // Chart 2: Monthly stock-in and stock-out
  const monthLabels = ['2026-10', '2026-11', '2026-12'];
  const monthlyIn = [0, 0, 0];
  const monthlyOut = [0, 0, 0];
  state.transactions.forEach((t) => {
    const m = (t.date || '').slice(0, 7);
    const idx = monthLabels.indexOf(m);
    if (idx === -1) return;
    if (['Opening Stock', 'Stock-In', 'Goods Receipt', 'Production Output'].includes(t.type)) {
      monthlyIn[idx] += Number(t.qty) || 0;
    } else if (['Stock-Out', 'Production Consumption'].includes(t.type)) {
      monthlyOut[idx] += Number(t.qty) || 0;
    }
  });

  new Chart(document.getElementById('chartMonthlyInOut'), {
    type: 'bar',
    data: {
      labels: ['Oct 2026', 'Nov 2026', 'Dec 2026'],
      datasets: [
        { label: 'Stock-In / Opening', data: monthlyIn, backgroundColor: '#2563eb', borderRadius: 4 },
        { label: 'Stock-Out / Consumed', data: monthlyOut, backgroundColor: '#dc2626', borderRadius: 4 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom' } },
      scales: { y: { beginAtZero: true } }
    }
  });

  // Chart 3: Stock movement analysis by transaction type
  const typeCounts = {};
  state.transactions.forEach((t) => {
    typeCounts[t.type] = (typeCounts[t.type] || 0) + (Number(t.qty) || 0);
  });
  new Chart(document.getElementById('chartMovementAnalysis'), {
    type: 'bar',
    data: {
      labels: Object.keys(typeCounts),
      datasets: [{
        label: 'Total Quantity Moved',
        data: Object.values(typeCounts),
        backgroundColor: '#0284c7',
        borderRadius: 4
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { x: { beginAtZero: true } }
    }
  });

  // Chart 4: Production overview
  const prodStatuses = { Planned: 0, 'In Progress': 0, Completed: 0 };
  state.productionOrders.forEach((p) => {
    prodStatuses[p.status] = (prodStatuses[p.status] || 0) + 1;
  });
  new Chart(document.getElementById('chartProductionOverview'), {
    type: 'bar',
    data: {
      labels: Object.keys(prodStatuses),
      datasets: [{
        label: 'Production Orders',
        data: Object.values(prodStatuses),
        backgroundColor: ['#64748b', '#d97706', '#059669'],
        borderRadius: 4
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } }
    }
  });

  // Chart 5: Procurement overview
  const poStatuses = {};
  state.purchaseOrders.forEach((po) => {
    poStatuses[po.status] = (poStatuses[po.status] || 0) + 1;
  });
  new Chart(document.getElementById('chartProcurementOverview'), {
    type: 'doughnut',
    data: {
      labels: Object.keys(poStatuses),
      datasets: [{
        data: Object.values(poStatuses),
        backgroundColor: ['#0284c7', '#d97706', '#2563eb', '#059669', '#dc2626']
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'right', labels: { boxWidth: 12 } } }
    }
  });

  // 3. Recent Stock Transactions
  const recentTxns = [...state.transactions].reverse().slice(0, 6);
  document.getElementById('recentTransactionsBody').innerHTML = recentTxns.map((t) => `
    <tr>
      <td class="fw-semibold">${StockSenseApp.escapeHtml(t.id)}</td>
      <td>${StockSenseApp.escapeHtml(t.itemCode)}</td>
      <td>${StockSenseApp.escapeHtml(t.type)}</td>
      <td class="fw-semibold">${StockSenseApp.formatNumber(t.qty)}</td>
      <td>${StockSenseApp.escapeHtml(t.date)}</td>
      <td>${StockSenseApp.statusBadge(t.status)}</td>
    </tr>
  `).join('');

  // 4. Low Stock Alerts
  const alertList = document.getElementById('lowStockAlertsList');
  if (lowStockItems.length === 0) {
    alertList.innerHTML = '<li class="text-muted small text-center py-4">All items are above minimum stock levels.</li>';
  } else {
    alertList.innerHTML = lowStockItems.map((it) => `
      <li class="ss-alert-item">
        <div>
          <div class="fw-semibold small">${StockSenseApp.escapeHtml(it.code)} – ${StockSenseApp.escapeHtml(it.name)}</div>
          <div class="text-muted" style="font-size: 12px;">Current: <strong class="text-danger">${it.currentStock} ${it.uom}</strong> | Min: ${it.minStock} ${it.uom}</div>
        </div>
        ${StockSenseApp.statusBadge('Low Stock')}
      </li>
    `).join('');
  }

  // 5. Recent & Pending Purchase Orders
  const poContainer = document.getElementById('pendingPOsContainer');
  poContainer.innerHTML = state.purchaseOrders.slice(0, 4).map((po) => {
    const sup = state.suppliers.find((s) => s.id === po.supplierId);
    return `
      <div class="border-bottom py-2 d-flex justify-content-between align-items-center">
        <div>
          <div class="fw-semibold small">${po.id} &bull; ${po.itemCode}</div>
          <div class="text-muted" style="font-size: 12px;">${sup ? sup.name : po.supplierId} (${po.receivedQty}/${po.orderQty})</div>
        </div>
        ${StockSenseApp.statusBadge(po.status)}
      </div>
    `;
  }).join('');

  // 6. Recent Production Orders
  const prodContainer = document.getElementById('recentProdContainer');
  prodContainer.innerHTML = state.productionOrders.slice(0, 4).map((p) => `
    <div class="border-bottom py-2 d-flex justify-content-between align-items-center">
      <div>
        <div class="fw-semibold small">${p.id} &bull; ${p.productCode}</div>
        <div class="text-muted" style="font-size: 12px;">${StockSenseApp.escapeHtml(p.demandRef)} &bull; Qty: ${p.requiredQty}</div>
      </div>
      ${StockSenseApp.statusBadge(p.status)}
    </div>
  `).join('');

  // 7. Central Warehouse Summary (4 Logical Sections)
  const whContainer = document.getElementById('warehouseSummaryContainer');
  whContainer.innerHTML = StockSenseData.WAREHOUSE_SECTIONS.map((sec) => {
    const secStock = catTotals[sec.category] || 0;
    const secLocs = state.locations.filter((l) => l.section === sec.name).length;
    return `
      <div class="ss-warehouse-section-card mb-2">
        <div class="d-flex justify-content-between align-items-center mb-1">
          <span class="fw-semibold small">${sec.name}</span>
          <span class="badge bg-light text-dark border">${secLocs} Locations</span>
        </div>
        <div class="d-flex justify-content-between small text-muted">
          <span>Available Qty: <strong>${StockSenseApp.formatNumber(secStock)}</strong></span>
          <span>Section ID: ${sec.id}</span>
        </div>
      </div>
    `;
  }).join('');
})();
