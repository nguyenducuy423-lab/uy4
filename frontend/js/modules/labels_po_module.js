const LabelsPoModule = {
  // Tab: Tem bọc / Tem thùng
  async renderLabels(container) {
    const labels = await ApiClient.request("/api/labels");
    container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="text-base font-bold text-slate-800 mb-4">Tạo & In tem bọc / tem thùng</h3>
          <form onsubmit="LabelsPoModule.createLabel(event)" class="space-y-3">
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Loại tem *</label>
              <select id="lblType" class="w-full px-3 py-2 border rounded-lg text-sm bg-white">
                <option value="BAG">Tem bọc (Inner Bag Label)</option>
                <option value="BOX">Tem thùng (Outer Carton Box)</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Số LOTNO *</label>
              <input id="lblLot" required value="LOT261128-01" class="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Mã sản phẩm *</label>
              <select id="lblPart" class="w-full px-3 py-2 border rounded-lg text-sm bg-white">
                <option value="NS-CBL-101">NS-CBL-101 (Màu tem: Xanh dương)</option>
                <option value="NS-HRN-205">NS-HRN-205 (Màu tem: Xanh lá)</option>
                <option value="NS-CON-309">NS-CON-309 (Màu tem: Vàng)</option>
                <option value="NS-WIR-412">NS-WIR-412 (Màu tem: Đỏ)</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Số lượng đóng gói (pcs) *</label>
              <input id="lblQty" type="number" min="1" required value="100" class="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <button type="submit" class="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-sm font-semibold">
              Phát hành tem mã vạch
            </button>
          </form>
        </div>

        <div class="lg:col-span-2 bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="text-base font-bold text-slate-800 mb-3">Danh sách Tem bọc & Tem thùng đang lưu hành (${labels.length})</h3>
          <div class="table-responsive border border-slate-200 rounded-lg">
            <table>
              <thead>
                <tr>
                  <th>Mã tem</th>
                  <th>Loại</th>
                  <th>Số LOTNO</th>
                  <th>Mã hàng</th>
                  <th>Số lượng</th>
                  <th>Màu tem</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                ${labels.map(l => `
                  <tr>
                    <td class="font-mono text-xs font-bold text-blue-700">${l.label_code}</td>
                    <td><span class="badge ${l.label_type === 'BOX' ? 'bg-purple-100 text-purple-800' : 'bg-sky-100 text-sky-800'}">${l.label_type === 'BOX' ? 'Tem thùng' : 'Tem bọc'}</span></td>
                    <td class="font-semibold">${l.lot_no}</td>
                    <td>${l.part_code}</td>
                    <td class="font-bold">${l.qty} pcs</td>
                    <td>${l.label_color}</td>
                    <td>
                      <button onclick="LabelsPoModule.deleteLabel(${l.id}, '${l.label_code}')" class="px-2.5 py-1 bg-rose-50 text-rose-700 border border-rose-200 rounded text-xs font-medium hover:bg-rose-100">
                        Hủy tem
                      </button>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  },

  async createLabel(e) {
    e.preventDefault();
    try {
      const res = await ApiClient.request("/api/labels", {
        method: "POST",
        body: JSON.stringify({
          label_type: document.getElementById("lblType").value,
          lot_no: document.getElementById("lblLot").value,
          part_code: document.getElementById("lblPart").value,
          qty: parseInt(document.getElementById("lblQty").value, 10)
        })
      });
      showToast(res.message);
      this.renderLabels(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  async deleteLabel(id, code) {
    const reason = prompt(`Nhập lý do hủy tem ${code}:`, "In sai thông tin số lượng / rách tem");
    if (!reason) return;
    try {
      const res = await ApiClient.request(`/api/labels/${id}/delete`, {
        method: "POST",
        body: JSON.stringify({ reason })
      });
      showToast(res.message);
      this.renderLabels(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  // Tab: Tem đã xóa
  async renderDeletedLabels(container) {
    const rows = await ApiClient.request("/api/deleted-labels");
    container.innerHTML = `
      <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
        <h3 class="text-base font-bold text-slate-800 mb-1">Nhật ký Tem đã xóa (Audit Trail)</h3>
        <p class="text-xs text-slate-500 mb-4">Lưu vết toàn bộ tem bọc / tem thùng bị hủy để chống thất thoát và truy xuất kiểm toán</p>
        <div class="table-responsive border border-slate-200 rounded-lg">
          <table>
            <thead>
              <tr>
                <th>Mã tem đã hủy</th>
                <th>Loại tem</th>
                <th>Số LOTNO</th>
                <th>Mã sản phẩm</th>
                <th>SL trên tem</th>
                <th>Lý do hủy</th>
                <th>Người hủy</th>
                <th>Thời gian hủy</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(r => `
                <tr>
                  <td class="font-mono text-xs font-bold text-rose-700">${r.label_code}</td>
                  <td>${r.label_type === 'BOX' ? 'Tem thùng' : 'Tem bọc'}</td>
                  <td>${r.lot_no}</td>
                  <td>${r.part_code}</td>
                  <td>${r.qty} pcs</td>
                  <td class="text-rose-700 font-medium">${r.delete_reason}</td>
                  <td>${r.deleted_by}</td>
                  <td class="text-xs text-slate-500">${r.deleted_at}</td>
                </tr>
              `).join("") || `<tr><td colspan="8" class="text-center py-4 text-slate-400">Chưa có tem bị xóa</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  // Tab: Đơn hàng / PO / Khách hàng
async renderOrders(container) {
    const user = ApiClient.getUser();
    const canAdd = user && (user.role === "admin" || user.role === "warehouse");

    const [ordersRes, partsRes] = await Promise.all([
      ApiClient.request("/api/orders"),
      canAdd ? ApiClient.getPackagingParts().catch(() => []) : Promise.resolve([])
    ]);

    const orders = Array.isArray(ordersRes)
      ? ordersRes
      : (ordersRes.items || ordersRes.data || []);

    const parts = Array.isArray(partsRes)
      ? partsRes
      : (partsRes.items || partsRes.data || []);

    const poPartOptionsHtml = parts.length
      ? parts
          .map((item) => {
            const code = (item.part_code || "").trim();
            const name = (item.part_name || "").trim();
            return `<option value="${code}">${name ? `${code} - ${name}` : code}</option>`;
          })
          .join("")
      : `<option value="">-- Không có mã sản phẩm --</option>`;

    container.innerHTML = `
      <div class="space-y-5">
        ${canAdd ? `
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="text-base font-bold text-slate-800 mb-3">Thêm đơn hàng / PO khách hàng mới</h3>
          <form onsubmit="LabelsPoModule.createOrder(event)" class="grid grid-cols-1 md:grid-cols-5 gap-3">
            <input id="poNum" required placeholder="Số PO (VD: PO-2026-9901)" class="px-3 py-2 border rounded-lg text-sm" />
            <input id="poCust" required placeholder="Tên khách hàng" class="px-3 py-2 border rounded-lg text-sm" />
            <select id="poPart" required class="px-3 py-2 border rounded-lg text-sm bg-white">
              ${poPartOptionsHtml}
            </select>
            <input id="poQty" type="number" min="1" required placeholder="Số lượng đặt" class="px-3 py-2 border rounded-lg text-sm" />
            <div class="flex gap-2">
              <input id="poDue" type="date" required value="2026-12-25" class="flex-1 px-3 py-2 border rounded-lg text-sm" />
              <button type="submit" class="px-4 py-2 bg-blue-700 text-white rounded-lg text-sm font-semibold whitespace-nowrap">Thêm PO</button>
            </div>
          </form>
        </div>` : ""}

        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="text-base font-bold text-slate-800 mb-3">Danh sách Đơn hàng / PO & Tiến độ giao hàng</h3>
          <div class="table-responsive border border-slate-200 rounded-lg">
            <table>
              <thead>
                <tr>
                  <th>Số PO</th>
                  <th>Khách hàng</th>
                  <th>Mã hàng</th>
                  <th>SL Đặt</th>
                  <th>Đã giao</th>
                  <th>Tiến độ</th>
                  <th>Hạn giao</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                ${orders.map(o => {
                  const pct = Math.min(100, Math.round((o.shipped_qty / o.order_qty) * 100));
                  return `
                  <tr>
                    <td class="font-bold text-blue-700">${o.po_number}</td>
                    <td class="font-medium">${o.customer_name}</td>
                    <td>${o.part_code}</td>
                    <td class="font-semibold">${o.order_qty.toLocaleString()}</td>
                    <td class="text-emerald-700 font-bold">${o.shipped_qty.toLocaleString()}</td>
                    <td>
                      <div class="w-28 bg-slate-200 rounded-full h-2">
                        <div class="bg-blue-600 h-2 rounded-full" style="width:${pct}%"></div>
                      </div>
                      <span class="text-[11px] text-slate-500">${pct}%</span>
                    </td>
                    <td class="text-xs">${o.due_date}</td>
                    <td><span class="badge ${pct === 100 ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'}">${o.status}</span></td>
                  </tr>
                `}).join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  },
  

  async createOrder(e) {
    e.preventDefault();
    try {
      const res = await ApiClient.request("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          po_number: document.getElementById("poNum").value,
          customer_name: document.getElementById("poCust").value,
          part_code: document.getElementById("poPart").value,
          order_qty: parseInt(document.getElementById("poQty").value, 10),
          due_date: document.getElementById("poDue").value
        })
      });
      showToast(res.message);
      this.renderOrders(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  }
};
