/* Shared StockSense API, CSRF, formatting & toast helpers */
window.StockSenseAPI = (function () {
  function getCookie(name) {
    const parts = (document.cookie || '').split(';').map(s => s.trim());
    for (const p of parts) {
      if (p.startsWith(name + '=')) return decodeURIComponent(p.slice(name.length + 1));
    }
    return '';
  }

  async function request(url, options = {}) {
    const opts = {
      headers: {
        'Accept': 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.method && options.method !== 'GET' ? { 'X-CSRFToken': getCookie('csrftoken') } : {}),
        ...(options.headers || {}),
      },
      credentials: 'same-origin',
      ...options,
    };
    const res = await fetch(url, opts);
    let data = null;
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      data = await res.json();
    } else {
      data = await res.text();
    }
    if (!res.ok) {
      const msg = (data && (data.detail || data.error)) || (typeof data === 'string' && data) || `Request failed (${res.status})`;
      throw new Error(msg);
    }
    return data;
  }

  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtNum(val) {
    const num = Number(val) || 0;
    return Number.isInteger(num)
      ? num.toLocaleString()
      : num.toLocaleString(undefined, { maximumFractionDigits: 2 });
  }

  function fmtDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function sectionBadge(section) {
    const map = {
      RAW: ['ss-badge-raw', 'Raw Materials'],
      TRADING: ['ss-badge-trading', 'Trading Goods'],
      SEMI: ['ss-badge-semi', 'Semi-Finished'],
      FINISHED: ['ss-badge-finished', 'Finished Goods'],
    };
    const [cls, label] = map[section] || ['bg-secondary text-white', section];
    return `<span class="badge ${cls}">${esc(label)}</span>`;
  }

  function movementBadge(type, storageEvent) {
    const map = {
      OPENING_STOCK: ['bg-secondary-subtle text-secondary-emphasis border', 'Opening Stock'],
      STOCK_IN: ['bg-success-subtle text-success-emphasis border', 'Stock In'],
      STOCK_OUT: ['bg-warning-subtle text-warning-emphasis border', 'Stock Out'],
      GOODS_RECEIPT: ['bg-success-subtle text-success-emphasis border border-success-subtle', 'Goods Receipt'],
      TRANSFER: ['bg-primary-subtle text-primary-emphasis border border-primary-subtle', 'Stock Transfer'],
      PROD_CONSUME: ['bg-warning-subtle text-warning-emphasis border border-warning-subtle', 'Prod. Consumption'],
      PROD_OUTPUT_STORED: ['ss-badge-semi', 'Stored Prod. Output'],
      STAGE_HANDOFF: ['ss-badge-handoff', 'Direct Stage Handoff'],
    };
    const [cls, label] = map[type] || ['bg-light text-dark border', type];
    const noStor = storageEvent === false ? ' <span class="text-muted small">(no storage)</span>' : '';
    return `<span class="badge ${cls}">${esc(label)}</span>${noStor}`;
  }

  function toast(message, variant = 'success') {
    const container = document.getElementById('ssToastContainer');
    if (!container) return;
    const bgMap = {
      success: 'text-bg-success',
      danger: 'text-bg-danger',
      warning: 'text-bg-warning',
      info: 'text-bg-primary',
    };
    const el = document.createElement('div');
    el.className = `toast align-items-center ${bgMap[variant] || 'text-bg-dark'} border-0`;
    el.setAttribute('role', 'alert');
    el.innerHTML = `
      <div class="d-flex">
        <div class="toast-body">${esc(message)}</div>
        <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
      </div>
    `;
    container.appendChild(el);
    const t = new bootstrap.Toast(el, { delay: 3800 });
    t.show();
    el.addEventListener('hidden.bs.toast', () => el.remove());
  }

  return {
    get: url => request(url, { method: 'GET' }),
    post: (url, body) => request(url, { method: 'POST', body: JSON.stringify(body || {}) }),
    esc,
    fmtNum,
    fmtDateTime,
    sectionBadge,
    movementBadge,
    toast,
  };
})();

document.addEventListener('DOMContentLoaded', () => {
  const btn = document.getElementById('ssMenuToggle');
  const sb = document.getElementById('ssSidebar');
  if (btn && sb) {
    btn.addEventListener('click', () => sb.classList.toggle('open'));
  }
});
