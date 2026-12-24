/**
 * StockSense ERP - Shared Application Utilities & UI Helpers
 */
(function (global) {
  'use strict';

  const SESSION_KEY = 'stocksense_current_user';

  function getCurrentUser() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function setCurrentUser(user) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  }

  function logout() {
    localStorage.removeItem(SESSION_KEY);
    const inPages = window.location.pathname.includes('/pages/');
    window.location.href = inPages ? '../login.html' : 'login.html';
  }

  function requireAuth() {
    const user = getCurrentUser();
    if (!user) {
      const inPages = window.location.pathname.includes('/pages/');
      window.location.replace(inPages ? '../login.html' : 'login.html');
      return null;
    }
    return user;
  }

  function hasModuleAccess(moduleKey, userObj) {
    const user = userObj || getCurrentUser();
    if (!user) return false;
    const roleDef = (global.StockSenseData?.ROLES || []).find((r) => r.id === user.role);
    if (!roleDef) return true;
    return roleDef.modules.includes(moduleKey);
  }

  function showToast(message, type = 'success') {
    let container = document.getElementById('ssToastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'ssToastContainer';
      container.className = 'ss-toast-container';
      document.body.appendChild(container);
    }

    const bgMap = {
      success: 'text-bg-success',
      danger: 'text-bg-danger',
      warning: 'text-bg-warning',
      info: 'text-bg-primary'
    };

    const toastEl = document.createElement('div');
    toastEl.className = `toast align-items-center ${bgMap[type] || 'text-bg-dark'} border-0 mb-2`;
    toastEl.setAttribute('role', 'alert');
    toastEl.innerHTML = `
      <div class="d-flex">
        <div class="toast-body">${escapeHtml(message)}</div>
        <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
      </div>
    `;
    container.appendChild(toastEl);
    const toast = new bootstrap.Toast(toastEl, { delay: 3200 });
    toast.show();
    toastEl.addEventListener('hidden.bs.toast', () => toastEl.remove());
  }

  function confirmAction(title, message, onConfirm, confirmLabel = 'Confirm', confirmClass = 'btn-danger') {
    let modalEl = document.getElementById('ssConfirmModal');
    if (!modalEl) {
      modalEl = document.createElement('div');
      modalEl.id = 'ssConfirmModal';
      modalEl.className = 'modal fade';
      modalEl.tabIndex = -1;
      modalEl.innerHTML = `
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content">
            <div class="modal-header">
              <h5 class="modal-title" id="ssConfirmTitle"></h5>
              <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
            </div>
            <div class="modal-body" id="ssConfirmBody"></div>
            <div class="modal-footer">
              <button type="button" class="btn btn-light border" data-bs-dismiss="modal">Cancel</button>
              <button type="button" class="btn" id="ssConfirmBtn">Confirm</button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(modalEl);
    }

    document.getElementById('ssConfirmTitle').textContent = title;
    document.getElementById('ssConfirmBody').textContent = message;
    const btn = document.getElementById('ssConfirmBtn');
    btn.className = `btn ${confirmClass}`;
    btn.textContent = confirmLabel;

    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
    const newBtn = btn.cloneNode(true);
    btn.parentNode.replaceChild(newBtn, btn);
    newBtn.addEventListener('click', () => {
      modal.hide();
      if (typeof onConfirm === 'function') onConfirm();
    });
    modal.show();
  }

  function statusBadge(status) {
    const s = String(status || '').toLowerCase();
    let cls = 'ss-badge-neutral';
    if (['active', 'completed', 'approved', 'fully received', 'verified active', 'in stock', 'ok'].some((k) => s.includes(k))) {
      cls = 'ss-badge-success';
    } else if (['pending', 'partially received', 'in progress', 'ordered', 'low stock', 'verification required', 'slow-moving'].some((k) => s.includes(k))) {
      cls = 'ss-badge-warning';
    } else if (['inactive', 'cancelled', 'rejected', 'out of stock', 'shortage', 'dead stock', 'invalid', 'duplicate'].some((k) => s.includes(k))) {
      cls = 'ss-badge-danger';
    } else if (['draft', 'planned'].some((k) => s.includes(k))) {
      cls = 'ss-badge-info';
    }
    return `<span class="ss-badge ${cls}">${escapeHtml(status)}</span>`;
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function todayISO() {
    return new Date().toISOString().slice(0, 10);
  }

  function formatNumber(n) {
    return Number(n || 0).toLocaleString();
  }

  function exportCsv(filename, headers, rows) {
    const csvLines = [
      headers.map((h) => `"${String(h).replace(/"/g, '""')}"`).join(','),
      ...rows.map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Exported ${filename}`, 'info');
  }

  function renderPagination(containerId, totalItems, currentPage, pageSize, onPageChange) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    if (totalPages <= 1) {
      el.innerHTML = `<span class="text-muted small">Showing ${totalItems} record(s)</span>`;
      return;
    }
    let html = `<div class="d-flex justify-content-between align-items-center flex-wrap gap-2">
      <span class="text-muted small">Page ${currentPage} of ${totalPages} (${totalItems} records)</span>
      <ul class="pagination pagination-sm mb-0">`;
    html += `<li class="page-item ${currentPage === 1 ? 'disabled' : ''}">
      <button class="page-link" data-page="${currentPage - 1}">Prev</button></li>`;
    for (let p = 1; p <= totalPages; p++) {
      html += `<li class="page-item ${p === currentPage ? 'active' : ''}">
        <button class="page-link" data-page="${p}">${p}</button></li>`;
    }
    html += `<li class="page-item ${currentPage === totalPages ? 'disabled' : ''}">
      <button class="page-link" data-page="${currentPage + 1}">Next</button></li>`;
    html += `</ul></div>`;
    el.innerHTML = html;

    el.querySelectorAll('button[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = Number(btn.getAttribute('data-page'));
        if (p >= 1 && p <= totalPages && p !== currentPage) {
          onPageChange(p);
        }
      });
    });
  }

  global.StockSenseApp = {
    getCurrentUser,
    setCurrentUser,
    logout,
    requireAuth,
    hasModuleAccess,
    showToast,
    confirmAction,
    statusBadge,
    escapeHtml,
    todayISO,
    formatNumber,
    exportCsv,
    renderPagination
  };
})(window);
