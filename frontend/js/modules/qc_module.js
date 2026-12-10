const QcModule = {
  forceChart: null,
  pollTimer: null,
  forceMeasurements: [],
  forceLimit: 10,

  // Tab: Master đóng gói & màu tem
  async renderMaster(container) {
    const masters = await ApiClient.request("/api/qc/master");
    container.innerHTML = `
      <div class="space-y-5">
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="text-base font-bold text-slate-800 mb-3">Thiết lập Tiêu chuẩn đóng gói & Màu tem Master</h3>
          <form onsubmit="QcModule.saveMaster(event)" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input id="mCode" required placeholder="Mã sản phẩm (VD: NS-CBL-101)" class="px-3 py-2 border rounded-lg text-sm" />
            <input id="mName" required placeholder="Tên linh kiện" class="px-3 py-2 border rounded-lg text-sm" />
            <input id="mCust" required placeholder="Mã khách hàng" class="px-3 py-2 border rounded-lg text-sm" />
            <div class="flex gap-2">
              <input id="mColorName" required placeholder="Tên màu tem" value="Xanh dương" class="flex-1 px-3 py-2 border rounded-lg text-sm" />
              <input id="mColorHex" type="color" value="#2563eb" class="w-11 h-9 border rounded cursor-pointer" />
            </div>
            <input id="mQtyBag" type="number" required placeholder="SL / Túi (pcs)" value="100" class="px-3 py-2 border rounded-lg text-sm" />
            <input id="mBagBox" type="number" required placeholder="Số túi / Thùng" value="10" class="px-3 py-2 border rounded-lg text-sm" />
            <input id="mMinF" type="number" step="0.1" required placeholder="Lực kéo Min (N)" value="18.0" class="px-3 py-2 border rounded-lg text-sm" />
            <div class="flex gap-2">
              <input id="mMaxF" type="number" step="0.1" required placeholder="Lực kéo Max (N)" value="32.0" class="flex-1 px-3 py-2 border rounded-lg text-sm" />
              <button type="submit" class="px-4 py-2 bg-blue-700 text-white rounded-lg text-sm font-semibold whitespace-nowrap">Lưu Master</button>
            </div>
          </form>
        </div>

        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="text-base font-bold text-slate-800 mb-3">Bảng Quy cách đóng gói & Ngưỡng kiểm định lực NISSEI</h3>
          <div class="table-responsive border border-slate-200 rounded-lg">
            <table>
              <thead>
                <tr>
                  <th>Mã hàng</th>
                  <th>Tên sản phẩm</th>
                  <th>Khách hàng</th>
                  <th>Quy cách</th>
                  <th>Màu tem quy định</th>
                  <th>Tiêu chuẩn lực (N)</th>
                  <th>Ghi chú</th>
                </tr>
              </thead>
              <tbody>
                ${masters.map(m => `
                  <tr>
                    <td class="font-bold text-blue-700">${m.part_code}</td>
                    <td class="font-medium">${m.part_name}</td>
                    <td>${m.customer_code}</td>
                    <td>${m.qty_per_bag} pcs/bọc × ${m.bags_per_box} bọc/thùng</td>
                    <td><span class="badge text-white" style="background:${m.color_hex}">${m.label_color}</span></td>
                    <td class="font-mono font-bold text-slate-700">${m.min_force_n}N ~ ${m.max_force_n}N</td>
                    <td class="text-xs text-slate-500">${m.notes || '-'}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  },

  async saveMaster(e) {
    e.preventDefault();
    try {
      const res = await ApiClient.request("/api/qc/master", {
        method: "POST",
        body: JSON.stringify({
          part_code: document.getElementById("mCode").value,
          part_name: document.getElementById("mName").value,
          customer_code: document.getElementById("mCust").value,
          qty_per_bag: parseInt(document.getElementById("mQtyBag").value, 10),
          bags_per_box: parseInt(document.getElementById("mBagBox").value, 10),
          label_color: document.getElementById("mColorName").value,
          color_hex: document.getElementById("mColorHex").value,
          min_force_n: parseFloat(document.getElementById("mMinF").value),
          max_force_n: parseFloat(document.getElementById("mMaxF").value),
          notes: ""
        })
      });
      showToast(res.message);
      this.renderMaster(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  // Tab: Dữ liệu máy đo lực phá (Tự động cập nhật 10 giây/lần từ Backend Python)
  async renderForceMachine(container) {
    this.forceLimit = 10;
    let lots = [];
    try {
      const inv = await ApiClient.request("/api/inventory/lots");
      lots = Array.isArray(inv.lots) ? inv.lots : [];
    } catch {}
    this.qcLots = lots;

    container.innerHTML = `
      <div class="space-y-5">
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
          <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <span id="simStatusDot" class="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping"></span>
                <h3 class="text-base font-bold text-slate-800">Giám sát Máy đo lực phá (PULL-TESTER-01)</h3>
                <span id="simStatusBadge" class="badge bg-emerald-100 text-emerald-800">ĐANG CHẠY</span>
              </div>
              <p class="text-xs text-slate-500 mt-1">Chọn đúng số LOTNO đang kéo mẫu để đối chiếu dải lực chuẩn (N) và phê duyệt xuất kho.</p>
            </div>
            <div class="flex flex-wrap gap-2">
              <button id="toggleSimBtn" type="button" onclick="QcModule.toggleForceSimulator()" class="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold">
                Tắt máy đo lực
              </button>
              <button type="button" onclick="QcModule.triggerInstantTest()" class="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold">
                Đo thử tức thì ngay
              </button>
              <button type="button" onclick="QcModule.exportForceCsv()" class="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold">
                Xuất Excel Đo Lực
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-12 gap-3 pt-3 border-t border-slate-200 items-end">
            <div class="md:col-span-6">
              <label class="block text-xs font-semibold text-slate-600 mb-1">Lô hàng (LOTNO) đang kiểm định trên máy</label>
              <select id="qcActiveLotSelect" onchange="QcModule.applySimulatorLot()" class="w-full px-3 py-2 border rounded-lg text-sm bg-white">
                ${lots.map(l => `<option value="${l.lot_no}" data-part="${l.part_code}">${l.lot_no} | ${l.part_code} (${l.part_name || ''}) - Trạng thái: ${l.qc_status}</option>`).join("")}
              </select>
            </div>
            <div class="md:col-span-6 flex flex-wrap gap-2">
              <button type="button" onclick="QcModule.setSelectedLotQc('OK')" class="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold">
                Duyệt ĐẠT (OK)
              </button>
              <button type="button" onclick="QcModule.setSelectedLotQc('HOLD')" class="flex-1 py-2 px-3 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-bold">
                Tạm giữ (HOLD)
              </button>
              <button type="button" onclick="QcModule.setSelectedLotQc('NG')" class="flex-1 py-2 px-3 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold">
                Khóa lỗi (NG)
              </button>
            </div>
          </div>
        </div>

        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h4 class="text-sm font-bold text-slate-700 mb-3">Biểu đồ lực kéo đứt (Newton) thời gian thực</h4>
          <div class="h-64 w-full">
            <canvas id="forceChartCanvas"></canvas>
          </div>
        </div>

        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h4 class="text-sm font-bold text-slate-700 mb-3">Nhật ký kết quả đo lực mới nhất <span id="forceTotalBadge"></span></h4>
          <div class="table-responsive border border-slate-200 rounded-lg">
            <table>
              <thead>
                <tr>
                  <th>Thời gian đo</th>
                  <th>Thiết bị</th>
                  <th>Số LOTNO</th>
                  <th>Mã sản phẩm</th>
                  <th>Lực đo được (N)</th>
                  <th>Dải tiêu chuẩn</th>
                  <th>Kết luận QC</th>
                </tr>
              </thead>
              <tbody id="forceTableBody"></tbody>
            </table>
          </div>
          <div id="forcePaginationBar"></div>
        </div>
      </div>
    `;

    await this.refreshForceData();
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => {
      if (document.getElementById("forceTableBody")) {
        this.refreshForceData();
      } else {
        clearInterval(this.pollTimer);
      }
    }, 5000);
  },

  async applySimulatorLot() {
    const sel = document.getElementById("qcActiveLotSelect");
    if (!sel || !sel.value) return;
    const opt = sel.options[sel.selectedIndex];
    const partCode = opt ? (opt.getAttribute("data-part") || "") : "";
    try {
      const res = await ApiClient.request("/api/qc/force-simulator/config", {
        method: "POST",
        body: JSON.stringify({
          running: true,
          active_lot: sel.value,
          active_part: partCode
        })
      });
      showToast(`Đã chuyển máy đo sang lô ${sel.value} (${partCode})`);
      if (res.simulator) this.updateSimulatorUI(Boolean(res.simulator.running));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  async setSelectedLotQc(status) {
    const sel = document.getElementById("qcActiveLotSelect");
    if (!sel || !sel.value) return;
    const lotNo = sel.value;
    const note = prompt(`Nhập ghi chú kiểm định QC cho lô ${lotNo} (${status}):`, status === "OK" ? "Đạt lực kéo & ngoại quan" : "Cần kiểm tra lại mẫu");
    if (note === null) return;
    try {
      const res = await ApiClient.request("/api/qc/lot-status", {
        method: "POST",
        body: JSON.stringify({ lot_no: lotNo, qc_status: status, note })
      });
      showToast(res.message);
      this.renderForceMachine(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  exportForceCsv() {
    const today = new Date().toISOString().slice(0, 10);
    const headers = ["Thời gian đo", "Thiết bị", "Số LOTNO", "Mã sản phẩm", "Lực đo (N)", "Min (N)", "Max (N)", "Kết quả"];
    const rows = (this.forceMeasurements || []).map(m => [
      m.measured_at, m.machine_id, m.lot_no, m.part_code,
      m.peak_force_n.toFixed(2), m.min_spec_n, m.max_spec_n, m.result
    ]);
    exportCsvReport(`NISSEI_KetQuaDoLuc_${today}.csv`, headers, rows);
  },

  loadMoreForce() {
    this.forceLimit += 20;
    this.renderForceTable();
  },

  collapseForce() {
    this.forceLimit = 10;
    this.renderForceTable();
  },

  renderForceTable() {
    const tbody = document.getElementById("forceTableBody");
    const paginationBar = document.getElementById("forcePaginationBar");
    const totalBadge = document.getElementById("forceTotalBadge");
    if (!tbody) return;

    if (totalBadge) {
      totalBadge.textContent = `(${this.forceMeasurements.length})`;
    }

    const visibleRows = this.forceMeasurements.slice(0, this.forceLimit);
    const remainingRows = Math.max(0, this.forceMeasurements.length - visibleRows.length);
    const nextStep = Math.min(20, remainingRows);

    tbody.innerHTML = visibleRows.map(m => `
      <tr>
        <td class="text-xs font-mono text-slate-600">${m.measured_at}</td>
        <td class="font-semibold">${m.machine_id}</td>
        <td class="text-blue-700 font-semibold">${m.lot_no}</td>
        <td>${m.part_code}</td>
        <td class="font-bold text-base ${m.result === 'OK' ? 'text-emerald-700' : 'text-rose-600'}">${m.peak_force_n.toFixed(2)} N</td>
        <td class="text-xs text-slate-500">${m.min_spec_n}N - ${m.max_spec_n}N</td>
        <td><span class="badge ${m.result === 'OK' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}">${m.result === 'OK' ? 'ĐẠT (OK)' : 'LỖI (NG)'}</span></td>
      </tr>
    `).join("") || `<tr><td colspan="7" class="text-center text-slate-400 py-4">Chưa có dữ liệu đo lực</td></tr>`;

    if (paginationBar) {
      paginationBar.innerHTML = this.forceMeasurements.length > 10 ? `
        <div class="mt-2.5 flex items-center justify-between text-xs text-slate-500">
          <span>Đang hiển thị <strong>${visibleRows.length}</strong> / ${this.forceMeasurements.length} mục</span>
          <div class="flex gap-2">
            ${remainingRows > 0 ? `
              <button type="button" onclick="QcModule.loadMoreForce()" class="px-3.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold rounded-lg border border-blue-200">
                Xem thêm (+${nextStep} mục)
              </button>
            ` : ""}
            ${this.forceLimit > 10 ? `
              <button type="button" onclick="QcModule.collapseForce()" class="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg">
                Thu gọn
              </button>
            ` : ""}
          </div>
        </div>
      ` : "";
    }
  },

  updateSimulatorUI(isRunning) {
    const btn = document.getElementById("toggleSimBtn");
    const dot = document.getElementById("simStatusDot");
    const badge = document.getElementById("simStatusBadge");

    if (btn) {
      btn.textContent = isRunning ? "Tắt máy đo lực" : "Bật máy đo lực";
      btn.className = isRunning
        ? "px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold"
        : "px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold";
    }
    if (dot) {
      dot.className = isRunning
        ? "w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping"
        : "w-2.5 h-2.5 rounded-full bg-slate-400";
    }
    if (badge) {
      badge.textContent = isRunning ? "ĐANG CHẠY" : "ĐÃ TẮT";
      badge.className = isRunning
        ? "badge bg-emerald-100 text-emerald-800"
        : "badge bg-slate-200 text-slate-700";
    }
  },

  async toggleForceSimulator() {
    try {
      const res = await ApiClient.request("/api/qc/force-simulator/toggle", {
        method: "POST"
      });
      this.updateSimulatorUI(Boolean(res.running));
      showToast(res.message || (res.running ? "Đã bật máy đo lực" : "Đã tắt máy đo lực"));
      await this.refreshForceData();
    } catch (err) {
      showToast(err.message, true);
    }
  },

  async triggerInstantTest() {
    try {
      const res = await ApiClient.request("/api/qc/force-simulator/trigger-now", { method: "POST" });
      showToast(`${res.message}: ${res.record.peak_force_n}N (${res.record.result})`);
      await this.refreshForceData();
    } catch (err) {
      showToast(err.message, true);
    }
  },

  async refreshForceData() {
    try {
      const data = await ApiClient.request("/api/qc/force-data?limit=100");
      if (data && data.simulator) {
        this.updateSimulatorUI(Boolean(data.simulator.running));
        const sel = document.getElementById("qcActiveLotSelect");
        if (sel && data.simulator.active_lot && Array.from(sel.options).some(o => o.value === data.simulator.active_lot)) {
          sel.value = data.simulator.active_lot;
        }
      }

      this.forceMeasurements = Array.isArray(data.measurements) ? data.measurements : [];
      this.renderForceTable();

      const ordered = [...this.forceMeasurements.slice(0, 20)].reverse();
      const ctx = document.getElementById("forceChartCanvas");
      if (!ctx) return;
      if (this.forceChart) this.forceChart.destroy();

      this.forceChart = new Chart(ctx, {
        type: "line",
        data: {
          labels: ordered.map(x => x.measured_at.split(" ")[1]),
          datasets: [{
            label: "Lực kéo phá (N)",
            data: ordered.map(x => x.peak_force_n),
            borderColor: "#1d4ed8",
            backgroundColor: "rgba(29, 78, 216, 0.1)",
            fill: true,
            tension: 0.3,
            pointBackgroundColor: ordered.map(x => x.result === "OK" ? "#16a34a" : "#dc2626"),
            pointRadius: 5
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: "bottom" } }
        }
      });
    } catch (err) {
      console.error(err);
    }
  }
};

