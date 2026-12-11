const QrScannerModal = {
  scanner: null,
  onResultCallback: null,
  cameras: [],

  open(title, onResult) {
    this.onResultCallback = onResult;
    let modal = document.getElementById("globalQrScannerModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "globalQrScannerModal";
      modal.className = "fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4";
      modal.innerHTML = `
        <div class="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden">
          <div class="p-4 bg-slate-900 text-white flex items-center justify-between">
            <span id="qrModalTitle" class="font-bold text-sm">Qu\u00e9t m\u00e3 QR b\u1eb1ng Camera</span>
            <button type="button" onclick="QrScannerModal.close()" class="px-3 py-1 bg-rose-600 rounded-lg text-xs font-bold">\u0110\u00f3ng</button>
          </div>
          <div class="p-4 space-y-3">
            <div id="qrCamSelectWrap" class="hidden">
              <select id="qrCamSelect" onchange="QrScannerModal.switchCamera(this.value)" class="w-full px-2.5 py-1.5 border rounded-lg text-xs bg-white"></select>
            </div>
            <div id="qrReaderBox" class="w-full rounded-xl overflow-hidden bg-slate-950 min-h-[250px] flex items-center justify-center text-white text-xs p-3 text-center">
              \u0110ang k\u1ebft n\u1ed1i Camera...
            </div>
            <div id="qrCamStatus" class="text-xs text-slate-600 text-center">\u0110\u01b0a m\u00e3 QR Th\u00f9ng (CTN-...) ho\u1eb7c QR B\u1ecdc (BAG-...) v\u00e0o khung h\u00ecnh camera</div>
            <div class="pt-2 border-t flex items-center justify-between gap-2">
              <label class="flex-1 text-center py-2 px-3 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-bold text-slate-800 cursor-pointer">
                Qu\u00e9t t\u1eeb file \u1ea3nh QR
                <input type="file" id="qrFileInput" accept="image/*" class="hidden" onchange="QrScannerModal.scanFromFile(event)" />
              </label>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
    }
    document.getElementById("qrModalTitle").textContent = title || "Qu\u00e9t m\u00e3 QR b\u1eb1ng Camera";
    document.getElementById("qrCamStatus").className = "text-xs text-slate-600 text-center";
    document.getElementById("qrCamStatus").textContent = "\u0110ang kh\u1edfi \u0111\u1ed9ng camera...";
    modal.classList.remove("hidden");

    if (typeof Html5Qrcode === "undefined") {
      document.getElementById("qrCamStatus").className = "text-xs text-rose-600 font-bold text-center";
      document.getElementById("qrCamStatus").textContent = "Ch\u01b0a t\u1ea3i \u0111\u01b0\u1ee3c th\u01b0 vi\u1ec7n Camera QR (ki\u1ec3m tra k\u1ebft n\u1ed1i Internet).";
      return;
    }

    this.startAutoCamera();
  },

  async startAutoCamera() {
    try {
      const devices = await Html5Qrcode.getCameras();
      this.cameras = devices || [];
      if (this.cameras.length === 0) {
        throw new Error("M\u00e1y t\u00ednh kh\u00f4ng c\u00f3 Webcam ho\u1eb7c ch\u01b0a c\u1ea5p quy\u1ec1n Camera cho tr\u00ecnh duy\u1ec7t.");
      }
      const selWrap = document.getElementById("qrCamSelectWrap");
      const sel = document.getElementById("qrCamSelect");
      if (this.cameras.length > 1 && sel && selWrap) {
        selWrap.classList.remove("hidden");
        sel.innerHTML = this.cameras.map((d, idx) => `<option value="${d.id}">${d.label || 'Camera ' + (idx + 1)}</option>`).join("");
      } else if (selWrap) {
        selWrap.classList.add("hidden");
      }
      const backCam = this.cameras.find(d => /back|rear|environment/i.test(d.label || ""));
      const chosenId = backCam ? backCam.id : this.cameras[0].id;
      if (sel) sel.value = chosenId;
      await this.startWithDeviceId(chosenId);
    } catch (err) {
      document.getElementById("qrCamStatus").className = "text-xs text-rose-600 font-bold text-center";
      document.getElementById("qrCamStatus").textContent = "Kh\u00f4ng m\u1edf \u0111\u01b0\u1ee3c Camera: " + (err.message || err) + " ? B\u1ea1n c\u00f3 th\u1ec3 d\u00f9ng n\u00fat 'Qu\u00e9t t\u1eeb file \u1ea3nh QR' b\u00ean d\u01b0\u1edbi.";
    }
  },

  async startWithDeviceId(deviceId) {
    if (this.scanner) {
      try { await this.scanner.stop(); this.scanner.clear(); } catch (e) {}
    }
    this.scanner = new Html5Qrcode("qrReaderBox");
    await this.scanner.start(
      deviceId,
      { fps: 12, qrbox: { width: 220, height: 220 } },
      (decodedText) => {
        const clean = (decodedText || "").trim();
        if (!clean) return;
        this.close();
        showToast(`\u0110\u00e3 qu\u00e9t QR: ${clean}`);
        if (this.onResultCallback) this.onResultCallback(clean);
      },
      () => {}
    );
    document.getElementById("qrCamStatus").className = "text-xs text-emerald-700 font-semibold text-center";
    document.getElementById("qrCamStatus").textContent = "Camera \u0111\u00e3 s\u1eb5n s\u00e0ng ? \u0111\u01b0a m\u00e3 QR v\u00e0o khung!";
  },

  async switchCamera(deviceId) {
    try {
      await this.startWithDeviceId(deviceId);
    } catch (err) {
      showToast("L\u1ed7i chuy\u1ec3n camera: " + err, true);
    }
  },

  async scanFromFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (this.scanner) {
        try { await this.scanner.stop(); this.scanner.clear(); } catch (err) {}
      }
      const fileScanner = new Html5Qrcode("qrReaderBox");
      const decodedText = await fileScanner.scanFile(file, true);
      fileScanner.clear();
      const clean = (decodedText || "").trim();
      this.close();
      showToast(`\u0110\u00e3 \u0111\u1ecdc QR t\u1eeb \u1ea3nh: ${clean}`);
      if (this.onResultCallback) this.onResultCallback(clean);
    } catch (err) {
      showToast("Kh\u00f4ng t\u00ecm th\u1ea5y m\u00e3 QR trong \u1ea3nh n\u00e0y!", true);
    } finally {
      e.target.value = "";
    }
  },

  async close() {
    const modal = document.getElementById("globalQrScannerModal");
    if (modal) modal.classList.add("hidden");
    if (this.scanner) {
      try {
        await this.scanner.stop();
        this.scanner.clear();
      } catch (e) {}
      this.scanner = null;
    }
  }
};

const PackagesModule = {
  cachedCartons: [],
  cachedBags: [],
  cachedParts: [],
  cachedOrders: [],
  filterStatus: "ALL",
  selectedCartonQr: "",
  scannedInboundCarton: null,
  scannedOutboundCarton: null,

  async render(container) {
    container.innerHTML = `<div class="text-sm text-slate-500 p-4">\u0110ang t\u1ea3i d\u1eef li\u1ec7u \u0111\u00f3ng g\u00f3i Th\u00f9ng & B\u1ecdc...</div>`;
    try {
      const [cartons, bags, parts] = await Promise.all([
        ApiClient.request("/api/packages/list?package_type=CARTON"),
        ApiClient.request("/api/packages/list?package_type=BAG"),
        ApiClient.getPackagingParts().catch(() => [])
      ]);
      this.cachedCartons = Array.isArray(cartons) ? cartons : [];
      this.cachedBags = Array.isArray(bags) ? bags : [];
      this.cachedParts = Array.isArray(parts) ? parts : [];
      this.renderWorkspace(container);
    } catch (err) {
      container.innerHTML = `<div class="p-4 bg-rose-50 text-rose-700 rounded-xl border border-rose-200 text-sm">${err.message}</div>`;
    }
  },

  renderWorkspace(container) {
    const user = ApiClient.getUser() || {};
    const isAdmin = user.role === "admin";
    const pendingCount = this.cachedCartons.filter(c => c.status === "PENDING_APPROVAL").length;
    const partOptions = this.cachedParts.map(p =>
      `<option value="${p.part_code}">${p.part_code} - ${p.part_name} (${p.qty_per_bag} pcs/b\u1ecdc)</option>`
    ).join("");

    const openCartons = this.cachedCartons.filter(c => !["OUTBOUND", "IN_STOCK", "BLOCKED"].includes(c.status));
    if (!this.selectedCartonQr || !openCartons.some(c => c.qr_code === this.selectedCartonQr)) {
      this.selectedCartonQr = openCartons[0]?.qr_code || "";
    }
    const targetCtn = openCartons.find(c => c.qr_code === this.selectedCartonQr);
    const matchingFreeBags = this.cachedBags.filter(b => !b.parent_id && b.status === "CREATED" && (!targetCtn || b.part_code === targetCtn.part_code));

    const filteredCartons = this.filterStatus === "ALL"
      ? this.cachedCartons
      : this.cachedCartons.filter(c => c.status === this.filterStatus);

    container.innerHTML = `
      <div class="space-y-5">
        ${pendingCount > 0 ? `
          <div class="p-3 rounded-xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
            <span class="font-bold">C\u00f3 ${pendingCount} th\u00f9ng gh\u00e9p l\u00f4 (MIXED_LOT) \u0111ang ch\u1edd Admin ph\u00ea duy\u1ec7t tr\u01b0\u1edbc khi nh\u1eadp kho.</span>
            <button type="button" onclick="PackagesModule.setFilter('PENDING_APPROVAL')" class="px-3 py-1 bg-amber-600 text-white rounded-lg font-bold">L\u1ecdc th\u00f9ng ch\u1edd duy\u1ec7t</button>
          </div>
        ` : ""}

        <!-- KHU V?C 1: 3 THAO T?C ??NG G?I CH?NH X?P NGANG ??U -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <!-- A. T?o QR Th?ng -->
          <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
            <div>
              <h3 class="text-sm font-extrabold text-slate-800 mb-3">A. T\u1ea1o QR Th\u00f9ng m\u1edbi (CARTON)</h3>
              <form id="formCreateCtn" onsubmit="PackagesModule.handleCreateCarton(event)" class="space-y-2.5">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">M\u00e3 s\u1ea3n ph\u1ea9m *</label>
                  <select id="pkgCtnPart" required class="w-full px-3 py-2 border rounded-lg text-xs bg-white">${partOptions}</select>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">M\u00e3 QR Th\u00f9ng (\u0111\u1ec3 tr\u1ed1ng = t\u1ef1 sinh)</label>
                  <input id="pkgCtnQr" placeholder="VD: CTN-102046711-01" class="w-full px-3 py-2 border rounded-lg text-xs font-mono" />
                </div>
                <button type="submit" class="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold">
                  + T\u1ea1o QR Th\u00f9ng (CARTON)
                </button>
              </form>
            </div>
          </div>

          <!-- B. T?o h?ng lo?t QR B?c -->
          <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <h3 class="text-sm font-extrabold text-slate-800 mb-3">B. Ph\u00e1t h\u00e0nh QR B\u1ecdc (BAG)</h3>
            <form onsubmit="PackagesModule.handleCreateBags(event)" class="space-y-2">
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">M\u00e3 s\u1ea3n ph\u1ea9m *</label>
                <select id="pkgBagPart" onchange="PackagesModule.onBagPartChange()" required class="w-full px-3 py-2 border rounded-lg text-xs bg-white">${partOptions}</select>
              </div>
              <div class="grid grid-cols-3 gap-2">
                <div>
                  <label class="block text-[11px] font-semibold text-slate-600 mb-1">S\u1ed1 LOTNO *</label>
                  <input id="pkgBagLot" required placeholder="LOT2612..." class="w-full px-2.5 py-1.5 border rounded-lg text-xs" />
                </div>
                <div>
                  <label class="block text-[11px] font-semibold text-slate-600 mb-1">SL / b\u1ecdc *</label>
                  <input id="pkgBagQty" type="number" min="1" value="${this.cachedParts[0]?.qty_per_bag || 100}" required class="w-full px-2.5 py-1.5 border rounded-lg text-xs" />
                </div>
                <div>
                  <label class="block text-[11px] font-semibold text-slate-600 mb-1">S\u1ed1 b\u1ecdc *</label>
                  <input id="pkgBagCount" type="number" min="1" max="50" value="5" required class="w-full px-2.5 py-1.5 border rounded-lg text-xs" />
                </div>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label class="block text-[11px] font-semibold text-slate-600 mb-1">\u0110\u00f3ng lu\u00f4n v\u00e0o th\u00f9ng</label>
                  <select id="pkgBagTargetCtn" class="w-full px-2.5 py-1.5 border rounded-lg text-xs bg-white">
                    <option value="">-- B\u1ecdc l\u1ebb ch\u01b0a \u0111\u00f3ng th\u00f9ng --</option>
                    ${openCartons.map(c => `<option value="${c.qr_code}">${c.qr_code} (${c.part_code})</option>`).join("")}
                  </select>
                </div>
                <div>
                  <label class="block text-[11px] font-semibold text-slate-600 mb-1">L\u00fd do gh\u00e9p l\u00f4 (n\u1ebfu tr\u1ed9n LOT)</label>
                  <input id="pkgBagMixReason" placeholder="VD: Gh\u00e9p th\u00f9ng l\u1ebb cu\u1ed1i l\u00f4..." class="w-full px-2.5 py-1.5 border rounded-lg text-xs" />
                </div>
              </div>
              <button type="submit" class="w-full py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-bold">
                + Ph\u00e1t h\u00e0nh QR B\u1ecdc
              </button>
            </form>
          </div>

          <!-- C. Gh?p b?c l? b?ng Checkbox ho?c Qu?t Camera QR -->
          <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <div class="flex items-center justify-between mb-2">
              <h3 class="text-sm font-extrabold text-slate-800">C. Gh\u00e9p b\u1ecdc v\u00e0o th\u00f9ng</h3>
              <button type="button" onclick="PackagesModule.scanBagIntoCartonCamera()" class="px-2.5 py-1 bg-slate-800 text-white rounded-lg text-[11px] font-bold">
                Qu\u00e9t Camera QR
              </button>
            </div>
            <form onsubmit="PackagesModule.handlePackChecked(event)" class="space-y-2">
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">Th\u00f9ng \u0111\u00edch *</label>
                <select id="packCtnSelect" onchange="PackagesModule.onSelectTargetCarton(this.value)" required class="w-full px-2.5 py-1.5 border rounded-lg text-xs bg-white font-mono">
                  ${openCartons.map(c => `<option value="${c.qr_code}" ${c.qr_code === this.selectedCartonQr ? 'selected' : ''}>${c.qr_code} | ${c.part_code} (${c.total_bags} b\u1ecdc)</option>`).join("") || `<option value="">-- Kh\u00f4ng c\u00f3 th\u00f9ng \u0111ang m\u1edf --</option>`}
                </select>
              </div>
              <div>
                <div class="flex items-center justify-between text-[11px] font-semibold text-slate-600 mb-1">
                  <span>T\u00edch ch\u1ecdn b\u1ecdc l\u1ebb c\u00f9ng m\u00e3 h\u00e0ng (${matchingFreeBags.length}):</span>
                  <button type="button" onclick="PackagesModule.toggleAllFreeBags()" class="text-blue-700 underline">Ch\u1ecdn t\u1ea5t c\u1ea3</button>
                </div>
                <div class="border rounded-lg max-h-24 overflow-y-auto p-1.5 space-y-1 bg-slate-50">
                  ${matchingFreeBags.map(b => `
                    <label class="flex items-center justify-between px-2 py-1 bg-white rounded border border-slate-200 text-[11px] cursor-pointer hover:bg-blue-50">
                      <span class="flex items-center gap-1.5 font-mono">
                        <input type="checkbox" class="free-bag-chk" value="${b.qr_code}" />
                        <span>${b.qr_code}</span>
                      </span>
                      <span class="font-semibold text-blue-700">LOT: ${b.lot_no} (${b.quantity} pcs)</span>
                    </label>
                  `).join("") || `<div class="text-[11px] text-slate-400 text-center py-2">Kh\u00f4ng c\u00f3 b\u1ecdc l\u1ebb ch\u01b0a \u0111\u00f3ng th\u00f9ng kh\u1edbp m\u00e3 h\u00e0ng</div>`}
                </div>
              </div>
              <div>
                <input id="packMixReason" placeholder="L\u00fd do gh\u00e9p LOTNO (b\u1eaft bu\u1ed9c n\u1ebfu tr\u1ed9n nhi\u1ec1u LOT)..." class="w-full px-2.5 py-1.5 border rounded-lg text-xs" />
              </div>
              <button type="submit" class="w-full py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold">
                \u0110\u00f3ng c\u00e1c b\u1ecdc \u0111\u00e3 ch\u1ecdn v\u00e0o th\u00f9ng
              </button>
            </form>
          </div>
        </div>

        <!-- KHU V?C 2: B?NG DANH S?CH TH?NG (CARTON) R?NG 100% M?N H?NH -->
        <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-extrabold text-slate-800">Danh s\u00e1ch Th\u00f9ng (CARTON) & Chi ti\u1ebft \u0111\u00f3ng g\u00f3i (${filteredCartons.length}/${this.cachedCartons.length})</h3>
              <p class="text-[11px] text-slate-500">T\u1ed5ng SL th\u00f9ng = SUM(SL c\u00e1c b\u1ecdc b\u00ean trong). Nh\u1eadp kho & Xu\u1ea5t kho th\u1ef1c hi\u1ec7n t\u1ea1i tab Qu\u1ea3n l\u00fd nh\u1eadp/xu\u1ea5t kho.</p>
            </div>
            <div class="flex flex-wrap gap-1.5">
              ${["ALL", "DRAFT", "READY", "PENDING_APPROVAL", "IN_STOCK", "OUTBOUND"].map(st => `
                <button type="button" onclick="PackagesModule.setFilter('${st}')"
                  class="px-2.5 py-1 rounded-lg text-[11px] font-bold ${this.filterStatus === st ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">
                  ${st === "ALL" ? "T\u1ea5t c\u1ea3" : st}
                </button>
              `).join("")}
            </div>
          </div>

          <div class="table-responsive border border-slate-200 rounded-lg">
            <table class="w-full text-xs">
              <thead>
                <tr>
                  <th>QR Th\u00f9ng</th>
                  <th>M\u00e3 h\u00e0ng</th>
                  <th>Lo\u1ea1i l\u00f4</th>
                  <th>Chi ti\u1ebft LOTNO & B\u1ecdc</th>
                  <th class="text-right">T\u1ed5ng SL</th>
                  <th>Tr\u1ea1ng th\u00e1i</th>
                  <th class="text-right">Thao t\u00e1c</th>
                </tr>
              </thead>
              <tbody>
                ${filteredCartons.map(c => {
                  const lotText = (c.lots || []).map(l => `<strong>${l.lot_no}</strong> (${l.bag_count} b\u1ecdc: ${l.total_qty.toLocaleString()} pcs)`).join("<br/>") || "<span class='text-slate-400'>Ch\u01b0a c\u00f3 b\u1ecdc</span>";
                  return `
                    <tr>
                      <td class="font-mono font-bold text-blue-700 whitespace-nowrap">${c.qr_code}</td>
                      <td class="font-semibold whitespace-nowrap">${c.part_code}</td>
                      <td class="whitespace-nowrap">
                        <span class="badge ${c.lot_mode_computed === 'MIXED_LOT' ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-slate-100 text-slate-700'}">
                          ${c.lot_mode_computed}
                        </span>
                        ${c.mix_reason ? `<div class="text-[10px] text-amber-800 mt-0.5 max-w-[180px] truncate" title="${c.mix_reason}">L\u00fd do: ${c.mix_reason}</div>` : ""}
                      </td>
                      <td>${lotText}</td>
                      <td class="text-right font-extrabold text-slate-900 whitespace-nowrap">${Number(c.total_quantity).toLocaleString()} pcs <span class="text-[11px] font-normal text-slate-500">(${c.total_bags} b\u1ecdc)</span></td>
                      <td class="whitespace-nowrap">
                        <span class="badge ${
                          c.status === 'IN_STOCK' ? 'bg-emerald-100 text-emerald-800' :
                          c.status === 'READY' ? 'bg-sky-100 text-sky-800' :
                          c.status === 'PENDING_APPROVAL' ? 'bg-amber-100 text-amber-900' :
                          c.status === 'OUTBOUND' ? 'bg-purple-100 text-purple-800' :
                          'bg-slate-100 text-slate-700'
                        }">${c.status}</span>
                        ${c.location ? `<div class="text-[10px] text-slate-500 mt-0.5">K\u1ec7: ${c.location}</div>` : ""}
                      </td>
                      <td class="text-right whitespace-nowrap">
                        <div class="inline-flex flex-wrap gap-1 justify-end">
                          ${c.status === 'PENDING_APPROVAL' && isAdmin ? `
                            <button type="button" onclick="PackagesModule.handleApproveMix('${c.qr_code}', true)" class="px-2 py-1 bg-emerald-600 text-white rounded text-[11px] font-bold">Duy\u1ec7t gh\u00e9p</button>
                            <button type="button" onclick="PackagesModule.handleApproveMix('${c.qr_code}', false)" class="px-2 py-1 bg-rose-600 text-white rounded text-[11px] font-bold">T\u1eeb ch\u1ed1i</button>
                          ` : ""}
                          <button type="button" onclick="PackagesModule.printQrLabel('${c.qr_code}', '${c.part_code}', '${c.lot_mode_computed}', '${c.total_quantity} pcs (${c.total_bags} b\u1ecdc)')" class="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded text-[11px] font-semibold">
                            In tem QR
                          </button>
                          <button type="button" onclick="PackagesModule.openCartonDetailModal('${c.qr_code}')" class="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded text-[11px] font-semibold">
                            Chi ti\u1ebft / G\u1ee1 b\u1ecdc
                          </button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join("") || `<tr><td colspan="7" class="text-center text-slate-400 py-5">Ch\u01b0a c\u00f3 th\u00f9ng CARTON n\u00e0o ph\u00f9 h\u1ee3p b\u1ed9 l\u1ecdc</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>

        <!-- KHU V?C 3: B?NG DANH S?CH QR B?C (BAG) R?NG 100% M?N H?NH -->
        <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-2">
          <h3 class="text-sm font-extrabold text-slate-800">Danh s\u00e1ch QR B\u1ecdc (BAG) (${this.cachedBags.length})</h3>
          <div class="table-responsive border border-slate-200 rounded-lg max-h-80">
            <table class="w-full text-xs">
              <thead>
                <tr>
                  <th>QR B\u1ecdc</th>
                  <th>M\u00e3 h\u00e0ng</th>
                  <th>LOTNO</th>
                  <th class="text-right">SL</th>
                  <th>Thu\u1ed9c Th\u00f9ng (CARTON)</th>
                  <th>Tr\u1ea1ng th\u00e1i</th>
                  <th class="text-right">In tem</th>
                </tr>
              </thead>
              <tbody>
                ${this.cachedBags.slice(0, 50).map(b => `
                  <tr>
                    <td class="font-mono font-bold text-slate-800 whitespace-nowrap">${b.qr_code}</td>
                    <td class="whitespace-nowrap">${b.part_code}</td>
                    <td class="font-semibold text-blue-700 whitespace-nowrap">${b.lot_no}</td>
                    <td class="text-right font-bold whitespace-nowrap">${b.quantity} pcs</td>
                    <td class="font-mono text-[11px] whitespace-nowrap">${b.parent_qr || "<span class='text-amber-700 font-sans font-semibold'>B\u1ecdc l\u1ebb ch\u01b0a \u0111\u00f3ng th\u00f9ng</span>"}</td>
                    <td class="whitespace-nowrap"><span class="badge bg-slate-100 text-slate-700">${b.status}</span></td>
                    <td class="text-right whitespace-nowrap">
                      <button type="button" onclick="PackagesModule.printQrLabel('${b.qr_code}', '${b.part_code}', 'LOT: ${b.lot_no}', '${b.quantity} pcs')" class="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 rounded text-[11px] font-semibold">
                        In QR B\u1ecdc
                      </button>
                    </td>
                  </tr>
                `).join("") || `<tr><td colspan="7" class="text-center text-slate-400 py-4">Ch\u01b0a c\u00f3 QR b\u1ecdc n\u00e0o</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  },

  setFilter(st) {
    this.filterStatus = st;
    const c = document.getElementById("tabContent");
    if (c) this.renderWorkspace(c);
  },

  onSelectTargetCarton(qr) {
    this.selectedCartonQr = qr;
    const c = document.getElementById("tabContent");
    if (c) this.renderWorkspace(c);
  },

  toggleAllFreeBags() {
    const boxes = document.querySelectorAll(".free-bag-chk");
    const anyUnchecked = Array.from(boxes).some(b => !b.checked);
    boxes.forEach(b => { b.checked = anyUnchecked; });
  },

  onBagPartChange() {
    const code = document.getElementById("pkgBagPart")?.value;
    const p = this.cachedParts.find(x => x.part_code === code);
    if (p && document.getElementById("pkgBagQty")) {
      document.getElementById("pkgBagQty").value = p.qty_per_bag || 100;
    }
  },

  async handleCreateCarton(e) {
    e.preventDefault();
    try {
      const res = await ApiClient.request("/api/packages/cartons", {
        method: "POST",
        body: JSON.stringify({
          part_code: document.getElementById("pkgCtnPart").value,
          qr_code: document.getElementById("pkgCtnQr").value.trim()
        })
      });
      showToast(res.message);
      await this.render(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  async handleCreateBags(e) {
    e.preventDefault();
    const part_code = document.getElementById("pkgBagPart").value;
    const lot_no = document.getElementById("pkgBagLot").value.trim();
    const quantity = Number(document.getElementById("pkgBagQty").value);
    const count = Number(document.getElementById("pkgBagCount").value);
    const carton_qr = document.getElementById("pkgBagTargetCtn").value;
    const mix_reason = document.getElementById("pkgBagMixReason").value.trim();
    const bags = Array.from({ length: count }, () => ({ lot_no, quantity }));
    try {
      const res = await ApiClient.request("/api/packages/bags", {
        method: "POST",
        body: JSON.stringify({ part_code, bags, carton_qr, mix_reason })
      });
      showToast(res.message);
      await this.render(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  async handlePackChecked(e) {
    e.preventDefault();
    const carton_qr = document.getElementById("packCtnSelect").value;
    const bag_qrs = Array.from(document.querySelectorAll(".free-bag-chk:checked")).map(x => x.value);
    if (!carton_qr || bag_qrs.length === 0) {
      showToast("Vui l\u00f2ng ch\u1ecdn th\u00f9ng \u0111\u00edch v\u00e0 t\u00edch ch\u1ecdn \u00edt nh\u1ea5t 1 b\u1ecdc!", true);
      return;
    }
    const mix_reason = document.getElementById("packMixReason").value.trim();
    try {
      const res = await ApiClient.request("/api/packages/pack", {
        method: "POST",
        body: JSON.stringify({ carton_qr, bag_qrs, mix_reason, mark_ready: true })
      });
      showToast(res.message);
      await this.render(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  scanBagIntoCartonCamera() {
    const carton_qr = document.getElementById("packCtnSelect")?.value;
    if (!carton_qr) {
      showToast("Ch\u01b0a c\u00f3 th\u00f9ng \u0111\u00edch \u0111ang m\u1edf \u0111\u1ec3 gh\u00e9p!", true);
      return;
    }
    QrScannerModal.open(`Qu\u00e9t QR B\u1ecdc v\u00e0o th\u00f9ng ${carton_qr}`, async (bag_qr) => {
      const mix_reason = document.getElementById("packMixReason")?.value.trim() || "";
      try {
        const res = await ApiClient.request("/api/packages/pack", {
          method: "POST",
          body: JSON.stringify({ carton_qr, bag_qrs: [bag_qr], mix_reason, mark_ready: true })
        });
        showToast(res.message);
        await this.render(document.getElementById("tabContent"));
      } catch (err) {
        showToast(err.message, true);
      }
    });
  },

  async handleApproveMix(carton_qr, approve) {
    try {
      const res = await ApiClient.request("/api/packages/approve-mix", {
        method: "POST",
        body: JSON.stringify({ carton_qr, approve })
      });
      showToast(res.message);
      await this.render(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  async openCartonDetailModal(carton_qr) {
    try {
      const data = await ApiClient.request(`/api/trace/carton/${encodeURIComponent(carton_qr)}`);
      const c = data.carton;
      const canUnpack = !["IN_STOCK", "OUTBOUND"].includes(c.status);
      let modal = document.getElementById("cartonDetailModal");
      if (!modal) {
        modal = document.createElement("div");
        modal.id = "cartonDetailModal";
        modal.className = "fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4";
        document.body.appendChild(modal);
      }
      modal.classList.remove("hidden");
      modal.innerHTML = `
        <div class="bg-white w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden">
          <div class="p-4 bg-slate-900 text-white flex items-center justify-between">
            <span class="font-mono font-bold text-sm">Chi ti\u1ebft Th\u00f9ng: ${c.qr_code} (${c.status})</span>
            <button type="button" onclick="document.getElementById('cartonDetailModal').classList.add('hidden')" class="px-3 py-1 bg-slate-700 rounded-lg text-xs font-bold">\u0110\u00f3ng</button>
          </div>
          <div class="p-4 space-y-3 text-xs max-h-[75vh] overflow-y-auto">
            <div class="grid grid-cols-2 md:grid-cols-4 gap-2 bg-slate-50 p-3 rounded-xl border">
              <div><span class="text-slate-500">M\u00e3 h\u00e0ng:</span><div class="font-bold">${c.part_code}</div></div>
              <div><span class="text-slate-500">Lo\u1ea1i l\u00f4:</span><div class="font-bold">${c.lot_mode_computed}</div></div>
              <div><span class="text-slate-500">T\u1ed5ng b\u1ecdc / SL:</span><div class="font-bold">${c.total_bags} b\u1ecdc / ${c.total_quantity} pcs</div></div>
              <div><span class="text-slate-500">V\u1ecb tr\u00ed k\u1ec7:</span><div class="font-bold">${c.location || "Ch\u01b0a nh\u1eadp kho"}</div></div>
            </div>
            <div class="font-bold text-slate-800">Danh s\u00e1ch b\u1ecdc (BAG) b\u00ean trong:</div>
            <div class="border rounded-lg overflow-hidden">
              <table class="w-full text-xs">
                <thead><tr><th>QR B\u1ecdc</th><th>LOTNO</th><th class="text-right">SL</th><th>Tr\u1ea1ng th\u00e1i</th><th class="text-right">Thao t\u00e1c</th></tr></thead>
                <tbody>
                  ${(c.bags || []).map(b => `
                    <tr>
                      <td class="font-mono font-bold">${b.qr_code}</td>
                      <td class="text-blue-700 font-semibold">${b.lot_no}</td>
                      <td class="text-right font-bold">${b.quantity} pcs</td>
                      <td>${b.status}</td>
                      <td class="text-right">
                        ${canUnpack ? `<button type="button" onclick="PackagesModule.unpackBag('${c.qr_code}', '${b.qr_code}')" class="px-2 py-0.5 bg-rose-50 text-rose-700 border border-rose-200 rounded text-[11px] font-bold">G\u1ee1 kh\u1ecfi th\u00f9ng</button>` : "-"}
                      </td>
                    </tr>
                  `).join("") || `<tr><td colspan="5" class="text-center py-3 text-slate-400">Th\u00f9ng r\u1ed7ng</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    } catch (err) {
      showToast(err.message, true);
    }
  },

  async unpackBag(carton_qr, bag_qr) {
    try {
      const res = await ApiClient.request("/api/packages/unpack", {
        method: "POST",
        body: JSON.stringify({ carton_qr, bag_qrs: [bag_qr] })
      });
      showToast(res.message);
      await this.openCartonDetailModal(carton_qr);
      await this.render(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  printQrLabel(qrCode, partCode, sub1, sub2) {
    const win = window.open("", "_blank", "width=420,height=340");
    if (!win) return;
    const qrImg = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(qrCode)}`;
    win.document.write(`
      <html><head><title>In Tem QR - ${qrCode}</title></head>
      <body style="font-family:Arial,sans-serif;text-align:center;padding:16px;border:2px solid #111;margin:10px;">
        <div style="font-weight:bold;font-size:14px;">NISSEI ELECTRIC - TEM QR</div>
        <img src="${qrImg}" style="margin:8px auto;display:block;" onload="window.print()" />
        <div style="font-family:monospace;font-weight:bold;font-size:13px;">${qrCode}</div>
        <div style="font-size:12px;margin-top:4px;">M\u00e3 h\u00e0ng: <b>${partCode}</b> | ${sub1}</div>
        <div style="font-size:12px;margin-top:2px;">S\u1ed1 l\u01b0\u1ee3ng: <b>${sub2}</b></div>
      </body></html>
    `);
    win.document.close();
  },

  // RENDER KH?I NH?P KHO QR (D?NG CHUNG TRONG TAB QU?N L? NH?P KHO)
  renderInboundQrCard(cartons = []) {
    const readyCartons = cartons.filter(c => c.status === "READY");
    const openCartons = cartons.filter(c => !["OUTBOUND", "IN_STOCK", "BLOCKED"].includes(c.status));
    const c = this.scannedInboundCarton;
    return `
      <div class="bg-blue-50/70 p-4 md:p-5 rounded-xl border border-blue-200 shadow-sm space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-base font-extrabold text-blue-950">Nh\u1eadp kho b\u1eb1ng m\u00e3 QR Th\u00f9ng / B\u1ecdc (Khuy\u1ebfn ngh\u1ecb)</h3>
            <p class="text-xs text-blue-800">Qu\u00e9t QR b\u1eb1ng Camera \u0111i\u1ec7n tho\u1ea1i / m\u00e1y t\u00ednh ho\u1eb7c m\u00e1y b\u1eafn m\u00e3 v\u1ea1ch \u0111\u1ec3 nh\u1eadp kho nguy\u00ean th\u00f9ng ho\u1eb7c ki\u1ec3m \u0111\u1ebfm t\u1eebng b\u1ecdc.</p>
          </div>
          <span class="px-2.5 py-1 bg-blue-700 text-white rounded-full text-[11px] font-bold">S\u1eb5n s\u00e0ng nh\u1eadp: ${readyCartons.length} th\u00f9ng</span>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="bg-white p-4 rounded-xl border border-blue-200 space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="text-xs font-extrabold text-slate-800">Ph\u01b0\u01a1ng th\u1ee9c A: Nh\u1eadp nhanh theo QR Th\u00f9ng</span>
              <button type="button" onclick="PackagesModule.openCameraInboundCarton()" class="px-2.5 py-1 bg-blue-700 text-white rounded-lg text-[11px] font-bold">
                Qu\u00e9t Camera QR Th\u00f9ng
              </button>
            </div>
            <form onsubmit="PackagesModule.scanInboundCarton(event)" class="flex gap-2">
              <input id="inbCartonQrInput" list="readyCartonsList" required placeholder="Nh\u1eadp ho\u1eb7c qu\u00e9t QR th\u00f9ng..." class="flex-1 px-3 py-2 border rounded-lg text-xs font-mono" />
              <datalist id="readyCartonsList">
                ${readyCartons.map(x => `<option value="${x.qr_code}">${x.part_code} (${x.total_quantity} pcs)</option>`).join("")}
              </datalist>
              <button type="submit" class="px-3.5 py-2 bg-slate-900 text-white rounded-lg text-xs font-bold whitespace-nowrap">Ki\u1ec3m tra</button>
            </form>
            ${c ? `
              <div class="p-3 rounded-lg bg-emerald-50 border border-emerald-200 space-y-2 text-xs">
                <div class="flex justify-between font-bold text-emerald-900">
                  <span class="font-mono">${c.qr_code}</span>
                  <span>${c.lot_mode_computed} | ${c.total_quantity} pcs (${c.total_bags} b\u1ecdc)</span>
                </div>
                <div class="text-[11px] text-slate-700">${(c.bags || []).map(b => `${b.qr_code} (LOT ${b.lot_no}: ${b.quantity} pcs)`).join(", ")}</div>
                <div class="flex gap-2">
                  <input id="inbConfirmLocation" value="K\u1ec6-A01" class="w-28 px-2.5 py-1.5 border rounded-lg text-xs font-semibold bg-white" />
                  <button type="button" onclick="PackagesModule.confirmInboundCarton('${c.qr_code}')" class="flex-1 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold">
                    X\u00e1c nh\u1eadn Nh\u1eadp kho (IN_STOCK)
                  </button>
                </div>
              </div>
            ` : ""}
          </div>

          <div class="bg-white p-4 rounded-xl border border-blue-200 space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="text-xs font-extrabold text-slate-800">Ph\u01b0\u01a1ng th\u1ee9c B: Ki\u1ec3m \u0111\u1ebfm t\u1eebng QR B\u1ecdc</span>
              <button type="button" onclick="PackagesModule.openCameraInboundBag()" class="px-2.5 py-1 bg-slate-800 text-white rounded-lg text-[11px] font-bold">
                Qu\u00e9t Camera QR B\u1ecdc
              </button>
            </div>
            <form onsubmit="PackagesModule.scanInboundBag(event)" class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input id="inbScanBagCtn" list="openCartonsList" required placeholder="1. QR Th\u00f9ng \u0111\u00edch..." class="px-2.5 py-1.5 border rounded-lg text-xs font-mono" />
              <datalist id="openCartonsList">
                ${openCartons.map(x => `<option value="${x.qr_code}">${x.part_code} (${x.status})</option>`).join("")}
              </datalist>
              <input id="inbScanBagQr" required placeholder="2. Qu\u00e9t QR B\u1ecdc..." class="px-2.5 py-1.5 border rounded-lg text-xs font-mono" />
              <input id="inbScanBagMixReason" placeholder="L\u00fd do gh\u00e9p l\u00f4 (n\u1ebfu kh\u00e1c LOT)..." class="px-2.5 py-1.5 border rounded-lg text-xs" />
              <button type="submit" class="py-1.5 bg-blue-700 text-white rounded-lg text-xs font-bold">+ Gh\u00e9p b\u1ecdc ki\u1ec3m \u0111\u1ebfm</button>
            </form>
          </div>
        </div>
      </div>
    `;
  },

  openCameraInboundCarton() {
    QrScannerModal.open("Qu\u00e9t QR Th\u00f9ng c\u1ea7n Nh\u1eadp kho", (qr) => {
      const inp = document.getElementById("inbCartonQrInput");
      if (inp) {
        inp.value = qr;
        inp.closest("form").dispatchEvent(new Event("submit", { cancelable: true }));
      }
    });
  },

  openCameraInboundBag() {
    QrScannerModal.open("Qu\u00e9t QR B\u1ecdc v\u00e0o th\u00f9ng nh\u1eadp kho", (qr) => {
      const inp = document.getElementById("inbScanBagQr");
      if (inp) {
        inp.value = qr;
        inp.closest("form").dispatchEvent(new Event("submit", { cancelable: true }));
      }
    });
  },

  async scanInboundCarton(e) {
    e.preventDefault();
    const carton_qr = document.getElementById("inbCartonQrInput").value.trim();
    try {
      const res = await ApiClient.request("/api/inbound/scan-carton", {
        method: "POST",
        body: JSON.stringify({ carton_qr })
      });
      this.scannedInboundCarton = res.carton;
      showToast(res.message);
      await WarehouseModule.renderStockIn(document.getElementById("tabContent"));
    } catch (err) {
      this.scannedInboundCarton = null;
      showToast(err.message, true);
    }
  },

  async confirmInboundCarton(carton_qr) {
    const location = document.getElementById("inbConfirmLocation")?.value.trim() || "K\u1ec6-A01";
    try {
      const res = await ApiClient.request("/api/inbound/confirm", {
        method: "POST",
        body: JSON.stringify({ carton_qr, location })
      });
      this.scannedInboundCarton = null;
      showToast(res.message);
      await WarehouseModule.renderStockIn(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  async scanInboundBag(e) {
    e.preventDefault();
    const carton_qr = document.getElementById("inbScanBagCtn").value.trim();
    const bag_qr = document.getElementById("inbScanBagQr").value.trim();
    const mix_reason = document.getElementById("inbScanBagMixReason").value.trim();
    try {
      const res = await ApiClient.request("/api/inbound/scan-bag", {
        method: "POST",
        body: JSON.stringify({ carton_qr, bag_qr, mix_reason })
      });
      this.scannedInboundCarton = res.carton;
      showToast(res.message);
      await WarehouseModule.renderStockIn(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  },

  // RENDER KH?I XU?T KHO QR TH?NG (D?NG CHUNG TRONG TAB QU?N L? XU?T H?NG)
  renderOutboundQrCard(cartons = [], orders = []) {
    const inStockCartons = cartons.filter(c => c.status === "IN_STOCK");
    const c = this.scannedOutboundCarton;
    return `
      <div class="bg-rose-50/60 p-4 md:p-5 rounded-xl border border-rose-200 shadow-sm space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-base font-extrabold text-rose-950">Xu\u1ea5t kho b\u1eb1ng m\u00e3 QR TH\u00d9NG (B\u1eaft bu\u1ed9c qu\u00e9t nguy\u00ean th\u00f9ng)</h3>
            <p class="text-xs text-rose-800">Ch\u1ec9 cho ph\u00e9p qu\u00e9t QR TH\u00d9NG (IN_STOCK). H\u1ec7 th\u1ed1ng t\u1eeb ch\u1ed1i xu\u1ea5t l\u1ebb t\u1eebng b\u1ecdc ho\u1eb7c th\u00f9ng c\u00f3 b\u1ecdc l\u1ed7i/kh\u00f3a.</p>
          </div>
          <button type="button" onclick="PackagesModule.openCameraOutboundCarton()" class="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold shadow">
            Qu\u00e9t Camera QR Th\u00f9ng
          </button>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="bg-white p-4 rounded-xl border border-rose-200 space-y-2.5">
            <form onsubmit="PackagesModule.scanOutboundCarton(event)" class="flex gap-2">
              <input id="outCartonQrInput" list="inStockCartonsList" required placeholder="Qu\u00e9t ho\u1eb7c ch\u1ecdn QR TH\u00d9NG c\u1ea7n xu\u1ea5t..." class="flex-1 px-3 py-2 border rounded-lg text-xs font-mono" />
              <datalist id="inStockCartonsList">
                ${inStockCartons.map(x => `<option value="${x.qr_code}">${x.part_code} | ${x.total_quantity} pcs (${x.lot_mode_computed})</option>`).join("")}
              </datalist>
              <button type="submit" class="px-4 py-2 bg-slate-900 text-white rounded-lg text-xs font-bold whitespace-nowrap">Ki\u1ec3m tra</button>
            </form>
            ${c ? `
              <div class="p-3.5 rounded-xl bg-blue-50 border border-blue-200 space-y-2 text-xs">
                <div class="flex justify-between font-extrabold text-blue-900">
                  <span class="font-mono">${c.qr_code}</span>
                  <span>${c.lot_mode_computed} | ${c.total_quantity.toLocaleString()} pcs (${c.total_bags} b\u1ecdc)</span>
                </div>
                <div class="bg-white p-2 rounded border text-[11px]">
                  ${(c.lots || []).map(l => `\u2022 LOT <b>${l.lot_no}</b>: ${l.bag_count} b\u1ecdc (${l.total_qty.toLocaleString()} pcs)`).join("<br/>")}
                </div>
                <select id="outPoSelect" class="w-full px-2.5 py-1.5 border rounded-lg text-xs bg-white">
                  <option value="">-- Xu\u1ea5t kho kh\u00f4ng g\u1eafn PO --</option>
                  ${orders.filter(o => o.part_code === c.part_code && o.status !== 'Ho\u00e0n th\u00e0nh').map(o =>
                    `<option value="${o.po_number}">${o.po_number} - ${o.customer_name} (C\u00f2n ${Math.max(0, o.order_qty - o.shipped_qty)} pcs)</option>`
                  ).join("")}
                </select>
                <button type="button" onclick="PackagesModule.confirmOutboundCarton('${c.qr_code}')" class="w-full py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-extrabold">
                  X\u00c1C NH\u1eacN XU\u1ea4T NGUY\u00caN TH\u00d9NG (${c.total_quantity.toLocaleString()} PCS)
                </button>
              </div>
            ` : ""}
          </div>

          <div class="bg-white p-4 rounded-xl border border-rose-200">
            <div class="text-xs font-extrabold text-slate-800 mb-2">Th\u00f9ng \u0111ang s\u1eb5n s\u00e0ng xu\u1ea5t trong kho (${inStockCartons.length})</div>
            <div class="table-responsive border rounded-lg max-h-44">
              <table class="w-full text-xs">
                <thead><tr><th>QR Th\u00f9ng</th><th>M\u00e3 h\u00e0ng</th><th>LOTNO</th><th class="text-right">SL</th></tr></thead>
                <tbody>
                  ${inStockCartons.map(x => `
                    <tr class="cursor-pointer hover:bg-blue-50" onclick="document.getElementById('outCartonQrInput').value='${x.qr_code}'">
                      <td class="font-mono font-bold text-blue-700">${x.qr_code}</td>
                      <td>${x.part_code}</td>
                      <td class="text-[11px]">${(x.lots || []).map(l => l.lot_no).join(", ")}</td>
                      <td class="text-right font-bold">${x.total_quantity.toLocaleString()} pcs</td>
                    </tr>
                  `).join("") || `<tr><td colspan="4" class="text-center text-slate-400 py-3">Ch\u01b0a c\u00f3 th\u00f9ng IN_STOCK</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;
  },

  openCameraOutboundCarton() {
    QrScannerModal.open("Qu\u00e9t QR TH\u00d9NG c\u1ea7n Xu\u1ea5t kho", (qr) => {
      const inp = document.getElementById("outCartonQrInput");
      if (inp) {
        inp.value = qr;
        inp.closest("form").dispatchEvent(new Event("submit", { cancelable: true }));
      }
    });
  },

  async scanOutboundCarton(e) {
    e.preventDefault();
    const carton_qr = document.getElementById("outCartonQrInput").value.trim();
    try {
      const res = await ApiClient.request("/api/outbound/scan-carton", {
        method: "POST",
        body: JSON.stringify({ carton_qr })
      });
      this.scannedOutboundCarton = res.carton;
      showToast(res.message);
      await WarehouseModule.renderStockOut(document.getElementById("tabContent"));
    } catch (err) {
      this.scannedOutboundCarton = null;
      showToast(err.message, true);
    }
  },

  async confirmOutboundCarton(carton_qr) {
    const po_number = document.getElementById("outPoSelect")?.value || "";
    const idemKey = `OUT-${carton_qr}-${Date.now()}`;
    try {
      const resp = await fetch("/api/outbound/confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${ApiClient.getToken()}`,
          "X-Idempotency-Key": idemKey
        },
        body: JSON.stringify({ carton_qr, po_number })
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || "L\u1ed7i xu\u1ea5t kho");
      this.scannedOutboundCarton = null;
      showToast(data.message);
      await WarehouseModule.renderStockOut(document.getElementById("tabContent"));
    } catch (err) {
      showToast(err.message, true);
    }
  }
};
