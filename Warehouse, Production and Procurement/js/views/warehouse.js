/* Module 1: Centralized Physical Warehouse with 4 Logical Sections, Rack/Shelf/Location Views & Item Balances */
window.StockSense = window.StockSense || {};
StockSense.Views = StockSense.Views || {};

StockSense.Views.warehouse = {
  title: 'Warehouse Management',
  subtitle: 'WH-MAIN — One centralized physical warehouse organized into 4 logical sections',
  activeTab: 'racks', // 'racks' | 'locations' | 'items'
  selectedSection: 'ALL',
  searchQuery: '',

  renderActions() {
    return `
      <button class="btn btn-sm" id="btn-wh-add-item">${StockSense.Icons.plus} Add Item</button>
      <button class="btn btn-primary btn-sm" id="btn-wh-add-loc">${StockSense.Icons.plus} Add Storage Location</button>
    `;
  },

  bindActions() {
    const addLoc = document.getElementById('btn-wh-add-loc');
    if (addLoc) addLoc.onclick = () => this.openAddLocationModal();
    const addItem = document.getElementById('btn-wh-add-item');
    if (addItem) addItem.onclick = () => this.openAddItemModal();
  },

  render(root) {
    const store = StockSense.Store;
    const state = store.getState();
    const { esc, fmtNum } = StockSense.UI;

    const sectionCardsHTML = state.sections.map(sec => {
      const sum = store.getSectionSummary(sec.id);
      const isSelected = this.selectedSection === sec.id;
      return `
        <button class="section-card ${isSelected ? 'selected' : ''}" data-section="${esc(sec.id)}" data-filter-section="${esc(sec.id)}">
          <div class="section-card-head">
            <div>
              <span class="section-code">${esc(sec.code)}</span>
              <h3 class="section-name">${esc(sec.name)}</h3>
            </div>
            <span class="text-sm fw-700">${sum.utilizationPct}%</span>
          </div>
          <p class="section-desc">${esc(sec.description)}</p>
          <div>
            <div class="progress-label">
              <span>Occupied</span>
              <span>${fmtNum(sum.totalUnits)} / ${fmtNum(sum.totalCapacity)} cap</span>
            </div>
            <div class="progress-bar"><div class="progress-fill" style="width:${sum.utilizationPct}%"></div></div>
          </div>
          <div class="section-stats">
            <div class="stat-mini"><strong>${fmtNum(sum.totalUnits)}</strong><span>Units</span></div>
            <div class="stat-mini"><strong>${sum.skuCount}</strong><span>SKUs</span></div>
            <div class="stat-mini"><strong>${sum.occupiedBins}/${sum.locationCount}</strong><span>Bins</span></div>
          </div>
        </button>
      `;
    }).join('');

    let tabContentHTML = '';
    if (this.activeTab === 'racks') tabContentHTML = this.renderRackShelfView();
    else if (this.activeTab === 'locations') tabContentHTML = this.renderLocationsTable();
    else tabContentHTML = this.renderItemsTable();

    root.innerHTML = `
      <div class="grid-4">${sectionCardsHTML}</div>

      <div class="toolbar">
        <div class="tabs" role="tablist">
          <button class="tab-btn ${this.activeTab === 'racks' ? 'active' : ''}" data-tab="racks">Rack &amp; Shelf View</button>
          <button class="tab-btn ${this.activeTab === 'locations' ? 'active' : ''}" data-tab="locations">Storage Locations (${state.locations.length})</button>
          <button class="tab-btn ${this.activeTab === 'items' ? 'active' : ''}" data-tab="items">Item Balances (${state.items.length})</button>
        </div>

        <div class="toolbar-group">
          <select class="form-control input-compact" id="wh-section-filter" aria-label="Filter by logical section">
            <option value="ALL" ${this.selectedSection === 'ALL' ? 'selected' : ''}>All 4 Logical Sections</option>
            ${state.sections.map(s => `<option value="${esc(s.id)}" ${this.selectedSection === s.id ? 'selected' : ''}>${esc(s.name)} (${esc(s.code)})</option>`).join('')}
          </select>
          <input type="search" class="form-control input-compact" id="wh-search" placeholder="Search SKU, bin, rack…" value="${esc(this.searchQuery)}" />
        </div>
      </div>

      ${tabContentHTML}
    `;

    root.querySelectorAll('[data-filter-section]').forEach(card => {
      card.addEventListener('click', () => {
        const sec = card.dataset.filterSection;
        this.selectedSection = this.selectedSection === sec ? 'ALL' : sec;
        this.render(root);
      });
    });

    root.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab;
        this.render(root);
      });
    });

    const secFilter = root.querySelector('#wh-section-filter');
    if (secFilter) {
      secFilter.addEventListener('change', e => {
        this.selectedSection = e.target.value;
        this.render(root);
      });
    }

    const searchInput = root.querySelector('#wh-search');
    if (searchInput) {
      searchInput.addEventListener('input', e => {
        this.searchQuery = e.target.value;
        const pos = e.target.selectionStart;
        this.render(root);
        const re = root.querySelector('#wh-search');
        if (re) { re.focus(); re.setSelectionRange(pos, pos); }
      });
    }

    root.querySelectorAll('[data-inspect-bin]').forEach(el => {
      el.addEventListener('click', () => this.openBinDrawer(el.dataset.inspectBin));
    });

    root.querySelectorAll('[data-transfer-from]').forEach(btn => {
      btn.addEventListener('click', () => {
        StockSense.Views.transfer.prefill({
          itemId: btn.dataset.transferItem || '',
          sourceLocationId: btn.dataset.transferFrom || ''
        });
        StockSense.App.navigate('transfer');
      });
    });
  },

  matchesQuery(text) {
    const q = (this.searchQuery || '').trim().toLowerCase();
    if (!q) return true;
    return String(text || '').toLowerCase().includes(q);
  },

  renderRackShelfView() {
    const store = StockSense.Store;
    const state = store.getState();
    const { esc, fmtNum } = StockSense.UI;

    const visibleSections = state.sections.filter(s => this.selectedSection === 'ALL' || s.id === this.selectedSection);

    const blocks = visibleSections.map(sec => {
      const locs = state.locations.filter(l => l.sectionId === sec.id);
      const racks = {};
      locs.forEach(loc => {
        const contents = store.getLocationContents(loc.id);
        const contentText = contents.map(c => `${c.item?.sku || ''} ${c.item?.name || ''}`).join(' ');
        if (!this.matchesQuery(`${loc.code} ${loc.rack} ${loc.shelf} ${loc.bin} ${loc.zoneLabel} ${contentText}`)) {
          return;
        }
        racks[loc.rack] = racks[loc.rack] || {};
        racks[loc.rack][loc.shelf] = racks[loc.rack][loc.shelf] || [];
        racks[loc.rack][loc.shelf].push({ loc, contents });
      });

      const rackNames = Object.keys(racks).sort();
      if (!rackNames.length) return '';

      const rackHTML = rackNames.map(rackName => {
        const shelfNames = Object.keys(racks[rackName]).sort();
        const shelvesHTML = shelfNames.map(shelfName => {
          const bins = racks[rackName][shelfName];
          const binTiles = bins.map(({ loc, contents }) => {
            const totalQty = contents.reduce((s, c) => s + c.qty, 0);
            const pct = loc.capacity > 0 ? Math.min(100, Math.round((totalQty / loc.capacity) * 100)) : 0;
            const statusClass = totalQty === 0 ? 'empty' : pct >= 95 ? 'full' : pct >= 75 ? 'high' : '';
            const itemsSummary = contents.length
              ? contents.slice(0, 2).map(c => `<div><strong>${esc(c.item?.sku || c.itemId)}</strong>: ${fmtNum(c.qty)}</div>`).join('') +
                (contents.length > 2 ? `<div class="text-muted">+${contents.length - 2} more</div>` : '')
              : `<div class="text-muted">Empty bin</div>`;

            return `
              <button class="bin-tile ${statusClass}" data-inspect-bin="${esc(loc.id)}" title="Click to inspect ${esc(loc.code)}">
                <div class="bin-tile-top">
                  <span class="bin-code">${esc(loc.bin)}</span>
                  <span class="bin-qty">${totalQty > 0 ? `${fmtNum(totalQty)}` : '0'}</span>
                </div>
                <div class="bin-item-list">${itemsSummary}</div>
                <div class="bin-util-bar"><div class="bin-util-fill" style="width:${pct}%"></div></div>
                <div class="flex justify-between text-xs text-muted">
                  <span>${esc(loc.code)}</span>
                  <span>${pct}%</span>
                </div>
              </button>
            `;
          }).join('');

          return `
            <div class="shelf-row">
              <div class="shelf-label">
                <span>${esc(shelfName)}</span>
                <span>${bins.length} location${bins.length === 1 ? '' : 's'}</span>
              </div>
              <div class="bin-row">${binTiles}</div>
            </div>
          `;
        }).join('');

        return `
          <div class="rack-unit">
            <div class="rack-header">
              <span>${esc(rackName)}</span>
              <span>${shelfNames.length} shelf level${shelfNames.length === 1 ? '' : 's'}</span>
            </div>
            ${shelvesHTML}
          </div>
        `;
      }).join('');

      const sum = store.getSectionSummary(sec.id);
      return `
        <div class="section-floor-block">
          <div class="section-floor-header">
            <div class="flex items-center gap-2 wrap">
              <span class="badge ${esc(sec.badgeClass)}">${esc(sec.code)}</span>
              <strong>${esc(sec.name)}</strong>
              <span class="text-sm text-muted">· ${fmtNum(sum.totalUnits)} units across ${sum.occupiedBins}/${sum.locationCount} bins</span>
            </div>
            <span class="text-xs text-muted">Click any bin to inspect or transfer</span>
          </div>
          <div class="rack-grid">${rackHTML}</div>
        </div>
      `;
    }).filter(Boolean).join('');

    return blocks ? `<div class="stack">${blocks}</div>`
      : `<div class="card"><div class="empty-state"><strong>No matching racks or storage bins</strong>Try clearing your search or section filter.</div></div>`;
  },

  renderLocationsTable() {
    const store = StockSense.Store;
    const state = store.getState();
    const { esc, fmtNum, sectionBadge } = StockSense.UI;

    const rows = state.locations
      .filter(l => this.selectedSection === 'ALL' || l.sectionId === this.selectedSection)
      .map(loc => {
        const contents = store.getLocationContents(loc.id);
        const total = contents.reduce((s, c) => s + c.qty, 0);
        const pct = loc.capacity > 0 ? Math.min(100, Math.round((total / loc.capacity) * 100)) : 0;
        const itemText = contents.map(c => `${c.item?.sku || ''} (${fmtNum(c.qty)})`).join(', ');
        return { loc, contents, total, pct, itemText };
      })
      .filter(({ loc, itemText }) => this.matchesQuery(`${loc.code} ${loc.rack} ${loc.shelf} ${loc.bin} ${loc.zoneLabel} ${itemText}`));

    if (!rows.length) {
      return `<div class="card"><div class="empty-state"><strong>No storage locations match your filter</strong></div></div>`;
    }

    const bodyHTML = rows.map(({ loc, contents, total, pct }) => `
      <tr>
        <td><button class="btn-link mono" data-inspect-bin="${esc(loc.id)}">${esc(loc.code)}</button></td>
        <td>${sectionBadge(loc.sectionId)}</td>
        <td class="mono">${esc(loc.rack)}</td>
        <td class="mono">${esc(loc.shelf)}</td>
        <td>${esc(loc.zoneLabel)}</td>
        <td>${contents.length ? contents.map(c => `<div class="text-sm"><strong class="mono">${esc(c.item?.sku)}</strong> — ${fmtNum(c.qty)} ${esc(c.item?.uom || '')}</div>`).join('') : '<span class="text-muted">Empty</span>'}</td>
        <td class="num">${fmtNum(total)} / ${fmtNum(loc.capacity)}</td>
        <td style="min-width:110px">
          <div class="progress-label"><span>${pct}%</span></div>
          <div class="progress-bar"><div class="progress-fill" style="width:${pct}%;background:${pct >= 95 ? 'var(--danger)' : pct >= 75 ? 'var(--warning)' : 'var(--primary)'}"></div></div>
        </td>
        <td>
          <button class="btn btn-sm" data-inspect-bin="${esc(loc.id)}">Inspect</button>
        </td>
      </tr>
    `).join('');

    return `
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Location Code</th>
                <th>Logical Section</th>
                <th>Rack</th>
                <th>Shelf</th>
                <th>Zone Label</th>
                <th>Stored Items</th>
                <th class="num">Qty / Cap</th>
                <th>Utilization</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>${bodyHTML}</tbody>
          </table>
        </div>
      </div>
    `;
  },

  renderItemsTable() {
    const store = StockSense.Store;
    const state = store.getState();
    const { esc, fmtNum, fmtCurrency, sectionBadge } = StockSense.UI;

    const rows = state.items
      .filter(i => this.selectedSection === 'ALL' || i.category === this.selectedSection)
      .filter(i => this.matchesQuery(`${i.sku} ${i.name} ${i.category}`));

    if (!rows.length) {
      return `<div class="card"><div class="empty-state"><strong>No items match your filter</strong></div></div>`;
    }

    const bodyHTML = rows.map(item => {
      const locs = store.getItemLocations(item.id);
      const total = locs.reduce((s, l) => s + l.qty, 0);
      const isLow = item.reorderPoint > 0 && total <= item.reorderPoint;
      const locListHTML = locs.length
        ? locs.map(l => `<span class="badge badge-neutral mono" style="margin:2px 2px 2px 0">${esc(l.location?.code)}: ${fmtNum(l.qty)}</span>`).join('')
        : '<span class="text-muted text-sm">Not stocked in any bin</span>';

      return `
        <tr>
          <td class="mono fw-700">${esc(item.sku)}</td>
          <td>
            <div class="fw-600">${esc(item.name)}</div>
            ${item.category === 'SEMI' ? '<div class="text-xs text-muted">Real inventory when stored in warehouse</div>' : ''}
          </td>
          <td>${sectionBadge(item.category)}</td>
          <td class="num fw-700">${fmtNum(total)} <span class="text-muted text-xs">${esc(item.uom)}</span></td>
          <td>${locListHTML}</td>
          <td class="num">${fmtCurrency(item.unitCost)}</td>
          <td>${isLow ? '<span class="badge badge-amber">Below Reorder</span>' : total === 0 ? '<span class="badge badge-neutral">Zero Stock</span>' : '<span class="badge badge-green">In Stock</span>'}</td>
          <td>
            ${locs.length ? `<button class="btn btn-sm" data-transfer-from="${esc(locs[0].locationId)}" data-transfer-item="${esc(item.id)}">Transfer</button>` : '—'}
          </td>
        </tr>
      `;
    }).join('');

    return `
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Item Name</th>
                <th>Section / Type</th>
                <th class="num">Total On-Hand</th>
                <th>Storage Locations</th>
                <th class="num">Unit Cost (POC)</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>${bodyHTML}</tbody>
          </table>
        </div>
      </div>
    `;
  },

  openBinDrawer(locationId) {
    const store = StockSense.Store;
    const loc = store.getLocation(locationId);
    if (!loc) return;
    const { esc, fmtNum, fmtDateTime, sectionBadge, movementBadge, openDrawer, closeDrawer } = StockSense.UI;

    const contents = store.getLocationContents(locationId);
    const total = contents.reduce((s, c) => s + c.qty, 0);
    const pct = loc.capacity > 0 ? Math.min(100, Math.round((total / loc.capacity) * 100)) : 0;

    const relatedMovs = store.getState().movements
      .filter(m => m.fromLocationId === locationId || m.toLocationId === locationId)
      .slice(0, 8);

    const stockHTML = contents.length
      ? contents.map(c => `
          <div style="border:1px solid var(--border);border-radius:9px;padding:11px;display:flex;justify-content:space-between;align-items:center;gap:10px">
            <div>
              <div class="mono fw-700">${esc(c.item?.sku)}</div>
              <div class="text-sm text-muted">${esc(c.item?.name)}</div>
            </div>
            <div style="text-align:right">
              <div class="fw-700" style="font-size:16px">${fmtNum(c.qty)} <span class="text-xs text-muted">${esc(c.item?.uom || '')}</span></div>
              <button class="btn-link text-xs" data-drawer-transfer="${esc(c.itemId)}">Transfer →</button>
            </div>
          </div>
        `).join('')
      : `<div class="empty-state"><strong>Empty Storage Location</strong>Ready to receive goods, transfers, or production output.</div>`;

    const movHTML = relatedMovs.length
      ? relatedMovs.map(m => {
          const item = store.getItem(m.itemId);
          const dir = m.toLocationId === locationId ? '+ IN' : '− OUT';
          return `
            <div style="padding:8px 0;border-bottom:1px solid var(--border)">
              <div class="flex justify-between items-center gap-2">
                <span class="fw-600 text-sm">${esc(item?.sku)} (${dir} ${fmtNum(m.qty)})</span>
                ${movementBadge(m.type, m.storageEvent)}
              </div>
              <div class="text-xs text-muted">${esc(m.referenceId)} · ${fmtDateTime(m.timestamp)}</div>
            </div>
          `;
        }).join('')
      : `<p class="text-sm text-muted">No movements recorded for this location yet.</p>`;

    openDrawer({
      title: loc.code,
      subtitle: `${loc.rack} · ${loc.shelf} · ${loc.bin} · ${loc.zoneLabel}`,
      bodyHTML: `
        <div class="flex items-center justify-between">
          ${sectionBadge(loc.sectionId)}
          <span class="text-sm fw-600">${fmtNum(total)} / ${fmtNum(loc.capacity)} capacity (${pct}%)</span>
        </div>
        <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="divider"></div>
        <div class="fw-700 text-sm">Current Stock Balances</div>
        <div class="stack" style="gap:8px">${stockHTML}</div>
        <div class="divider"></div>
        <div class="fw-700 text-sm">Recent Bin Movement History</div>
        <div>${movHTML}</div>
      `,
      footerHTML: `<button class="btn" id="drawer-done">Close</button>`,
      onMount(bodyEl, footerEl) {
        footerEl.querySelector('#drawer-done').onclick = closeDrawer;
        bodyEl.querySelectorAll('[data-drawer-transfer]').forEach(btn => {
          btn.onclick = () => {
            closeDrawer();
            StockSense.Views.transfer.prefill({
              itemId: btn.dataset.drawerTransfer,
              sourceLocationId: locationId
            });
            StockSense.App.navigate('transfer');
          };
        });
      }
    });
  },

  openAddLocationModal() {
    const state = StockSense.Store.getState();
    const { esc, openModal, closeModal, toast } = StockSense.UI;

    openModal({
      title: 'Add Storage Location',
      subtitle: 'Create a new rack / shelf / bin inside WH-MAIN',
      bodyHTML: `
        <div id="loc-form-err" class="form-error hidden"></div>
        <form id="add-loc-form" class="form-grid">
          <div class="form-field">
            <label for="loc-section">Logical Section *</label>
            <select id="loc-section" class="form-control" required>
              ${state.sections.map(s => `<option value="${esc(s.id)}">${esc(s.name)} (${esc(s.code)})</option>`).join('')}
            </select>
          </div>
          <div class="form-field">
            <label for="loc-code">Location Code *</label>
            <input id="loc-code" class="form-control mono" placeholder="e.g., RM-A2-S2-B01" required />
          </div>
          <div class="form-field">
            <label for="loc-rack">Rack *</label>
            <input id="loc-rack" class="form-control mono" value="RACK-A2" required />
          </div>
          <div class="form-field">
            <label for="loc-shelf">Shelf *</label>
            <input id="loc-shelf" class="form-control mono" value="SHELF-2" required />
          </div>
          <div class="form-field">
            <label for="loc-bin">Bin *</label>
            <input id="loc-bin" class="form-control mono" value="BIN-01" required />
          </div>
          <div class="form-field">
            <label for="loc-cap">Nominal Capacity *</label>
            <input id="loc-cap" type="number" min="1" class="form-control" value="150" required />
          </div>
          <div class="form-field span-2">
            <label for="loc-zone">Zone / Description</label>
            <input id="loc-zone" class="form-control" placeholder="e.g., Ambient Reserve Rack" />
          </div>
        </form>
      `,
      footerHTML: `
        <button class="btn" id="btn-cancel-loc">Cancel</button>
        <button class="btn btn-primary" id="btn-save-loc">Save Location</button>
      `,
      onMount(bodyEl, footerEl) {
        footerEl.querySelector('#btn-cancel-loc').onclick = closeModal;
        footerEl.querySelector('#btn-save-loc').onclick = () => {
          const errEl = bodyEl.querySelector('#loc-form-err');
          errEl.classList.add('hidden');
          try {
            const loc = StockSense.Store.addLocation({
              sectionId: bodyEl.querySelector('#loc-section').value,
              code: bodyEl.querySelector('#loc-code').value,
              rack: bodyEl.querySelector('#loc-rack').value,
              shelf: bodyEl.querySelector('#loc-shelf').value,
              bin: bodyEl.querySelector('#loc-bin').value,
              capacity: bodyEl.querySelector('#loc-cap').value,
              zoneLabel: bodyEl.querySelector('#loc-zone').value
            });
            closeModal();
            toast(`Added storage location ${loc.code}`, 'success');
          } catch (err) {
            errEl.textContent = err.message;
            errEl.classList.remove('hidden');
          }
        };
      }
    });
  },

  openAddItemModal() {
    const state = StockSense.Store.getState();
    const { esc, openModal, closeModal, toast } = StockSense.UI;

    openModal({
      title: 'Add Item Master Record',
      subtitle: 'Register a new Raw Material, Trading Good, Semi-Finished or Finished Good SKU',
      bodyHTML: `
        <div id="itm-form-err" class="form-error hidden"></div>
        <form id="add-itm-form" class="form-grid">
          <div class="form-field">
            <label for="itm-sku">SKU *</label>
            <input id="itm-sku" class="form-control mono" placeholder="e.g., RM-SEAL-06" required />
          </div>
          <div class="form-field">
            <label for="itm-cat">Logical Section / Type *</label>
            <select id="itm-cat" class="form-control" required>
              ${state.sections.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-field span-2">
            <label for="itm-name">Item Name *</label>
            <input id="itm-name" class="form-control" placeholder="e.g., Sample Silicone Gasket Strip" required />
          </div>
          <div class="form-field">
            <label for="itm-uom">Unit of Measure</label>
            <input id="itm-uom" class="form-control" value="pcs" />
          </div>
          <div class="form-field">
            <label for="itm-cost">Sample Unit Cost</label>
            <input id="itm-cost" type="number" step="0.01" min="0" class="form-control" value="10.00" />
          </div>
          <div class="form-field">
            <label for="itm-reorder">Reorder Point</label>
            <input id="itm-reorder" type="number" min="0" class="form-control" value="15" />
          </div>
        </form>
      `,
      footerHTML: `
        <button class="btn" id="btn-cancel-itm">Cancel</button>
        <button class="btn btn-primary" id="btn-save-itm">Add Item</button>
      `,
      onMount(bodyEl, footerEl) {
        footerEl.querySelector('#btn-cancel-itm').onclick = closeModal;
        footerEl.querySelector('#btn-save-itm').onclick = () => {
          const errEl = bodyEl.querySelector('#itm-form-err');
          errEl.classList.add('hidden');
          try {
            const itm = StockSense.Store.addItem({
              sku: bodyEl.querySelector('#itm-sku').value,
              category: bodyEl.querySelector('#itm-cat').value,
              name: bodyEl.querySelector('#itm-name').value,
              uom: bodyEl.querySelector('#itm-uom').value,
              unitCost: bodyEl.querySelector('#itm-cost').value,
              reorderPoint: bodyEl.querySelector('#itm-reorder').value
            });
            closeModal();
            toast(`Created item ${itm.sku}`, 'success');
          } catch (err) {
            errEl.textContent = err.message;
            errEl.classList.remove('hidden');
          }
        };
      }
    });
  }
};
