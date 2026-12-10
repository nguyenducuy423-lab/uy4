const API_BASE = "";

const ApiClient = {
  getToken() {
    return localStorage.getItem("nissei_token") || "";
  },
  setSession(token, user) {
    localStorage.setItem("nissei_token", token);
    localStorage.setItem("nissei_user", JSON.stringify(user));
  },
  clearSession() {
    localStorage.removeItem("nissei_token");
    localStorage.removeItem("nissei_user");
  },
  getUser() {
    try {
      return JSON.parse(localStorage.getItem("nissei_user") || "null");
    } catch {
      return null;
    }
  },
  async request(path, options = {}) {
    const headers = {
      "Content-Type": "application/json",
      ...(options.headers || {})
    };
    const token = this.getToken();
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    const res = await fetch(API_BASE + path, {
      ...options,
      headers
    });
    if (res.status === 401) {
      this.clearSession();
      window.location.reload();
      throw new Error("Phiên đăng nhập hết hạn");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.detail || "Có lỗi xảy ra khi xử lý yêu cầu");
    }
    return data;
  },
  // Chỉnh lại đường dẫn này cho khớp prefix của router trong backend/routers/inventory_router.py
  async getPackagingParts() {
    return await this.request("/api/inventory/packaging-parts");
  }
};

function showToast(msg, isError = false) {
  const el = document.getElementById("toastBox");
  el.textContent = msg;
  el.className = `fixed top-4 right-4 z-50 px-4 py-3 rounded-lg shadow-lg text-sm font-medium text-white transition-all ${
    isError ? "bg-red-600" : "bg-emerald-600"
  }`;
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 3200);
}

function exportCsvReport(filename, headers, rows) {
  const esc = (v) => {
    const s = v === null || v === undefined ? "" : String(v);
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const lines = [headers.map(esc).join(",")].concat(
    rows.map(r => r.map(esc).join(","))
  );
  const bom = "\uFEFF";
  const blob = new Blob([bom + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast("Đã xuất báo cáo Excel/CSV: " + filename);
}
