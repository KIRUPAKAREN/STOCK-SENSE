/*
 * StockSense POC Sample Seed Data
 * IMPORTANT: All warehouse names, supplier records, demand references, SKUs, and figures
 * are clearly labelled placeholder sample data created for demonstration purposes only.
 */
window.StockSense = window.StockSense || {};

StockSense.getInitialSeedData = function () {
  return {
    meta: {
      warehouseId: 'WH-MAIN',
      warehouseName: 'Central Physical Warehouse (POC Sample)',
      currencySymbol: '$',
      seedNotice: 'All companies, suppliers, orders and balances are clearly labelled POC sample data.'
    },

    /* Four logical sections inside ONE centralized physical warehouse */
    sections: [
      {
        id: 'RAW',
        code: 'SEC-RM',
        name: 'Raw Materials',
        description: 'Base metals, sheets, wiring, and components consumed during production stages.',
        badgeClass: 'badge-raw'
      },
      {
        id: 'TRADING',
        code: 'SEC-TG',
        name: 'Trading Goods',
        description: 'Bought-out resale items stocked for direct fulfilment without manufacturing.',
        badgeClass: 'badge-trading'
      },
      {
        id: 'SEMI',
        code: 'SEC-SF',
        name: 'Semi-Finished Goods',
        description: 'Intermediate stage outputs stored as real inventory between production runs.',
        badgeClass: 'badge-semi'
      },
      {
        id: 'FINISHED',
        code: 'SEC-FG',
        name: 'Finished Goods',
        description: 'Completed, inspected manufactured products ready for customer dispatch.',
        badgeClass: 'badge-finished'
      }
    ],

    /* Physical Hierarchy: Section -> Rack -> Shelf -> Storage Location (Bin) */
    locations: [
      // Raw Materials (SEC-RM)
      { id: 'LOC-RM-A1-S1-B01', code: 'RM-A1-S1-B01', sectionId: 'RAW', rack: 'RACK-A1', shelf: 'SHELF-1', bin: 'BIN-01', capacity: 250, zoneLabel: 'Heavy Sheet Rack' },
      { id: 'LOC-RM-A1-S1-B02', code: 'RM-A1-S1-B02', sectionId: 'RAW', rack: 'RACK-A1', shelf: 'SHELF-1', bin: 'BIN-02', capacity: 200, zoneLabel: 'Heavy Sheet Rack' },
      { id: 'LOC-RM-A1-S2-B01', code: 'RM-A1-S2-B01', sectionId: 'RAW', rack: 'RACK-A1', shelf: 'SHELF-2', bin: 'BIN-01', capacity: 500, zoneLabel: 'Fastener Bin Shelf' },
      { id: 'LOC-RM-A1-S2-B02', code: 'RM-A1-S2-B02', sectionId: 'RAW', rack: 'RACK-A1', shelf: 'SHELF-2', bin: 'BIN-02', capacity: 300, zoneLabel: 'Electrical Shelf' },
      { id: 'LOC-RM-A2-S1-B01', code: 'RM-A2-S1-B01', sectionId: 'RAW', rack: 'RACK-A2', shelf: 'SHELF-1', bin: 'BIN-01', capacity: 180, zoneLabel: 'Overflow Raw Bay' },

      // Trading Goods (SEC-TG)
      { id: 'LOC-TG-B1-S1-B01', code: 'TG-B1-S1-B01', sectionId: 'TRADING', rack: 'RACK-B1', shelf: 'SHELF-1', bin: 'BIN-01', capacity: 150, zoneLabel: 'Pick-Face Shelf' },
      { id: 'LOC-TG-B1-S1-B02', code: 'TG-B1-S1-B02', sectionId: 'TRADING', rack: 'RACK-B1', shelf: 'SHELF-1', bin: 'BIN-02', capacity: 120, zoneLabel: 'Pick-Face Shelf' },
      { id: 'LOC-TG-B1-S2-B01', code: 'TG-B1-S2-B01', sectionId: 'TRADING', rack: 'RACK-B1', shelf: 'SHELF-2', bin: 'BIN-01', capacity: 160, zoneLabel: 'Reserve Trading Bay' },

      // Semi-Finished Goods (SEC-SF) — real inventory when stored
      { id: 'LOC-SF-C1-S1-B01', code: 'SF-C1-S1-B01', sectionId: 'SEMI', rack: 'RACK-C1', shelf: 'SHELF-1', bin: 'BIN-01', capacity: 120, zoneLabel: 'Stage 1 Buffer' },
      { id: 'LOC-SF-C1-S1-B02', code: 'SF-C1-S1-B02', sectionId: 'SEMI', rack: 'RACK-C1', shelf: 'SHELF-1', bin: 'BIN-02', capacity: 100, zoneLabel: 'Stage 2 Buffer' },
      { id: 'LOC-SF-C1-S2-B01', code: 'SF-C1-S2-B01', sectionId: 'SEMI', rack: 'RACK-C1', shelf: 'SHELF-2', bin: 'BIN-01', capacity: 80, zoneLabel: 'Stage 3 Hold Bay' },
      { id: 'LOC-SF-C1-S2-B02', code: 'SF-C1-S2-B02', sectionId: 'SEMI', rack: 'RACK-C1', shelf: 'SHELF-2', bin: 'BIN-02', capacity: 100, zoneLabel: 'WIP Staging Rack' },

      // Finished Goods (SEC-FG)
      { id: 'LOC-FG-D1-S1-B01', code: 'FG-D1-S1-B01', sectionId: 'FINISHED', rack: 'RACK-D1', shelf: 'SHELF-1', bin: 'BIN-01', capacity: 80, zoneLabel: 'Dispatch Ready' },
      { id: 'LOC-FG-D1-S1-B02', code: 'FG-D1-S1-B02', sectionId: 'FINISHED', rack: 'RACK-D1', shelf: 'SHELF-1', bin: 'BIN-02', capacity: 100, zoneLabel: 'Dispatch Ready' },
      { id: 'LOC-FG-D1-S2-B01', code: 'FG-D1-S2-B01', sectionId: 'FINISHED', rack: 'RACK-D1', shelf: 'SHELF-2', bin: 'BIN-01', capacity: 90, zoneLabel: 'Bulk Finished Bay' }
    ],

    /* Item Master across all 4 sections */
    items: [
      // Raw Materials
      { id: 'ITM-RM-101', sku: 'RM-STEEL-01', name: 'Sample Cold-Rolled Steel Sheet', category: 'RAW', uom: 'pcs', unitCost: 24.00, reorderPoint: 40 },
      { id: 'ITM-RM-102', sku: 'RM-ALU-02', name: 'Sample Aluminum Extrusion Bar', category: 'RAW', uom: 'pcs', unitCost: 18.50, reorderPoint: 30 },
      { id: 'ITM-RM-103', sku: 'RM-BOLT-03', name: 'Sample M8 Fastener Pack', category: 'RAW', uom: 'packs', unitCost: 4.50, reorderPoint: 60 },
      { id: 'ITM-RM-104', sku: 'RM-WIRE-04', name: 'Sample Control Wiring Harness', category: 'RAW', uom: 'sets', unitCost: 14.00, reorderPoint: 25 },
      { id: 'ITM-RM-105', sku: 'RM-COAT-05', name: 'Sample Powder Coat Cartridge', category: 'RAW', uom: 'units', unitCost: 11.00, reorderPoint: 20 },

      // Trading Goods
      { id: 'ITM-TG-201', sku: 'TG-VALVE-01', name: 'Sample Brass Isolation Valve', category: 'TRADING', uom: 'pcs', unitCost: 19.00, reorderPoint: 25 },
      { id: 'ITM-TG-202', sku: 'TG-GAUGE-02', name: 'Sample Analog Pressure Gauge', category: 'TRADING', uom: 'pcs', unitCost: 16.50, reorderPoint: 20 },

      // Semi-Finished Goods (real inventory when stored or transferred)
      { id: 'ITM-SF-301', sku: 'SF-CP-ST1', name: 'Sample Panel Chassis (Stage 1)', category: 'SEMI', uom: 'pcs', unitCost: 34.00, reorderPoint: 10 },
      { id: 'ITM-SF-302', sku: 'SF-CP-ST2', name: 'Sample Wired Sub-Assembly (Stage 2)', category: 'SEMI', uom: 'pcs', unitCost: 58.00, reorderPoint: 8 },
      { id: 'ITM-SF-303', sku: 'SF-CP-ST3', name: 'Sample Pre-Dispatch Tested Core (Stage 3)', category: 'SEMI', uom: 'pcs', unitCost: 72.00, reorderPoint: 5 },
      { id: 'ITM-SF-304', sku: 'SF-ENC-ST1', name: 'Sample Formed Enclosure Shell (Stage 1)', category: 'SEMI', uom: 'pcs', unitCost: 30.00, reorderPoint: 10 },

      // Finished Goods
      { id: 'ITM-FG-401', sku: 'FG-PANEL-101', name: 'Sample Control Panel Assembly', category: 'FINISHED', uom: 'pcs', unitCost: 95.00, reorderPoint: 10 },
      { id: 'ITM-FG-402', sku: 'FG-BRKT-102', name: 'Sample Bracket Mounting Kit', category: 'FINISHED', uom: 'kits', unitCost: 29.00, reorderPoint: 15 },
      { id: 'ITM-FG-403', sku: 'FG-ENCL-103', name: 'Sample Modular Enclosure Unit', category: 'FINISHED', uom: 'pcs', unitCost: 68.00, reorderPoint: 10 }
    ],

    /*
     * Product Routing Templates — demonstrates that NOT every product uses all 3 stages!
     * - FG-PANEL-101 uses 3 stages
     * - FG-ENCL-103 uses 2 stages
     * - FG-BRKT-102 uses 1 stage only
     */
    productTemplates: [
      {
        finishedItemId: 'ITM-FG-401',
        note: '3-stage configurable flow (Fabrication → Sub-Assembly → Calibration & Test)',
        stages: [
          {
            stageNumber: 1,
            enabled: true,
            name: 'Cut, Bend & Chassis Fabrication',
            outputItemId: 'ITM-SF-301',
            defaultConsumption: [{ itemId: 'ITM-RM-101', qtyPerUnit: 1 }]
          },
          {
            stageNumber: 2,
            enabled: true,
            name: 'Wiring & Sub-Assembly',
            outputItemId: 'ITM-SF-302',
            defaultConsumption: [
              { itemId: 'ITM-RM-104', qtyPerUnit: 1 },
              { itemId: 'ITM-RM-103', qtyPerUnit: 1 }
            ]
          },
          {
            stageNumber: 3,
            enabled: true,
            name: 'Calibration, Test & Final Pack',
            outputItemId: 'ITM-FG-401',
            defaultConsumption: []
          }
        ]
      },
      {
        finishedItemId: 'ITM-FG-403',
        note: '2-stage flow (Shell Forming → Coating & Final Assembly). Stage 3 skipped.',
        stages: [
          {
            stageNumber: 1,
            enabled: true,
            name: 'Enclosure Shell Forming',
            outputItemId: 'ITM-SF-304',
            defaultConsumption: [{ itemId: 'ITM-RM-101', qtyPerUnit: 1 }]
          },
          {
            stageNumber: 2,
            enabled: true,
            name: 'Powder Coating & Final Assembly',
            outputItemId: 'ITM-FG-403',
            defaultConsumption: [
              { itemId: 'ITM-RM-105', qtyPerUnit: 1 },
              { itemId: 'ITM-RM-103', qtyPerUnit: 1 }
            ]
          },
          {
            stageNumber: 3,
            enabled: false,
            name: 'Optional Stage 3 (Not Used)',
            outputItemId: 'ITM-FG-403',
            defaultConsumption: []
          }
        ]
      },
      {
        finishedItemId: 'ITM-FG-402',
        note: '1-stage flow (Direct Cutting & Kit Pack). Stages 2 and 3 skipped.',
        stages: [
          {
            stageNumber: 1,
            enabled: true,
            name: 'Cut, Drill & Bracket Kit Pack',
            outputItemId: 'ITM-FG-402',
            defaultConsumption: [
              { itemId: 'ITM-RM-102', qtyPerUnit: 1 },
              { itemId: 'ITM-RM-103', qtyPerUnit: 1 }
            ]
          },
          {
            stageNumber: 2,
            enabled: false,
            name: 'Optional Stage 2 (Not Used)',
            outputItemId: 'ITM-FG-402',
            defaultConsumption: []
          },
          {
            stageNumber: 3,
            enabled: false,
            name: 'Optional Stage 3 (Not Used)',
            outputItemId: 'ITM-FG-402',
            defaultConsumption: []
          }
        ]
      }
    ],

    /* Real on-hand inventory balances by (itemId, locationId) */
    balances: [
      // Raw Materials
      { itemId: 'ITM-RM-101', locationId: 'LOC-RM-A1-S1-B01', qty: 140 },
      { itemId: 'ITM-RM-102', locationId: 'LOC-RM-A1-S1-B02', qty: 85 },
      { itemId: 'ITM-RM-103', locationId: 'LOC-RM-A1-S2-B01', qty: 260 },
      { itemId: 'ITM-RM-104', locationId: 'LOC-RM-A1-S2-B02', qty: 55 },
      { itemId: 'ITM-RM-105', locationId: 'LOC-RM-A2-S1-B01', qty: 42 },

      // Trading Goods
      { itemId: 'ITM-TG-201', locationId: 'LOC-TG-B1-S1-B01', qty: 64 },
      { itemId: 'ITM-TG-202', locationId: 'LOC-TG-B1-S1-B02', qty: 38 },

      // Semi-Finished Goods (stored in warehouse — REAL inventory!)
      { itemId: 'ITM-SF-301', locationId: 'LOC-SF-C1-S1-B01', qty: 18 },
      { itemId: 'ITM-SF-302', locationId: 'LOC-SF-C1-S1-B02', qty: 10 },
      { itemId: 'ITM-SF-304', locationId: 'LOC-SF-C1-S2-B02', qty: 12 },

      // Finished Goods
      { itemId: 'ITM-FG-401', locationId: 'LOC-FG-D1-S1-B01', qty: 16 },
      { itemId: 'ITM-FG-402', locationId: 'LOC-FG-D1-S1-B02', qty: 32 },
      { itemId: 'ITM-FG-403', locationId: 'LOC-FG-D1-S2-B01', qty: 11 }
    ],

    /* Clearly labelled POC sample suppliers — NO invented real companies */
    suppliers: [
      {
        id: 'SUP-001',
        code: 'SUP-SAMPLE-01',
        name: '[POC Sample] Supplier A — Metals & Sheets',
        category: 'Raw Materials',
        contactName: 'Sample Contact A',
        email: 'supplier-a@poc-sample.invalid',
        phone: 'POC-000-0101',
        leadTimeDays: 5,
        status: 'ACTIVE'
      },
      {
        id: 'SUP-002',
        code: 'SUP-SAMPLE-02',
        name: '[POC Sample] Supplier B — Wiring & Fasteners',
        category: 'Raw Materials',
        contactName: 'Sample Contact B',
        email: 'supplier-b@poc-sample.invalid',
        phone: 'POC-000-0102',
        leadTimeDays: 4,
        status: 'ACTIVE'
      },
      {
        id: 'SUP-003',
        code: 'SUP-SAMPLE-03',
        name: '[POC Sample] Supplier C — Trading Goods',
        category: 'Trading Goods',
        contactName: 'Sample Contact C',
        email: 'supplier-c@poc-sample.invalid',
        phone: 'POC-000-0103',
        leadTimeDays: 7,
        status: 'ACTIVE'
      }
    ],

    /* Purchase Orders demonstrating Ordered, Received, Pending & Statuses */
    purchaseOrders: [
      {
        id: 'PO-2026-001',
        supplierId: 'SUP-001',
        status: 'PARTIALLY_RECEIVED',
        createdAt: '2026-12-18T09:15:00Z',
        expectedDate: '2026-12-26',
        notes: 'POC sample replenishment for sheet metal fabrication lines.',
        lines: [
          { lineId: 'POL-1', itemId: 'ITM-RM-101', orderedQty: 80, receivedQty: 50, unitCost: 24.00 },
          { lineId: 'POL-2', itemId: 'ITM-RM-102', orderedQty: 40, receivedQty: 0, unitCost: 18.50 }
        ]
      },
      {
        id: 'PO-2026-002',
        supplierId: 'SUP-002',
        status: 'ORDERED',
        createdAt: '2026-12-21T11:30:00Z',
        expectedDate: '2026-12-28',
        notes: 'POC sample order awaiting goods receipt.',
        lines: [
          { lineId: 'POL-3', itemId: 'ITM-RM-104', orderedQty: 35, receivedQty: 0, unitCost: 14.00 },
          { lineId: 'POL-4', itemId: 'ITM-RM-103', orderedQty: 120, receivedQty: 0, unitCost: 4.50 }
        ]
      },
      {
        id: 'PO-2026-003',
        supplierId: 'SUP-003',
        status: 'RECEIVED',
        createdAt: '2026-12-12T10:00:00Z',
        expectedDate: '2026-12-19',
        notes: 'POC sample trading goods PO fully received into SEC-TG.',
        lines: [
          { lineId: 'POL-5', itemId: 'ITM-TG-201', orderedQty: 40, receivedQty: 40, unitCost: 19.00 },
          { lineId: 'POL-6', itemId: 'ITM-TG-202', orderedQty: 25, receivedQty: 25, unitCost: 16.50 }
        ]
      }
    ],

    /* Goods Receipt Notes (GRN) */
    goodsReceipts: [
      {
        id: 'GRN-2026-001',
        poId: 'PO-2026-003',
        supplierId: 'SUP-003',
        receivedAt: '2026-12-19T14:20:00Z',
        deliveryRef: 'SAMPLE-DN-301',
        notes: 'POC sample full delivery inspected and put away.',
        lines: [
          { itemId: 'ITM-TG-201', qty: 40, locationId: 'LOC-TG-B1-S1-B01' },
          { itemId: 'ITM-TG-202', qty: 25, locationId: 'LOC-TG-B1-S1-B02' }
        ]
      },
      {
        id: 'GRN-2026-002',
        poId: 'PO-2026-001',
        supplierId: 'SUP-001',
        receivedAt: '2026-12-22T10:40:00Z',
        deliveryRef: 'SAMPLE-DN-412',
        notes: 'Partial shipment of steel sheets; remaining balance pending.',
        lines: [
          { itemId: 'ITM-RM-101', qty: 50, locationId: 'LOC-RM-A1-S1-B01' }
        ]
      }
    ],

    /* Production Orders demonstrating 3-stage, 2-stage, and 1-stage products + direct handoff vs storage */
    productionOrders: [
      {
        id: 'PROD-2026-001',
        finishedItemId: 'ITM-FG-401',
        demandType: 'CUSTOMER',
        demandRef: 'CD-SAMPLE-1042',
        plannedQty: 20,
        completedQty: 0,
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        dueDate: '2026-12-30',
        createdAt: '2026-12-22T08:00:00Z',
        notes: 'POC sample 3-stage order demonstrating both stored semi-finished output and direct stage handoff.',
        stages: [
          {
            stageNumber: 1,
            enabled: true,
            name: 'Cut, Bend & Chassis Fabrication',
            outputItemId: 'ITM-SF-301',
            consumedQtyByItem: { 'ITM-RM-101': 12 },
            producedQty: 12,
            storedQty: 6,
            directHandoffQty: 6,
            pendingHandoffQty: 6, // available directly at Stage 2 without a warehouse storage event
            scrapQty: 0,
            status: 'IN_PROGRESS',
            runs: [
              {
                runId: 'RUN-1001',
                timestamp: '2026-12-22T13:15:00Z',
                consumptions: [{ itemId: 'ITM-RM-101', sourceType: 'LOCATION', locationId: 'LOC-RM-A1-S1-B01', qty: 6 }],
                outputItemId: 'ITM-SF-301',
                outputQty: 6,
                scrapQty: 0,
                disposition: 'STORE_INVENTORY',
                destLocationId: 'LOC-SF-C1-S1-B01',
                notes: 'Stored 6 chassis in SF buffer bin for later transfer or orders.'
              },
              {
                runId: 'RUN-1002',
                timestamp: '2026-12-23T09:30:00Z',
                consumptions: [{ itemId: 'ITM-RM-101', sourceType: 'LOCATION', locationId: 'LOC-RM-A1-S1-B01', qty: 6 }],
                outputItemId: 'ITM-SF-301',
                outputQty: 6,
                scrapQty: 0,
                disposition: 'DIRECT_HANDOFF',
                nextStageNumber: 2,
                destLocationId: null,
                notes: 'Moved straight to Stage 2 line — NO storage event recorded.'
              }
            ]
          },
          {
            stageNumber: 2,
            enabled: true,
            name: 'Wiring & Sub-Assembly',
            outputItemId: 'ITM-SF-302',
            consumedQtyByItem: {},
            producedQty: 0,
            storedQty: 0,
            directHandoffQty: 0,
            pendingHandoffQty: 0,
            scrapQty: 0,
            status: 'PLANNED',
            runs: []
          },
          {
            stageNumber: 3,
            enabled: true,
            name: 'Calibration, Test & Final Pack',
            outputItemId: 'ITM-FG-401',
            consumedQtyByItem: {},
            producedQty: 0,
            storedQty: 0,
            directHandoffQty: 0,
            pendingHandoffQty: 0,
            scrapQty: 0,
            status: 'PLANNED',
            runs: []
          }
        ]
      },
      {
        id: 'PROD-2026-002',
        finishedItemId: 'ITM-FG-402',
        demandType: 'INTERNAL',
        demandRef: 'IR-SAMPLE-008',
        plannedQty: 15,
        completedQty: 0,
        status: 'PLANNED',
        priority: 'NORMAL',
        dueDate: '2027-01-03',
        createdAt: '2026-12-23T11:00:00Z',
        notes: 'Single-stage product: Stages 2 and 3 intentionally disabled to show flexible routing.',
        stages: [
          {
            stageNumber: 1,
            enabled: true,
            name: 'Cut, Drill & Bracket Kit Pack',
            outputItemId: 'ITM-FG-402',
            consumedQtyByItem: {},
            producedQty: 0,
            storedQty: 0,
            directHandoffQty: 0,
            pendingHandoffQty: 0,
            scrapQty: 0,
            status: 'PLANNED',
            runs: []
          },
          {
            stageNumber: 2,
            enabled: false,
            name: 'Stage 2 (Not Required)',
            outputItemId: 'ITM-FG-402',
            consumedQtyByItem: {},
            producedQty: 0,
            storedQty: 0,
            directHandoffQty: 0,
            pendingHandoffQty: 0,
            scrapQty: 0,
            status: 'SKIPPED',
            runs: []
          },
          {
            stageNumber: 3,
            enabled: false,
            name: 'Stage 3 (Not Required)',
            outputItemId: 'ITM-FG-402',
            consumedQtyByItem: {},
            producedQty: 0,
            storedQty: 0,
            directHandoffQty: 0,
            pendingHandoffQty: 0,
            scrapQty: 0,
            status: 'SKIPPED',
            runs: []
          }
        ]
      }
    ],

    /* Unified Immutable Movement & Stage-Handoff Ledger */
    movements: [
      {
        id: 'MOV-1001',
        type: 'GOODS_RECEIPT',
        timestamp: '2026-12-19T14:20:00Z',
        itemId: 'ITM-TG-201',
        qty: 40,
        fromLocationId: null,
        toLocationId: 'LOC-TG-B1-S1-B01',
        referenceType: 'PO / GRN',
        referenceId: 'GRN-2026-001 (PO-2026-003)',
        notes: 'Received from [POC Sample] Supplier C — Trading Goods',
        storageEvent: true
      },
      {
        id: 'MOV-1002',
        type: 'GOODS_RECEIPT',
        timestamp: '2026-12-19T14:20:00Z',
        itemId: 'ITM-TG-202',
        qty: 25,
        fromLocationId: null,
        toLocationId: 'LOC-TG-B1-S1-B02',
        referenceType: 'PO / GRN',
        referenceId: 'GRN-2026-001 (PO-2026-003)',
        notes: 'Received from [POC Sample] Supplier C — Trading Goods',
        storageEvent: true
      },
      {
        id: 'MOV-1003',
        type: 'GOODS_RECEIPT',
        timestamp: '2026-12-22T10:40:00Z',
        itemId: 'ITM-RM-101',
        qty: 50,
        fromLocationId: null,
        toLocationId: 'LOC-RM-A1-S1-B01',
        referenceType: 'PO / GRN',
        referenceId: 'GRN-2026-002 (PO-2026-001)',
        notes: 'Partial receipt from [POC Sample] Supplier A — Metals & Sheets',
        storageEvent: true
      },
      {
        id: 'MOV-1004',
        type: 'PROD_CONSUME',
        timestamp: '2026-12-22T13:15:00Z',
        itemId: 'ITM-RM-101',
        qty: 6,
        fromLocationId: 'LOC-RM-A1-S1-B01',
        toLocationId: null,
        referenceType: 'PRODUCTION',
        referenceId: 'PROD-2026-001 / Stage 1',
        notes: 'Material consumed for Run RUN-1001',
        storageEvent: true
      },
      {
        id: 'MOV-1005',
        type: 'PROD_OUTPUT_STORED',
        timestamp: '2026-12-22T13:15:00Z',
        itemId: 'ITM-SF-301',
        qty: 6,
        fromLocationId: null,
        toLocationId: 'LOC-SF-C1-S1-B01',
        referenceType: 'PRODUCTION',
        referenceId: 'PROD-2026-001 / Stage 1',
        notes: 'Semi-finished output stored as real inventory (Run RUN-1001)',
        storageEvent: true
      },
      {
        id: 'MOV-1006',
        type: 'TRANSFER',
        timestamp: '2026-12-22T16:10:00Z',
        itemId: 'ITM-SF-304',
        qty: 4,
        fromLocationId: 'LOC-SF-C1-S1-B01',
        toLocationId: 'LOC-SF-C1-S2-B02',
        referenceType: 'TRANSFER',
        referenceId: 'TRF-SAMPLE-001',
        notes: 'Re-slotting semi-finished shells to WIP staging rack',
        storageEvent: true
      },
      {
        id: 'MOV-1007',
        type: 'PROD_CONSUME',
        timestamp: '2026-12-23T09:30:00Z',
        itemId: 'ITM-RM-101',
        qty: 6,
        fromLocationId: 'LOC-RM-A1-S1-B01',
        toLocationId: null,
        referenceType: 'PRODUCTION',
        referenceId: 'PROD-2026-001 / Stage 1',
        notes: 'Material consumed for Run RUN-1002',
        storageEvent: true
      },
      {
        id: 'MOV-1008',
        type: 'STAGE_HANDOFF',
        timestamp: '2026-12-23T09:30:00Z',
        itemId: 'ITM-SF-301',
        qty: 6,
        fromLocationId: null,
        toLocationId: null,
        fromStage: 'Stage 1 (Cut, Bend & Chassis Fabrication)',
        toStage: 'Stage 2 (Wiring & Sub-Assembly)',
        referenceType: 'STAGE_HANDOFF',
        referenceId: 'PROD-2026-001 / S1→S2',
        notes: 'Direct stage-to-stage handoff — NO warehouse storage event invented.',
        storageEvent: false
      }
    ],

    counters: {
      movement: 1009,
      transfer: 2,
      po: 4,
      grn: 3,
      prod: 3,
      run: 1003,
      supplier: 4,
      item: 500,
      location: 100
    }
  };
};
