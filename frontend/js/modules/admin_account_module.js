const AdminAccountModule = {
  usersList: [],
  userLimit: 15,
  logsList: [],
  logLimit: 10,

  // Tab: Quản lý User hệ thống (Chỉ Admin)
  async renderUsers(container) {
    this.userLimit = 15;
    const users = await ApiClient.request("/api/users");
    this.usersList = Array.isArray(users) ? users : [];

    container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="text-base font-bold text-slate-800 mb-4">Thêm tài khoản nhân viên mới</h3>
          <form onsubmit="AdminAccountModule.createUser(event)" class="space-y-3">
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Tên đăng nhập *</label>
              <input id="uUsername" required placeholder="VD: kho03 hoặc qc02" class="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Họ và tên nhân viên *</label>
              <input id="uFullname" required placeholder="Nhập họ tên đầy đủ" class="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Phân quyền chức vụ *</label>
              <select id="uRole" class="w-full px-3 py-2 border rounded-lg text-sm bg-white">
                <option value="warehouse">Nhân viên Kho (NV Kho)</option>
                <option value="qc">Nhân viên Kiểm định (NV QC)</option>
                <option value="admin">Quản trị viên (Admin)</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Bộ phận / Xưởng</label>
              <input id="uDept" value="Nhà máy NISSEI" class="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Mật khẩu khởi tạo *</label>
              <input id="uPass" type="password" required value="123456" class="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <button type="submit" class="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-sm font-semibold">
              Tạo tài khoản
            </button>
          </form>
        </div>

        <div class="lg:col-span-2 bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="text-base font-bold text-slate-800 mb-3">Danh sách tài khoản hệ thống <span id="userTotalBadge">(${this.usersList.length})</span></h3>
          <div class="table-responsive border border-slate-200 rounded-lg">
            <table>
              <thead>
                <tr>
                  <th>Tài khoản</th>
                  <th>Họ tên</th>
                  <th>Vai trò</th>
                  <th>Trạng thái</th>
                  <th>Quản trị (Sửa / Tạm ngừng / Xóa)</th>
                </tr>
              </thead>
              <tbody id="usersTableBody"></tbody>
            </table>
          </div>
          <div id="usersPaginationBar"></div>
        </div>
      </div>
    `;

    this.renderUsersTable();
  },

  loadMoreUsers() {
    this.userLimit += 20;
    this.renderUsersTable();
  },

  collapseUsers() {
    this.userLimit = 15;
    this.renderUsersTable();
  },

  renderUsersTable() {
    const tbody = document.getElementById("usersTableBody");
    const paginationBar = document.getElementById("usersPaginationBar");
    const totalBadge = document.getElementById("userTotalBadge");
    if (!tbody) return;

    if (totalBadge) {
      totalBadge.textContent = `(${this.usersList.length})`;
    }

    const visibleRows = this.usersList.slice(0, this.userLimit);
    const remainingRows = Math.max(0, this.usersList.length - visibleRows.length);
    const nextStep = Math.min(20, remainingRows);

    tbody.innerHTML = visibleRows.map(u => {
      const roleLabel = u.role === "admin" ? "Quản trị viên" : u.role === "warehouse" ? "NV Kho" : "NV QC";
      const isSuspended = u.status === "suspended";
      return `
        <tr>
          <td class="font-bold text-slate-800">${u.username}</td>
          <td>${u.full_name}</td>
          <td><span class="badge ${u.role === 'admin' ? 'bg-purple-100 text-purple-800' : u.role === 'qc' ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-800'}">${roleLabel}</span></td>
          <td><span class="badge ${isSuspended ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}">${isSuspended ? 'Tạm ngừng' : 'Đang hoạt động'}</span></td>
          <td class="space-x-1">
            ${u.username !== 'admin' ? `
              <button onclick="AdminAccountModule.toggleStatus(${u.id}, '${u.full_name}', '${u.role}', '${u.department}', '${isSuspended ? 'active' : 'suspended'}')"
                class="px-2.5 py-1 rounded text-xs font-medium ${isSuspended ? 'bg-emerald-600 text-white' : 'bg-amber-100 text-amber-800 hover:bg-amber-200'}">
                ${isSuspended ? 'Mở khóa' : 'Tạm ngừng'}
              </button>
              <button onclick="AdminAccountModule.resetPassword(${u.id}, '${u.full_name}', '${u.role}', '${u.department}', '${u.status}')"
                class="px-2.5 py-1 bg-slate-100 text-slate-700 rounded text-xs font-medium hover:bg-slate-200">
                Đặt lại MK
              </button>
              <button onclick="AdminAccountModule.deleteUser(${u.id}, '${u.username}')"
                class="px-2.5 py-1 bg-rose-50 text-rose-700 border border-rose-200 rounded text-xs font-medium hover:bg-rose-100">
                Xóa
              </button>
            ` : `<span class="text-xs text-slate-400 italic">Quyền tối cao</span>`}
          </td>
        </tr>
      `;
    }).join("") || `<tr><td colspan="5" class="text-center text-slate-400 py-4">Chưa có tài khoản nào</td></tr>`;

    if (paginationBar) {
      paginationBar.innerHTML = this.usersList.length > 15 ? `
        <div class="mt-2.5 flex items-center justify-between text-xs text-slate-500">
          <span>Đang hiển thị <strong>${visibleRows.length}</strong> / ${this.usersList.length} tài khoản</span>
          <div class="flex gap-2">
            ${remainingRows > 0 ? `
              <button type="button" onclick="AdminAccountModule.loadMoreUsers()" class="px-3.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold rounded-lg border border-blue-200">
                Xem thêm (+${nextStep} mục)
              </button>
            ` : ""}
            ${this.userLimit > 15 ? `
              <button type="button" onclick="AdminAccountModule.collapseUsers()" class="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg">
                Thu gọn
              </button>
            ` : ""}
          </div>
        </div>
      ` : "";
    }
  },

  async createUser(e) {
    e.preventDefault();
    try {
      const res = await ApiClient.request("/api/users", {
        method: "POST",
        body: JSON.stringify({
          username: document.getElementById("uUsername").value,
          full_name: document.getElementById("uFullname").value,
          role: document.getElementById("uRole").value,
          department: document.getElementById("uDept").value,
          password: document.getElementById("uPass").value
        })
      });
      showToast(res.message);
      this.renderUsers(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  async toggleStatus(id, fullName, role, dept, newStatus) {
    try {
      const res = await ApiClient.request(`/api/users/${id}`, {
        method: "PUT",
        body: JSON.stringify({ full_name: fullName, role, department: dept, status: newStatus, new_password: "" })
      });
      showToast(res.message);
      this.renderUsers(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  async resetPassword(id, fullName, role, dept, status) {
    const newPass = prompt(`Nhập mật khẩu mới cho nhân viên ${fullName}:`, "123456");
    if (!newPass) return;
    try {
      const res = await ApiClient.request(`/api/users/${id}`, {
        method: "PUT",
        body: JSON.stringify({ full_name: fullName, role, department: dept, status, new_password: newPass })
      });
      showToast("Đã đặt lại mật khẩu thành công");
    } catch (err) {
      showToast(err.message, true);
    }
  },

  async deleteUser(id, username) {
    if (!confirm(`Bạn có chắc chắn muốn xóa vĩnh viễn tài khoản '${username}'?`)) return;
    try {
      const res = await ApiClient.request(`/api/users/${id}`, { method: "DELETE" });
      showToast(res.message);
      this.renderUsers(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  // Tab: Cấu hình & Sao lưu hệ thống (Admin toàn quyền)
  async renderSystemBackup(container) {
    this.logLimit = 10;
    const cfg = await ApiClient.request("/api/qc/system-config");
    this.logsList = Array.isArray(cfg.logs) ? cfg.logs : [];

    container.innerHTML = `
      <div class="space-y-5">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <h3 class="text-base font-bold text-slate-800 mb-2">Sao lưu cơ sở dữ liệu SQLite</h3>
            <p class="text-xs text-slate-500 mb-4">Tải trực tiếp bản sao lưu file dữ liệu gốc <code>nissei_wms.db</code> về máy tính để lưu trữ an toàn.</p>
            <div class="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs space-y-1 mb-4">
              <div><strong>Đường dẫn CSDL:</strong> ${cfg.db_path}</div>
              <div><strong>Dung lượng hiện tại:</strong> ${cfg.db_size_kb} KB</div>
            </div>
            <button onclick="AdminAccountModule.downloadBackup()" class="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold">
              Tải xuống bản sao lưu (.db)
            </button>
          </div>

          <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <h3 class="text-base font-bold text-slate-800 mb-2">Cấu hình kết nối Máy đo lực tự động</h3>
            <p class="text-xs text-slate-500 mb-4">Điều khiển tiến trình nền nhận dữ liệu tự động mỗi 10 giây/lần trên máy chủ Python.</p>
            <form onsubmit="AdminAccountModule.saveSimConfig(event)" class="space-y-3">
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">LOTNO đang đo</label>
                  <input id="cfgLot" value="${cfg.simulator.active_lot}" class="w-full px-3 py-2 border rounded-lg text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Mã sản phẩm</label>
                  <input id="cfgPart" value="${cfg.simulator.active_part}" class="w-full px-3 py-2 border rounded-lg text-sm" />
                </div>
              </div>
              <label class="flex items-center gap-2 text-sm font-medium text-slate-700">
                <input id="cfgRun" type="checkbox" ${cfg.simulator.running ? "checked" : ""} />
                Bật chế độ tự động nhận kết quả mỗi 10 giây
              </label>
              <button type="submit" class="px-4 py-2 bg-blue-700 text-white rounded-lg text-sm font-semibold">
                Lưu cấu hình hệ thống
              </button>
            </form>
          </div>
        </div>

        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="text-base font-bold text-slate-800 mb-3">Nhật ký hoạt động quản trị hệ thống <span id="logTotalBadge">(${this.logsList.length})</span></h3>
          <div class="table-responsive border border-slate-200 rounded-lg">
            <table>
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Hành động</th>
                  <th>Chi tiết</th>
                  <th>Người thực hiện</th>
                </tr>
              </thead>
              <tbody id="systemLogsTableBody"></tbody>
            </table>
          </div>
          <div id="systemLogsPaginationBar"></div>
        </div>
      </div>
    `;

    this.renderSystemLogsTable();
  },

  loadMoreLogs() {
    this.logLimit += 20;
    this.renderSystemLogsTable();
  },

  collapseLogs() {
    this.logLimit = 10;
    this.renderSystemLogsTable();
  },

  renderSystemLogsTable() {
    const tbody = document.getElementById("systemLogsTableBody");
    const paginationBar = document.getElementById("systemLogsPaginationBar");
    const totalBadge = document.getElementById("logTotalBadge");
    if (!tbody) return;

    if (totalBadge) {
      totalBadge.textContent = `(${this.logsList.length})`;
    }

    const visibleRows = this.logsList.slice(0, this.logLimit);
    const remainingRows = Math.max(0, this.logsList.length - visibleRows.length);
    const nextStep = Math.min(20, remainingRows);

    tbody.innerHTML = visibleRows.map(l => `
      <tr>
        <td class="text-xs font-mono text-slate-500">${l.created_at}</td>
        <td class="font-bold text-blue-700 text-xs">${l.action}</td>
        <td class="text-xs">${l.detail}</td>
        <td class="font-semibold text-xs">${l.actor}</td>
      </tr>
    `).join("") || `<tr><td colspan="4" class="text-center text-slate-400 py-4">Chưa có nhật ký hoạt động nào</td></tr>`;

    if (paginationBar) {
      paginationBar.innerHTML = this.logsList.length > 10 ? `
        <div class="mt-2.5 flex items-center justify-between text-xs text-slate-500">
          <span>Đang hiển thị <strong>${visibleRows.length}</strong> / ${this.logsList.length} nhật ký</span>
          <div class="flex gap-2">
            ${remainingRows > 0 ? `
              <button type="button" onclick="AdminAccountModule.loadMoreLogs()" class="px-3.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold rounded-lg border border-blue-200">
                Xem thêm (+${nextStep} mục)
              </button>
            ` : ""}
            ${this.logLimit > 10 ? `
              <button type="button" onclick="AdminAccountModule.collapseLogs()" class="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg">
                Thu gọn
              </button>
            ` : ""}
          </div>
        </div>
      ` : "";
    }
  },

  async downloadBackup() {
    try {
      const res = await fetch("/api/qc/backup-download", {
        headers: { Authorization: `Bearer ${ApiClient.getToken()}` }
      });
      if (!res.ok) throw new Error("Không thể tải bản sao lưu");
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `nissei_wms_backup_${Date.now()}.db`;
      a.click();
      showToast("Đã tải xuống bản sao lưu SQLite thành công!");
    } catch (err) {
      showToast(err.message, true);
    }
  },

  async saveSimConfig(e) {
    e.preventDefault();
    try {
      const res = await ApiClient.request("/api/qc/force-simulator/config", {
        method: "POST",
        body: JSON.stringify({
          running: document.getElementById("cfgRun").checked,
          active_lot: document.getElementById("cfgLot").value,
          active_part: document.getElementById("cfgPart").value
        })
      });
      showToast(res.message);
    } catch (err) {
      showToast(err.message, true);
    }
  },

  // Tab: Quản lý tài khoản của chính mình (Đổi mật khẩu) - Dành cho cả Admin, NV Kho, NV QC
  renderOwnProfile(container) {
    const user = ApiClient.getUser();
    const roleName = user.role === "admin" ? "Quản trị viên (Admin)" : user.role === "warehouse" ? "Nhân viên Kho" : "Nhân viên QC";
    container.innerHTML = `
      <div class="max-w-lg mx-auto bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <h3 class="text-lg font-bold text-slate-800 mb-1">Quản lý tài khoản cá nhân</h3>
        <p class="text-xs text-slate-500 mb-4">Cập nhật mật khẩu bảo mật cho tài khoản của bạn</p>

        <div class="p-3.5 bg-slate-50 rounded-lg border border-slate-200 mb-5 text-sm space-y-1">
          <div><span class="text-slate-500">Họ và tên:</span> <strong>${user.full_name}</strong></div>
          <div><span class="text-slate-500">Tên đăng nhập:</span> <strong class="font-mono">${user.username}</strong></div>
          <div><span class="text-slate-500">Vai trò hệ thống:</span> <span class="badge bg-blue-100 text-blue-800">${roleName}</span></div>
        </div>

        <form onsubmit="AdminAccountModule.changePassword(event)" class="space-y-3">
          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1">Mật khẩu hiện tại *</label>
            <input id="oldPass" type="password" required class="w-full px-3 py-2 border rounded-lg text-sm" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1">Mật khẩu mới *</label>
            <input id="newPass" type="password" required minlength="4" class="w-full px-3 py-2 border rounded-lg text-sm" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1">Xác nhận mật khẩu mới *</label>
            <input id="confirmPass" type="password" required minlength="4" class="w-full px-3 py-2 border rounded-lg text-sm" />
          </div>
          <button type="submit" class="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-sm font-semibold">
            Đổi mật khẩu
          </button>
        </form>
      </div>
    `;
  },

  async changePassword(e) {
    e.preventDefault();
    const old_password = document.getElementById("oldPass").value;
    const new_password = document.getElementById("newPass").value;
    const confirm_password = document.getElementById("confirmPass").value;
    if (new_password !== confirm_password) {
      return showToast("Mật khẩu xác nhận không khớp!", true);
    }
    try {
      const res = await ApiClient.request("/api/users/change-password", {
        method: "POST",
        body: JSON.stringify({ old_password, new_password })
      });
      showToast(res.message);
      e.target.reset();
    } catch (err) {
      showToast(err.message, true);
    }
  }
};
