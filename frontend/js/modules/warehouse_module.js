const WarehouseModule = {
  chartInstance: null,
  inventoryLots: [],
  inventoryLotLimit: 10,
  stockInTxs: [],
  stockInLimit: 15,
  stockOutTxs: [],
  stockOutLimit: 15,

  // Tab: Tồn kho sản phẩm / LOTNO + Biểu đồ trực quan
  async renderInventory(container) {
    try {
      const data = await ApiClient.request("/api/inventory/lots");
      this.inventoryLots = Array.isArray(data.lots) ? data.lots : [];
      this.inventoryLotLimit = 10;

      const totalAvail = this.inventoryLots.reduce((s, x) => s + x.qty_available, 0);
      const totalDmg = this.inventoryLots.reduce((s, x) => s + x.qty_damaged, 0);

      container.innerHTML = `
        <div class="space-y-5">
          <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
              <div class="text-xs text-slate-500 font-medium">Tổng số lô (LOTNO)</div>
              <div class="text-2xl font-bold text-slate-800 mt-1">${this.inventoryLots.length}</div>
            </div>
            <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
              <div class="text-xs text-slate-500 font-medium">Tồn kho khả dụng</div>
              <div class="text-2xl font-bold text-emerald-600 mt-1">${totalAvail.toLocaleString()} <span class="text-xs font-normal">pcs</span></div>
            </div>
            <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
              <div class="text-xs text-slate-500 font-medium">Hàng lỗi chờ Rework</div>
              <div class="text-2xl font-bold text-rose-600 mt-1">${totalDmg.toLocaleString()} <span class="text-xs font-normal">pcs</span></div>
            </div>
            <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
              <div class="text-xs text-slate-500 font-medium">Chủng loại sản phẩm</div>
              <div class="text-2xl font-bold text-blue-700 mt-1">${data.chart_data.length} <span class="text-xs font-normal">mã hàng</span></div>
            </div>
          </div>

          <!-- Biểu đồ số liệu tồn kho theo sản phẩm -->
          <div class="bg-white p-4 md:p-6 rounded-xl border border-slate-200 shadow-sm">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h3 class="text-base font-bold text-slate-800">Biểu đồ số liệu tồn kho theo mã sản phẩm</h3>
                <p class="text-xs text-slate-500">So sánh tổng nhập, tồn kho khả dụng và hàng hỏng theo từng mã hàng NISSEI</p>
              </div>
              <select id="chartTypeSelector" onchange="WarehouseModule.switchChartType()" class="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-medium bg-slate-50">
                <option value="bar">Biểu đồ cột (Bar Chart)</option>
                <option value="doughnut">Biểu đồ tròn tỷ trọng (Doughnut)</option>
              </select>
            </div>
            <div class="h-64 w-full">
              <canvas id="inventoryChartCanvas"></canvas>
            </div>
          </div>

          <!-- Bảng chi tiết LOTNO -->
          <div class="bg-white p-4 md:p-6 rounded-xl border border-slate-200 shadow-sm">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 class="text-base font-bold text-slate-800">Danh sách tồn kho chi tiết theo LOTNO (${this.inventoryLots.length})</h3>
              <button type="button" onclick="WarehouseModule.exportInventoryCsv()" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold">
                Xuất Excel Tồn Kho
              </button>
            </div>
            <div id="inventoryLotsArea"></div>
          </div>
        </div>
      `;

      this.renderInventoryLotsTable();
      this.cachedChartData = data.chart_data;
      this.renderChart("bar");
    } catch (err) {
      showToast(err.message, true);
    }
  },

  loadMoreInventoryLots() {
    this.inventoryLotLimit += 20;
    this.renderInventoryLotsTable();
  },

  collapseInventoryLots() {
    this.inventoryLotLimit = 10;
    this.renderInventoryLotsTable();
  },

  renderInventoryLotsTable() {
    const area = document.getElementById("inventoryLotsArea");
    if (!area) return;

    const visibleLots = this.inventoryLots.slice(0, this.inventoryLotLimit);
    const remainingLots = Math.max(0, this.inventoryLots.length - visibleLots.length);
    const nextStep = Math.min(20, remainingLots);

    area.innerHTML = `
      <div class="table-responsive border border-slate-200 rounded-lg">
        <table>
          <thead>
            <tr>
              <th>Số LOTNO</th>
              <th>Mã sản phẩm</th>
              <th>Tên linh kiện</th>
              <th>Màu tem</th>
              <th>Tồn khả dụng</th>
              <th>Hàng hỏng</th>
              <th>Vị trí kệ</th>
              <th>Trạng thái QC</th>
            </tr>
          </thead>
          <tbody>
            ${visibleLots.map(l => `
              <tr>
                <td class="font-bold text-blue-700">${l.lot_no}</td>
                <td class="font-semibold">${l.part_code}</td>
                <td>${l.part_name || '-'}</td>
                <td><span class="badge whitespace-nowrap border border-slate-300" style="background:${l.color_hex || '#64748b'}; color:${['#ffffff','#f8fafc','#f1f5f9','#fef9c3','#dcfce7','#e0f2fe'].includes((l.color_hex||'').toLowerCase()) ? '#1e293b' : '#ffffff'}">${l.label_color || '-'}</span></td>
                <td class="font-bold text-emerald-700">${l.qty_available.toLocaleString()} pcs</td>
                <td class="text-rose-600 font-semibold">${l.qty_damaged}</td>
                <td class="whitespace-nowrap"><span class="badge whitespace-nowrap bg-slate-100 text-slate-700">${l.location}</span></td>
                <td><span class="badge ${l.qc_status === 'OK' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">${l.qc_status}</span></td>
              </tr>
            `).join("") || `<tr><td colspan="8" class="text-center text-slate-400 py-4">Chưa có dữ liệu tồn kho</td></tr>`}
          </tbody>
        </table>
      </div>
      ${this.inventoryLots.length > 10 ? `
        <div class="mt-2.5 flex items-center justify-between text-xs text-slate-500">
          <span>Đang hiển thị <strong>${visibleLots.length}</strong> / ${this.inventoryLots.length} mục</span>
          <div class="flex gap-2">
            ${remainingLots > 0 ? `
              <button type="button" onclick="WarehouseModule.loadMoreInventoryLots()" class="px-3.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold rounded-lg border border-blue-200">
                Xem thêm (+${nextStep} mục)
              </button>
            ` : ""}
            ${this.inventoryLotLimit > 10 ? `
              <button type="button" onclick="WarehouseModule.collapseInventoryLots()" class="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg">
                Thu gọn
              </button>
            ` : ""}
          </div>
        </div>
      ` : ""}
    `;
  },

  switchChartType() {
    const type = document.getElementById("chartTypeSelector").value;
    this.renderChart(type);
  },

  renderChart(type) {
    const ctx = document.getElementById("inventoryChartCanvas");
    if (!ctx) return;
    if (this.chartInstance) this.chartInstance.destroy();

    const labels = this.cachedChartData.map(d => `${d.part_code}`);
    const availData = this.cachedChartData.map(d => d.total_available);
    const inData = this.cachedChartData.map(d => d.total_in);

    this.chartInstance = new Chart(ctx, {
      type: type,
      data: {
        labels,
        datasets: type === "bar" ? [
          { label: "Tồn khả dụng (pcs)", data: availData, backgroundColor: "#1d4ed8", borderRadius: 6 },
          { label: "Tổng đã nhập (pcs)", data: inData, backgroundColor: "#93c5fd", borderRadius: 6 }
        ] : [
          {
            label: "Tồn khả dụng (pcs)",
            data: availData,
            backgroundColor: ["#1d4ed8", "#16a34a", "#eab308", "#dc2626", "#7c3aed"]
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom" } }
      }
    });
  },

  // Tab: Quản lý nhập kho
  async renderStockIn(container) {
    const [txsRes, partsRes] = await Promise.all([
      ApiClient.request("/api/inventory/transactions?tx_type=IN"),
      ApiClient.getPackagingParts().catch(() => [])
    ]);

    this.stockInTxs = Array.isArray(txsRes) ? txsRes : (txsRes.items || txsRes.data || []);
    this.stockInLimit = 15;
    const parts = Array.isArray(partsRes) ? partsRes : (partsRes.items || partsRes.data || []);

    this.cachedParts = parts;
    const defaultPart = parts[0] || null;
    const defaultBoxQty = defaultPart ? (defaultPart.qty_per_box || (defaultPart.qty_per_bag * defaultPart.bags_per_box) || 500) : 500;

    const partOptionsHtml = parts.length
      ? parts.map((item) => {
          const code = (item.part_code || "").trim();
          const name = (item.part_name || "").trim();
          const cust = (item.customer_code || "").trim();
          return `<option value="${code}">${code}${name ? ` - ${name}` : ""}${cust ? ` [${cust}]` : ""}</option>`;
        }).join("")
      : `<option value="">-- Không có mã sản phẩm --</option>`;

    container.innerHTML = `
      
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="text-base font-bold text-slate-800 mb-4">Tạo phiếu nhập kho mới</h3>
          <form onsubmit="WarehouseModule.submitStockIn(event)" class="space-y-3">
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Số LOTNO *</label>
              <input id="inLotNo" required placeholder="VD: LOT261201-01" class="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Mã sản phẩm (${parts.length} mã) *</label>
              <select id="inPartCode" required onchange="WarehouseModule.onStockInPartChange()" class="w-full px-3 py-2 border rounded-lg text-sm bg-white">
                ${partOptionsHtml}
              </select>
              <div id="inPartSpecHint" class="mt-1.5 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5">
                ${defaultPart ? `Quy cách: <strong>${defaultPart.qty_per_bag} pcs/bọc</strong> × <strong>${defaultPart.bags_per_box} bọc/thùng</strong> = <strong>${defaultBoxQty} pcs/thùng</strong> | Màu tem: <strong>${defaultPart.label_color}</strong>` : ""}
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">Số lượng (pcs) *</label>
                <input id="inQty" type="number" min="1" required value="${defaultBoxQty}" class="w-full px-3 py-2 border rounded-lg text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">Vị trí lưu kho</label>
                <input id="inLocation" value="KỆ-A02" class="w-full px-3 py-2 border rounded-lg text-sm" />
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Trạng thái kiểm định ban đầu</label>
              <select id="inQcStatus" class="w-full px-3 py-2 border rounded-lg text-sm bg-white">
                <option value="OK">ĐẠT (OK - Cho phép xuất)</option>
                <option value="HOLD">CHỜ QC (HOLD - Tạm khóa xuất)</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Ghi chú nhập kho</label>
              <input id="inNote" placeholder="Ca sản xuất, chuyền lắp ráp..." class="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <button type="submit" class="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-sm font-semibold">
              Xác nhận nhập kho
            </button>
          </form>
        </div>

        <div class="lg:col-span-2 bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="text-base font-bold text-slate-800 mb-3">Lịch sử phiếu nhập kho gần đây (${this.stockInTxs.length})</h3>
          <div id="stockInHistoryArea"></div>
        </div>
      </div>
    `;

    this.renderStockInTable();
  },

  loadMoreStockIn() {
    this.stockInLimit += 20;
    this.renderStockInTable();
  },

  collapseStockIn() {
    this.stockInLimit = 15;
    this.renderStockInTable();
  },

  renderStockInTable() {
    const area = document.getElementById("stockInHistoryArea");
    if (!area) return;

    const visibleTxs = this.stockInTxs.slice(0, this.stockInLimit);
    const remainingTxs = Math.max(0, this.stockInTxs.length - visibleTxs.length);
    const nextStep = Math.min(20, remainingTxs);

    area.innerHTML = `
      <div class="table-responsive border border-slate-200 rounded-lg">
        <table>
          <thead>
            <tr>
              <th>Mã phiếu</th>
              <th>Số LOTNO</th>
              <th>Mã sản phẩm</th>
              <th>Số lượng</th>
              <th>Chế độ xuất</th>
              <th>Thời gian</th>
              <th>In phiếu</th>
            </tr>
          </thead>
          <tbody>
            ${visibleTxs.map(t => `
              <tr class="cursor-pointer hover:bg-blue-50/70" onclick="WarehouseModule.openTxPackagesModal(\'${t.tx_code}\')"><td class="font-mono text-xs font-bold text-blue-700 underline"><button type="button" onclick="event.stopPropagation(); WarehouseModule.openTxPackagesModal(\'${t.tx_code}\')" class="font-mono font-bold text-blue-700 underline hover:text-blue-900 cursor-pointer">${t.tx_code}</button></td>
                <td class="font-semibold">${t.lot_no}</td>
                <td>${t.part_code}</td>
                <td class="font-bold text-emerald-700">+${Number(t.qty).toLocaleString()}</td>
                <td>${t.operator}</td>
                <td class="text-xs text-slate-500">${t.created_at}</td>
              </tr>
            `).join("") || `<tr><td colspan="6" class="text-center text-slate-400 py-4">Chưa có phiếu nhập kho</td></tr>`}
          </tbody>
        </table>
      </div>
      ${this.stockInTxs.length > 15 ? `
        <div class="mt-2.5 flex items-center justify-between text-xs text-slate-500">
          <span>Đang hiển thị <strong>${visibleTxs.length}</strong> / ${this.stockInTxs.length} mục</span>
          <div class="flex gap-2">
            ${remainingTxs > 0 ? `
              <button type="button" onclick="WarehouseModule.loadMoreStockIn()" class="px-3.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold rounded-lg border border-blue-200">
                Xem thêm (+${nextStep} mục)
              </button>
            ` : ""}
            ${this.stockInLimit > 15 ? `
              <button type="button" onclick="WarehouseModule.collapseStockIn()" class="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg">
                Thu gọn
              </button>
            ` : ""}
          </div>
        </div>
      ` : ""}
    `;
  },

  onStockInPartChange() {
    const code = document.getElementById("inPartCode")?.value;
    const part = (this.cachedParts || []).find(p => p.part_code === code);
    if (!part) return;
    const boxQty = part.qty_per_box || (part.qty_per_bag * part.bags_per_box) || 100;
    const qtyInput = document.getElementById("inQty");
    if (qtyInput) qtyInput.value = boxQty;
    const hint = document.getElementById("inPartSpecHint");
    if (hint) {
      hint.innerHTML = `Quy cách: <strong>${part.qty_per_bag} pcs/bọc</strong> × <strong>${part.bags_per_box} bọc/thùng</strong> = <strong>${boxQty} pcs/thùng</strong> | Màu tem: <strong>${part.label_color}</strong>`;
    }
  },

  async submitStockIn(e) {
    e.preventDefault();
    try {
      const res = await ApiClient.request("/api/inventory/stock-in", {
        method: "POST",
        body: JSON.stringify({
          lot_no: document.getElementById("inLotNo").value,
          part_code: document.getElementById("inPartCode").value,
          qty: parseInt(document.getElementById("inQty").value, 10),
          location: document.getElementById("inLocation").value,
          qc_status: document.getElementById("inQcStatus").value,
          note: document.getElementById("inNote").value
        })
      });
      showToast(res.message);
      WarehouseModule.renderStockIn(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  // Tab: Quản lý xuất hàng & chế độ xuất
  // Tab: Quản lý xuất hàng & chế độ xuất (Lọc 2 chiều PO <-> LOTNO)
    // N?p kh?i Nh?p kho QR sau khi render xong giao di?n ch?nh
  async renderStockOut(container) {
    const [txsRes, invData, ordersRes] = await Promise.all([
      ApiClient.request("/api/inventory/transactions?tx_type=OUT"),
      ApiClient.request("/api/inventory/lots"),
      ApiClient.request("/api/orders")
    ]);
    this.stockOutTxs = Array.isArray(txsRes) ? txsRes : (txsRes.items || txsRes.data || []);
    this.stockOutLimit = 15;
    this.stockOutValidLots = (Array.isArray(invData.lots) ? invData.lots : []).filter(l => l.qty_available > 0);
    this.stockOutOrders = Array.isArray(ordersRes) ? ordersRes : (ordersRes.items || ordersRes.data || []);

    container.innerHTML = `
      
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="text-base font-bold text-slate-800 mb-4">Lập lệnh xuất hàng</h3>
          <form onsubmit="WarehouseModule.submitStockOut(event)" class="space-y-3">
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Chế độ xuất kho</label>
              <select id="outMode" class="w-full px-3 py-2 border rounded-lg text-sm bg-white">
                <option value="FIFO (Nhập trước xuất trước)">FIFO (Nhập trước xuất trước)</option>
                <option value="Chỉ định LOTNO">Chỉ định LOTNO cụ thể</option>
                <option value="Xuất gấp theo PO">Xuất gấp theo đơn hàng PO</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Đơn hàng / PO liên kết</label>
              <select id="outPo" onchange="WarehouseModule.onStockOutPoChange()" class="w-full px-3 py-2 border rounded-lg text-sm bg-white">
                <option value="">-- Xuất nội bộ / Không theo PO --</option>
                ${this.stockOutOrders.map(o => {
                  const remain = Math.max(0, o.order_qty - o.shipped_qty);
                  return `<option value="${o.po_number}">${o.po_number} | ${o.part_code} (Còn: ${remain.toLocaleString()} pcs) - ${o.customer_name}</option>`;
                }).join("")}
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Chọn lô hàng (LOTNO) *</label>
              <select id="outLotNo" required onchange="WarehouseModule.onStockOutLotChange()" class="w-full px-3 py-2 border rounded-lg text-sm bg-white">
                ${this.stockOutValidLots.map(l => `<option value="${l.lot_no}">${l.lot_no} (${l.part_code}${l.part_name ? ' - ' + l.part_name : ''} | Tồn: ${l.qty_available.toLocaleString()} | QC: ${l.qc_status})</option>`).join("")}
              </select>
              <div id="outMatchHint" class="mt-1.5 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5"></div>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Số lượng xuất (pcs) *</label>
              <input id="outQty" type="number" min="1" required value="200" class="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Ghi chú xuất hàng</label>
              <input id="outNote" placeholder="Biển số xe, người nhận..." class="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <button type="submit" class="w-full py-2.5 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-sm font-semibold">
              Xác nhận xuất kho
            </button>
          </form>
        </div>

        <div class="lg:col-span-2 bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 class="text-base font-bold text-slate-800">Danh sách phiếu xuất hàng (${this.stockOutTxs.length})</h3>
            <button type="button" onclick="WarehouseModule.exportStockOutCsv()" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold">
              Xuất Excel Phiếu Xuất
            </button>
          </div>
          <div id="stockOutHistoryArea"></div>
        </div>
      </div>
    `;

    this.onStockOutLotChange();
    this.renderStockOutTable();
  },

  onStockOutPoChange() {
    const poSel = document.getElementById("outPo");
    const lotSel = document.getElementById("outLotNo");
    const qtyInput = document.getElementById("outQty");
    const hint = document.getElementById("outMatchHint");
    if (!poSel || !lotSel) return;

    const poNum = poSel.value;
    const prevLot = lotSel.value;

    if (!poNum) {
      lotSel.innerHTML = (this.stockOutValidLots || []).map(l =>
        `<option value="${l.lot_no}">${l.lot_no} (${l.part_code}${l.part_name ? ' - ' + l.part_name : ''} | Tồn: ${l.qty_available.toLocaleString()} | QC: ${l.qc_status})</option>`
      ).join("");
      if (prevLot && Array.from(lotSel.options).some(o => o.value === prevLot)) {
        lotSel.value = prevLot;
      }
      this.onStockOutLotChange(true);
      return;
    }

    const po = (this.stockOutOrders || []).find(o => o.po_number === poNum);
    if (!po) return;

    const matchedLots = (this.stockOutValidLots || []).filter(
      l => (l.part_code || "").trim() === (po.part_code || "").trim()
    );

    if (matchedLots.length === 0) {
      lotSel.innerHTML = `<option value="">-- Không có LOTNO nào trong kho cho mã ${po.part_code} --</option>`;
      if (hint) {
        hint.innerHTML = `<span class="text-rose-600 font-semibold">Cảnh báo:</span> Không có lô hàng khả dụng nào thuộc mã <strong>${po.part_code}</strong> của đơn <strong>${po.po_number}</strong>.`;
      }
      return;
    }

    lotSel.innerHTML = matchedLots.map(l =>
      `<option value="${l.lot_no}">${l.lot_no} (${l.part_code}${l.part_name ? ' - ' + l.part_name : ''} | Tồn: ${l.qty_available.toLocaleString()} | QC: ${l.qc_status})</option>`
    ).join("");

    if (prevLot && matchedLots.some(l => l.lot_no === prevLot)) {
      lotSel.value = prevLot;
    }

    const activeLot = matchedLots.find(l => l.lot_no === lotSel.value) || matchedLots[0];
    const remainPo = Math.max(0, po.order_qty - po.shipped_qty);
    if (qtyInput && activeLot) {
      const suggestQty = remainPo > 0 ? Math.min(remainPo, activeLot.qty_available) : activeLot.qty_available;
      if (suggestQty > 0) qtyInput.value = suggestQty;
    }
    if (hint) {
      hint.innerHTML = `Khớp mã <strong>${po.part_code}</strong> • Có <strong>${matchedLots.length}</strong> lô khả dụng • PO còn cần giao: <strong>${remainPo.toLocaleString()} pcs</strong>`;
    }
  },

  onStockOutLotChange(skipPoFilter = false) {
    const lotSel = document.getElementById("outLotNo");
    const poSel = document.getElementById("outPo");
    const hint = document.getElementById("outMatchHint");
    if (!lotSel || !poSel) return;

    const lotNo = lotSel.value;
    const lot = (this.stockOutValidLots || []).find(l => l.lot_no === lotNo);
    const currentPo = poSel.value;

    if (!lot) {
      if (hint) hint.innerHTML = "";
      return;
    }

    const matchedOrders = (this.stockOutOrders || []).filter(
      o => (o.part_code || "").trim() === (lot.part_code || "").trim()
    );

    if (!skipPoFilter) {
      poSel.innerHTML = `<option value="">-- Xuất nội bộ / Không theo PO (${matchedOrders.length} PO khớp mã ${lot.part_code}) --</option>` +
        matchedOrders.map(o => {
          const remain = Math.max(0, o.order_qty - o.shipped_qty);
          return `<option value="${o.po_number}">${o.po_number} | ${o.part_code} (Còn: ${remain.toLocaleString()} pcs) - ${o.customer_name}</option>`;
        }).join("");

      if (currentPo && matchedOrders.some(o => o.po_number === currentPo)) {
        poSel.value = currentPo;
      }
    }

    const selectedPoObj = matchedOrders.find(o => o.po_number === poSel.value);
    if (hint) {
      if (selectedPoObj) {
        const remainPo = Math.max(0, selectedPoObj.order_qty - selectedPoObj.shipped_qty);
        hint.innerHTML = `Lô <strong>${lot.lot_no}</strong> (${lot.part_code}) • Tồn: <strong>${lot.qty_available.toLocaleString()} pcs</strong> • PO còn giao: <strong>${remainPo.toLocaleString()} pcs</strong>`;
      } else {
        hint.innerHTML = `Lô <strong>${lot.lot_no}</strong> • Mã hàng: <strong>${lot.part_code}</strong> • Tồn khả dụng: <strong>${lot.qty_available.toLocaleString()} pcs</strong> (${matchedOrders.length} PO phù hợp)`;
      }
    }
  },

  loadMoreStockOut() {
    this.stockOutLimit += 20;
    this.renderStockOutTable();
  },

  collapseStockOut() {
    this.stockOutLimit = 15;
    this.renderStockOutTable();
  },

  renderStockOutTable() {
    const area = document.getElementById("stockOutHistoryArea");
    if (!area) return;

    const visibleTxs = this.stockOutTxs.slice(0, this.stockOutLimit);
    const remainingTxs = Math.max(0, this.stockOutTxs.length - visibleTxs.length);
    const nextStep = Math.min(20, remainingTxs);

    area.innerHTML = `
      <div class="table-responsive border border-slate-200 rounded-lg">
        <table>
          <thead>
            <tr>
              <th>Mã phiếu</th>
              <th>Số LOTNO</th>
              <th>Số lượng</th>
              <th>Đơn hàng PO</th>
              <th>Chế độ xuất</th>
              <th>Thời gian</th>
            </tr>
          </thead>
          <tbody>
            ${visibleTxs.map(t => `
              <tr>
                <td class="font-mono text-xs font-bold text-orange-700"><button type="button" onclick="event.stopPropagation(); WarehouseModule.openTxPackagesModal(\'${t.tx_code}\')" class="font-mono font-bold text-blue-700 underline hover:text-blue-900 cursor-pointer">${t.tx_code}</button></td>
                <td class="font-semibold">${t.lot_no}</td>
                <td class="font-bold text-orange-700">-${Number(t.qty).toLocaleString()}</td>
                <td>${t.po_number || '-'}</td>
                <td class="text-xs">${t.export_mode}</td>
                <td class="text-xs text-slate-500">${t.created_at}</td>
                <td>
                  <button type="button" onclick="event.stopPropagation(); WarehouseModule.printDeliveryNote('${t.tx_code}')" class="px-2.5 py-1 bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 rounded text-xs font-semibold whitespace-nowrap">
                    In phiếu
                  </button>
                </td>
              </tr>
            `).join("") || `<tr><td colspan="6" class="text-center text-slate-400 py-4">Chưa có phiếu xuất hàng</td></tr>`}
          </tbody>
        </table>
      </div>
      ${this.stockOutTxs.length > 15 ? `
        <div class="mt-2.5 flex items-center justify-between text-xs text-slate-500">
          <span>Đang hiển thị <strong>${visibleTxs.length}</strong> / ${this.stockOutTxs.length} mục</span>
          <div class="flex gap-2">
            ${remainingTxs > 0 ? `
              <button type="button" onclick="WarehouseModule.loadMoreStockOut()" class="px-3.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold rounded-lg border border-blue-200">
                Xem thêm (+${nextStep} mục)
              </button>
            ` : ""}
            ${this.stockOutLimit > 15 ? `
              <button type="button" onclick="WarehouseModule.collapseStockOut()" class="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg">
                Thu gọn
              </button>
            ` : ""}
          </div>
        </div>
      ` : ""}
    `;
  },

  exportInventoryCsv() {
    const today = new Date().toISOString().slice(0, 10);
    const headers = ["Số LOTNO", "Mã sản phẩm", "Tên linh kiện", "Màu tem", "Tổng nhập", "Tồn khả dụng", "Hàng hỏng", "Vị trí kệ", "Trạng thái QC"];
    const rows = (this.inventoryLots || []).map(l => [
      l.lot_no, l.part_code, l.part_name || "", l.label_color || "",
      l.qty_in, l.qty_available, l.qty_damaged, l.location, l.qc_status
    ]);
    exportCsvReport(`NISSEI_TonKho_${today}.csv`, headers, rows);
  },

  exportStockOutCsv() {
    const today = new Date().toISOString().slice(0, 10);
    const headers = ["Mã phiếu", "Số LOTNO", "Mã sản phẩm", "Số lượng xuất", "Đơn hàng PO", "Chế độ xuất", "Người xuất", "Ghi chú", "Thời gian"];
    const rows = (this.stockOutTxs || []).map(t => [
      t.tx_code, t.lot_no, t.part_code, t.qty, t.po_number || "",
      t.export_mode, t.operator || "", t.note || "", t.created_at
    ]);
    exportCsvReport(`NISSEI_PhieuXuatKho_${today}.csv`, headers, rows);
  },

  async printDeliveryNote(txCode) {
    const tx = (this.stockOutTxs || []).find(x => x.tx_code === txCode);
    if (!tx) return;
    const po = (this.stockOutOrders || []).find(o => o.po_number === tx.po_number) || {};
    const lot = (this.stockOutValidLots || []).find(l => l.lot_no === tx.lot_no) || {};
    let relatedLabels = [];
    try {
      const trace = await ApiClient.request(`/api/inventory/trace?q=${encodeURIComponent(tx.lot_no)}`);
      relatedLabels = (trace.labels || []).filter(lb => lb.lot_no === tx.lot_no);
    } catch {}

    const win = window.open("", "_blank", "width=780,height=850");
    if (!win) {
      showToast("Vui lòng cho phép cửa sổ bật lên (Pop-up) để in phiếu!", true);
      return;
    }
    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>Phiếu Xuất Kho - ${tx.tx_code}</title>
        <script src="https://cdn.tailwindcss.com"></script>
        <style>@media print { body { margin: 0; padding: 10mm; } }</style>
      </head>
      <body class="bg-white text-slate-900 p-6 font-sans">
        <div class="border-2 border-slate-900 p-6 max-w-2xl mx-auto">
          <div class="flex justify-between items-start border-b-2 border-slate-900 pb-3 mb-4">
            <div>
              <div class="text-sm font-extrabold uppercase">NISSEI TECHNOLOGY VIET NAM LTD</div>
              <div class="text-xs text-slate-600">Finished Goods Warehouse & Quality Control System</div>
            </div>
            <div class="text-right">
              <div class="text-base font-extrabold text-orange-700">PHIẾU XUẤT KHO / DELIVERY NOTE</div>
              <div class="text-xs font-mono font-bold">Số phiếu: ${tx.tx_code}</div>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3 text-xs mb-4 bg-slate-50 p-3 border border-slate-300">
            <div><strong>Khách hàng:</strong> ${po.customer_name || "Xuất nội bộ / Chỉ định"}</div>
            <div><strong>Đơn hàng (PO):</strong> ${tx.po_number || "-"}</div>
            <div><strong>Chế độ xuất:</strong> ${tx.export_mode}</div>
            <div><strong>Thời gian xuất:</strong> ${tx.created_at}</div>
            <div class="col-span-2"><strong>Ghi chú giao hàng:</strong> ${tx.note || "Không có"}</div>
          </div>

          <table class="w-full border-collapse border border-slate-900 text-xs mb-4">
            <thead>
              <tr class="bg-slate-100">
                <th class="border border-slate-900 px-2 py-1.5 text-left">Số LOTNO</th>
                <th class="border border-slate-900 px-2 py-1.5 text-left">Mã sản phẩm</th>
                <th class="border border-slate-900 px-2 py-1.5 text-left">Tên linh kiện</th>
                <th class="border border-slate-900 px-2 py-1.5 text-right">Số lượng xuất</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td class="border border-slate-900 px-2 py-2 font-mono font-bold">${tx.lot_no}</td>
                <td class="border border-slate-900 px-2 py-2 font-bold">${tx.part_code}</td>
                <td class="border border-slate-900 px-2 py-2">${po.part_name || lot.part_name || "-"}</td>
                <td class="border border-slate-900 px-2 py-2 text-right font-extrabold text-sm">${Number(tx.qty).toLocaleString()} PCS</td>
              </tr>
            </tbody>
          </table>

          <div class="text-xs mb-6">
            <div class="font-bold mb-1">Tem bọc / Tem thùng đã phát hành cho lô ${tx.lot_no} (${relatedLabels.length} tem):</div>
            <div class="border border-slate-300 p-2 bg-slate-50 font-mono text-[11px]">
              ${relatedLabels.length ? relatedLabels.map(lb => `${lb.label_code} (${lb.label_type}: ${lb.qty} pcs)`).join(" | ") : "Chưa ghi nhận mã tem riêng trên hệ thống"}
            </div>
          </div>

          <div class="grid grid-cols-3 gap-4 text-center text-xs pt-4 border-t border-slate-300">
            <div>
              <div class="font-bold">Người lập phiếu</div>
              <div class="mt-10 font-semibold">${tx.operator || "NV Kho"}</div>
            </div>
            <div>
              <div class="font-bold">Kiểm soát OQC</div>
              <div class="mt-10 text-slate-400">(Ký & ghi rõ họ tên)</div>
            </div>
            <div>
              <div class="font-bold">Người nhận hàng / Lái xe</div>
              <div class="mt-10 text-slate-400">(Ký & ghi rõ họ tên)</div>
            </div>
          </div>
        </div>
        <script>setTimeout(() => window.print(), 450);</script>
      </body>
      </html>
    `);
    win.document.close();
  },

  async submitStockOut(e) {
    e.preventDefault();
    try {
      const res = await ApiClient.request("/api/inventory/stock-out", {
        method: "POST",
        body: JSON.stringify({
          lot_no: document.getElementById("outLotNo").value,
          qty: parseInt(document.getElementById("outQty").value, 10),
          po_number: document.getElementById("outPo").value,
          export_mode: document.getElementById("outMode").value,
          note: document.getElementById("outNote").value
        })
      });
      showToast(res.message);
      this.renderStockOut(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  // Tab: Hàng hỏng & nhập lại kho
  async renderDamaged(container) {
    const [items, invData] = await Promise.all([
      ApiClient.request("/api/inventory/damaged"),
      ApiClient.request("/api/inventory/lots")
    ]);

    container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="text-base font-bold text-slate-800 mb-4">Báo cáo hàng hỏng cần làm lại</h3>
          <form onsubmit="WarehouseModule.submitDamaged(event)" class="space-y-3">
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Số LOTNO phát sinh lỗi *</label>
              <select id="dmgLotNo" class="w-full px-3 py-2 border rounded-lg text-sm bg-white">
                ${invData.lots.map(l => `<option value="${l.lot_no}">${l.lot_no} (${l.part_code} - Tồn: ${l.qty_available})</option>`).join("")}
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Số lượng hàng hỏng (pcs) *</label>
              <input id="dmgQty" type="number" min="1" required value="10" class="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Nguyên nhân hư hỏng *</label>
              <input id="dmgReason" required placeholder="VD: Bẹp vỏ thùng, xước đầu nối..." class="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <button type="submit" class="w-full py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-sm font-semibold">
              Ghi nhận hàng hỏng
            </button>
          </form>
        </div>

        <div class="lg:col-span-2 bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="text-base font-bold text-slate-800 mb-3">Theo dõi làm lại (Rework) & Nhập lại kho</h3>
          <div class="table-responsive border border-slate-200 rounded-lg">
            <table>
              <thead>
                <tr>
                  <th>Mã phiếu</th>
                  <th>Số LOTNO</th>
                  <th>SL Hỏng</th>
                  <th>Đã nhập lại</th>
                  <th>Lý do lỗi</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                ${items.map(item => {
                  const remain = item.qty_damaged - item.qty_reworked;
                  return `
                  <tr>
                    <td class="font-mono text-xs font-bold">${item.case_code}</td>
                    <td class="font-semibold">${item.lot_no}</td>
                    <td class="text-rose-600 font-bold">${item.qty_damaged}</td>
                    <td class="text-emerald-600 font-bold">${item.qty_reworked}</td>
                    <td class="text-xs">${item.defect_reason}</td>
                    <td><span class="badge ${remain === 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">${item.status}</span></td>
                    <td>
                      ${remain > 0 ? `<button onclick="WarehouseModule.reworkReturn(${item.id}, ${remain})" class="px-2.5 py-1 bg-emerald-600 text-white rounded text-xs font-medium hover:bg-emerald-700">Nhập lại (${remain})</button>` : '<span class="text-xs text-slate-400">Hoàn tất</span>'}
                    </td>
                  </tr>
                `}).join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  },

  async submitDamaged(e) {
    e.preventDefault();
    try {
      const res = await ApiClient.request("/api/inventory/damaged", {
        method: "POST",
        body: JSON.stringify({
          lot_no: document.getElementById("dmgLotNo").value,
          part_code: "",
          qty_damaged: parseInt(document.getElementById("dmgQty").value, 10),
          defect_reason: document.getElementById("dmgReason").value
        })
      });
      showToast(res.message);
      this.renderDamaged(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  async reworkReturn(caseId, maxQty) {
    const val = prompt(`Nhập số lượng hàng đã làm lại đạt chuẩn để nhập lại kho (Tối đa ${maxQty} pcs):`, maxQty);
    if (!val) return;
    try {
      const res = await ApiClient.request("/api/inventory/damaged/rework-return", {
        method: "POST",
        body: JSON.stringify({ case_id: caseId, qty_reworked: parseInt(val, 10) })
      });
      showToast(res.message);
      this.renderDamaged(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  }

  ,async mountQrPanels() {
    try {
      const inMount = document.getElementById("qrStockInMount");
      if (inMount && typeof PackagesModule !== "undefined") {
        const cartons = await ApiClient.request("/api/packages/list?package_type=CARTON").catch(() => []);
        inMount.innerHTML = PackagesModule.renderInboundQrCard(cartons);
      }
      const outMount = document.getElementById("qrStockOutMount");
      if (outMount && typeof PackagesModule !== "undefined") {
        const [cartons, ordersRes] = await Promise.all([
          ApiClient.request("/api/packages/list?package_type=CARTON").catch(() => []),
          ApiClient.request("/api/orders").catch(() => ({ orders: [] }))
        ]);
        const orders = Array.isArray(ordersRes) ? ordersRes : (ordersRes.orders || []);
        outMount.innerHTML = PackagesModule.renderOutboundQrCard(cartons, orders);
      }
    } catch (e) {
      console.warn("QR Panel mount warning:", e);
    }
  }
  ,async openTxPackagesModal(txCode) {
    try {
      const data = await ApiClient.request(`/api/inventory/tx-packages/${encodeURIComponent(txCode)}`);
      const tx = data.transaction;
      const cartons = data.cartons || [];
      if (typeof LabelsPoModule !== "undefined" && (!LabelsPoModule.cachedParts || LabelsPoModule.cachedParts.length === 0)) {
        LabelsPoModule.cachedParts = await ApiClient.getPackagingParts().catch(() => []);
      }

      let modal = document.getElementById("txPackagesModal");
      if (!modal) {
        modal = document.createElement("div");
        modal.id = "txPackagesModal";
        modal.className = "fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4";
        document.body.appendChild(modal);
      }
      modal.classList.remove("hidden");

      const buildLabelCard = (labelCode, labelType, lotNo, partCode, qty, createdAt) => {
        if (typeof LabelsPoModule !== "undefined" && LabelsPoModule.buildStandardLabelHtml) {
          return LabelsPoModule.buildStandardLabelHtml({
            label_code: labelCode,
            label_type: labelType,
            lot_no: lotNo,
            part_code: partCode,
            qty: qty,
            printed_at: createdAt
          });
        }
        const qrImg = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(labelCode)}`;
        return `<div class="p-3 border rounded bg-white text-center"><img src="${qrImg}" class="mx-auto"/><div class="font-mono font-bold text-xs mt-1">${labelCode}</div></div>`;
      };

      const cardsHtml = `<div id="txPrintableLabelsArea" class="space-y-6">
        ${cartons.map((c, idx) => `
          <div class="p-4 rounded-2xl border-2 border-slate-300 bg-slate-100/90 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 pb-2">
              <span class="font-extrabold text-sm text-slate-900">THÙNG #${idx + 1}: <span class="font-mono text-blue-700">${c.carton_qr}</span> (${Number(c.total_qty).toLocaleString()} pcs • ${(c.bags || []).length} bọc)</span>
              <span class="badge bg-emerald-100 text-emerald-800">${c.carton_status}</span>
            </div>
            <div>
              <div class="text-xs font-bold text-slate-700 mb-2">1. Tem chuẩn Thùng (CARTON BOX) kèm mã QR của thùng:</div>
              ${buildLabelCard(c.carton_qr, "BOX", tx.lot_no, c.part_code, c.total_qty, tx.created_at)}
            </div>
            <div>
              <div class="text-xs font-bold text-slate-700 mb-2">2. Danh sách Tem chuẩn các Bọc (INNER BAG) bên trong thùng (${(c.bags || []).length} bọc):</div>
              <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                ${(c.bags || []).map(b => `
                  <div>${buildLabelCard(b.bag_qr, "BAG", b.lot_no || tx.lot_no, c.part_code, b.quantity, tx.created_at)}</div>
                `).join("")}
              </div>
            </div>
          </div>
        `).join("")}
      </div>`;

      modal.innerHTML = `
        <div class="bg-white w-full max-w-5xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
          <div class="p-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
            <div>
              <div class="font-mono font-bold text-sm">Tem chuẩn &amp; QR Thùng / Bọc — Phiếu ${tx.tx_code} (${tx.tx_type === 'IN' ? 'NHẬP KHO' : 'XUẤT KHO'})</div>
              <div class="text-xs text-slate-300">LOTNO: <b>${tx.lot_no}</b> | Mã hàng: <b>${tx.part_code}</b> | Tổng SL: <b>${Number(tx.qty).toLocaleString()} pcs</b></div>
            </div>
            <div class="flex items-center gap-2">
              <button type="button" onclick="WarehouseModule.printTxStandardLabels()" class="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold">
                In toàn bộ tem phiếu này
              </button>
              <button type="button" onclick="document.getElementById('txPackagesModal').classList.add('hidden')" class="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold">
                Đóng
              </button>
            </div>
          </div>
          <div class="p-4 overflow-y-auto bg-slate-50">
            ${cardsHtml}
          </div>
        </div>
      `;
    } catch (err) {
      showToast(err.message, true);
    }
  }

  ,printTxStandardLabels() {
    const area = document.getElementById("txPrintableLabelsArea");
    if (!area) return;
    const win = window.open("", "_blank", "width=900,height=700");
    if (!win) return;
    win.document.write(`
      <html>
        <head>
          <title>In Tem Chuẩn Theo Phiếu Kho</title>
          <script src="https://cdn.tailwindcss.com"></script>
          <style>@media print { .no-print { display:none; } body { background: #fff; } }</style>
        </head>
        <body class="p-4 space-y-4">
          ${area.innerHTML}
          <script>setTimeout(() => window.print(), 700);</script>
        </body>
      </html>
    `);
    win.document.close();
  }
};
