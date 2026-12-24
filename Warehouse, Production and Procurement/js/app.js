/* StockSense Application Bootstrap & Router */
window.StockSense = window.StockSense || {};

StockSense.App = (function () {
  let currentRoute = 'dashboard';

  function injectStaticIcons() {
    const logo = document.getElementById('brand-logo');
    if (logo) logo.innerHTML = StockSense.Icons.logo;

    const menuBtn = document.getElementById('btn-mobile-menu');
    if (menuBtn) menuBtn.innerHTML = StockSense.Icons.menu;

    document.querySelectorAll('[data-icon]').forEach(el => {
      const name = el.dataset.icon;
      if (StockSense.Icons[name]) el.innerHTML = StockSense.Icons[name];
    });
  }

  function updateSidebarBadges() {
    const state = StockSense.Store.getState();
    const prodBadge = document.getElementById('nav-badge-prod');
    const poBadge = document.getElementById('nav-badge-po');
    if (prodBadge) {
      prodBadge.textContent = state.productionOrders.filter(o => o.status === 'IN_PROGRESS' || o.status === 'PLANNED').length;
    }
    if (poBadge) {
      poBadge.textContent = state.purchaseOrders.filter(p => p.status === 'ORDERED' || p.status === 'PARTIALLY_RECEIVED').length;
    }
  }

  function renderCurrentView() {
    const view = StockSense.Views[currentRoute] || StockSense.Views.dashboard;
    const root = document.getElementById('view-root');
    const titleEl = document.getElementById('page-title');
    const subEl = document.getElementById('page-subtitle');
    const actionsEl = document.getElementById('topbar-actions');

    titleEl.textContent = view.title || 'StockSense';
    subEl.textContent = view.subtitle || '';
    actionsEl.innerHTML = typeof view.renderActions === 'function' ? view.renderActions() : '';
    if (typeof view.bindActions === 'function') view.bindActions();

    view.render(root);
    updateSidebarBadges();

    // Bind quick navigation buttons inside rendered views or topbar
    document.querySelectorAll('#view-root [data-nav], #topbar-actions [data-nav]').forEach(el => {
      el.addEventListener('click', () => navigate(el.dataset.nav));
    });
  }

  function navigate(route) {
    if (!StockSense.Views[route]) return;
    currentRoute = route;
    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.route === route);
    });
    document.getElementById('sidebar')?.classList.remove('open');
    window.location.hash = route;
    renderCurrentView();
    document.getElementById('view-root')?.scrollTo?.(0, 0);
    window.scrollTo(0, 0);
  }

  function bindShellEvents() {
    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.addEventListener('click', () => navigate(btn.dataset.route));
    });

    document.getElementById('btn-mobile-menu')?.addEventListener('click', () => {
      document.getElementById('sidebar')?.classList.toggle('open');
    });

    // Modal & Drawer close controls
    document.getElementById('modal-close')?.addEventListener('click', StockSense.UI.closeModal);
    document.getElementById('modal-backdrop')?.addEventListener('click', e => {
      if (e.target.id === 'modal-backdrop') StockSense.UI.closeModal();
    });
    document.getElementById('drawer-close')?.addEventListener('click', StockSense.UI.closeDrawer);
    document.getElementById('drawer-backdrop')?.addEventListener('click', e => {
      if (e.target.id === 'drawer-backdrop') StockSense.UI.closeDrawer();
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        StockSense.UI.closeModal();
        StockSense.UI.closeDrawer();
      }
    });

    // Reset & Export controls
    document.getElementById('btn-reset-data')?.addEventListener('click', () => {
      if (!confirm('Reset all StockSense data back to the initial POC sample dataset?')) return;
      StockSense.Store.reset();
      StockSense.Views.production.selectedOrderId = null;
      StockSense.Views.warehouse.selectedSection = 'ALL';
      StockSense.UI.toast('POC sample data restored.', 'info');
    });

    document.getElementById('btn-export-data')?.addEventListener('click', () => {
      const json = StockSense.Store.exportJSON();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'stocksense-poc-state.json';
      a.click();
      URL.revokeObjectURL(url);
      StockSense.UI.toast('Exported StockSense state JSON.', 'success');
    });
  }

  function init() {
    StockSense.Store.init();
    injectStaticIcons();
    bindShellEvents();

    StockSense.Store.subscribe(() => {
      renderCurrentView();
    });

    const hashRoute = window.location.hash.replace('#', '').trim();
    if (hashRoute && StockSense.Views[hashRoute]) {
      currentRoute = hashRoute;
      document.querySelectorAll('.nav-item').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.route === currentRoute);
      });
    }
    renderCurrentView();
  }

  return { init, navigate };
})();

document.addEventListener('DOMContentLoaded', () => {
  StockSense.App.init();
});
