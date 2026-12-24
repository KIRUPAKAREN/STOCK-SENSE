/**
 * StockSense ERP - Opening Stock Migration Module
 */
(function () {
  'use strict';

  const user = StockSenseNav.initLayout('opening-stock');
  if (!user) return;

  let stagedRows = [];

  function generateSampleUploadRows() {
    // Representative slice of the ~350-material dataset, including valid, duplicate, and missing-field rows
    return [
      { row: 1, code: 'RM-1005', name: 'Stainless Steel Plate 304', category: 'Raw Materials', qty: 410, uom: 'Kg', location: 'RM-SEC / R1 / S1 / B1', validation: 'Valid' },
      { row: 2, code: 'RM-1006', name: 'Brass Hex Bar 16mm', category: 'Raw Materials', qty: 185, uom: 'Kg', location: 'RM-SEC / R1 / S2 / B2', validation: 'Valid' },
      { row: 3, code: 'TG-2003', name: 'O-Ring Viton Seal Kit', category: 'Trading Goods', qty: 540, uom: 'Pcs', location: 'TG-SEC / R1 / S1 / B1', validation: 'Valid' },
      { row: 4, code: 'RM-1005', name: 'Stainless Steel Plate 304 (Dup)', category: 'Raw Materials', qty: 410, uom: 'Kg', location: 'RM-SEC / R1 / S1 / B1', validation: 'Duplicate' },
      { row: 5, code: 'SFG-3003', name: 'Cast Iron Impeller Blank', category: 'Semi-Finished Goods', qty: 110, uom: 'Pcs', location: 'SFG-SEC / R1 / S1 / B1', validation: 'Valid' },
      { row: 6, code: '', name: 'Unlabelled Gasket Roll', category: 'Raw Materials', qty: 65, uom: 'Kg', location: '', validation: 'Invalid (Missing Code & Location)' }
    ];
  }

  function renderSummary(stats) {
    const cards = [
      { label: 'Total Records', val: stats.total, icon: 'bi-files', color: 'navy' },
      { label: 'Valid Records', val: stats.valid, icon: 'bi-check-circle', color: 'green' },
      { label: 'Invalid Records', val: stats.invalid, icon: 'bi-x-circle', color: 'red' },
      { label: 'Duplicate Records', val: stats.duplicates, icon: 'bi-layers-half', color: 'amber' },
      { label: 'Verification Required', val: stats.verifyReq, icon: 'bi-shield-exclamation', color: 'sky' }
    ];
    document.getElementById('osSummaryCards').innerHTML = cards.map((c) => `
      <div class="col-6 col-md-4 col-xl">
        <div class="ss-kpi-card">
          <div>
            <div class="ss-kpi-label">${c.label}</div>
            <div class="ss-kpi-value">${c.val}</div>
          </div>
          <div class="ss-kpi-icon ${c.color}"><i class="bi ${c.icon}"></i></div>
        </div>
      </div>
    `).join('');
  }

  function renderHistory() {
    const state = StockSenseData.loadState();
    document.getElementById('osHistoryBody').innerHTML = state.openingStockImports.map((imp) => `
      <tr>
        <td class="fw-semibold">${imp.id}</td>
        <td class="small">${StockSenseApp.escapeHtml(imp.fileName)}</td>
        <td class="small">${StockSenseApp.escapeHtml(imp.importedAt)}</td>
        <td>${imp.totalRecords}</td>
        <td class="text-success fw-semibold">${imp.validRecords}</td>
        <td class="text-danger">${imp.invalidRecords + imp.duplicateRecords}</td>
        <td>${StockSenseApp.statusBadge(imp.status)}</td>
      </tr>
    `).join('');
  }

  function loadPreview(fileName) {
    stagedRows = generateSampleUploadRows();
    const validCount = stagedRows.filter((r) => r.validation === 'Valid').length;
    const invalidCount = stagedRows.filter((r) => r.validation.startsWith('Invalid')).length;
    const dupCount = stagedRows.filter((r) => r.validation === 'Duplicate').length;

    renderSummary({
      total: stagedRows.length,
      valid: validCount,
      invalid: invalidCount,
      duplicates: dupCount,
      verifyReq: validCount
    });

    document.getElementById('previewCountBadge').textContent = `${stagedRows.length} preview rows (${fileName})`;
    document.getElementById('approveImportBtn').disabled = validCount === 0;

    document.getElementById('osPreviewBody').innerHTML = stagedRows.map((r) => `
      <tr>
        <td>${r.row}</td>
        <td class="fw-semibold">${r.code ? StockSenseApp.escapeHtml(r.code) : '<span class="text-danger">Missing</span>'}</td>
        <td>${StockSenseApp.escapeHtml(r.name)}</td>
        <td>${StockSenseApp.escapeHtml(r.category)}</td>
        <td class="text-end fw-semibold">${r.qty} ${r.uom}</td>
        <td>${r.location ? `<code>${StockSenseApp.escapeHtml(r.location)}</code>` : '<span class="text-danger">Missing Location</span>'}</td>
        <td><span class="ss-verify-tag">Batch Information Unavailable – Verification Required</span></td>
        <td>${StockSenseApp.statusBadge(r.validation)}</td>
      </tr>
    `).join('');
  }

  document.getElementById('loadSampleSheetBtn').addEventListener('click', () => {
    loadPreview('Opening_Stock_350_Materials_Sample.xlsx');
    StockSenseApp.showToast('Simulated spreadsheet loaded and validated.', 'info');
  });

  document.getElementById('osFileInput').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
      loadPreview(file.name);
      StockSenseApp.showToast(`Previewed ${file.name} (frontend simulation).`, 'info');
    }
  });

  document.getElementById('approveImportBtn').addEventListener('click', () => {
    const validRows = stagedRows.filter((r) => r.validation === 'Valid');
    if (validRows.length === 0) return;

    const state = StockSenseData.loadState();
    let importedCount = 0;

    validRows.forEach((r) => {
      if (!state.items.some((it) => it.code === r.code)) {
        state.items.push({
          id: `ITM-${String(state.items.length + 1).padStart(3, '0')}`,
          code: r.code,
          name: r.name,
          category: r.category,
          description: 'Imported from legacy opening stock dataset',
          uom: r.uom,
          minStock: 50,
          section: r.category === 'Raw Materials' ? 'Raw Material Section' : r.category === 'Trading Goods' ? 'Trading Goods Section' : 'Semi-Finished Goods Section',
          location: r.location,
          status: 'Active'
        });
      }
      state.transactions.push({
        id: StockSenseData.generateId('TXN', state.transactions),
        itemCode: r.code,
        type: 'Opening Stock',
        qty: r.qty,
        source: 'Legacy Opening Dataset',
        destination: r.location,
        date: StockSenseApp.todayISO(),
        reference: `IMP-${StockSenseApp.todayISO()}`,
        status: 'Completed',
        remarks: 'Batch Information Unavailable – Verification Required'
      });
      state.batches.push({
        id: `BAT-${String(state.batches.length + 1).padStart(3, '0')}`,
        batchNumber: `LEGACY-OPENING-${r.code}`,
        itemCode: r.code,
        receiptDate: null,
        initialQty: r.qty,
        availableQty: r.qty,
        location: r.location,
        status: 'Batch Information Unavailable – Verification Required',
        isLegacy: true
      });
      importedCount++;
    });

    state.openingStockImports.unshift({
      id: `IMP-${String(state.openingStockImports.length + 1).padStart(3, '0')}`,
      fileName: 'Opening_Stock_350_Materials_Sample.xlsx',
      importedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
      totalRecords: stagedRows.length,
      validRecords: importedCount,
      invalidRecords: stagedRows.filter((r) => r.validation.startsWith('Invalid')).length,
      duplicateRecords: stagedRows.filter((r) => r.validation === 'Duplicate').length,
      verificationRequired: importedCount,
      status: 'Approved'
    });

    StockSenseData.saveState(state);
    document.getElementById('approveImportBtn').disabled = true;
    StockSenseApp.showToast(`Approved and imported ${importedCount} valid opening stock records.`);
    renderHistory();
  });

  // Initial state summary (350-material context)
  renderSummary({ total: 350, valid: 332, invalid: 6, duplicates: 4, verifyReq: 332 });
  renderHistory();
})();
