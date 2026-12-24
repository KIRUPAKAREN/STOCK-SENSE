/**
 * StockSense ERP - Stock Intelligence & Demo Demand Forecasting Module
 */
(function () {
  'use strict';

  const user = StockSenseNav.initLayout('stock-intelligence');
  if (!user) return;

  const state = StockSenseData.loadState();
  let forecastChart = null;

  // Demo historical & forecast series
  const DEMO_FORECASTS = {
    'FG-4001': {
      histLabels: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      histData: [14, 18, 16, 20, 22, 18],
      fcLabels: ['Jan (Demo)', 'Feb (Demo)', 'Mar (Demo)', 'Apr (Demo)', 'May (Demo)', 'Jun (Demo)'],
      fcData: [24, 26, 25, 28, 30, 29]
    },
    'FG-4002': {
      histLabels: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      histData: [10, 12, 15, 13, 16, 15],
      fcLabels: ['Jan (Demo)', 'Feb (Demo)', 'Mar (Demo)', 'Apr (Demo)', 'May (Demo)', 'Jun (Demo)'],
      fcData: [18, 19, 21, 20, 22, 24]
    }
  };

  function renderIntelligenceTable() {
    let lowCount = 0;
    let slowCount = 0;
    let deadCount = 0;

    const rows = state.items.map((it) => {
      const bal = StockSenseData.getItemStock(it.code, state);
      const outTxns = state.transactions.filter((t) => t.itemCode === it.code && ['Stock-Out', 'Production Consumption'].includes(t.type));
      const isLow = bal.current <= it.minStock;
      const isDead = outTxns.length === 0 && bal.opening > 0 && it.category === 'Trading Goods';
      const velocity = outTxns.length > 0 ? 'Normal / Active' : (isDead ? 'Dead Stock (0 Issues)' : 'Slow-Moving');

      if (isLow) lowCount++;
      if (velocity === 'Slow-Moving') slowCount++;
      if (isDead) deadCount++;

      const action = isLow
        ? '<a href="procurement.html" class="btn btn-xs btn-outline-danger btn-sm py-0">Reorder Now</a>'
        : isDead
          ? '<span class="text-warning small fw-semibold">Review Liquidation</span>'
          : '<span class="text-success small">Healthy</span>';

      return `
        <tr>
          <td class="fw-semibold">${it.code}</td>
          <td>${StockSenseApp.escapeHtml(it.name)}</td>
          <td>${it.category}</td>
          <td class="text-end fw-bold">${bal.current} ${it.uom}</td>
          <td class="text-end">${it.minStock} ${it.uom}</td>
          <td>${StockSenseApp.statusBadge(velocity)}</td>
          <td>${isLow ? StockSenseApp.statusBadge('Low Stock') : StockSenseApp.statusBadge('OK')}</td>
          <td>${action}</td>
        </tr>
      `;
    });

    document.getElementById('intelTableBody').innerHTML = rows.join('');

    document.getElementById('intelKpiCards').innerHTML = [
      { label: 'Low Stock & Reorder Alerts', val: lowCount, sub: 'Below Min Stock Threshold', icon: 'bi-exclamation-triangle', color: 'red' },
      { label: 'Slow-Moving Materials', val: slowCount, sub: 'Low Issue Frequency', icon: 'bi-hourglass', color: 'amber' },
      { label: 'Dead Stock Candidates', val: deadCount, sub: 'Zero Movement Detected', icon: 'bi-archive', color: 'navy' },
      { label: 'Forecast Confidence', val: 'Demo Mode', sub: 'Python ML Planned in Phase 2', icon: 'bi-cpu', color: 'sky' }
    ].map((k) => `
      <div class="col-sm-6 col-xl-3">
        <div class="ss-kpi-card">
          <div>
            <div class="ss-kpi-label">${k.label}</div>
            <div class="ss-kpi-value">${k.val}</div>
            <div class="ss-kpi-sub">${k.sub}</div>
          </div>
          <div class="ss-kpi-icon ${k.color}"><i class="bi ${k.icon}"></i></div>
        </div>
      </div>
    `).join('');
  }

  function renderForecast() {
    const prod = document.getElementById('fcProductSelect').value;
    const months = Number(document.getElementById('fcPeriodSelect').value);
    const data = DEMO_FORECASTS[prod] || DEMO_FORECASTS['FG-4001'];

    const fcLabels = data.fcLabels.slice(0, months);
    const fcVals = data.fcData.slice(0, months);
    const allLabels = [...data.histLabels, ...fcLabels];

    const histSeries = [...data.histData, ...Array(months).fill(null)];
    const fcSeries = [...Array(data.histData.length - 1).fill(null), data.histData[data.histData.length - 1], ...fcVals];

    if (forecastChart) forecastChart.destroy();
    forecastChart = new Chart(document.getElementById('chartDemandForecast'), {
      type: 'line',
      data: {
        labels: allLabels,
        datasets: [
          { label: 'Historical Demand (Units)', data: histSeries, borderColor: '#0f2942', backgroundColor: '#0f2942', tension: 0.3 },
          { label: 'Demo Forecasted Demand (Units)', data: fcSeries, borderColor: '#2563eb', borderDash: [6, 4], backgroundColor: '#2563eb', tension: 0.3 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
        scales: { y: { beginAtZero: true } }
      }
    });

    const totalFc = fcVals.reduce((s, v) => s + v, 0);
    const bom = state.boms[prod] || [];
    document.getElementById('fcSummaryBox').innerHTML = `
      <div class="mb-2 small"><strong>Product:</strong> ${prod}</div>
      <div class="mb-3 small"><strong>Demo Forecast (${months} Months):</strong> <span class="fs-5 fw-bold text-primary">${totalFc} Units</span></div>
      <div class="small fw-semibold mb-2">Estimated Material Requirements (BOM):</div>
      <ul class="list-group list-group-flush small">
        ${bom.map((b) => `
          <li class="list-group-item px-0 d-flex justify-content-between">
            <span>${b.itemCode}</span>
            <strong>${b.qtyPerUnit * totalFc}</strong>
          </li>
        `).join('')}
      </ul>
      <div class="text-muted mt-3" style="font-size: 11px;">* Simulated demonstration estimate.</div>
    `;
  }

  document.getElementById('fcProductSelect').innerHTML = Object.keys(DEMO_FORECASTS)
    .map((code) => `<option value="${code}">${code}</option>`).join('');

  document.getElementById('fcProductSelect').addEventListener('change', renderForecast);
  document.getElementById('fcPeriodSelect').addEventListener('change', renderForecast);

  renderIntelligenceTable();
  renderForecast();
})();
