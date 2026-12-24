/**
 * StockSense ERP - Demonstration Dataset & LocalStorage State Manager
 * -------------------------------------------------------------------
 * All data here is clearly labelled demonstration data for the Frontend POC.
 * Stock balances are derived dynamically from recorded transactions
 * (Opening Stock + Stock-In + GRN + Production Output - Stock-Out - Consumption).
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'stocksense_erp_state_v1';

  const ROLES = [
    {
      id: 'Administrator',
      label: 'Administrator',
      description: 'Full access to all 13 ERP modules, user management, and system settings.',
      modules: ['dashboard', 'users', 'items', 'inventory', 'opening-stock', 'procurement', 'goods-receipt', 'warehouse', 'batch-fifo', 'production', 'qr-barcode', 'stock-intelligence', 'reports']
    },
    {
      id: 'Inventory Manager',
      label: 'Inventory Manager',
      description: 'Manages item master, inventory, opening stock, warehouse, batches/FIFO, intelligence & reports.',
      modules: ['dashboard', 'items', 'inventory', 'opening-stock', 'warehouse', 'batch-fifo', 'qr-barcode', 'stock-intelligence', 'reports']
    },
    {
      id: 'Warehouse Staff',
      label: 'Warehouse Staff',
      description: 'Handles stock movements, goods receipt put-away, warehouse bins, FIFO picking, and QR/barcode scanning.',
      modules: ['dashboard', 'inventory', 'goods-receipt', 'warehouse', 'batch-fifo', 'qr-barcode']
    },
    {
      id: 'Procurement Staff',
      label: 'Procurement Staff',
      description: 'Manages suppliers, purchase requisitions, purchase orders, and goods receipt tracking.',
      modules: ['dashboard', 'items', 'procurement', 'goods-receipt', 'reports']
    },
    {
      id: 'Production Manager',
      label: 'Production Manager',
      description: 'Plans demand-based production orders, BOM allocations, 3-stage SFG workflows, and finished output.',
      modules: ['dashboard', 'items', 'inventory', 'batch-fifo', 'production', 'stock-intelligence', 'reports']
    }
  ];

  const WAREHOUSE_SECTIONS = [
    { id: 'RM-SEC', name: 'Raw Material Section', category: 'Raw Materials', capacityBins: 40 },
    { id: 'TG-SEC', name: 'Trading Goods Section', category: 'Trading Goods', capacityBins: 30 },
    { id: 'SFG-SEC', name: 'Semi-Finished Goods Section', category: 'Semi-Finished Goods', capacityBins: 30 },
    { id: 'FG-SEC', name: 'Finished Goods Section', category: 'Finished Goods', capacityBins: 40 }
  ];

  function createInitialState() {
    return {
      meta: {
        companyName: 'Apex Precision Manufacturing Ltd.',
        warehouseName: 'Centralized Manufacturing Warehouse (Plant 01)',
        demoDatasetNote: 'Simulated frontend demonstration dataset (~350-material opening stock context)'
      },
      users: [
        { id: 'USR-001', username: 'admin', fullName: 'Rajesh Sharma', email: 'rajesh.sharma@stocksense.demo', role: 'Administrator', department: 'IT & Operations', status: 'Active' },
        { id: 'USR-002', username: 'inv.mgr', fullName: 'Priya Nair', email: 'priya.nair@stocksense.demo', role: 'Inventory Manager', department: 'Inventory Control', status: 'Active' },
        { id: 'USR-003', username: 'wh.staff', fullName: 'Karthik Menon', email: 'karthik.menon@stocksense.demo', role: 'Warehouse Staff', department: 'Central Warehouse', status: 'Active' },
        { id: 'USR-004', username: 'proc.staff', fullName: 'Ananya Verma', email: 'ananya.verma@stocksense.demo', role: 'Procurement Staff', department: 'Procurement', status: 'Active' },
        { id: 'USR-005', username: 'prod.mgr', fullName: 'Vikram Patel', email: 'vikram.patel@stocksense.demo', role: 'Production Manager', department: 'Production Floor', status: 'Active' }
      ],
      locations: [
        { id: 'LOC-RM-01', section: 'Raw Material Section', rack: 'R1', shelf: 'S1', bin: 'B1', code: 'RM-SEC / R1 / S1 / B1', capacity: 1000, status: 'Active' },
        { id: 'LOC-RM-02', section: 'Raw Material Section', rack: 'R1', shelf: 'S2', bin: 'B2', code: 'RM-SEC / R1 / S2 / B2', capacity: 1200, status: 'Active' },
        { id: 'LOC-RM-03', section: 'Raw Material Section', rack: 'R2', shelf: 'S1', bin: 'B1', code: 'RM-SEC / R2 / S1 / B1', capacity: 800, status: 'Active' },
        { id: 'LOC-TG-01', section: 'Trading Goods Section', rack: 'R1', shelf: 'S1', bin: 'B1', code: 'TG-SEC / R1 / S1 / B1', capacity: 600, status: 'Active' },
        { id: 'LOC-TG-02', section: 'Trading Goods Section', rack: 'R1', shelf: 'S2', bin: 'B1', code: 'TG-SEC / R1 / S2 / B1', capacity: 600, status: 'Active' },
        { id: 'LOC-SFG-01', section: 'Semi-Finished Goods Section', rack: 'R1', shelf: 'S1', bin: 'B1', code: 'SFG-SEC / R1 / S1 / B1', capacity: 700, status: 'Active' },
        { id: 'LOC-SFG-02', section: 'Semi-Finished Goods Section', rack: 'R2', shelf: 'S1', bin: 'B2', code: 'SFG-SEC / R2 / S1 / B2', capacity: 700, status: 'Active' },
        { id: 'LOC-FG-01', section: 'Finished Goods Section', rack: 'R1', shelf: 'S1', bin: 'B1', code: 'FG-SEC / R1 / S1 / B1', capacity: 1000, status: 'Active' },
        { id: 'LOC-FG-02', section: 'Finished Goods Section', rack: 'R1', shelf: 'S2', bin: 'B2', code: 'FG-SEC / R1 / S2 / B2', capacity: 1000, status: 'Active' }
      ],
      items: [
        { id: 'ITM-001', code: 'RM-1001', name: 'Cold Rolled Steel Sheet 2mm', category: 'Raw Materials', description: 'CRCA steel sheet grade IS 513 for chassis stamping', uom: 'Kg', minStock: 250, section: 'Raw Material Section', location: 'RM-SEC / R1 / S1 / B1', status: 'Active' },
        { id: 'ITM-002', code: 'RM-1002', name: 'Aluminium Alloy Rod 6061', category: 'Raw Materials', description: 'Extruded 6061-T6 aluminium bar 25mm diameter', uom: 'Kg', minStock: 180, section: 'Raw Material Section', location: 'RM-SEC / R1 / S2 / B2', status: 'Active' },
        { id: 'ITM-003', code: 'RM-1003', name: 'Industrial Copper Winding Wire', category: 'Raw Materials', description: 'Enamelled copper wire 18 AWG for motor coils', uom: 'Kg', minStock: 120, section: 'Raw Material Section', location: 'RM-SEC / R2 / S1 / B1', status: 'Active' },
        { id: 'ITM-004', code: 'RM-1004', name: 'ABS Polymer Granules', category: 'Raw Materials', description: 'Injection moulding grade ABS natural resin', uom: 'Kg', minStock: 300, section: 'Raw Material Section', location: 'RM-SEC / R1 / S1 / B1', status: 'Active' },
        { id: 'ITM-005', code: 'TG-2001', name: 'SKF Deep Groove Ball Bearing 6205', category: 'Trading Goods', description: 'Standard sealed ball bearing 25x52x15mm', uom: 'Pcs', minStock: 100, section: 'Trading Goods Section', location: 'TG-SEC / R1 / S1 / B1', status: 'Active' },
        { id: 'ITM-006', code: 'TG-2002', name: 'Digital Pressure Gauge 0-16 Bar', category: 'Trading Goods', description: '1/4 BSP stainless steel digital gauge', uom: 'Pcs', minStock: 40, section: 'Trading Goods Section', location: 'TG-SEC / R1 / S2 / B1', status: 'Active' },
        { id: 'ITM-007', code: 'SFG-3001', name: 'Machined Pump Housing', category: 'Semi-Finished Goods', description: 'CNC-machined aluminium housing prior to coating', uom: 'Pcs', minStock: 60, section: 'Semi-Finished Goods Section', location: 'SFG-SEC / R1 / S1 / B1', status: 'Active' },
        { id: 'ITM-008', code: 'SFG-3002', name: 'Wound Stator Core Assembly', category: 'Semi-Finished Goods', description: 'Copper-wound stator core ready for final assembly', uom: 'Pcs', minStock: 50, section: 'Semi-Finished Goods Section', location: 'SFG-SEC / R2 / S1 / B2', status: 'Active' },
        { id: 'ITM-009', code: 'FG-4001', name: 'Industrial Centrifugal Pump CP-500', category: 'Finished Goods', description: '5HP heavy-duty industrial centrifugal pump', uom: 'Units', minStock: 25, section: 'Finished Goods Section', location: 'FG-SEC / R1 / S1 / B1', status: 'Active' },
        { id: 'ITM-010', code: 'FG-4002', name: 'Precision Control Valve Assembly CV-20', category: 'Finished Goods', description: 'Automated pneumatic control valve unit', uom: 'Units', minStock: 30, section: 'Finished Goods Section', location: 'FG-SEC / R1 / S2 / B2', status: 'Active' }
      ],
      transactions: [
        // Opening Stock Entries (derived from legacy 350-material opening dataset)
        { id: 'TXN-0001', itemCode: 'RM-1001', type: 'Opening Stock', qty: 650, source: 'Legacy Opening Dataset', destination: 'RM-SEC / R1 / S1 / B1', date: '2026-10-01', reference: 'OS-2026-001', status: 'Completed', remarks: 'Legacy opening balance (batch verification pending)' },
        { id: 'TXN-0002', itemCode: 'RM-1002', type: 'Opening Stock', qty: 320, source: 'Legacy Opening Dataset', destination: 'RM-SEC / R1 / S2 / B2', date: '2026-10-01', reference: 'OS-2026-002', status: 'Completed', remarks: 'Legacy opening balance (batch verification pending)' },
        { id: 'TXN-0003', itemCode: 'RM-1003', type: 'Opening Stock', qty: 140, source: 'Legacy Opening Dataset', destination: 'RM-SEC / R2 / S1 / B1', date: '2026-10-01', reference: 'OS-2026-003', status: 'Completed', remarks: 'Legacy opening balance' },
        { id: 'TXN-0004', itemCode: 'RM-1004', type: 'Opening Stock', qty: 220, source: 'Legacy Opening Dataset', destination: 'RM-SEC / R1 / S1 / B1', date: '2026-10-01', reference: 'OS-2026-004', status: 'Completed', remarks: 'Legacy opening balance' },
        { id: 'TXN-0005', itemCode: 'TG-2001', type: 'Opening Stock', qty: 280, source: 'Legacy Opening Dataset', destination: 'TG-SEC / R1 / S1 / B1', date: '2026-10-01', reference: 'OS-2026-005', status: 'Completed', remarks: 'Legacy opening balance' },
        { id: 'TXN-0006', itemCode: 'TG-2002', type: 'Opening Stock', qty: 32, source: 'Legacy Opening Dataset', destination: 'TG-SEC / R1 / S2 / B1', date: '2026-10-01', reference: 'OS-2026-006', status: 'Completed', remarks: 'Legacy opening balance' },
        { id: 'TXN-0007', itemCode: 'SFG-3001', type: 'Opening Stock', qty: 95, source: 'Legacy Opening Dataset', destination: 'SFG-SEC / R1 / S1 / B1', date: '2026-10-01', reference: 'OS-2026-007', status: 'Completed', remarks: 'Legacy opening balance' },
        { id: 'TXN-0008', itemCode: 'SFG-3002', type: 'Opening Stock', qty: 70, source: 'Legacy Opening Dataset', destination: 'SFG-SEC / R2 / S1 / B2', date: '2026-10-01', reference: 'OS-2026-008', status: 'Completed', remarks: 'Legacy opening balance' },
        { id: 'TXN-0009', itemCode: 'FG-4001', type: 'Opening Stock', qty: 42, source: 'Legacy Opening Dataset', destination: 'FG-SEC / R1 / S1 / B1', date: '2026-10-01', reference: 'OS-2026-009', status: 'Completed', remarks: 'Legacy opening balance' },
        { id: 'TXN-0010', itemCode: 'FG-4002', type: 'Opening Stock', qty: 24, source: 'Legacy Opening Dataset', destination: 'FG-SEC / R1 / S2 / B2', date: '2026-10-01', reference: 'OS-2026-010', status: 'Completed', remarks: 'Legacy opening balance' },

        // Verified Operational Transactions
        { id: 'TXN-0011', itemCode: 'RM-1001', type: 'Goods Receipt', qty: 200, source: 'Bharat Steel Corp', destination: 'RM-SEC / R1 / S1 / B1', date: '2026-11-12', reference: 'GRN-2026-001', status: 'Completed', remarks: 'Verified receipt Batch B-RM1001-2611' },
        { id: 'TXN-0012', itemCode: 'RM-1002', type: 'Stock-Out', qty: 60, source: 'RM-SEC / R1 / S2 / B2', destination: 'Production Floor - CNC', date: '2026-11-18', reference: 'ISS-2026-014', status: 'Completed', remarks: 'Issued for Pump Housing batch' },
        { id: 'TXN-0013', itemCode: 'RM-1003', type: 'Stock-Out', qty: 45, source: 'RM-SEC / R2 / S1 / B1', destination: 'Production Floor - Winding', date: '2026-11-22', reference: 'ISS-2026-019', status: 'Completed', remarks: 'Stator winding requirement' },
        { id: 'TXN-0014', itemCode: 'FG-4001', type: 'Production Output', qty: 18, source: 'Production Line A', destination: 'FG-SEC / R1 / S1 / B1', date: '2026-12-05', reference: 'PRD-2026-001', status: 'Completed', remarks: 'Completed demand order SO-881' },
        { id: 'TXN-0015', itemCode: 'FG-4001', type: 'Stock-Out', qty: 12, source: 'FG-SEC / R1 / S1 / B1', destination: 'Customer Dispatch #442', date: '2026-12-10', reference: 'DSP-2026-041', status: 'Completed', remarks: 'Dispatched to Metro Infra' }
      ],
      batches: [
        { id: 'BAT-001', batchNumber: 'LEGACY-OPENING-RM1001', itemCode: 'RM-1001', receiptDate: null, initialQty: 650, availableQty: 650, location: 'RM-SEC / R1 / S1 / B1', status: 'Batch Information Unavailable – Verification Required', isLegacy: true },
        { id: 'BAT-002', batchNumber: 'B-RM1001-2611', itemCode: 'RM-1001', receiptDate: '2026-11-12', initialQty: 200, availableQty: 200, location: 'RM-SEC / R1 / S1 / B1', status: 'Verified Active', isLegacy: false },
        { id: 'BAT-003', batchNumber: 'B-RM1002-2610', itemCode: 'RM-1002', receiptDate: '2026-10-15', initialQty: 320, availableQty: 260, location: 'RM-SEC / R1 / S2 / B2', status: 'Verified Active', isLegacy: false },
        { id: 'BAT-004', batchNumber: 'B-RM1003-2610', itemCode: 'RM-1003', receiptDate: '2026-10-18', initialQty: 140, availableQty: 95, location: 'RM-SEC / R2 / S1 / B1', status: 'Verified Active', isLegacy: false },
        { id: 'BAT-005', batchNumber: 'LEGACY-OPENING-TG2001', itemCode: 'TG-2001', receiptDate: null, initialQty: 280, availableQty: 280, location: 'TG-SEC / R1 / S1 / B1', status: 'Batch Information Unavailable – Verification Required', isLegacy: true },
        { id: 'BAT-006', batchNumber: 'B-FG4001-2612', itemCode: 'FG-4001', receiptDate: '2026-12-05', initialQty: 18, availableQty: 18, location: 'FG-SEC / R1 / S1 / B1', status: 'Verified Active', isLegacy: false }
      ],
      openingStockImports: [
        { id: 'IMP-2026-01', fileName: 'Central_Warehouse_Opening_350_Materials.xlsx', importedAt: '2026-10-01 09:30', totalRecords: 350, validRecords: 332, invalidRecords: 6, duplicateRecords: 4, verificationRequired: 332, status: 'Approved (Partial Sample Loaded)' }
      ],
      suppliers: [
        { id: 'SUP-001', code: 'SUP-101', name: 'Bharat Steel Corporation', contact: 'Suresh Kulkarni', phone: '+91-98201-44110', email: 'sales@bharatsteel.demo', address: 'MIDC Bhosari, Pune 411026', status: 'Active' },
        { id: 'SUP-002', code: 'SUP-102', name: 'Hindalco Precision Metals', contact: 'Meera Deshmukh', phone: '+91-98204-55221', email: 'orders@hindalcopm.demo', address: 'Taloja Industrial Area, Navi Mumbai', status: 'Active' },
        { id: 'SUP-003', code: 'SUP-103', name: 'Metro Industrial Bearings', contact: 'Arjun Mehta', phone: '+91-98112-33009', email: 'arjun@metrobearings.demo', address: 'Peenya Phase II, Bengaluru', status: 'Active' },
        { id: 'SUP-004', code: 'SUP-104', name: 'PolyChem Resins Pvt Ltd', contact: 'Neha Kapoor', phone: '+91-98765-11200', email: 'neha@polychem.demo', address: 'GIDC Ankleshwar, Gujarat', status: 'Active' }
      ],
      requisitions: [
        { id: 'PR-2026-001', itemCode: 'RM-1003', qty: 150, requiredDate: '2026-12-30', department: 'Production Floor', purpose: 'Q1 Motor Stator Winding Demand', status: 'Approved' },
        { id: 'PR-2026-002', itemCode: 'TG-2002', qty: 50, requiredDate: '2027-01-05', department: 'Inventory Control', purpose: 'Safety stock replenishment', status: 'Pending Approval' }
      ],
      purchaseOrders: [
        { id: 'PO-2026-001', supplierId: 'SUP-001', itemCode: 'RM-1001', orderQty: 300, receivedQty: 200, unitPrice: 82, orderDate: '2026-11-01', expectedDate: '2026-11-12', mandatoryDate: '2026-11-15', status: 'Partially Received' },
        { id: 'PO-2026-002', supplierId: 'SUP-002', itemCode: 'RM-1002', orderQty: 250, receivedQty: 0, unitPrice: 245, orderDate: '2026-12-12', expectedDate: '2026-12-28', mandatoryDate: '2027-01-02', status: 'Ordered' },
        { id: 'PO-2026-003', supplierId: 'SUP-003', itemCode: 'TG-2002', orderQty: 60, receivedQty: 0, unitPrice: 1150, orderDate: '2026-12-18', expectedDate: '2026-12-29', mandatoryDate: '2027-01-04', status: 'Approved' }
      ],
      goodsReceipts: [
        { id: 'GRN-2026-001', poId: 'PO-2026-001', supplierId: 'SUP-001', itemCode: 'RM-1001', receivedDate: '2026-11-12', receivedQty: 205, acceptedQty: 200, rejectedQty: 5, location: 'RM-SEC / R1 / S1 / B1', batchNumber: 'B-RM1001-2611', remarks: '5 Kg edge damage rejected' }
      ],
      boms: {
        'FG-4001': [
          { itemCode: 'RM-1001', qtyPerUnit: 8, stage: 'Stage 1: Fabrication' },
          { itemCode: 'SFG-3001', qtyPerUnit: 1, stage: 'Stage 2: Machining & Sub-Assembly' },
          { itemCode: 'TG-2001', qtyPerUnit: 2, stage: 'Stage 3: Final Assembly & QC' }
        ],
        'FG-4002': [
          { itemCode: 'RM-1002', qtyPerUnit: 4, stage: 'Stage 1: Fabrication' },
          { itemCode: 'TG-2002', qtyPerUnit: 1, stage: 'Stage 3: Final Assembly & QC' }
        ]
      },
      productionOrders: [
        {
          id: 'PRD-2026-001',
          productCode: 'FG-4001',
          demandRef: 'Customer Order SO-881',
          requiredQty: 20,
          acceptedQty: 18,
          rejectedQty: 2,
          startDate: '2026-11-28',
          expectedDate: '2026-12-06',
          completionDate: '2026-12-05',
          status: 'Completed',
          stagesEnabled: ['Stage 1', 'Stage 2', 'Stage 3'],
          currentStage: 'Completed',
          sfgPolicy: 'Direct transfer between Stage 1 -> Stage 2 (no artificial storage)'
        },
        {
          id: 'PRD-2026-002',
          productCode: 'FG-4002',
          demandRef: 'Customer Order SO-904',
          requiredQty: 15,
          acceptedQty: 0,
          rejectedQty: 0,
          startDate: '2026-12-20',
          expectedDate: '2026-12-29',
          completionDate: null,
          status: 'In Progress',
          stagesEnabled: ['Stage 1', 'Stage 3'],
          currentStage: 'Stage 1',
          sfgPolicy: '2-stage workflow (Stage 2 skipped for CV-20)'
        }
      ],
      stageMovements: [
        { id: 'STG-001', orderId: 'PRD-2026-001', stage: 'Stage 1', outputItem: 'Stator Blank', qty: 20, storedToInventory: false, destination: 'Stage 2 (Direct Flow)', date: '2026-12-01' },
        { id: 'STG-002', orderId: 'PRD-2026-001', stage: 'Stage 2', outputItem: 'SFG-3001', qty: 20, storedToInventory: true, destination: 'SFG-SEC / R1 / S1 / B1', date: '2026-12-03' }
      ]
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const init = createInitialState();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(init));
        return init;
      }
      return JSON.parse(raw);
    } catch (e) {
      const init = createInitialState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(init));
      return init;
    }
  }

  function saveState(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function resetState() {
    const init = createInitialState();
    saveState(init);
    return init;
  }

  /**
   * Transaction-based stock balance calculation.
   * Balances are NEVER stored as arbitrary editable numbers on items.
   */
  function getItemStock(itemCode, stateObj) {
    const state = stateObj || loadState();
    let opening = 0;
    let totalIn = 0;
    let totalOut = 0;

    state.transactions.forEach((t) => {
      if (t.itemCode !== itemCode || t.status !== 'Completed') return;
      const q = Number(t.qty) || 0;
      if (t.type === 'Opening Stock') {
        opening += q;
      } else if (t.type === 'Stock-In' || t.type === 'Goods Receipt' || t.type === 'Production Output') {
        totalIn += q;
      } else if (t.type === 'Stock-Out' || t.type === 'Production Consumption') {
        totalOut += q;
      }
      // 'Internal Transfer' moves stock between locations without changing total company stock
    });

    return {
      opening,
      totalIn,
      totalOut,
      current: Math.max(0, opening + totalIn - totalOut)
    };
  }

  function getItemLocationBalances(itemCode, stateObj) {
    const state = stateObj || loadState();
    const map = {};
    state.transactions.forEach((t) => {
      if (t.itemCode !== itemCode || t.status !== 'Completed') return;
      const q = Number(t.qty) || 0;
      if (t.type === 'Opening Stock' || t.type === 'Stock-In' || t.type === 'Goods Receipt' || t.type === 'Production Output') {
        map[t.destination] = (map[t.destination] || 0) + q;
      } else if (t.type === 'Stock-Out' || t.type === 'Production Consumption') {
        map[t.source] = (map[t.source] || 0) - q;
      } else if (t.type === 'Internal Transfer') {
        map[t.source] = (map[t.source] || 0) - q;
        map[t.destination] = (map[t.destination] || 0) + q;
      }
    });
    return map;
  }

  function generateId(prefix, list) {
    const num = (list ? list.length : 0) + 1;
    return `${prefix}-${String(num).padStart(4, '0')}`;
  }

  global.StockSenseData = {
    ROLES,
    WAREHOUSE_SECTIONS,
    loadState,
    saveState,
    resetState,
    getItemStock,
    getItemLocationBalances,
    generateId
  };
})(window);
