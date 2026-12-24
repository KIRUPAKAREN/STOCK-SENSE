/*
 * StockSense Single-Source-of-Truth State Store
 * Persists to localStorage and enforces inventory, transfer, stage-handoff, and GRN rules atomically.
 */
window.StockSense = window.StockSense || {};

(function () {
  const STORAGE_KEY = 'stocksense_poc_state_v1';
  let state = null;
  const listeners = new Set();

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.sections && parsed.locations && parsed.balances) {
          state = parsed;
          return;
        }
      }
    } catch (err) {
      console.warn('Could not load saved StockSense state, using seed data.', err);
    }
    state = StockSense.getInitialSeedData();
    persist();
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('Could not persist state to localStorage.', err);
    }
  }

  function emit() {
    listeners.forEach(fn => fn(state));
  }

  function nextId(counterKey, prefix, padLen) {
    const num = state.counters[counterKey] || 1;
    state.counters[counterKey] = num + 1;
    return `${prefix}${String(num).padStart(padLen || 3, '0')}`;
  }

  function adjustBalance(itemId, locationId, delta) {
    const idx = state.balances.findIndex(b => b.itemId === itemId && b.locationId === locationId);
    if (idx === -1) {
      if (delta < 0) {
        throw new Error('Insufficient stock balance at source location.');
      }
      if (delta > 0) {
        state.balances.push({ itemId, locationId, qty: delta });
      }
      return delta;
    }
    const nextQty = Number((state.balances[idx].qty + delta).toFixed(4));
    if (nextQty < 0) {
      throw new Error('Insufficient stock balance at source location.');
    }
    if (nextQty === 0) {
      state.balances.splice(idx, 1);
    } else {
      state.balances[idx].qty = nextQty;
    }
    return nextQty;
  }

  function addMovement(entry) {
    const mov = {
      id: nextId('movement', 'MOV-', 4),
      timestamp: new Date().toISOString(),
      storageEvent: entry.storageEvent !== false,
      ...entry
    };
    state.movements.unshift(mov);
    return mov;
  }

  function recalculatePOStatus(po) {
    if (po.status === 'CANCELLED') return po.status;
    if (po.status === 'DRAFT') return po.status;
    let totalOrdered = 0;
    let totalReceived = 0;
    po.lines.forEach(l => {
      totalOrdered += Number(l.orderedQty);
      totalReceived += Number(l.receivedQty);
    });
    if (totalReceived <= 0) {
      po.status = 'ORDERED';
    } else if (totalReceived < totalOrdered) {
      po.status = 'PARTIALLY_RECEIVED';
    } else {
      po.status = 'RECEIVED';
    }
    return po.status;
  }

  function getEnabledStages(po) {
    return po.stages.filter(s => s.enabled);
  }

  function recalculateProductionOrderStatus(order) {
    const enabled = getEnabledStages(order);
    if (!enabled.length) return order.status;
    const lastStage = enabled[enabled.length - 1];
    order.completedQty = lastStage.producedQty;

    if (order.status === 'CANCELLED') return order.status;

    const anyProgress = enabled.some(s => s.producedQty > 0 || (s.runs && s.runs.length > 0));
    if (lastStage.producedQty >= order.plannedQty) {
      order.status = 'COMPLETED';
    } else if (anyProgress) {
      order.status = 'IN_PROGRESS';
    } else {
      order.status = 'PLANNED';
    }

    enabled.forEach((stage, i) => {
      if (stage.producedQty >= order.plannedQty) {
        stage.status = 'COMPLETED';
      } else if (stage.producedQty > 0 || (stage.runs && stage.runs.length > 0)) {
        stage.status = 'IN_PROGRESS';
      } else if (i > 0 && enabled[i - 1].pendingHandoffQty > 0) {
        stage.status = 'READY';
      } else {
        stage.status = 'PLANNED';
      }
    });
    return order.status;
  }

  StockSense.Store = {
    init: loadState,

    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    getState() {
      return state;
    },

    reset() {
      state = StockSense.getInitialSeedData();
      persist();
      emit();
    },

    exportJSON() {
      return JSON.stringify(state, null, 2);
    },

    /* Lookups */
    getSection(id) {
      return state.sections.find(s => s.id === id) || null;
    },
    getLocation(id) {
      return state.locations.find(l => l.id === id) || null;
    },
    getItem(id) {
      return state.items.find(i => i.id === id) || null;
    },
    getSupplier(id) {
      return state.suppliers.find(s => s.id === id) || null;
    },
    getPO(id) {
      return state.purchaseOrders.find(p => p.id === id) || null;
    },
    getProductionOrder(id) {
      return state.productionOrders.find(p => p.id === id) || null;
    },
    getTemplateForItem(itemId) {
      return state.productTemplates.find(t => t.finishedItemId === itemId) || null;
    },

    getBalance(itemId, locationId) {
      const row = state.balances.find(b => b.itemId === itemId && b.locationId === locationId);
      return row ? row.qty : 0;
    },

    getItemTotalQty(itemId) {
      return state.balances
        .filter(b => b.itemId === itemId)
        .reduce((sum, b) => sum + b.qty, 0);
    },

    getItemLocations(itemId) {
      return state.balances
        .filter(b => b.itemId === itemId && b.qty > 0)
        .map(b => ({
          ...b,
          location: this.getLocation(b.locationId)
        }));
    },

    getLocationContents(locationId) {
      return state.balances
        .filter(b => b.locationId === locationId && b.qty > 0)
        .map(b => ({
          ...b,
          item: this.getItem(b.itemId)
        }));
    },

    getLocationTotalQty(locationId) {
      return state.balances
        .filter(b => b.locationId === locationId)
        .reduce((sum, b) => sum + b.qty, 0);
    },

    getSectionSummary(sectionId) {
      const locs = state.locations.filter(l => l.sectionId === sectionId);
      const locIds = new Set(locs.map(l => l.id));
      const balances = state.balances.filter(b => locIds.has(b.locationId) && b.qty > 0);
      const totalUnits = balances.reduce((s, b) => s + b.qty, 0);
      const totalCapacity = locs.reduce((s, l) => s + l.capacity, 0);
      const occupiedBins = new Set(balances.map(b => b.locationId)).size;
      const skuCount = new Set(balances.map(b => b.itemId)).size;
      return {
        locationCount: locs.length,
        occupiedBins,
        skuCount,
        totalUnits,
        totalCapacity,
        utilizationPct: totalCapacity > 0 ? Math.min(100, Math.round((totalUnits / totalCapacity) * 100)) : 0
      };
    },

    /* ---------------- Mutations ---------------- */

    addLocation({ code, sectionId, rack, shelf, bin, capacity, zoneLabel }) {
      const cleanCode = (code || '').trim().toUpperCase();
      if (!cleanCode) throw new Error('Location code is required.');
      if (state.locations.some(l => l.code.toUpperCase() === cleanCode)) {
        throw new Error(`Location code "${cleanCode}" already exists.`);
      }
      const cap = Number(capacity);
      if (!Number.isFinite(cap) || cap <= 0) throw new Error('Capacity must be a positive number.');
      const loc = {
        id: nextId('location', 'LOC-', 3),
        code: cleanCode,
        sectionId,
        rack: (rack || '').trim().toUpperCase() || 'RACK-X1',
        shelf: (shelf || '').trim().toUpperCase() || 'SHELF-1',
        bin: (bin || '').trim().toUpperCase() || 'BIN-01',
        capacity: cap,
        zoneLabel: (zoneLabel || '').trim() || 'General Storage'
      };
      state.locations.push(loc);
      persist();
      emit();
      return loc;
    },

    addItem({ sku, name, category, uom, unitCost, reorderPoint }) {
      const cleanSku = (sku || '').trim().toUpperCase();
      if (!cleanSku) throw new Error('SKU is required.');
      if (state.items.some(i => i.sku.toUpperCase() === cleanSku)) {
        throw new Error(`SKU "${cleanSku}" already exists.`);
      }
      if (!(name || '').trim()) throw new Error('Item name is required.');
      const item = {
        id: nextId('item', 'ITM-', 3),
        sku: cleanSku,
        name: name.trim(),
        category,
        uom: (uom || 'pcs').trim(),
        unitCost: Math.max(0, Number(unitCost) || 0),
        reorderPoint: Math.max(0, Number(reorderPoint) || 0)
      };
      state.items.push(item);
      persist();
      emit();
      return item;
    },

    /* Module 2: Stock Transfer */
    executeTransfer({ itemId, sourceLocationId, destLocationId, qty, notes }) {
      const amount = Number(qty);
      if (!itemId) throw new Error('Please select an item.');
      if (!sourceLocationId) throw new Error('Please select a source location.');
      if (!destLocationId) throw new Error('Please select a destination location.');
      if (sourceLocationId === destLocationId) throw new Error('Source and destination locations must be different.');
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Quantity must be greater than zero.');

      const available = this.getBalance(itemId, sourceLocationId);
      if (amount > available) {
        throw new Error(`Insufficient stock: only ${available} available at the selected source location.`);
      }

      const item = this.getItem(itemId);
      const src = this.getLocation(sourceLocationId);
      const dst = this.getLocation(destLocationId);
      if (!item || !src || !dst) throw new Error('Invalid item or location selection.');

      adjustBalance(itemId, sourceLocationId, -amount);
      adjustBalance(itemId, destLocationId, amount);

      const refId = nextId('transfer', 'TRF-', 4);
      const mov = addMovement({
        type: 'TRANSFER',
        itemId,
        qty: amount,
        fromLocationId: sourceLocationId,
        toLocationId: destLocationId,
        referenceType: 'TRANSFER',
        referenceId: refId,
        notes: (notes || '').trim() || `Transferred from ${src.code} to ${dst.code}`,
        storageEvent: true
      });

      persist();
      emit();
      return mov;
    },

    /* Module 3: Production Orders */
    createProductionOrder({ finishedItemId, demandType, demandRef, plannedQty, dueDate, priority, notes, stages }) {
      const qty = Number(plannedQty);
      if (!finishedItemId) throw new Error('Please select a finished good.');
      if (!Number.isFinite(qty) || qty <= 0) throw new Error('Planned quantity must be greater than zero.');
      if (!(demandRef || '').trim()) throw new Error('Please provide a Customer Demand or Internal Requirement reference.');

      const enabledStages = stages.filter(s => s.enabled);
      if (enabledStages.length === 0) {
        throw new Error('At least one production stage must be enabled.');
      }

      const orderId = nextId('prod', 'PROD-2026-', 3);
      const normalizedStages = stages.map((st, idx) => {
        const isLastEnabled = st.enabled && st.stageNumber === enabledStages[enabledStages.length - 1].stageNumber;
        return {
          stageNumber: st.stageNumber || idx + 1,
          enabled: !!st.enabled,
          name: (st.name || `Stage ${idx + 1}`).trim(),
          outputItemId: isLastEnabled ? finishedItemId : (st.outputItemId || finishedItemId),
          consumedQtyByItem: {},
          producedQty: 0,
          storedQty: 0,
          directHandoffQty: 0,
          pendingHandoffQty: 0,
          scrapQty: 0,
          status: st.enabled ? 'PLANNED' : 'SKIPPED',
          runs: []
        };
      });

      const order = {
        id: orderId,
        finishedItemId,
        demandType: demandType === 'INTERNAL' ? 'INTERNAL' : 'CUSTOMER',
        demandRef: demandRef.trim(),
        plannedQty: qty,
        completedQty: 0,
        status: 'PLANNED',
        priority: priority || 'NORMAL',
        dueDate: dueDate || '',
        createdAt: new Date().toISOString(),
        notes: (notes || '').trim(),
        stages: normalizedStages
      };

      state.productionOrders.unshift(order);
      persist();
      emit();
      return order;
    },

    /*
     * Record Stage Run:
     * - Deducts consumed materials (either from warehouse locations OR directly from prior stage WIP handoff pool!)
     * - Records output as EITHER:
     *    a) STORE_INVENTORY -> updates real warehouse balance + logs PROD_OUTPUT_STORED movement
     *    b) DIRECT_HANDOFF -> NO storage event, NO warehouse balance added, increments pendingHandoffQty + logs STAGE_HANDOFF
     */
    recordStageRun({ orderId, stageNumber, consumptions, outputQty, scrapQty, disposition, destLocationId, notes }) {
      const order = this.getProductionOrder(orderId);
      if (!order) throw new Error('Production order not found.');

      const enabledStages = getEnabledStages(order);
      const stageIdx = enabledStages.findIndex(s => s.stageNumber === Number(stageNumber));
      if (stageIdx === -1) throw new Error('Selected stage is not enabled for this production order.');

      const stage = enabledStages[stageIdx];
      const nextStage = stageIdx < enabledStages.length - 1 ? enabledStages[stageIdx + 1] : null;
      const prevStage = stageIdx > 0 ? enabledStages[stageIdx - 1] : null;

      const outQty = Number(outputQty);
      const badQty = Math.max(0, Number(scrapQty) || 0);
      if (!Number.isFinite(outQty) || outQty <= 0) {
        throw new Error('Good output quantity must be greater than zero.');
      }

      if (disposition === 'DIRECT_HANDOFF') {
        if (!nextStage) {
          throw new Error('Direct handoff is only allowed when a subsequent enabled stage exists. Final stage output must be stored in the warehouse.');
        }
      } else if (disposition === 'STORE_INVENTORY') {
        if (!destLocationId) throw new Error('Please choose a destination storage location.');
        if (!this.getLocation(destLocationId)) throw new Error('Invalid destination storage location.');
      } else {
        throw new Error('Please select how to handle the stage output.');
      }

      // Validate all consumptions before mutating anything!
      const validConsumptions = (consumptions || []).filter(c => Number(c.qty) > 0);
      const locationRequests = {}; // key: itemId::locationId -> qty
      let wipConsumeQty = 0;

      for (const c of validConsumptions) {
        const q = Number(c.qty);
        if (!c.itemId || !Number.isFinite(q) || q <= 0) {
          throw new Error('Each material consumption line requires a valid item and positive quantity.');
        }
        if (c.sourceType === 'WIP_HANDOFF') {
          if (!prevStage) throw new Error('No previous stage handoff exists for this stage.');
          if (c.itemId !== prevStage.outputItemId) {
            throw new Error('Direct handoff consumption must match the previous stage output item.');
          }
          wipConsumeQty += q;
        } else {
          if (!c.locationId) throw new Error('Please select a source warehouse location for each consumed material.');
          const key = `${c.itemId}::${c.locationId}`;
          locationRequests[key] = (locationRequests[key] || 0) + q;
        }
      }

      if (prevStage && wipConsumeQty > prevStage.pendingHandoffQty) {
        throw new Error(`Only ${prevStage.pendingHandoffQty} unit(s) available in direct WIP handoff from Stage ${prevStage.stageNumber}.`);
      }

      for (const [key, reqQty] of Object.entries(locationRequests)) {
        const [itmId, locId] = key.split('::');
        const avail = this.getBalance(itmId, locId);
        if (reqQty > avail) {
          const itm = this.getItem(itmId);
          const loc = this.getLocation(locId);
          throw new Error(`Insufficient stock for ${itm ? itm.sku : itmId} at ${loc ? loc.code : locId} (available: ${avail}, requested: ${reqQty}).`);
        }
      }

      // Apply deductions
      const runId = nextId('run', 'RUN-', 4);
      const runNote = (notes || '').trim();

      validConsumptions.forEach(c => {
        const q = Number(c.qty);
        stage.consumedQtyByItem[c.itemId] = (stage.consumedQtyByItem[c.itemId] || 0) + q;

        if (c.sourceType === 'WIP_HANDOFF') {
          prevStage.pendingHandoffQty = Math.max(0, Number((prevStage.pendingHandoffQty - q).toFixed(4)));
          // No storage event: already recorded when handed off directly!
        } else {
          adjustBalance(c.itemId, c.locationId, -q);
          addMovement({
            type: 'PROD_CONSUME',
            itemId: c.itemId,
            qty: q,
            fromLocationId: c.locationId,
            toLocationId: null,
            referenceType: 'PRODUCTION',
            referenceId: `${order.id} / Stage ${stage.stageNumber}`,
            notes: runNote || `Material consumed for ${runId}`,
            storageEvent: true
          });
        }
      });

      // Apply output disposition
      stage.producedQty = Number((stage.producedQty + outQty).toFixed(4));
      stage.scrapQty = Number((stage.scrapQty + badQty).toFixed(4));

      const runRecord = {
        runId,
        timestamp: new Date().toISOString(),
        consumptions: validConsumptions.map(c => ({
          itemId: c.itemId,
          sourceType: c.sourceType || 'LOCATION',
          locationId: c.sourceType === 'WIP_HANDOFF' ? null : c.locationId,
          qty: Number(c.qty)
        })),
        outputItemId: stage.outputItemId,
        outputQty: outQty,
        scrapQty: badQty,
        disposition,
        destLocationId: disposition === 'STORE_INVENTORY' ? destLocationId : null,
        nextStageNumber: disposition === 'DIRECT_HANDOFF' ? nextStage.stageNumber : null,
        notes: runNote
      };
      stage.runs.unshift(runRecord);

      if (disposition === 'STORE_INVENTORY') {
        stage.storedQty = Number((stage.storedQty + outQty).toFixed(4));
        adjustBalance(stage.outputItemId, destLocationId, outQty);
        const outItem = this.getItem(stage.outputItemId);
        addMovement({
          type: 'PROD_OUTPUT_STORED',
          itemId: stage.outputItemId,
          qty: outQty,
          fromLocationId: null,
          toLocationId: destLocationId,
          referenceType: 'PRODUCTION',
          referenceId: `${order.id} / Stage ${stage.stageNumber}`,
          notes: runNote || `${outItem && outItem.category === 'SEMI' ? 'Semi-finished' : 'Finished'} output stored as real inventory (${runId})`,
          storageEvent: true
        });
      } else {
        // DIRECT_HANDOFF: Record stage movement WITHOUT inventing a storage event!
        stage.directHandoffQty = Number((stage.directHandoffQty + outQty).toFixed(4));
        stage.pendingHandoffQty = Number((stage.pendingHandoffQty + outQty).toFixed(4));
        addMovement({
          type: 'STAGE_HANDOFF',
          itemId: stage.outputItemId,
          qty: outQty,
          fromLocationId: null,
          toLocationId: null,
          fromStage: `Stage ${stage.stageNumber} (${stage.name})`,
          toStage: `Stage ${nextStage.stageNumber} (${nextStage.name})`,
          referenceType: 'STAGE_HANDOFF',
          referenceId: `${order.id} / S${stage.stageNumber}→S${nextStage.stageNumber}`,
          notes: runNote || `Direct stage-to-stage handoff (${runId}) — NO warehouse storage event.`,
          storageEvent: false
        });
      }

      recalculateProductionOrderStatus(order);
      persist();
      emit();
      return runRecord;
    },

    cancelProductionOrder(orderId) {
      const order = this.getProductionOrder(orderId);
      if (!order) throw new Error('Production order not found.');
      if (order.status === 'COMPLETED') throw new Error('Completed production orders cannot be cancelled.');
      order.status = 'CANCELLED';
      persist();
      emit();
    },

    /* Module 4: Procurement */
    addSupplier({ name, category, contactName, email, phone, leadTimeDays }) {
      if (!(name || '').trim()) throw new Error('Supplier name is required.');
      const id = nextId('supplier', 'SUP-', 3);
      const code = `SUP-${id.replace('SUP-', '')}`;
      const supplier = {
        id,
        code,
        name: name.trim(),
        category: (category || 'Raw Materials').trim(),
        contactName: (contactName || 'N/A').trim(),
        email: (email || '').trim(),
        phone: (phone || '').trim(),
        leadTimeDays: Math.max(0, Number(leadTimeDays) || 0),
        status: 'ACTIVE'
      };
      state.suppliers.unshift(supplier);
      persist();
      emit();
      return supplier;
    },

    createPurchaseOrder({ supplierId, expectedDate, notes, lines, initialStatus }) {
      if (!supplierId) throw new Error('Please select a supplier.');
      if (!lines || !lines.length) throw new Error('Add at least one line item.');
      const cleanLines = lines.map((l, idx) => {
        const orderedQty = Number(l.orderedQty);
        if (!l.itemId) throw new Error(`Line ${idx + 1}: select an item.`);
        if (!Number.isFinite(orderedQty) || orderedQty <= 0) {
          throw new Error(`Line ${idx + 1}: ordered quantity must be greater than zero.`);
        }
        return {
          lineId: `POL-${Date.now()}-${idx}`,
          itemId: l.itemId,
          orderedQty,
          receivedQty: 0,
          unitCost: Math.max(0, Number(l.unitCost) || 0)
        };
      });

      const po = {
        id: nextId('po', 'PO-2026-', 3),
        supplierId,
        status: initialStatus === 'DRAFT' ? 'DRAFT' : 'ORDERED',
        createdAt: new Date().toISOString(),
        expectedDate: expectedDate || '',
        notes: (notes || '').trim(),
        lines: cleanLines
      };
      state.purchaseOrders.unshift(po);
      persist();
      emit();
      return po;
    },

    issuePurchaseOrder(poId) {
      const po = this.getPO(poId);
      if (!po) throw new Error('Purchase order not found.');
      if (po.status !== 'DRAFT') throw new Error('Only Draft POs can be issued.');
      po.status = 'ORDERED';
      recalculatePOStatus(po);
      persist();
      emit();
    },

    cancelPurchaseOrder(poId) {
      const po = this.getPO(poId);
      if (!po) throw new Error('Purchase order not found.');
      if (po.status === 'RECEIVED') throw new Error('Fully received POs cannot be cancelled.');
      po.status = 'CANCELLED';
      persist();
      emit();
    },

    /* Module 4 + 5: Goods Receipt connects directly to Warehouse Inventory Balances */
    receiveGoods({ poId, deliveryRef, notes, receipts }) {
      const po = this.getPO(poId);
      if (!po) throw new Error('Purchase order not found.');
      if (po.status === 'CANCELLED' || po.status === 'RECEIVED' || po.status === 'DRAFT') {
        throw new Error(`Cannot receive goods against a PO with status ${po.status}.`);
      }

      const activeReceipts = (receipts || []).filter(r => Number(r.qty) > 0);
      if (!activeReceipts.length) {
        throw new Error('Enter a receiving quantity greater than 0 for at least one line.');
      }

      // Validate all lines first
      for (const r of activeReceipts) {
        const line = po.lines.find(l => l.lineId === r.lineId);
        if (!line) throw new Error('PO line not found.');
        const pending = Number((line.orderedQty - line.receivedQty).toFixed(4));
        const recQty = Number(r.qty);
        if (!Number.isFinite(recQty) || recQty <= 0) throw new Error('Received quantity must be positive.');
        if (recQty > pending) {
          const itm = this.getItem(line.itemId);
          throw new Error(`Cannot receive ${recQty} for ${itm ? itm.sku : line.itemId}; only ${pending} pending.`);
        }
        if (!r.locationId || !this.getLocation(r.locationId)) {
          throw new Error('Please choose a destination warehouse location for every received line.');
        }
      }

      const grnId = nextId('grn', 'GRN-2026-', 3);
      const supplier = this.getSupplier(po.supplierId);
      const grnLines = [];

      activeReceipts.forEach(r => {
        const line = po.lines.find(l => l.lineId === r.lineId);
        const recQty = Number(r.qty);
        line.receivedQty = Number((line.receivedQty + recQty).toFixed(4));
        adjustBalance(line.itemId, r.locationId, recQty);
        grnLines.push({ itemId: line.itemId, qty: recQty, locationId: r.locationId });

        addMovement({
          type: 'GOODS_RECEIPT',
          itemId: line.itemId,
          qty: recQty,
          fromLocationId: null,
          toLocationId: r.locationId,
          referenceType: 'PO / GRN',
          referenceId: `${grnId} (${po.id})`,
          notes: (notes || '').trim() || `Received from ${supplier ? supplier.name : 'Supplier'}`,
          storageEvent: true
        });
      });

      const grn = {
        id: grnId,
        poId: po.id,
        supplierId: po.supplierId,
        receivedAt: new Date().toISOString(),
        deliveryRef: (deliveryRef || '').trim() || 'N/A',
        notes: (notes || '').trim(),
        lines: grnLines
      };
      state.goodsReceipts.unshift(grn);
      recalculatePOStatus(po);

      persist();
      emit();
      return grn;
    }
  };
})();
