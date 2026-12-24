/**
 * StockSense ERP - Shared Sidebar, Topbar & Role-Based Navigation
 */
(function (global) {
  'use strict';

  const NAV_ITEMS = [
    { section: 'Overview' },
    { key: 'dashboard', label: 'Dashboard', href: 'dashboard.html', icon: 'bi-speedometer2' },
    { key: 'users', label: 'User Access', href: 'users.html', icon: 'bi-people' },

    { section: 'Inventory & Warehouse' },
    { key: 'items', label: 'Item Management', href: 'items.html', icon: 'bi-box-seam' },
    { key: 'inventory', label: 'Inventory', href: 'inventory.html', icon: 'bi-layers' },
    { key: 'opening-stock', label: 'Opening Stock', href: 'opening-stock.html', icon: 'bi-file-earmark-spreadsheet' },
    { key: 'warehouse', label: 'Warehouse', href: 'warehouse.html', icon: 'bi-building' },
    { key: 'batch-fifo', label: 'Batch & FIFO', href: 'batch-fifo.html', icon: 'bi-clock-history' },

    { section: 'Procurement & Production' },
    { key: 'procurement', label: 'Procurement', href: 'procurement.html', icon: 'bi-cart-check' },
    { key: 'goods-receipt', label: 'Goods Receipt', href: 'goods-receipt.html', icon: 'bi-truck' },
    { key: 'production', label: 'Production', href: 'production.html', icon: 'bi-gear-wide-connected' },

    { section: 'Tools & Analytics' },
    { key: 'qr-barcode', label: 'QR & Barcode', href: 'qr-barcode.html', icon: 'bi-qr-code-scan' },
    { key: 'stock-intelligence', label: 'Stock Intelligence', href: 'stock-intelligence.html', icon: 'bi-graph-up-arrow' },
    { key: 'reports', label: 'Reports & Analytics', href: 'reports.html', icon: 'bi-bar-chart-line' }
  ];

  function initLayout(activeKey) {
    const user = global.StockSenseApp.requireAuth();
    if (!user) return null;

    const wrapper = document.getElementById('appWrapper');
    if (!wrapper) return user;

    const existingMain = document.getElementById('mainContentArea');
    const pageHtml = existingMain ? existingMain.innerHTML : '';

    // Build Sidebar HTML
    const navLinksHtml = NAV_ITEMS.map((item) => {
      if (item.section) {
        return `<div class="ss-nav-section-title">${item.section}</div>`;
      }
      const allowed = global.StockSenseApp.hasModuleAccess(item.key, user);
      if (!allowed) return '';
      const activeCls = item.key === activeKey ? 'active' : '';
      return `
        <a href="${item.href}" class="ss-nav-link ${activeCls}" title="${item.label}">
          <i class="bi ${item.icon}"></i>
          <span class="ss-nav-label">${item.label}</span>
        </a>
      `;
    }).join('');

    const sidebarHtml = `
      <aside class="ss-sidebar" id="ssSidebar">
        <a href="dashboard.html" class="ss-sidebar-brand">
          <img src="../assets/images/logo.svg" alt="StockSense Logo">
          <div class="ss-brand-text">
            <span class="ss-brand-title">StockSense</span>
            <span class="ss-brand-sub">Manufacturing ERP</span>
          </div>
        </a>
        <nav class="ss-sidebar-nav">
          ${navLinksHtml}
        </nav>
        <div class="ss-sidebar-footer">
          <i class="bi bi-shield-check text-info"></i>
          <span class="ss-sidebar-footer-text">Frontend POC • Demo Data</span>
        </div>
      </aside>
      <div class="ss-sidebar-backdrop" id="ssSidebarBackdrop"></div>
    `;

    // Alerts for Notification Bell
    const state = global.StockSenseData.loadState();
    const lowStockItems = state.items.filter((it) => {
      const bal = global.StockSenseData.getItemStock(it.code, state).current;
      return bal <= it.minStock;
    });
    const pendingPOs = state.purchaseOrders.filter((po) => ['Pending Approval', 'Ordered', 'Partially Received'].includes(po.status));
    const totalAlerts = lowStockItems.length + pendingPOs.length;

    const notifItemsHtml = [
      ...lowStockItems.map((it) => {
        const bal = global.StockSenseData.getItemStock(it.code, state).current;
        return `<a class="dropdown-item py-2 border-bottom small" href="inventory.html">
          <strong class="text-danger"><i class="bi bi-exclamation-triangle me-1"></i>Low Stock:</strong> ${it.code} (${bal} ${it.uom} / Min ${it.minStock})
        </a>`;
      }),
      ...pendingPOs.map((po) => `
        <a class="dropdown-item py-2 border-bottom small" href="goods-receipt.html">
          <strong class="text-primary"><i class="bi bi-truck me-1"></i>Pending PO:</strong> ${po.id} (${po.status})
        </a>
      `)
    ].join('') || '<div class="p-3 text-muted small text-center">No active alerts</div>';

    const initials = user.fullName.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();

    const topbarHtml = `
      <header class="ss-topbar">
        <div class="ss-topbar-left">
          <button type="button" class="ss-sidebar-toggle" id="ssSidebarToggle" title="Toggle Navigation">
            <i class="bi bi-list fs-5"></i>
          </button>
          <div class="d-none d-md-flex align-items-center gap-2">
            <span class="fw-bold text-dark">StockSense</span>
            <span class="text-muted small">| ${state.meta.companyName}</span>
          </div>
          <div class="ss-global-search ms-auto ms-md-3">
            <i class="bi bi-search"></i>
            <input type="text" class="form-control form-control-sm" id="ssGlobalSearchInput" placeholder="Search items, POs, batches, orders...">
            <div class="ss-search-results" id="ssGlobalSearchResults"></div>
          </div>
        </div>
        <div class="ss-topbar-right">
          <span class="ss-demo-pill d-none d-lg-inline-flex align-items-center gap-1">
            <i class="bi bi-info-circle"></i> Demo Mode
          </span>

          <div class="dropdown">
            <button class="ss-icon-btn" type="button" data-bs-toggle="dropdown" aria-expanded="false" title="Notifications">
              <i class="bi bi-bell"></i>
              ${totalAlerts > 0 ? `<span class="ss-notif-badge">${totalAlerts}</span>` : ''}
            </button>
            <div class="dropdown-menu dropdown-menu-end p-0 shadow" style="width: 310px; max-height: 360px; overflow-y: auto;">
              <div class="px-3 py-2 bg-light border-bottom fw-semibold small d-flex justify-content-between">
                <span>System Alerts</span>
                <span class="badge bg-secondary">${totalAlerts}</span>
              </div>
              ${notifItemsHtml}
            </div>
          </div>

          <div class="dropdown">
            <button class="ss-user-btn" type="button" data-bs-toggle="dropdown" aria-expanded="false">
              <span class="ss-user-avatar">${initials}</span>
              <div class="ss-user-meta">
                <div class="ss-user-name">${global.StockSenseApp.escapeHtml(user.fullName)}</div>
                <div class="ss-user-role">${global.StockSenseApp.escapeHtml(user.role)}</div>
              </div>
              <i class="bi bi-chevron-down small text-muted ms-1"></i>
            </button>
            <ul class="dropdown-menu dropdown-menu-end shadow">
              <li class="px-3 py-2 border-bottom">
                <div class="fw-semibold small">${global.StockSenseApp.escapeHtml(user.fullName)}</div>
                <div class="text-muted" style="font-size: 11px;">${global.StockSenseApp.escapeHtml(user.email)}</div>
              </li>
              <li><a class="dropdown-item small" href="users.html"><i class="bi bi-person-badge me-2"></i>Profile &amp; Access</a></li>
              <li><button class="dropdown-item small" id="ssResetDemoBtn"><i class="bi bi-arrow-counterclockwise me-2"></i>Reset Demo Data</button></li>
              <li><hr class="dropdown-divider"></li>
              <li><button class="dropdown-item small text-danger" id="ssLogoutBtn"><i class="bi bi-box-arrow-right me-2"></i>Logout</button></li>
            </ul>
          </div>
        </div>
      </header>
    `;

    const footerHtml = `
      <footer class="ss-footer">
        <span><strong>StockSense ERP</strong> &mdash; Integrated Manufacturing Inventory, Procurement &amp; Warehouse System</span>
        <span>Frontend POC (HTML5 / Bootstrap 5 / JS) &bull; Future Backend: Django + PostgreSQL</span>
      </footer>
    `;

    wrapper.className = 'ss-wrapper';
    wrapper.innerHTML = `
      ${sidebarHtml}
      <div class="ss-main" id="ssMain">
        ${topbarHtml}
        <main class="ss-content" id="mainContentArea">${pageHtml}</main>
        ${footerHtml}
      </div>
    `;

    // Wire Sidebar Toggle
    const sidebar = document.getElementById('ssSidebar');
    const main = document.getElementById('ssMain');
    const backdrop = document.getElementById('ssSidebarBackdrop');
    const toggleBtn = document.getElementById('ssSidebarToggle');

    if (localStorage.getItem('stocksense_sidebar_collapsed') === '1' && window.innerWidth >= 992) {
      sidebar.classList.add('collapsed');
      main.classList.add('sidebar-collapsed');
    }

    toggleBtn.addEventListener('click', () => {
      if (window.innerWidth < 992) {
        sidebar.classList.toggle('mobile-open');
        backdrop.classList.toggle('show');
      } else {
        sidebar.classList.toggle('collapsed');
        main.classList.toggle('sidebar-collapsed');
        localStorage.setItem('stocksense_sidebar_collapsed', sidebar.classList.contains('collapsed') ? '1' : '0');
      }
    });

    backdrop.addEventListener('click', () => {
      sidebar.classList.remove('mobile-open');
      backdrop.classList.remove('show');
    });

    // Wire Logout & Reset Demo
    document.getElementById('ssLogoutBtn').addEventListener('click', () => global.StockSenseApp.logout());
    document.getElementById('ssResetDemoBtn').addEventListener('click', () => {
      global.StockSenseApp.confirmAction(
        'Reset Demonstration Data',
        'This will restore all StockSense inventory, orders, batches, and transactions back to the initial demonstration state.',
        () => {
          global.StockSenseData.resetState();
          global.StockSenseApp.showToast('Demo data restored.', 'info');
          setTimeout(() => window.location.reload(), 400);
        },
        'Reset Data',
        'btn-warning'
      );
    });

    // Wire Global Search
    const searchInput = document.getElementById('ssGlobalSearchInput');
    const searchResults = document.getElementById('ssGlobalSearchResults');

    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim().toLowerCase();
      if (q.length < 2) {
        searchResults.classList.remove('show');
        return;
      }
      const st = global.StockSenseData.loadState();
      const hits = [];
      st.items.forEach((it) => {
        if (it.code.toLowerCase().includes(q) || it.name.toLowerCase().includes(q)) {
          hits.push({ label: `${it.code} – ${it.name}`, tag: 'Item', href: 'items.html' });
        }
      });
      st.purchaseOrders.forEach((po) => {
        if (po.id.toLowerCase().includes(q) || po.itemCode.toLowerCase().includes(q)) {
          hits.push({ label: `${po.id} (${po.status})`, tag: 'PO', href: 'procurement.html' });
        }
      });
      st.batches.forEach((b) => {
        if (b.batchNumber.toLowerCase().includes(q) || b.itemCode.toLowerCase().includes(q)) {
          hits.push({ label: `${b.batchNumber} (${b.itemCode})`, tag: 'Batch', href: 'batch-fifo.html' });
        }
      });
      st.productionOrders.forEach((p) => {
        if (p.id.toLowerCase().includes(q) || p.productCode.toLowerCase().includes(q)) {
          hits.push({ label: `${p.id} – ${p.productCode}`, tag: 'Production', href: 'production.html' });
        }
      });

      if (hits.length === 0) {
        searchResults.innerHTML = '<div class="p-3 text-muted small text-center">No matching records found</div>';
      } else {
        searchResults.innerHTML = hits.slice(0, 8).map((h) => `
          <a href="${h.href}" class="ss-search-item">
            <span>${global.StockSenseApp.escapeHtml(h.label)}</span>
            <span class="badge bg-light text-dark border">${h.tag}</span>
          </a>
        `).join('');
      }
      searchResults.classList.add('show');
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.ss-global-search')) {
        searchResults.classList.remove('show');
      }
    });

    // Enforce role access notice if user navigated directly via URL
    if (!global.StockSenseApp.hasModuleAccess(activeKey, user)) {
      const content = document.getElementById('mainContentArea');
      content.innerHTML = `
        <div class="ss-card">
          <div class="ss-card-body text-center py-5">
            <i class="bi bi-shield-lock text-danger fs-1 mb-2 d-block"></i>
            <h4>Access Restricted</h4>
            <p class="text-muted">Your current role (<strong>${global.StockSenseApp.escapeHtml(user.role)}</strong>) does not have permission to view this module.</p>
            <a href="dashboard.html" class="btn btn-ss-primary btn-sm">Return to Dashboard</a>
          </div>
        </div>
      `;
      return null;
    }

    return user;
  }

  global.StockSenseNav = { initLayout };
})(window);
