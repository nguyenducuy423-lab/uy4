const LabelsPoModule = {
  cachedParts: [],
  cachedLabels: [],
  labelLimit: 15,

  // Trích xuất thông tin phụ từ trường notes (Form: ... | Model: ... | Tem bọc: ... | Tem thùng: ... | LOT: ...)
  parseMasterNotes(notes) {
    const info = { form: "", model: "", sizeBag: "", sizeBox: "", lotFmt: "" };
    if (!notes) return info;
    notes.split("|").forEach(seg => {
      const s = seg.trim();
      if (s.startsWith("Form:")) info.form = s.replace("Form:", "").trim();
      else if (s.startsWith("Model:")) info.model = s.replace("Model:", "").trim();
      else if (s.startsWith("Tem bọc:")) info.sizeBag = s.replace("Tem bọc:", "").trim();
      else if (s.startsWith("Tem thùng:")) info.sizeBox = s.replace("Tem thùng:", "").trim();
      else if (s.startsWith("LOT:")) info.lotFmt = s.replace("LOT:", "").trim();
    });
    return info;
  },

  // Định dạng ngày sản xuất / LOT NO theo quy cách từng khách hàng (yymdd hoặc dd-mm-yyyy)
  formatLotPreview(lotRaw, lotFmt) {
    const clean = (lotRaw || "").trim();
    if (!clean) return "";
    if (lotFmt && lotFmt.toLowerCase().includes("yymdd")) {
      const m = clean.match(/(\d{2})(\d{2})(\d{2})/);
      if (m) {
        const yy = m[1];
        const mm = parseInt(m[2], 10);
        const dd = m[3];
        const monthCode = mm === 10 ? "X" : (mm === 11 ? "Y" : (mm === 12 ? "Z" : String(mm)));
        return `${yy}${monthCode}${dd}`;
      }
    }
    return clean;
  },

  // Vẽ SVG mã vạch Code-128 giả lập sắc nét cho phiếu in tem
  buildBarcodeSvg(codeText, width = 220, height = 38) {
    const str = String(codeText || "NISSEI-WMS");
    let bars = "";
    let x = 0;
    let totalBarW = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      const w1 = (ch % 3) + 1;
      const g1 = ((ch >> 2) % 2) + 1;
      const w2 = ((ch >> 4) % 3) + 1;
      const g2 = ((ch >> 5) % 2) + 1;
      bars += `<rect x="${x}" y="3" width="${w1}" height="${height - 15}" fill="#0f172a"/>`;
      x += w1 + g1;
      bars += `<rect x="${x}" y="3" width="${w2}" height="${height - 15}" fill="#0f172a"/>`;
      totalBarW = x + w2;
      x += w2 + g2;
    }
    const padX = 8;
    const minTextW = str.length * 5.8;
    const innerW = Math.max(totalBarW, minTextW);
    const svgW = Math.ceil(innerW + padX * 2);
    const offsetX = ((svgW - totalBarW) / 2).toFixed(1);
    return `
      <svg width="${svgW}" height="${height}" viewBox="0 0 ${svgW} ${height}" xmlns="http://www.w3.org/2000/svg" class="mx-auto" style="display:block;margin:0 auto;max-width:100%;height:auto;max-height:${height}px;">
        <rect x="0" y="0" width="${svgW}" height="${height}" fill="#ffffff" rx="2"/>
        <g transform="translate(${offsetX}, 0)">${bars}</g>
        <text x="${svgW / 2}" y="${height - 2}" text-anchor="middle" font-family="monospace" font-size="9" font-weight="bold" fill="#0f172a">${str}</text>
      </svg>
    `;
  },

  // Tạo HTML phiếu tem chuẩn form thực tế theo từng khách hàng (NIKON / LENS / NEX+MBX)
  buildStandardLabelHtml(labelObj) {
    const part = (this.cachedParts || []).find(p => p.part_code === labelObj.part_code) || {};
    const meta = this.parseMasterNotes(labelObj.notes || part.notes || "");
    const customer = (labelObj.customer_code || part.customer_code || "SONY").toUpperCase();
    const partName = labelObj.part_name || part.part_name || labelObj.part_code;
    const colorName = labelObj.label_color || part.label_color || "Giấy phòng sạch";
    const colorHex = labelObj.color_hex || part.color_hex || "#f8fafc";
    const isBox = labelObj.label_type === "BOX";
    const formType = (meta.form || (customer === "NIKON" ? "NIKON" : (partName.includes("VF ") || partName.includes("LOUPE") ? "LENS" : "NEX+MBX"))).toUpperCase();
    const sizeSpec = isBox ? (meta.sizeBox || "1/4 tờ A4 dọc = 105 × 148.5 mm") : (meta.sizeBag || "1/6 tờ A4 dọc = 105 × 99 mm");
    const todayStr = (labelObj.printed_at || new Date().toISOString().slice(0, 10)).slice(0, 10).split("-").reverse().join("-");
    const formattedLot = this.formatLotPreview(labelObj.lot_no, meta.lotFmt);
    const qrPayload = `${labelObj.part_code}-${formattedLot}-1`;
    const actualCode = labelObj.label_code || qrPayload;
    const barcodeSvg = this.buildBarcodeSvg(actualCode, 185, 34);
    const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=96x96&data=${encodeURIComponent(actualCode)}`;
    const qrBadgeHtml = `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:6px;padding:4px 6px;border:1px dashed #334155;background:#fff;"><div><div style="font-size:9px;font-weight:bold;color:#475569;">MÃ QR ${isBox ? "THÙNG (CARTON)" : "BỌC (BAG)"}</div><div style="font-family:monospace;font-size:10px;font-weight:bold;word-break:break-all;">${actualCode}</div></div><img src="${qrImgUrl}" alt="QR" style="width:62px;height:62px;flex-shrink:0;" /></div>`;

    // Xác định màu nền giấy tem nhạt dễ đọc chữ đen khi in
    const paperBgMap = {
      "#15803d": "#dcfce7", // Xanh lá cây đậm -> nền xanh lá in
      "#4ade80": "#ecfdf5", // Xanh lá nhạt / xanh cốm
      "#38bdf8": "#e0f2fe", // Xanh da trời / xanh nhạt
      "#2563eb": "#dbeafe", // Xanh dương / xanh lam
      "#eab308": "#fef9c3", // Vàng
      "#fb7185": "#ffe4e6", // Hồng cam
      "#ec4899": "#fce7f3", // Hồng
      "#f97316": "#ffedd5", // Cam
      "#c084fc": "#f3e8ff", // Tím nhạt
      "#9333ea": "#f3e8ff", // Tím
      "#e2e8f0": "#f8fafc", // Giấy phòng sạch
      "#f1f5f9": "#ffffff", // Giấy trắng
    };
    const paperBg = paperBgMap[colorHex.toLowerCase()] || "#ffffff";

    // FORM 1: NIKON
    if (formType.includes("NIKON")) {
      return `
        <div class="label-sheet mx-auto border-2 border-slate-900 text-slate-950 p-3 shadow-md" style="background:${paperBg}; max-width: 440px; font-family: Arial, sans-serif;">
          <div class="flex items-center justify-between border-b-2 border-slate-900 pb-1.5 mb-2">
            <div>
              <div class="text-xs font-extrabold tracking-wide">NISSEI TECHNOLOGY VIET NAM LTD</div>
              <div class="text-[10px] font-semibold text-slate-700">FORM: NIKON • ${isBox ? "TEM THÙNG (CARTON BOX)" : "TEM BỌC (INNER BAG)"}</div>
            </div>
            <span class="px-2 py-0.5 border border-slate-900 text-[10px] font-bold bg-white/80">${colorName}</span>
          </div>
          <table class="w-full border-collapse border border-slate-900 text-xs bg-white/75">
            <tr>
              <td class="border border-slate-900 px-2 py-1 font-bold w-1/3 bg-slate-900/5">MODEL NAME</td>
              <td class="border border-slate-900 px-2 py-1 font-extrabold text-sm">${meta.model || "NIKON MODEL"}</td>
            </tr>
            <tr>
              <td class="border border-slate-900 px-2 py-1 font-bold bg-slate-900/5">PART NO</td>
              <td class="border border-slate-900 px-2 py-1 font-mono font-extrabold text-sm">${labelObj.part_code}</td>
            </tr>
            <tr>
              <td class="border border-slate-900 px-2 py-1 font-bold bg-slate-900/5">PART NAME</td>
              <td class="border border-slate-900 px-2 py-1 font-bold">${partName}</td>
            </tr>
            <tr>
              <td class="border border-slate-900 px-2 py-1 font-bold bg-slate-900/5">LOT NO / DATE</td>
              <td class="border border-slate-900 px-2 py-1 font-mono font-bold">${formattedLot} <span class="text-[10px] font-normal text-slate-600">(${todayStr})</span></td>
            </tr>
            <tr>
              <td class="border border-slate-900 px-2 py-1 font-bold bg-slate-900/5">QUANTITY</td>
              <td class="border border-slate-900 px-2 py-1 font-extrabold text-base">${Number(labelObj.qty).toLocaleString()} PCS</td>
            </tr>
            <tr>
              <td class="border border-slate-900 px-2 py-1 font-bold bg-slate-900/5">MAKER / ORIGIN</td>
              <td class="border border-slate-900 px-2 py-1 font-bold">NTV — MADE IN VIETNAM</td>
            </tr>
          </table>
          <div class="mt-2 pt-1.5 border-t border-slate-900 flex items-center justify-between gap-2">
            <div class="text-[10px] leading-tight">
              <div><strong>Quy cách:</strong> ${sizeSpec}</div>
              <div><strong>QR Box:</strong> <span class="font-mono">${qrPayload}</span></div>
            </div>
            <div class="border border-slate-900 px-2.5 py-1 text-center bg-white">
              <div class="text-[9px] font-bold">${isBox ? "OQC" : "PQC"}</div>
              <div class="text-[10px] font-extrabold text-emerald-700">PASS</div>
            </div>
          </div>
          <div class="mt-2"><div class="flex justify-center my-1.5">${barcodeSvg}</div>${qrBadgeHtml}</div>
        </div>
      `;
    }

    // FORM 2: LENS (SONY VF / LENS)
    if (formType.includes("LENS")) {
      return `
        <div class="label-sheet mx-auto border-2 border-slate-900 text-slate-950 p-3 shadow-md" style="background:${paperBg}; max-width: 440px; font-family: Arial, sans-serif;">
          <div class="flex items-center justify-between border-b-2 border-slate-900 pb-1.5 mb-2">
            <div class="text-xs font-extrabold">FORM LENS • ${isBox ? "TEM THÙNG (BOX)" : "TEM BỌC (BAG)"}</div>
            <span class="px-2 py-0.5 border border-slate-900 text-[10px] font-bold bg-white/80">${colorName}</span>
          </div>
          <table class="w-full border-collapse border border-slate-900 text-xs bg-white/75">
            <tr>
              <td class="border border-slate-900 px-2 py-1 font-bold w-1/3 bg-slate-900/5">CUSTOMER</td>
              <td class="border border-slate-900 px-2 py-1 font-extrabold">${customer}</td>
              <td class="border border-slate-900 px-2 py-1 font-bold bg-slate-900/5">MAKER</td>
              <td class="border border-slate-900 px-2 py-1 font-extrabold">NTV</td>
            </tr>
            <tr>
              <td class="border border-slate-900 px-2 py-1 font-bold bg-slate-900/5">PART NO</td>
              <td colspan="3" class="border border-slate-900 px-2 py-1 font-mono font-extrabold text-sm">${labelObj.part_code} ${meta.model ? `(${meta.model})` : ""}</td>
            </tr>
            <tr>
              <td class="border border-slate-900 px-2 py-1 font-bold bg-slate-900/5">PART NAME</td>
              <td colspan="3" class="border border-slate-900 px-2 py-1 font-bold">${partName}</td>
            </tr>
            <tr>
              <td class="border border-slate-900 px-2 py-1 font-bold bg-slate-900/5">PRODUCTION DATE</td>
              <td class="border border-slate-900 px-2 py-1 font-mono">${todayStr}</td>
              <td class="border border-slate-900 px-2 py-1 font-bold bg-slate-900/5">LOT NO (${meta.lotFmt || "yymdd"})</td>
              <td class="border border-slate-900 px-2 py-1 font-mono font-extrabold">${formattedLot}</td>
            </tr>
            <tr>
              <td class="border border-slate-900 px-2 py-1 font-bold bg-slate-900/5">QUANTITY</td>
              <td colspan="3" class="border border-slate-900 px-2 py-1 font-extrabold text-base">${Number(labelObj.qty).toLocaleString()} PCS</td>
            </tr>
            <tr>
              <td class="border border-slate-900 px-2 py-1 font-bold bg-slate-900/5">ORIGIN</td>
              <td colspan="3" class="border border-slate-900 px-2 py-1 font-extrabold tracking-wide">MADE IN VIETNAM</td>
            </tr>
          </table>
          <div class="mt-2 pt-1.5 border-t border-slate-900 flex items-center justify-between gap-2 text-[10px]">
            <div>
              <div><strong>Kích thước chuẩn:</strong> ${sizeSpec}</div>
              <div><strong>QR Code Box:</strong> <span class="font-mono">${qrPayload}</span></div>
            </div>
            <div class="border border-slate-900 px-2.5 py-1 text-center bg-white font-bold">CHECKER: OK</div>
          </div>
          <div class="mt-2"><div class="flex justify-center my-1.5">${barcodeSvg}</div>${qrBadgeHtml}</div>
        </div>
      `;
    }

    // FORM 3: NEX+MBX (SONY CONTACT / CHARGE / E-BL / CONNECTOR)
    return `
      <div class="label-sheet mx-auto border-2 border-slate-900 text-slate-950 p-3 shadow-md" style="background:${paperBg}; max-width: 440px; font-family: Arial, sans-serif;">
        <div class="flex items-center justify-between border-b-2 border-slate-900 pb-1.5 mb-2">
          <div>
            <div class="text-xs font-extrabold">Nissei Technology Viet Nam</div>
            <div class="text-[10px] font-semibold">FORM NEX+MBX • ${isBox ? "TEM THÙNG (BOX)" : "TEM BỌC (BAG)"}</div>
          </div>
          <span class="px-2 py-0.5 border border-slate-900 text-[10px] font-bold bg-white/80">${colorName}</span>
        </div>
        <table class="w-full border-collapse border border-slate-900 text-xs bg-white/75">
          <tr>
            <td class="border border-slate-900 px-2 py-1 font-bold w-2/5 bg-slate-900/5">MODEL NAME</td>
            <td class="border border-slate-900 px-2 py-1 font-extrabold text-sm">${meta.model || customer}</td>
          </tr>
          <tr>
            <td class="border border-slate-900 px-2 py-1 font-bold bg-slate-900/5">PART NO</td>
            <td class="border border-slate-900 px-2 py-1 font-mono font-extrabold text-sm">${labelObj.part_code}</td>
          </tr>
          <tr>
            <td class="border border-slate-900 px-2 py-1 font-bold bg-slate-900/5">PART NAME</td>
            <td class="border border-slate-900 px-2 py-1 font-bold">${partName}</td>
          </tr>
          <tr>
            <td class="border border-slate-900 px-2 py-1 font-bold bg-slate-900/5">LOT NO</td>
            <td class="border border-slate-900 px-2 py-1 font-mono font-bold">${formattedLot}</td>
          </tr>
          <tr>
            <td class="border border-slate-900 px-2 py-1 font-bold bg-slate-900/5">PACKING QUANTITY</td>
            <td class="border border-slate-900 px-2 py-1 font-extrabold text-base">${Number(labelObj.qty).toLocaleString()} PCS</td>
          </tr>
          <tr>
            <td class="border border-slate-900 px-2 py-1 font-bold bg-slate-900/5">SUPPLIER</td>
            <td class="border border-slate-900 px-2 py-1 font-bold">Nissei Technology Viet Nam</td>
          </tr>
        </table>
        <div class="mt-2 pt-1.5 border-t border-slate-900 flex items-center justify-between gap-2 text-[10px]">
          <div>
            <div class="font-extrabold">MADE IN VIET NAM</div>
            <div><strong>Khổ tem:</strong> ${sizeSpec}</div>
            <div><strong>QR Box:</strong> <span class="font-mono">${qrPayload}</span></div>
          </div>
          <div class="border border-slate-900 px-2.5 py-1 text-center bg-white">
            <div class="text-[9px] font-bold">${isBox ? "OQC" : "PQC"}</div>
            <div class="text-[10px] font-extrabold text-emerald-700">OK</div>
          </div>
        </div>
        <div class="mt-2"><div class="flex justify-center my-1.5">${barcodeSvg}</div>${qrBadgeHtml}</div>
      </div>
    `;
  },

  // Tab: Tem bọc / Tem thùng (Phương án A + B)
  async renderLabels(container) {
    const [labelsRes, partsRes] = await Promise.all([
      ApiClient.request("/api/labels"),
      ApiClient.getPackagingParts().catch(() => [])
    ]);

    const labels = Array.isArray(labelsRes) ? labelsRes : [];
    const parts = Array.isArray(partsRes) ? partsRes : [];
    this.cachedLabels = labels;
    this.cachedParts = parts;

    const firstPart = parts[0] || null;
    const defaultBagQty = firstPart ? (firstPart.qty_per_bag || 100) : 100;

    const partOptionsHtml = parts.length
      ? parts.map(p => {
          const boxQty = p.qty_per_box || (p.qty_per_bag * p.bags_per_box);
          return `<option value="${p.part_code}">${p.part_code} - ${p.part_name} (${p.qty_per_bag} pcs/bọc | ${boxQty} pcs/thùng | ${p.label_color})</option>`;
        }).join("")
      : `<option value="">-- Chưa có danh mục mã hàng --</option>`;

    container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h3 class="text-base font-bold text-slate-800 mb-4">Tạo & In tem bọc / tem thùng</h3>
          <form onsubmit="LabelsPoModule.createLabel(event)" class="space-y-3">
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Loại tem *</label>
              <select id="lblType" onchange="LabelsPoModule.onLabelSpecChange()" class="w-full px-3 py-2 border rounded-lg text-sm bg-white">
                <option value="BAG">Tem bọc (Inner Bag Label)</option>
                <option value="BOX">Tem thùng (Outer Carton Box)</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Số LOTNO *</label>
              <input id="lblLot" required oninput="LabelsPoModule.updateLiveLabelPreview()" value="261210" placeholder="VD: 261210 hoặc 10-12-2026" class="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Mã sản phẩm (${parts.length} mã chuẩn) *</label>
              <select id="lblPart" required onchange="LabelsPoModule.onLabelSpecChange()" class="w-full px-3 py-2 border rounded-lg text-sm bg-white">
                ${partOptionsHtml}
              </select>
              <div id="lblSpecBox" class="mt-1.5 p-2 rounded bg-slate-50 border border-slate-200 text-[11px] text-slate-600"></div>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Số lượng đóng gói (pcs) *</label>
              <input id="lblQty" type="number" min="1" required oninput="LabelsPoModule.updateLiveLabelPreview()" value="${defaultBagQty}" class="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <div class="flex gap-2 pt-1">
              <button type="submit" class="flex-1 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-sm font-semibold">
                Phát hành & Lưu tem
              </button>
              <button type="button" onclick="LabelsPoModule.printCurrentDraft()" class="px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold whitespace-nowrap">
                In ngay
              </button>
            </div>
          </form>

          <!-- Khung xem trước mẫu tem trực tiếp -->
          <div class="mt-4 pt-4 border-t border-slate-200">
            <div class="text-xs font-bold text-slate-700 mb-2">Xem trước mẫu tem chuẩn khách hàng:</div>
            <div id="liveLabelPreviewContainer" class="overflow-x-auto"></div>
          </div>
        </div>

        <div id="labelsListPanel" class="lg:col-span-2 bg-white p-5 rounded-xl border border-slate-200 shadow-sm"></div>
      </div>
    `;
    this.labelLimit = 15;
    this.renderLabelsTable();
    this.onLabelSpecChange();
  },

  // Tự động cập nhật số lượng chuẩn (pcs/bọc hoặc pcs/thùng) & bản xem trước khi đổi mã hàng hoặc loại tem
  loadMoreLabels() {
    this.labelLimit += 20;
    this.renderLabelsTable();
  },

  collapseLabels() {
    this.labelLimit = 15;
    this.renderLabelsTable();
  },

  renderLabelsTable() {
    const panel = document.getElementById("labelsListPanel");
    if (!panel) return;
    const labels = this.cachedLabels || [];
    const visible = labels.slice(0, this.labelLimit);
    const remain = Math.max(0, labels.length - visible.length);
    const nextStep = Math.min(20, remain);

    panel.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 class="text-base font-bold text-slate-800">Danh sách Tem bọc & Tem thùng đang lưu hành (${labels.length})</h3>
        <span class="text-xs text-slate-500">Bấm <strong>Xem / In tem</strong> để xuất phiếu in đúng màu giấy quy định</span>
      </div>
      <div class="table-responsive border border-slate-200 rounded-lg">
        <table class="w-full text-xs">
          <thead>
            <tr>
              <th class="px-2.5 py-2">Mã tem</th>
              <th class="px-2 py-2">Loại</th>
              <th class="px-2 py-2">Số LOTNO</th>
              <th class="px-2.5 py-2">Mã hàng</th>
              <th class="px-2 py-2 text-right">SL</th>
              <th class="px-2 py-2">Màu tem</th>
              <th class="px-2.5 py-2 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            ${visible.map(lb => `
              <tr>
                <td class="px-2.5 py-2 font-mono font-bold text-blue-700 whitespace-nowrap">${lb.label_code}</td>
                <td class="px-2 py-2 whitespace-nowrap">
                  <span class="badge ${lb.label_type === 'BOX' ? 'bg-purple-100 text-purple-800' : 'bg-sky-100 text-sky-800'}">
                    ${lb.label_type === 'BOX' ? 'Tem thùng' : 'Tem bọc'}
                  </span>
                </td>
                <td class="px-2 py-2 font-semibold whitespace-nowrap">${lb.lot_no}</td>
                <td class="px-2.5 py-2">
                  <div class="font-bold text-slate-800">${lb.part_code}</div>
                  <div class="text-[11px] text-slate-500 leading-tight">${lb.part_name || ""}</div>
                </td>
                <td class="px-2 py-2 font-bold text-right whitespace-nowrap">${Number(lb.qty).toLocaleString()} pcs</td>
                <td class="px-2 py-2">
                  <span class="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold text-white leading-tight" style="background:${lb.color_hex || '#64748b'}">
                    ${lb.label_color || '-'}
                  </span>
                </td>
                <td class="px-2.5 py-2 text-right whitespace-nowrap">
                  <div class="inline-flex items-center gap-1.5">
                    <button type="button" onclick="LabelsPoModule.previewOrPrintLabel('${lb.label_code}')" class="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded text-[11px] font-semibold">
                      Xem / In
                    </button>
                    <button type="button" onclick="LabelsPoModule.deleteLabel(${lb.id}, '${lb.label_code}')" class="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded text-[11px] font-semibold">
                      Xóa
                    </button>
                  </div>
                </td>
              </tr>
            `).join("") || `<tr><td colspan="7" class="text-center text-slate-400 py-4">Chưa có tem nào được phát hành</td></tr>`}
          </tbody>
        </table>
      </div>
      ${labels.length > 15 ? `
        <div class="mt-2.5 flex items-center justify-between text-xs text-slate-500">
          <span>Đang hiển thị <strong>${visible.length}</strong> / ${labels.length} tem</span>
          <div class="flex gap-2">
            ${remain > 0 ? `
              <button type="button" onclick="LabelsPoModule.loadMoreLabels()" class="px-3.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold rounded-lg border border-blue-200">
                Xem thêm (+${nextStep} mục)
              </button>
            ` : ""}
            ${this.labelLimit > 15 ? `
              <button type="button" onclick="LabelsPoModule.collapseLabels()" class="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg">
                Thu gọn
              </button>
            ` : ""}
          </div>
        </div>
      ` : ""}
    `;
  },

  onLabelSpecChange() {
    const type = document.getElementById("lblType")?.value || "BAG";
    const partCode = document.getElementById("lblPart")?.value;
    const part = (this.cachedParts || []).find(p => p.part_code === partCode);
    const qtyInput = document.getElementById("lblQty");
    const specBox = document.getElementById("lblSpecBox");

    if (part) {
      const boxQty = part.qty_per_box || (part.qty_per_bag * part.bags_per_box);
      const targetQty = type === "BOX" ? boxQty : part.qty_per_bag;
      if (qtyInput) qtyInput.value = targetQty;
      if (specBox) {
        specBox.innerHTML = `
          <div>Khách hàng: <strong>${part.customer_code}</strong> • Màu giấy: <strong>${part.label_color}</strong></div>
          <div>Quy cách chuẩn: <strong>${part.qty_per_bag} pcs/bọc</strong> × <strong>${part.bags_per_box} bọc/thùng</strong> = <strong>${boxQty} pcs/thùng</strong></div>
        `;
      }
    }
    this.updateLiveLabelPreview();
  },

  updateLiveLabelPreview() {
    const previewEl = document.getElementById("liveLabelPreviewContainer");
    if (!previewEl) return;
    const type = document.getElementById("lblType")?.value || "BAG";
    const lotNo = document.getElementById("lblLot")?.value || "261210";
    const partCode = document.getElementById("lblPart")?.value || "";
    const qty = parseInt(document.getElementById("lblQty")?.value || "100", 10) || 100;
    const part = (this.cachedParts || []).find(p => p.part_code === partCode) || {};

    previewEl.innerHTML = this.buildStandardLabelHtml({
      label_code: `${type}-PREVIEW`,
      label_type: type,
      lot_no: lotNo,
      part_code: partCode,
      part_name: part.part_name,
      customer_code: part.customer_code,
      qty: qty,
      label_color: part.label_color,
      color_hex: part.color_hex,
      notes: part.notes
    });
  },

  openPrintModal(labelId) {
    const lbl = (this.cachedLabels || []).find(x => x.id === labelId);
    if (!lbl) return;
    const modal = document.getElementById("labelPrintModal");
    const sub = document.getElementById("modalLabelSub");
    const body = document.getElementById("modalLabelBody");
    if (!modal || !body) return;

    if (sub) {
      sub.textContent = `Mã tem: ${lbl.label_code} • Loại: ${lbl.label_type === "BOX" ? "Tem thùng" : "Tem bọc"} • Màu giấy: ${lbl.label_color}`;
    }
    body.innerHTML = this.buildStandardLabelHtml(lbl);
    modal.classList.remove("hidden");
  },

  closePrintModal() {
    const modal = document.getElementById("labelPrintModal");
    if (modal) modal.classList.add("hidden");
  },

  printCurrentDraft() {
    this.executeWindowPrint("liveLabelPreviewContainer");
  },

  executeWindowPrint(sourceElementId) {
    const src = document.getElementById(sourceElementId);
    if (!src) return;
    const printWin = window.open("", "_blank", "width=600,height=650");
    if (!printWin) {
      showToast("Trình duyệt đang chặn cửa sổ bật lên (Pop-up), vui lòng cho phép để in tem!", true);
      return;
    }
    printWin.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>In Tem NISSEI WMS</title>
        <script src="https://cdn.tailwindcss.com"></script>
        <style>
          @media print {
            body { margin: 0; padding: 8mm; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          }
        </style>
      </head>
      <body class="bg-white p-4">
        ${src.innerHTML}
        <script>
          setTimeout(() => { window.print(); }, 450);
        </script>
      </body>
      </html>
    `);
    printWin.document.close();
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
      await this.renderLabels(document.getElementById("tabContent"));
      if (res.label && res.label.id) {
        this.openPrintModal(res.label.id);
      }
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

  // Tab: Đơn hàng / PO / Khách hàng (Tự động gợi ý khách hàng & bội số thùng khi chọn mã hàng)
  async renderOrders(container) {
    this.cachedOrders = [];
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

    this.cachedParts = parts;
    const firstPart = parts[0] || null;
    const defaultCust = firstPart ? (firstPart.customer_code || "") : "";
    const defaultOrderQty = firstPart ? ((firstPart.qty_per_box || (firstPart.qty_per_bag * firstPart.bags_per_box)) * 2) : 1000;

    const poPartOptionsHtml = parts.length
      ? parts
          .map((item) => {
            const code = (item.part_code || "").trim();
            const name = (item.part_name || "").trim();
            const cust = (item.customer_code || "").trim();
            return `<option value="${code}">${code}${name ? ` - ${name}` : ""}${cust ? ` [${cust}]` : ""}</option>`;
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
            <select id="poPart" required onchange="LabelsPoModule.onPoPartChange()" class="px-3 py-2 border rounded-lg text-sm bg-white">
              ${poPartOptionsHtml}
            </select>
            <input id="poCust" required value="${defaultCust}" placeholder="Tên khách hàng" class="px-3 py-2 border rounded-lg text-sm" />
            <input id="poQty" type="number" min="1" required value="${defaultOrderQty}" placeholder="Số lượng đặt" class="px-3 py-2 border rounded-lg text-sm" />
            <div class="flex gap-2">
              <input id="poDue" type="date" required value="2026-12-25" class="flex-1 px-3 py-2 border rounded-lg text-sm" />
              <button type="submit" class="px-4 py-2 bg-blue-700 text-white rounded-lg text-sm font-semibold whitespace-nowrap">Thêm PO</button>
            </div>
          </form>
        </div>` : ""}

        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 class="text-base font-bold text-slate-800">Danh sách Đơn hàng / PO & Tiến độ giao hàng (${orders.length})</h3>
            <button type="button" onclick="LabelsPoModule.exportOrdersCsv()" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold">
              Xuất Excel PO
            </button>
          </div>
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
                    <td>
                      <div class="font-semibold">${o.part_code}</div>
                      <div class="text-[11px] text-slate-500">${o.part_name || ""}</div>
                    </td>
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

  exportOrdersCsv() {
    const today = new Date().toISOString().slice(0, 10);
    const headers = ["Số PO", "Khách hàng", "Mã sản phẩm", "Tên linh kiện", "SL Đặt", "Đã giao", "Còn lại", "Hạn giao", "Trạng thái"];
    const rows = (this.cachedOrders || []).map(o => [
      o.po_number, o.customer_name, o.part_code, o.part_name || "",
      o.order_qty, o.shipped_qty, Math.max(0, o.order_qty - o.shipped_qty),
      o.due_date, o.status
    ]);
    exportCsvReport(`NISSEI_DonHang_PO_${today}.csv`, headers, rows);
  },

  onPoPartChange() {
    const code = document.getElementById("poPart")?.value;
    const part = (this.cachedParts || []).find(p => p.part_code === code);
    if (!part) return;
    const custInput = document.getElementById("poCust");
    const qtyInput = document.getElementById("poQty");
    if (custInput && part.customer_code) custInput.value = part.customer_code;
    if (qtyInput) {
      const boxQty = part.qty_per_box || (part.qty_per_bag * part.bags_per_box) || 100;
      qtyInput.value = boxQty * 2;
    }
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
