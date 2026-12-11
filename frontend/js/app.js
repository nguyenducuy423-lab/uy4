const ROLE_MENUS = {
  admin: [
    { id: "trace", label: "Tra cứu & truy xuất", short: "Tra cứu", render: (c) => TraceModule.render(c) },
    { id: "packaging_qr", label: "Đóng gói Thùng & Bọc (QR)", short: "Đóng gói", render: (c) => PackagesModule.render(c) },
    { id: "stock_in", label: "Quản lý nhập kho", short: "Nhập kho", render: (c) => WarehouseModule.renderStockIn(c) },
    { id: "stock_out", label: "Quản lý xuất hàng", short: "Xuất hàng", render: (c) => WarehouseModule.renderStockOut(c) },
    { id: "inventory", label: "Tồn kho sản phẩm / LOTNO", short: "Tồn kho", render: (c) => WarehouseModule.renderInventory(c) },
    { id: "labels", label: "Tem bọc / tem thùng", short: "In tem", render: (c) => LabelsPoModule.renderLabels(c) },
    { id: "deleted_labels", label: "Tem đã xóa", short: "Tem xóa", render: (c) => LabelsPoModule.renderDeletedLabels(c) },
    { id: "damaged", label: "Hàng hỏng & nhập lại", short: "Hàng hỏng", render: (c) => WarehouseModule.renderDamaged(c) },
    { id: "orders", label: "Đơn hàng / PO / khách hàng", short: "Đơn PO", render: (c) => LabelsPoModule.renderOrders(c) },
    { id: "qc_master", label: "Master đóng gói & màu tem", short: "Master", render: (c) => QcModule.renderMaster(c) },
    { id: "qc_force", label: "Dữ liệu máy đo lực", short: "Máy đo lực", render: (c) => QcModule.renderForceMachine(c) },
    { id: "admin_users", label: "Quản lý User hệ thống", short: "Users", render: (c) => AdminAccountModule.renderUsers(c) },
    { id: "admin_backup", label: "Cấu hình & sao lưu", short: "Sao lưu", render: (c) => AdminAccountModule.renderSystemBackup(c) },
    { id: "profile", label: "Đổi mật khẩu cá nhân", short: "Tài khoản", render: (c) => AdminAccountModule.renderOwnProfile(c) }
  ],
  warehouse: [
    { id: "trace", label: "Tra cứu & truy xuất", short: "Tra cứu", render: (c) => TraceModule.render(c) },
    { id: "packaging_qr", label: "Đóng gói Thùng & Bọc (QR)", short: "Đóng gói", render: (c) => PackagesModule.render(c) },
    { id: "stock_in", label: "Quản lý nhập kho", short: "Nhập kho", render: (c) => WarehouseModule.renderStockIn(c) },
    { id: "stock_out", label: "Quản lý xuất hàng", short: "Xuất hàng", render: (c) => WarehouseModule.renderStockOut(c) },
    { id: "inventory", label: "Tồn kho sản phẩm / LOTNO", short: "Tồn kho", render: (c) => WarehouseModule.renderInventory(c) },
    { id: "labels", label: "Tem bọc / tem thùng", short: "In tem", render: (c) => LabelsPoModule.renderLabels(c) },
    { id: "deleted_labels", label: "Tem đã xóa", short: "Tem xóa", render: (c) => LabelsPoModule.renderDeletedLabels(c) },
    { id: "damaged", label: "Hàng hỏng & nhập lại", short: "Hàng hỏng", render: (c) => WarehouseModule.renderDamaged(c) },
    { id: "orders", label: "Đơn hàng / PO / khách hàng", short: "Đơn PO", render: (c) => LabelsPoModule.renderOrders(c) },
    { id: "profile", label: "Đổi mật khẩu cá nhân", short: "Tài khoản", render: (c) => AdminAccountModule.renderOwnProfile(c) }
  ],
  qc: [
    { id: "trace", label: "Tra cứu & truy xuất", short: "Tra cứu", render: (c) => TraceModule.render(c) },
    { id: "inventory", label: "Tồn kho sản phẩm / LOTNO", short: "Tồn kho", render: (c) => WarehouseModule.renderInventory(c) },
    { id: "orders", label: "Đơn hàng / PO / khách hàng", short: "Đơn PO", render: (c) => LabelsPoModule.renderOrders(c) },
    { id: "qc_master", label: "Master đóng gói & màu tem", short: "Master", render: (c) => QcModule.renderMaster(c) },
    { id: "qc_force", label: "Dữ liệu máy đo lực", short: "Máy đo lực", render: (c) => QcModule.renderForceMachine(c) },
    { id: "profile", label: "Đổi mật khẩu cá nhân", short: "Tài khoản", render: (c) => AdminAccountModule.renderOwnProfile(c) }
  ]
};

const App = {
  currentTab: null,

  init() {
    const user = ApiClient.getUser();
    if (!user || !ApiClient.getToken()) {
      document.getElementById("loginScreen").classList.remove("hidden");
      document.getElementById("appScreen").classList.add("hidden");
    } else {
      document.getElementById("loginScreen").classList.add("hidden");
      document.getElementById("appScreen").classList.remove("hidden");
      this.setupWorkspace(user);
    }
  },

  async handleLogin(e) {
    e.preventDefault();
    const username = document.getElementById("loginUser").value;
    const password = document.getElementById("loginPass").value;
    try {
      const res = await ApiClient.request("/api/users/login", {
        method: "POST",
        body: JSON.stringify({ username, password })
      });
      ApiClient.setSession(res.token, res.user);
      this.init();
      showToast(`Chào mừng ${res.user.full_name}!`);
    } catch (err) {
      showToast(err.message, true);
    }
  },

  quickFill(u, p) {
    document.getElementById("loginUser").value = u;
    document.getElementById("loginPass").value = p;
  },

  logout() {
    ApiClient.clearSession();
    window.location.reload();
  },

  setupWorkspace(user) {
    const roleText = user.role === "admin" ? "Quản trị tối cao (Admin)" : user.role === "warehouse" ? "Nhân viên Kho" : "Nhân viên QC";
    document.getElementById("sidebarUserName").textContent = user.full_name;
    document.getElementById("sidebarUserRole").textContent = roleText;
    document.getElementById("mobileUserRole").textContent = roleText;

    const menus = ROLE_MENUS[user.role] || [];
    const sidebarNav = document.getElementById("sidebarMenu");
    sidebarNav.innerHTML = menus.map(m => `
      <button id="nav-pc-${m.id}" onclick="App.switchTab('${m.id}')"
        class="w-full text-left px-3 py-2.5 rounded-lg text-sm text-slate-200 hover:bg-slate-800 transition flex items-center justify-between">
        <span>${m.label}</span>
      </button>
    `).join("");

    // Thanh điều hướng Mobile gọn gàng (4 tab chính + nút Menu mở rộng tất cả)
    const mobileQuick = menus.slice(0, 4);
    const mobileBottom = document.getElementById("mobileBottomItems");
    mobileBottom.innerHTML = mobileQuick.map(m => `
      <button onclick="App.switchTab('${m.id}')" class="flex-1 py-2 flex flex-col items-center justify-center text-[11px] font-medium text-slate-600 active:text-blue-700">
        <span class="truncate max-w-[68px]">${m.short}</span>
      </button>
    `).join("") + `
      <button onclick="App.toggleMobileDrawer()" class="flex-1 py-2 flex flex-col items-center justify-center text-[11px] font-bold text-blue-700">
        <span>Tất cả (${menus.length})</span>
      </button>
    `;

    const mobileDrawerList = document.getElementById("mobileDrawerMenu");
    mobileDrawerList.innerHTML = menus.map(m => `
      <button onclick="App.switchTab('${m.id}'); App.toggleMobileDrawer();"
        class="w-full text-left px-4 py-3 border-b border-slate-100 text-sm font-medium text-slate-800 hover:bg-blue-50">
        ${m.label}
      </button>
    `).join("");

    this.switchTab(menus[0].id);
  },

  toggleMobileDrawer() {
    document.getElementById("mobileDrawer").classList.toggle("hidden");
  },

  async switchTab(tabId) {
    const user = ApiClient.getUser();
    const menus = ROLE_MENUS[user.role] || [];
    const target = menus.find(m => m.id === tabId);
    if (!target) return;

    this.currentTab = tabId;
    document.getElementById("pageTitle").textContent = target.label;

    menus.forEach(m => {
      const btn = document.getElementById(`nav-pc-${m.id}`);
      if (btn) {
        btn.classList.toggle("nav-item-active", m.id === tabId);
      }
    });

    const container = document.getElementById("tabContent");
    container.innerHTML = `<div class="py-12 text-center text-sm text-slate-400">Đang tải dữ liệu...</div>`;
    await target.render(container);
    if ((tabId === "stock_in" || tabId === "stock_out") && typeof WarehouseModule !== "undefined" && WarehouseModule.mountQrPanels) {
      WarehouseModule.mountQrPanels();
    }
  }
};

window.addEventListener("DOMContentLoaded", () => App.init());
