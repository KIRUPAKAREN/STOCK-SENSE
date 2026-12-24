/**
 * StockSense ERP - 20-Report Analytics & Export Module
 */
(function () {
  'use strict';

  const user = StockSenseNav.initLayout('reports');
  if (!user) return;

  const REPORT_DEFS = [
    { id: 'opening-stock', title: '1. Opening Stock Report' },
    { id: 'current-stock', title: '2. Current Stock Report' },
    { id: 'item-wise', title: '3. Item-wise Stock Report' },
    { id: 'category-wise', title: '4. Category-wise Stock Report' },
    { id: 'warehouse-section', title: '5. Warehouse Section Report' },
    { id: 'location-wise', title: '6. Location-wise Stock Report' },
    { id: 'stock-in', title: '7. Stock-In Report' },
    { id: 'stock-out', title: '8. Stock-Out Report' },
    { id: 'internal-transfer', title: '9. Internal Transfer Report' },
    { id: 'batch-report', title: '10. Batch Report' },
    { id: 'fifo-report', title: '11. FIFO Report' },
    { id: 'stock-ageing', title: '12. Stock Ageing Report' },
    { id: 'dead-stock', title: '13. Dead Stock Report' },
    { id: 'procurement', title: '14. Procurement Report' },
    { id: 'supplier', title: '15. Supplier Report' },
    { id: 'goods-receipt', title: '16. Goods Receipt Report' },
    { id: 'production', title: '17. Production Report' },
    { id: 'semi-finished', title: '18. Semi-Finished Goods Report' },
    { id: 'material-consumption', title: '19. Material Consumption Report' },
    { id: 'demand-forecast', title: '20. Demand Forecasting Report' }
  ];

  let activeReportId = 'opening-stock';
  let currentHeaders = [];
  let currentRows = [];
  let repChart = null;
  let sortCol = -1;
  let sortAsc = true;

  function buildReportDataset(id) {
    const state = StockSenseData.loadState();
    const catFilter = document.getElementById('repCatFilter').value;
    const fromDate = document.getElementById('repFromDate').value;
    const toDate = document.getElementById('repToDate').value;

    const filterDate = (d) => (!fromDate || !d || d >= fromDate) && (!toDate || !d || d <= toDate);
    const items = state.items.filter((it) => !catFilter || it.category === catFilter);

    switch (id) {
      case 'opening-stock':
        return {
          headers: ['Item Code', 'Item Name', 'Category', 'Opening Qty', 'Location', 'Batch Verification'],
          rows: items.map((it) => [it.code, it.name, it.category, StockSenseData.getItemStock(it.code, state).opening, it.location, 'Batch Information Unavailable – Verification Required']),
          chartLabel: 'Opening Stock by Item',
          chartLabels: items.map((i) => i.code),
          chartData: items.map((i) => StockSenseData.getItemStock(i.code, state).opening)
        };
      case 'current-stock':
      case 'item-wise':
        return {
          headers: ['Item Code', 'Item Name', 'Category', 'UoM', 'Opening', 'In', 'Out', 'Current Stock'],
          rows: items.map((it) => {
            const b = StockSenseData.getItemStock(it.code, state);
            return [it.code, it.name, it.category, it.uom, b.opening, b.totalIn, b.totalOut, b.current];
          }),
          chartLabel: 'Current Stock by Item',
          chartLabels: items.map((i) => i.code),
          chartData: items.map((i) => StockSenseData.getItemStock(i.code, state).current)
        };
      case 'category-wise': {
        const cats = ['Raw Materials', 'Trading Goods', 'Semi-Finished Goods', 'Finished Goods'];
        const rows = cats.map((c) => {
          const ci = state.items.filter((i) => i.category === c);
          const qty = ci.reduce((s, i) => s + StockSenseData.getItemStock(i.code, state).current, 0);
          return [c, ci.length, qty];
        });
        return {
          headers: ['Category', 'SKU Count', 'Total Available Stock'],
          rows,
          chartLabel: 'Stock by Category',
          chartLabels: cats,
          chartData: rows.map((r) => r[2])
        };
      }
      case 'warehouse-section': {
        const rows = StockSenseData.WAREHOUSE_SECTIONS.map((sec) => {
          const si = state.items.filter((i) => i.section === sec.name);
          const qty = si.reduce((s, i) => s + StockSenseData.getItemStock(i.code, state).current, 0);
          const locs = state.locations.filter((l) => l.section === sec.name).length;
          return [sec.id, sec.name, locs, si.length, qty];
        });
        return {
          headers: ['Section ID', 'Section Name', 'Locations', 'SKUs', 'Total Stock'],
          rows,
          chartLabel: 'Stock by Warehouse Section',
          chartLabels: rows.map((r) => r[0]),
          chartData: rows.map((r) => r[4])
        };
      }
      case 'location-wise': {
        const rows = state.locations.map((l) => {
          const mapped = state.items.filter((i) => i.location === l.code);
          const qty = mapped.reduce((s, i) => s + StockSenseData.getItemStock(i.code, state).current, 0);
          return [l.code, l.section, mapped.map((m) => m.code).join(', ') || '-', qty, l.capacity];
        });
        return {
          headers: ['Location Code', 'Section', 'Mapped Items', 'Current Qty', 'Capacity'],
          rows,
          chartLabel: 'Stock by Location',
          chartLabels: rows.map((r) => r[0]),
          chartData: rows.map((r) => r[3])
        };
      }
      case 'stock-in': {
        const txns = state.transactions.filter((t) => ['Stock-In', 'Goods Receipt', 'Production Output'].includes(t.type) && filterDate(t.date));
        return {
          headers: ['TXN ID', 'Item', 'Type', 'Qty', 'Destination', 'Date', 'Reference'],
          rows: txns.map((t) => [t.id, t.itemCode, t.type, t.qty, t.destination, t.date, t.reference]),
          chartLabel: 'Stock-In Quantities',
          chartLabels: txns.map((t) => t.id),
          chartData: txns.map((t) => t.qty)
        };
      }
      case 'stock-out': {
        const txns = state.transactions.filter((t) => ['Stock-Out', 'Production Consumption'].includes(t.type) && filterDate(t.date));
        return {
          headers: ['TXN ID', 'Item', 'Type', 'Qty', 'Destination', 'Date', 'Reference'],
          rows: txns.map((t) => [t.id, t.itemCode, t.type, t.qty, t.destination, t.date, t.reference]),
          chartLabel: 'Stock-Out Quantities',
          chartLabels: txns.map((t) => t.id),
          chartData: txns.map((t) => t.qty)
        };
      }
      case 'internal-transfer': {
        const txns = state.transactions.filter((t) => t.type === 'Internal Transfer' && filterDate(t.date));
        return {
          headers: ['TXN ID', 'Item', 'Qty', 'Source', 'Destination', 'Date', 'Reference'],
          rows: txns.map((t) => [t.id, t.itemCode, t.qty, t.source, t.destination, t.date, t.reference]),
          chartLabel: 'Internal Transfers',
          chartLabels: txns.map((t) => t.id),
          chartData: txns.map((t) => t.qty)
        };
      }
      case 'batch-report':
      case 'fifo-report':
      case 'stock-ageing': {
        const sorted = [...state.batches].sort((a, b) => (a.receiptDate || '9999').localeCompare(b.receiptDate || '9999'));
        return {
          headers: ['Batch Number', 'Item', 'Receipt Date', 'Initial Qty', 'Available Qty', 'Location', 'Status'],
          rows: sorted.map((b) => [b.batchNumber, b.itemCode, b.receiptDate || 'Unavailable (Legacy)', b.initialQty, b.availableQty, b.location, b.status]),
          chartLabel: 'Available Qty by Batch',
          chartLabels: sorted.map((b) => b.batchNumber),
          chartData: sorted.map((b) => b.availableQty)
        };
      }
      case 'dead-stock': {
        const rows = items.filter((it) => {
          const outs = state.transactions.filter((t) => t.itemCode === it.code && t.type === 'Stock-Out');
          return outs.length === 0;
        }).map((it) => [it.code, it.name, it.category, StockSenseData.getItemStock(it.code, state).current, 'Zero Stock-Out Recorded']);
        return {
          headers: ['Item Code', 'Item Name', 'Category', 'Current Stock', 'Observation'],
          rows,
          chartLabel: 'Zero-Movement Stock',
          chartLabels: rows.map((r) => r[0]),
          chartData: rows.map((r) => r[3])
        };
      }
      case 'procurement':
        return {
          headers: ['PO ID', 'Supplier', 'Item', 'Order Qty', 'Received Qty', 'Unit Price', 'Order Date', 'Status'],
          rows: state.purchaseOrders.filter((p) => filterDate(p.orderDate)).map((p) => [p.id, p.supplierId, p.itemCode, p.orderQty, p.receivedQty, p.unitPrice, p.orderDate, p.status]),
          chartLabel: 'PO Order Quantities',
          chartLabels: state.purchaseOrders.map((p) => p.id),
          chartData: state.purchaseOrders.map((p) => p.orderQty)
        };
      case 'supplier':
        return {
          headers: ['Code', 'Supplier Name', 'Contact', 'Phone', 'Email', 'Status'],
          rows: state.suppliers.map((s) => [s.code, s.name, s.contact, s.phone, s.email, s.status]),
          chartLabel: 'POs per Supplier',
          chartLabels: state.suppliers.map((s) => s.code),
          chartData: state.suppliers.map((s) => state.purchaseOrders.filter((p) => p.supplierId === s.id).length)
        };
      case 'goods-receipt':
        return {
          headers: ['GRN ID', 'PO Ref', 'Item', 'Received', 'Accepted', 'Rejected', 'Batch', 'Date'],
          rows: state.goodsReceipts.filter((g) => filterDate(g.receivedDate)).map((g) => [g.id, g.poId, g.itemCode, g.receivedQty, g.acceptedQty, g.rejectedQty, g.batchNumber, g.receivedDate]),
          chartLabel: 'Accepted Qty by GRN',
          chartLabels: state.goodsReceipts.map((g) => g.id),
          chartData: state.goodsReceipts.map((g) => g.acceptedQty)
        };
      case 'production':
        return {
          headers: ['Order ID', 'Product', 'Demand Ref', 'Required Qty', 'Accepted', 'Rejected', 'Status'],
          rows: state.productionOrders.map((p) => [p.id, p.productCode, p.demandRef, p.requiredQty, p.acceptedQty, p.rejectedQty, p.status]),
          chartLabel: 'Required Qty by Production Order',
          chartLabels: state.productionOrders.map((p) => p.id),
          chartData: state.productionOrders.map((p) => p.requiredQty)
        };
      case 'semi-finished':
        return {
          headers: ['Move ID', 'Order ID', 'Stage', 'Output Item', 'Qty', 'Stored to Inventory?', 'Destination', 'Date'],
          rows: state.stageMovements.map((m) => [m.id, m.orderId, m.stage, m.outputItem, m.qty, m.storedToInventory ? 'Yes (SFG-SEC)' : 'No (Direct Flow)', m.destination, m.date]),
          chartLabel: 'Stage Output Quantities',
          chartLabels: state.stageMovements.map((m) => m.id),
          chartData: state.stageMovements.map((m) => m.qty)
        };
      case 'material-consumption': {
        const cons = state.transactions.filter((t) => t.type === 'Stock-Out' && t.destination.toLowerCase().includes('production'));
        return {
          headers: ['TXN ID', 'Material', 'Qty Consumed', 'Destination', 'Date', 'Reference'],
          rows: cons.map((c) => [c.id, c.itemCode, c.qty, c.destination, c.date, c.reference]),
          chartLabel: 'Material Consumption',
          chartLabels: cons.map((c) => c.itemCode),
          chartData: cons.map((c) => c.qty)
        };
      }
      case 'demand-forecast':
        return {
          headers: ['Product', 'Period', 'Forecasted Demand (Demo)', 'Basis'],
          rows: [
            ['FG-4001', 'Q1 2027 (Demo)', 75, 'Demonstration sample forecast (Future: Python ML)'],
            ['FG-4002', 'Q1 2027 (Demo)', 58, 'Demonstration sample forecast (Future: Python ML)']
          ],
          chartLabel: 'Q1 2027 Demo Forecast (Units)',
          chartLabels: ['FG-4001', 'FG-4002'],
          chartData: [75, 58]
        };
      default:
        return { headers: [], rows: [], chartLabel: '', chartLabels: [], chartData: [] };
    }
  }

  function renderCatalog() {
    document.getElementById('reportCatalogList').innerHTML = REPORT_DEFS.map((r) => `
      <button type="button" class="list-group-item list-group-item-action ${r.id === activeReportId ? 'active' : ''}" data-rep="${r.id}">
        ${r.title}
      </button>
    `).join('');
  }

  function renderActiveReport() {
    const def = REPORT_DEFS.find((r) => r.id === activeReportId);
    document.getElementById('activeReportTitle').textContent = def ? def.title : 'Report';

    const dataset = buildReportDataset(activeReportId);
    const q = document.getElementById('repSearch').value.trim().toLowerCase();
    let rows = dataset.rows;
    if (q) {
      rows = rows.filter((r) => r.some((cell) => String(cell).toLowerCase().includes(q)));
    }

    if (sortCol >= 0) {
      rows = [...rows].sort((a, b) => {
        const va = a[sortCol];
        const vb = b[sortCol];
        if (typeof va === 'number' && typeof vb === 'number') return sortAsc ? va - vb : vb - va;
        return sortAsc ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va));
      });
    }

    currentHeaders = dataset.headers;
    currentRows = rows;

    document.getElementById('reportRecordCount').textContent = `${rows.length} row(s)`;
    document.getElementById('reportTableHead').innerHTML = `<tr>${dataset.headers.map((h, idx) =>
      `<th class="ss-sortable" data-col="${idx}">${h} <i class="bi bi-arrow-down-up small"></i></th>`
    ).join('')}</tr>`;

    document.getElementById('reportTableBody').innerHTML = rows.map((r) => `
      <tr>${r.map((c) => `<td>${StockSenseApp.escapeHtml(c)}</td>`).join('')}</tr>
    `).join('') || `<tr><td colspan="${dataset.headers.length || 1}" class="ss-empty-state">No records match the current filter.</td></tr>`;

    if (repChart) repChart.destroy();
    repChart = new Chart(document.getElementById('reportChart'), {
      type: 'bar',
      data: {
        labels: dataset.chartLabels,
        datasets: [{ label: dataset.chartLabel, data: dataset.chartData, backgroundColor: '#2563eb', borderRadius: 4 }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: true, position: 'bottom' } },
        scales: { y: { beginAtZero: true } }
      }
    });
  }

  document.getElementById('reportCatalogList').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-rep]');
    if (!btn) return;
    activeReportId = btn.dataset.rep;
    sortCol = -1;
    renderCatalog();
    renderActiveReport();
  });

  document.getElementById('reportTableHead').addEventListener('click', (e) => {
    const th = e.target.closest('th[data-col]');
    if (!th) return;
    const idx = Number(th.dataset.col);
    if (sortCol === idx) sortAsc = !sortAsc;
    else { sortCol = idx; sortAsc = true; }
    renderActiveReport();
  });

  ['repSearch', 'repCatFilter', 'repFromDate', 'repToDate'].forEach((id) => {
    document.getElementById(id).addEventListener('input', renderActiveReport);
  });

  document.getElementById('repResetBtn').addEventListener('click', () => {
    document.getElementById('repSearch').value = '';
    document.getElementById('repCatFilter').value = '';
    document.getElementById('repFromDate').value = '';
    document.getElementById('repToDate').value = '';
    renderActiveReport();
  });

  document.getElementById('printReportBtn').addEventListener('click', () => window.print());
  document.getElementById('exportReportCsvBtn').addEventListener('click', () => {
    StockSenseApp.exportCsv(`stocksense_${activeReportId}.csv`, currentHeaders, currentRows);
  });

  renderCatalog();
  renderActiveReport();
})();
