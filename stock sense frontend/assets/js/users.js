/**
 * StockSense ERP - User Access & Role Management Module
 */
(function () {
  'use strict';

  const currentUser = StockSenseNav.initLayout('users');
  if (!currentUser) return;

  const userModal = new bootstrap.Modal(document.getElementById('userModal'));
  const roleSelect = document.getElementById('uRole');
  roleSelect.innerHTML = StockSenseData.ROLES.map((r) => `<option value="${r.id}">${r.label}</option>`).join('');

  function renderProfile() {
    const u = StockSenseApp.getCurrentUser();
    const roleDef = StockSenseData.ROLES.find((r) => r.id === u.role);
    document.getElementById('currentProfileCard').innerHTML = `
      <div class="d-flex align-items-center gap-3 mb-3">
        <div class="ss-user-avatar" style="width: 48px; height: 48px; font-size: 16px;">
          ${u.fullName.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()}
        </div>
        <div>
          <h6 class="mb-0 fw-bold">${StockSenseApp.escapeHtml(u.fullName)}</h6>
          <div class="text-muted small">@${StockSenseApp.escapeHtml(u.username)} &bull; ${StockSenseApp.escapeHtml(u.department)}</div>
        </div>
      </div>
      <div class="mb-2"><span class="text-muted small">Role:</span> ${StockSenseApp.statusBadge(u.role)}</div>
      <div class="mb-3 small text-muted">${roleDef ? roleDef.description : ''}</div>
      <div class="small fw-semibold mb-1">Permitted Modules (${roleDef ? roleDef.modules.length : 0}/13):</div>
      <div class="d-flex flex-wrap gap-1">
        ${(roleDef ? roleDef.modules : []).map((m) => `<span class="badge bg-light text-dark border">${m}</span>`).join('')}
      </div>
    `;
  }

  function renderUsersTable() {
    const state = StockSenseData.loadState();
    const tbody = document.getElementById('usersTableBody');
    tbody.innerHTML = state.users.map((u) => `
      <tr>
        <td class="fw-semibold">${StockSenseApp.escapeHtml(u.id)}</td>
        <td>${StockSenseApp.escapeHtml(u.fullName)}</td>
        <td><code>${StockSenseApp.escapeHtml(u.username)}</code></td>
        <td>${StockSenseApp.escapeHtml(u.role)}</td>
        <td>${StockSenseApp.escapeHtml(u.department)}</td>
        <td>${StockSenseApp.statusBadge(u.status)}</td>
        <td>
          <div class="btn-group btn-group-sm">
            <button class="btn btn-outline-primary btn-edit-user" data-id="${u.id}" title="Edit"><i class="bi bi-pencil"></i></button>
            <button class="btn btn-outline-secondary btn-switch-user" data-id="${u.id}" title="Simulate Login As User"><i class="bi bi-person-check"></i></button>
          </div>
        </td>
      </tr>
    `).join('');
  }

  function renderPermissionMatrix() {
    const allModules = [
      'dashboard', 'users', 'items', 'inventory', 'opening-stock',
      'procurement', 'goods-receipt', 'warehouse', 'batch-fifo',
      'production', 'qr-barcode', 'stock-intelligence', 'reports'
    ];
    const table = document.getElementById('permissionMatrixTable');
    table.innerHTML = `
      <thead>
        <tr>
          <th>Module</th>
          ${StockSenseData.ROLES.map((r) => `<th class="text-center">${r.label}</th>`).join('')}
        </tr>
      </thead>
      <tbody>
        ${allModules.map((mod) => `
          <tr>
            <td class="fw-semibold text-capitalize">${mod.replace('-', ' ')}</td>
            ${StockSenseData.ROLES.map((r) => {
              const allowed = r.modules.includes(mod);
              return `<td class="text-center">${allowed ? '<i class="bi bi-check-circle-fill text-success"></i>' : '<i class="bi bi-dash-circle text-muted opacity-50"></i>'}</td>`;
            }).join('')}
          </tr>
        `).join('')}
      </tbody>
    `;
  }

  document.getElementById('addUserBtn').addEventListener('click', () => {
    document.getElementById('userForm').reset();
    document.getElementById('editUserId').value = '';
    document.getElementById('userModalTitle').textContent = 'Add New User';
    userModal.show();
  });

  document.getElementById('usersTableBody').addEventListener('click', (e) => {
    const editBtn = e.target.closest('.btn-edit-user');
    const switchBtn = e.target.closest('.btn-switch-user');
    const state = StockSenseData.loadState();

    if (editBtn) {
      const u = state.users.find((x) => x.id === editBtn.dataset.id);
      if (!u) return;
      document.getElementById('editUserId').value = u.id;
      document.getElementById('uFullName').value = u.fullName;
      document.getElementById('uUsername').value = u.username;
      document.getElementById('uEmail').value = u.email;
      document.getElementById('uRole').value = u.role;
      document.getElementById('uDepartment').value = u.department;
      document.getElementById('uStatus').value = u.status;
      document.getElementById('userModalTitle').textContent = `Edit User (${u.id})`;
      userModal.show();
    } else if (switchBtn) {
      const u = state.users.find((x) => x.id === switchBtn.dataset.id);
      if (!u) return;
      if (u.status !== 'Active') {
        StockSenseApp.showToast('Cannot switch to an inactive user.', 'danger');
        return;
      }
      StockSenseApp.setCurrentUser(u);
      StockSenseApp.showToast(`Switched session to ${u.fullName} (${u.role})`, 'info');
      setTimeout(() => window.location.reload(), 500);
    }
  });

  document.getElementById('userForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    if (!form.checkValidity()) {
      form.classList.add('was-validated');
      return;
    }

    const state = StockSenseData.loadState();
    const editId = document.getElementById('editUserId').value;
    const payload = {
      fullName: document.getElementById('uFullName').value.trim(),
      username: document.getElementById('uUsername').value.trim(),
      email: document.getElementById('uEmail').value.trim(),
      role: document.getElementById('uRole').value,
      department: document.getElementById('uDepartment').value.trim(),
      status: document.getElementById('uStatus').value
    };

    if (editId) {
      const idx = state.users.findIndex((x) => x.id === editId);
      if (idx !== -1) state.users[idx] = { ...state.users[idx], ...payload };
      StockSenseApp.showToast('User updated successfully.');
    } else {
      const id = `USR-${String(state.users.length + 1).padStart(3, '0')}`;
      state.users.push({ id, ...payload });
      StockSenseApp.showToast('New user created.');
    }

    StockSenseData.saveState(state);
    userModal.hide();
    renderUsersTable();
  });

  document.getElementById('pageLogoutBtn').addEventListener('click', () => StockSenseApp.logout());

  renderProfile();
  renderUsersTable();
  renderPermissionMatrix();
})();
