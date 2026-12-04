const TraceModule = {
  allLots: [],
  allTxs: [],
  lotLimit: 10,
  txLimit: 10,

  async render(container) {
    container.innerHTML = `
      <div class="bg-white rounded-xl shadow-sm border border-slate-200 p-4 md:p-6">
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-5">
          <div>
            <h2 class="text-lg font-bold text-slate-800">Tra cứu & Truy xuất nguồn gốc</h2>
            <p class="text-xs text-slate-500">Tìm kiếm tức thì theo số LOTNO, mã sản phẩm, mã tem hoặc số đơn hàng PO</p>
          </div>
          <div class="flex gap-2 w-full md:w-auto">
            <input id="traceInput" type="text" placeholder="Nhập LOTNO, mã hàng, mã tem..."
              class="flex-1 md:w-72 px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-blue-600" />
            <button onclick="TraceModule.search()" class="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-sm font-medium whitespace-nowrap">
              Truy xuất
            </button>
          </div>
        </div>
        <div id="traceResultArea" class="space-y-6"></div>
      </div>
    `;
    document.getElementById("traceInput").addEventListener("keyup", (e) => {
      if (e.key === "Enter") TraceModule.search();
    });
    await this.search();
  },

  async search() {
    const q = document.getElementById("traceInput")?.value || "";
    try {
      const data = await ApiClient.request(`/api/inventory/trace?q=${encodeURIComponent(q)}`);
      this.allLots = Array.isArray(data.lots) ? data.lots : [];
      this.allTxs = Array.isArray(data.transactions) ? data.transactions : [];
      this.lotLimit = 10;
      this.txLimit = 10;
      this.renderTables();
    } catch (err) {
      showToast(err.message, true);
    }
  },

  loadMoreLots() {
    this.lotLimit += 20;
    this.renderTables();
  },

  collapseLots() {
    this.lotLimit = 10;
    this.renderTables();
  },

  loadMoreTxs() {
    this.txLimit += 20;
    this.renderTables();
  },

  collapseTxs() {
    this.txLimit = 10;
    this.renderTables();
  },

  renderTables() {
    const area = document.getElementById("traceResultArea");
    if (!area) return;

    const visibleLots = this.allLots.slice(0, this.lotLimit);
    const remainingLots = Math.max(0, this.allLots.length - visibleLots.length);
    const nextLotStep = Math.min(20, remainingLots);

    const visibleTxs = this.allTxs.slice(0, this.txLimit);
    const remainingTxs = Math.max(0, this.allTxs.length - visibleTxs.length);
    const nextTxStep = Math.min(20, remainingTxs);

    area.innerHTML = `
      <div>
        <h3 class="text-sm font-bold text-slate-700 mb-2">1. Thông tin Lô hàng (LOTNO) tìm thấy (${this.allLots.length})</h3>
        <div class="table-responsive border border-slate-200 rounded-lg">
          <table>
            <thead>
              <tr>
                <th>Số LOTNO</th>
                <th>Mã sản phẩm</th>
                <th>Tên sản phẩm</th>
                <th>Màu tem</th>
                <th>Tồn khả dụng</th>
                <th>Vị trí</th>
                <th>Trạng thái QC</th>
              </tr>
            </thead>
            <tbody>
              ${visibleLots.map(l => `
                <tr>
                  <td class="font-bold text-blue-700">${l.lot_no}</td>
                  <td class="font-semibold">${l.part_code}</td>
                  <td>${l.part_name || '-'}</td>
                  <td><span class="badge text-white" style="background:${l.color_hex || '#64748b'}">${l.label_color || '-'}</span></td>
                  <td class="font-bold text-emerald-700">${l.qty_available.toLocaleString()} pcs</td>
                  <td>${l.location}</td>
                  <td><span class="badge ${l.qc_status === 'OK' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">${l.qc_status}</span></td>
                </tr>
              `).join("") || `<tr><td colspan="7" class="text-center text-slate-400 py-4">Không tìm thấy lô hàng phù hợp</td></tr>`}
            </tbody>
          </table>
        </div>
        ${this.allLots.length > 10 ? `
          <div class="mt-2.5 flex items-center justify-between text-xs text-slate-500">
            <span>Đang hiển thị <strong>${visibleLots.length}</strong> / ${this.allLots.length} mục</span>
            <div class="flex gap-2">
              ${remainingLots > 0 ? `
                <button type="button" onclick="TraceModule.loadMoreLots()" class="px-3.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold rounded-lg border border-blue-200">
                  Xem thêm (+${nextLotStep} mục)
                </button>
              ` : ""}
              ${this.lotLimit > 10 ? `
                <button type="button" onclick="TraceModule.collapseLots()" class="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg">
                  Thu gọn
                </button>
              ` : ""}
            </div>
          </div>
        ` : ""}
      </div>

      <div>
        <h3 class="text-sm font-bold text-slate-700 mb-2">2. Lịch sử biến động Nhập / Xuất (${this.allTxs.length})</h3>
        <div class="table-responsive border border-slate-200 rounded-lg">
          <table>
            <thead>
              <tr>
                <th>Mã phiếu</th>
                <th>Loại GD</th>
                <th>Số LOTNO</th>
                <th>Mã hàng</th>
                <th>Số lượng</th>
                <th>Chế độ / PO</th>
                <th>Người thực hiện</th>
                <th>Thời gian</th>
              </tr>
            </thead>
            <tbody>
              ${visibleTxs.map(t => `
                <tr>
                  <td class="font-mono text-xs font-semibold">${t.tx_code}</td>
                  <td><span class="badge ${t.tx_type === 'IN' || t.tx_type === 'REWORK_IN' ? 'bg-blue-100 text-blue-800' : 'bg-orange-100 text-orange-800'}">${t.tx_type === 'IN' ? 'Nhập kho' : t.tx_type === 'OUT' ? 'Xuất hàng' : 'Nhập lại'}</span></td>
                  <td class="font-semibold">${t.lot_no}</td>
                  <td>${t.part_code}</td>
                  <td class="font-bold">${t.qty.toLocaleString()}</td>
                  <td>${t.po_number || t.export_mode || '-'}</td>
                  <td>${t.operator}</td>
                  <td class="text-xs text-slate-500">${t.created_at}</td>
                </tr>
              `).join("") || `<tr><td colspan="8" class="text-center text-slate-400 py-4">Chưa có giao dịch</td></tr>`}
            </tbody>
          </table>
        </div>
        ${this.allTxs.length > 10 ? `
          <div class="mt-2.5 flex items-center justify-between text-xs text-slate-500">
            <span>Đang hiển thị <strong>${visibleTxs.length}</strong> / ${this.allTxs.length} mục</span>
            <div class="flex gap-2">
              ${remainingTxs > 0 ? `
                <button type="button" onclick="TraceModule.loadMoreTxs()" class="px-3.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold rounded-lg border border-blue-200">
                  Xem thêm (+${nextTxStep} mục)
                </button>
              ` : ""}
              ${this.txLimit > 10 ? `
                <button type="button" onclick="TraceModule.collapseTxs()" class="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg">
                  Thu gọn
                </button>
              ` : ""}
            </div>
          </div>
        ` : ""}
      </div>
    `;
  }
};
