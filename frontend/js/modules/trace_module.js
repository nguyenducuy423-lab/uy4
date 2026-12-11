const TraceModule = {
  allLots: [],
  allTxs: [],
  allLabels: [],
  allForces: [],
  lotLimit: 10,
  txLimit: 10,

  async render(container) {
    container.innerHTML = `
      <div class="bg-white rounded-xl shadow-sm border border-slate-200 p-4 md:p-6">
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-5">
          <div>
            <h2 class="text-lg font-bold text-slate-800">Tra cứu & Truy xuất nguồn gốc 360°</h2>
            <p class="text-xs text-slate-500">Tìm kiếm tức thì theo số LOTNO, mã sản phẩm, mã tem hoặc số đơn hàng PO</p>
          </div>
          <div class="flex flex-wrap gap-2 w-full md:w-auto">
            <input id="traceInput" type="text" placeholder="Nhập LOTNO, mã hàng, mã tem..."
              class="flex-1 md:w-64 px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-blue-600" />
            <button type="button" onclick="TraceModule.openQrScan()" class="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-sm font-bold whitespace-nowrap">Quét QR</button>
            <button onclick="TraceModule.search()" class="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-sm font-medium whitespace-nowrap">
              Truy xuất
            </button>
            <button onclick="TraceModule.exportTraceCsv()" class="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium whitespace-nowrap">
              Xuất Excel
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

  
  openDirectQrModal() {
    let m = document.getElementById("directTraceQrModal");
    if (!m) {
      m = document.createElement("div");
      m.id = "directTraceQrModal";
      m.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,0.75);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;";
      document.body.appendChild(m);
    }
    m.style.display = "flex";
    m.innerHTML = `
      <div style="background:#fff;width:100%;max-width:420px;border-radius:16px;overflow:hidden;box-shadow:0 20px 40px rgba(0,0,0,0.35);">
        <div style="background:#0f172a;color:#fff;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:14px;">Quét QR / Nhập mã truy xuất</strong>
          <button type="button" onclick="document.getElementById('directTraceQrModal').style.display='none'" style="background:#e11d48;color:#fff;border:none;border-radius:8px;padding:4px 10px;font-size:12px;font-weight:bold;cursor:pointer;">Đóng</button>
        </div>
        <div style="padding:16px;display:flex;flex-direction:column;gap:12px;font-size:13px;">
          <video id="directQrVideo" playsinline autoplay muted style="width:100%;max-height:220px;background:#020617;border-radius:10px;object-fit:cover;"></video>
          <div id="directQrMsg" style="color:#475569;text-align:center;">Đang thử kết nối camera...</div>
          <div style="display:flex;gap:8px;">
            <input id="directQrCodeInput" type="text" placeholder="Nhập hoặc dán mã QR (CTN-... / BAG-...)" style="flex:1;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;" />
            <button type="button" onclick="const v=document.getElementById('directQrCodeInput').value.trim(); if(v){document.getElementById('directTraceQrModal').style.display='none'; const t=document.getElementById('traceInput'); if(t){t.value=v; TraceModule.search();}}" style="background:#1d4ed8;color:#fff;border:none;border-radius:8px;padding:8px 14px;font-weight:bold;cursor:pointer;">Tra</button>
          </div>
        </div>
      </div>
    `;
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })
        .then(stream => {
          const vid = document.getElementById("directQrVideo");
          const msg = document.getElementById("directQrMsg");
          if (vid) { vid.srcObject = stream; vid.play(); }
          if (msg) msg.textContent = "Camera đã bật. Đưa mã QR vào khung hình hoặc nhập mã bên dưới.";
        })
        .catch(err => {
          const msg = document.getElementById("directQrMsg");
          if (msg) msg.textContent = "Không mở được camera (" + (err.name || err.message) + "). Hãy nhập mã ở ô bên dưới.";
        });
    } else {
      const msg = document.getElementById("directQrMsg");
      if (msg) msg.textContent = "Trình duyệt không hỗ trợ camera trực tiếp trên địa chỉ này. Hãy nhập mã ở ô bên dưới.";
    }
  },

  openQrScan() {
    let m = document.getElementById("traceQrModalBox");
    if (!m) {
      m = document.createElement("div");
      m.id = "traceQrModalBox";
      m.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,0.78);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;";
      document.body.appendChild(m);
    }
    m.style.display = "flex";
    m.innerHTML = `
      <div style="background:#fff;width:100%;max-width:450px;border-radius:16px;overflow:hidden;box-shadow:0 20px 45px rgba(0,0,0,0.4);">
        <div style="background:#0f172a;color:#fff;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:14px;">Quét mã QR / Tải ảnh QR</strong>
          <button type="button" id="traceQrCloseBtn" style="background:#e11d48;color:#fff;border:none;border-radius:8px;padding:4px 10px;font-size:12px;font-weight:bold;cursor:pointer;">Đóng</button>
        </div>
        <div style="padding:14px;display:flex;flex-direction:column;gap:10px;font-size:12px;">
          <select id="traceQrCamSel" style="display:none;width:100%;padding:6px 8px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;"></select>
          <div style="background:#020617;border-radius:10px;overflow:hidden;min-height:210px;display:flex;align-items:center;justify-content:center;">
            <video id="traceQrVideo" playsinline autoplay muted style="width:100%;max-height:240px;object-fit:contain;"></video>
          </div>
          <div id="traceQrStatus" style="color:#334155;text-align:center;font-weight:600;">Đang khởi động camera...</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <label style="padding:8px;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;border-radius:8px;font-weight:700;text-align:center;cursor:pointer;">
              Tải ảnh QR lên
              <input id="traceQrFile" type="file" accept="image/*" style="display:none;" />
            </label>
            <button type="button" id="traceQrFocusBtn" style="padding:8px;background:#f1f5f9;color:#0f172a;border:1px solid #cbd5e1;border-radius:8px;font-weight:700;cursor:pointer;">Nhập mã tay</button>
          </div>
          <div style="display:flex;gap:8px;">
            <input id="traceQrManual" type="text" placeholder="Nhập hoặc dán mã (CTN-... / BAG-...)" style="flex:1;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;" />
            <button type="button" id="traceQrGoBtn" style="background:#1d4ed8;color:#fff;border:none;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer;">Tra</button>
          </div>
        </div>
      </div>
    `;

    let stream = null;
    let timer = null;
    const stopAll = () => {
      if (timer) { clearInterval(timer); timer = null; }
      if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    };
    const applyCode = (raw) => {
      const val = (raw || "").trim();
      if (!val) return;
      stopAll();
      m.style.display = "none";
      const inp = document.getElementById("traceInput");
      if (inp) { inp.value = val; }
      TraceModule.search();
    };

    document.getElementById("traceQrCloseBtn").onclick = () => { stopAll(); m.style.display = "none"; };
    document.getElementById("traceQrFocusBtn").onclick = () => { const el = document.getElementById("traceQrManual"); if (el) el.focus(); };
    document.getElementById("traceQrGoBtn").onclick = () => { const el = document.getElementById("traceQrManual"); applyCode(el ? el.value : ""); };
    document.getElementById("traceQrManual").addEventListener("keyup", (e) => { if (e.key === "Enter") applyCode(e.target.value); });

    const ensureJsQr = () => new Promise((resolve) => {
      if (typeof window.jsQR === "function") return resolve(true);
      const urls = [
        "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js",
        "https://unpkg.com/jsqr@1.4.0/dist/jsQR.js"
      ];
      let i = 0;
      const tryNext = () => {
        if (i >= urls.length) return resolve(false);
        const s = document.createElement("script");
        s.src = urls[i++];
        s.onload = () => resolve(typeof window.jsQR === "function");
        s.onerror = tryNext;
        document.head.appendChild(s);
      };
      tryNext();
    });

    const detector = ("BarcodeDetector" in window) ? (() => {
      try { return new window.BarcodeDetector({ formats: ["qr_code", "code_128", "code_39", "data_matrix", "ean_13"] }); }
      catch (_) { return null; }
    })() : null;

    const tryJsQrOnCanvas = (canvas, ctx, highContrast = false) => {
      if (typeof window.jsQR !== "function") return null;
      try {
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = img.data;
        if (highContrast) {
          for (let i = 0; i < data.length; i += 4) {
            const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            const v = lum > 138 ? 255 : 0;
            data[i] = data[i + 1] = data[i + 2] = v;
          }
        }
        const hit = window.jsQR(data, canvas.width, canvas.height, { inversionAttempts: "attemptBoth" });
        if (hit && hit.data && hit.data.trim()) return hit.data.trim();
      } catch (_) {}
      return null;
    };

    const decodeCanvasSensitive = async (canvas, ctx, includeContrast = false) => {
      const direct = tryJsQrOnCanvas(canvas, ctx, false);
      if (direct) return direct;

      // C?t v?ng trung t?m 60% & 45% ?? b?t m? QR nh? ho?c n?m ? gi?a khung
      for (const ratio of [0.6, 0.45]) {
        const cw = Math.max(32, Math.round(canvas.width * ratio));
        const ch = Math.max(32, Math.round(canvas.height * ratio));
        const sx = Math.max(0, Math.round((canvas.width - cw) / 2));
        const sy = Math.max(0, Math.round((canvas.height - ch) / 2));
        const crop = document.createElement("canvas");
        crop.width = Math.min(900, cw);
        crop.height = Math.min(900, ch);
        const cctx = crop.getContext("2d", { willReadFrequently: true });
        cctx.drawImage(canvas, sx, sy, cw, ch, 0, 0, crop.width, crop.height);
        const hit = tryJsQrOnCanvas(crop, cctx, false);
        if (hit) return hit;
        if (includeContrast) {
          const hc = tryJsQrOnCanvas(crop, cctx, true);
          if (hc) return hc;
        }
      }

      if (includeContrast) {
        const fullHc = tryJsQrOnCanvas(canvas, ctx, true);
        if (fullHc) return fullHc;
      }

      if (detector) {
        try {
          const res = await detector.detect(canvas);
          if (res && res.length > 0 && res[0].rawValue && res[0].rawValue.trim()) {
            return res[0].rawValue.trim();
          }
        } catch (_) {}
      }
      return null;
    };

    const loadImageElement = (file) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = (e) => reject(e);
        img.src = reader.result;
      };
      reader.onerror = (e) => reject(e);
      reader.readAsDataURL(file);
    });

    const fileInputEl = document.getElementById("traceQrFile");
    if (fileInputEl) {
      fileInputEl.addEventListener("change", async (e) => {
        const inputEl = e.target;
        const f = inputEl.files && inputEl.files[0];
        const st = document.getElementById("traceQrStatus");
        if (!f) {
          if (st) st.textContent = "Chưa chọn file ảnh nào.";
          return;
        }
        if (st) st.textContent = "Đang đọc ảnh: " + f.name + "...";
        try {
          const loaded = await ensureJsQr();
          if (!loaded && !detector && st) {
            st.textContent = "Không tải được jsQR và trình duyệt không có BarcodeDetector; hãy nhập mã tay.";
            return;
          }
          const img = await loadImageElement(f);
          const w = img.naturalWidth || img.width || 600;
          const h = img.naturalHeight || img.height || 600;
          for (const maxSide of [1600, 1100, 760, 480]) {
            const sc = Math.min(1, maxSide / Math.max(w, h));
            const c = document.createElement("canvas");
            c.width = Math.max(1, Math.round(w * sc));
            c.height = Math.max(1, Math.round(h * sc));
            const cx = c.getContext("2d", { willReadFrequently: true });
            cx.drawImage(img, 0, 0, c.width, c.height);
            const code = await decodeCanvasSensitive(c, cx, true);
            if (code) {
              inputEl.value = "";
              return applyCode(code);
            }
          }
          if (st) st.textContent = "Chưa đọc được mã QR trong ảnh (" + f.name + "). Hãy chụp/cắt sát mã QR hoặc nhập mã tay.";
        } catch (err) {
          if (st) st.textContent = "Lỗi xử lý ảnh: " + (err && (err.message || err.name) || "lỗi không xác định");
        } finally {
          inputEl.value = "";
        }
      });
    }

    const getStreamWithFallback = async (devId) => {
      const attempts = devId
        ? [{ video: { deviceId: { exact: devId }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }, { video: true, audio: false }]
        : [
            { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
            { video: { facingMode: { ideal: "user" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
            { video: true, audio: false }
          ];
      let lastErr = null;
      for (const c of attempts) {
        try { return await navigator.mediaDevices.getUserMedia(c); }
        catch (err) { lastErr = err; }
      }
      throw lastErr || new Error("Không mở được camera");
    };

    const startCam = async (devId) => {
      stopAll();
      const vid = document.getElementById("traceQrVideo");
      const st = document.getElementById("traceQrStatus");
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !vid) {
        if (st) st.textContent = "Trình duyệt không hỗ trợ camera; hãy dùng 'Tải ảnh QR lên' hoặc nhập mã tay.";
        return;
      }
      try {
        stream = await getStreamWithFallback(devId);
        vid.srcObject = stream;
        await vid.play();
        const hasJs = await ensureJsQr();
        if (st) st.textContent = "Camera đã bật (" + (hasJs ? "jsQR" : "Native") + ") — độ nhạy cao, đưa mã QR vào khung...";
        const c = document.createElement("canvas");
        const cx = c.getContext("2d", { willReadFrequently: true });
        let ticks = 0;
        timer = setInterval(async () => {
          if (!vid.videoWidth || !vid.videoHeight) return;
          ticks += 1;
          const sc = Math.min(1, 1024 / Math.max(vid.videoWidth, vid.videoHeight));
          c.width = Math.max(1, Math.round(vid.videoWidth * sc));
          c.height = Math.max(1, Math.round(vid.videoHeight * sc));
          cx.drawImage(vid, 0, 0, c.width, c.height);
          const code = await decodeCanvasSensitive(c, cx, ticks % 3 === 0);
          if (code) return applyCode(code);
          if (st && ticks % 6 === 0) {
            st.textContent = "Đang quét độ nhạy cao (" + ticks + " lượt)...";
          }
        }, 180);
      } catch (err) {
        if (st) st.textContent = "Lỗi camera (" + (err.name || err.message) + "). Hãy dùng 'Tải ảnh QR lên' hoặc nhập mã tay.";
      }
    };

    (async () => {
      try {
        if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
          const pre = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }).catch(() => null);
          if (pre) pre.getTracks().forEach(t => t.stop());
          const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "videoinput");
          const sel = document.getElementById("traceQrCamSel");
          if (cams.length > 1 && sel) {
            sel.style.display = "block";
            sel.innerHTML = cams.map((d, idx) => `<option value="${d.deviceId}">${d.label || "Camera #" + (idx + 1)}</option>`).join("");
            const back = cams.find(d => /back|rear|environment/i.test(d.label || ""));
            if (back) sel.value = back.deviceId;
            sel.onchange = () => startCam(sel.value);
            return startCam(sel.value);
          }
        }
      } catch (_) {}
      startCam(null);
    })();
  },

  openCameraTrace() {
    QrScannerModal.open("Qu\u00e9t m\u00e3 QR Th\u00f9ng / B\u1ecdc \u0111\u1ec3 Truy xu\u1ea5t 360\u00b0", (qr) => {
      const inp = document.getElementById("traceInput");
      if (inp) {
        inp.value = qr;
        this.search();
      }
    });
  },

  async lookupQrHierarchy(kw) {
    const box = document.getElementById("qrPackageTraceCard");
    if (!box) return;
    if (!kw) { box.innerHTML = ""; return; }
    const upper = kw.toUpperCase();
    try {
      if (upper.startsWith("CTN-") || upper.startsWith("BOX-")) {
        const res = await ApiClient.request(`/api/trace/carton/${encodeURIComponent(kw)}`);
        const c = res.carton;
        const statusLabel = c.status === "OUTBOUND" ? "\u0110\u00c3 XU\u1ea4T KHO" : c.status === "IN_STOCK" ? "\u0110ANG T\u1ed2N TRONG KHO" : c.status;
        box.innerHTML = `
          <div class="p-4 rounded-xl bg-blue-50 border border-blue-200 space-y-2.5 text-xs">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="font-mono font-extrabold text-sm text-blue-950">TH\u00d9NG (CARTON): ${c.qr_code}</span>
              <span class="px-3 py-1 rounded-full font-extrabold ${c.status === 'OUTBOUND' ? 'bg-purple-700 text-white' : c.status === 'IN_STOCK' ? 'bg-emerald-700 text-white' : 'bg-amber-600 text-white'}">
                Tr\u1ea1ng th\u00e1i: ${statusLabel}
              </span>
            </div>
            <div class="grid grid-cols-2 md:grid-cols-4 gap-2 bg-white p-2.5 rounded-lg border border-blue-100">
              <div><span class="text-slate-500">M\u00e3 h\u00e0ng:</span><div class="font-bold">${c.part_code}</div></div>
              <div><span class="text-slate-500">Lo\u1ea1i l\u00f4:</span><div class="font-bold">${c.lot_mode_computed}</div></div>
              <div><span class="text-slate-500">T\u1ed5ng SL:</span><div class="font-bold">${c.total_quantity.toLocaleString()} pcs (${c.total_bags} b\u1ecdc)</div></div>
              <div><span class="text-slate-500">V\u1ecb tr\u00ed k\u1ec7:</span><div class="font-bold">${c.location || "Ch\u01b0a nh\u1eadp kho"}</div></div>
            </div>
            <div><b>Danh s\u00e1ch b\u1ecdc (BAG) b\u00ean trong:</b> ${(c.bags || []).map(b => `<span class="inline-block px-2 py-0.5 mr-1 mt-1 bg-white border rounded font-mono">${b.qr_code} (LOT ${b.lot_no}: ${b.quantity} pcs - ${b.status})</span>`).join("")}</div>
          </div>
        `;
        return;
      }
      if (upper.startsWith("BAG-")) {
        const res = await ApiClient.request(`/api/trace/bag/${encodeURIComponent(kw)}`);
        const b = res.bag;
        const p = res.parent_carton;
        box.innerHTML = `
          <div class="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2 text-xs">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="font-mono font-extrabold text-sm text-emerald-950">B\u1eccC (BAG): ${b.qr_code}</span>
              <span class="px-3 py-1 rounded-full bg-emerald-700 text-white font-bold">Tr\u1ea1ng th\u00e1i b\u1ecdc: ${b.status}</span>
            </div>
            <div>M\u00e3 h\u00e0ng: <b>${b.part_code}</b> | LOTNO: <b class="text-blue-700">${b.lot_no}</b> | S\u1ed1 l\u01b0\u1ee3ng: <b>${b.quantity} pcs</b></div>
            <div class="p-2.5 bg-white rounded-lg border border-emerald-200">
              ${p ? `N\u1eb1m trong Th\u00f9ng: <b class="font-mono text-blue-700">${p.qr_code}</b> | Tr\u1ea1ng th\u00e1i th\u00f9ng: <b>${p.status}</b> | V\u1ecb tr\u00ed: <b>${p.location || "Ch\u01b0a nh\u1eadp kho"}</b>` : "<b>B\u1ecdc l\u1ebb ch\u01b0a \u0111\u01b0\u1ee3c \u0111\u00f3ng v\u00e0o th\u00f9ng n\u00e0o.</b>"}
            </div>
          </div>
        `;
        return;
      }
      // Th? tra c?u LOTNO trong h? th?ng ??ng g?i
      const lotRes = await ApiClient.request(`/api/trace/lot/${encodeURIComponent(kw)}`).catch(() => null);
      if (lotRes && lotRes.total_bags > 0) {
        box.innerHTML = `
          <div class="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5 text-xs">
            <div class="font-extrabold text-amber-950">Truy xu\u1ea5t \u0111\u00f3ng g\u00f3i LOTNO: ${lotRes.lot_no}</div>
            <div>T\u1ed5ng s\u1ed1 b\u1ecdc: <b>${lotRes.total_bags} b\u1ecdc</b> | \u0110ang t\u1ed3n trong kho: <b>${lotRes.qty_in_stock_packages} pcs</b> | \u0110\u00e3 xu\u1ea5t kho: <b>${lotRes.qty_outbound_packages} pcs</b></div>
            <div>Thu\u1ed9c c\u00e1c th\u00f9ng: ${(lotRes.cartons || []).map(x => `<span class="font-mono font-bold text-blue-700">${x.qr_code} (${x.status})</span>`).join(", ") || "Ch\u01b0a \u0111\u00f3ng th\u00f9ng"}</div>
          </div>
        `;
      } else {
        box.innerHTML = "";
      }
    } catch (err) {
      box.innerHTML = `<div class="p-3 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs">${err.message}</div>`;
    }
  },

  async search() {
    const q = document.getElementById("traceInput")?.value || "";
    try {
      const data = await ApiClient.request(`/api/inventory/trace?q=${encodeURIComponent(q)}`);
      this.allLots = Array.isArray(data.lots) ? data.lots : [];
      this.allTxs = Array.isArray(data.transactions) ? data.transactions : [];
      this.allLabels = Array.isArray(data.labels) ? data.labels : [];
      this.allForces = Array.isArray(data.force_measurements) ? data.force_measurements : [];
      this.lotLimit = 10;
      this.txLimit = 10;
      this.renderTables();
    } catch (err) {
      showToast(err.message, true);
    }
  },

  exportTraceCsv() {
    const today = new Date().toISOString().slice(0, 10);
    const headers = ["Loại dữ liệu", "Số LOTNO", "Mã hàng", "Mã phiếu / Tem / Thiết bị", "Số lượng / Lực (N)", "Trạng thái / PO", "Thời gian"];
    const rows = [];
    this.allLots.forEach(l => rows.push(["LÔ HÀNG", l.lot_no, l.part_code, l.location, l.qty_available, l.qc_status, l.created_at || ""]));
    this.allTxs.forEach(t => rows.push(["GIAO DỊCH " + t.tx_type, t.lot_no, t.part_code, t.tx_code, t.qty, t.po_number || t.export_mode || "", t.created_at]));
    this.allLabels.forEach(lb => rows.push(["TEM " + lb.label_type, lb.lot_no, lb.part_code, lb.label_code, lb.qty, lb.status || "", lb.created_at || ""]));
    this.allForces.forEach(f => rows.push(["ĐO LỰC QC", f.lot_no, f.part_code, f.machine_id, f.peak_force_n + " N", f.result, f.measured_at]));
    exportCsvReport(`NISSEI_TruyXuatNguonGoc_${today}.csv`, headers, rows);
  },

  loadMoreLots() { this.lotLimit += 20; this.renderTables(); },
  collapseLots() { this.lotLimit = 10; this.renderTables(); },
  loadMoreTxs() { this.txLimit += 20; this.renderTables(); },
  collapseTxs() { this.txLimit = 10; this.renderTables(); },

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
                  <td><span class="badge ${l.qc_status === 'OK' ? 'bg-emerald-100 text-emerald-800' : l.qc_status === 'NG' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}">${l.qc_status}</span></td>
                </tr>
              `).join("") || `<tr><td colspan="7" class="text-center text-slate-400 py-4">Không tìm thấy lô hàng phù hợp</td></tr>`}
            </tbody>
          </table>
        </div>
        ${this.allLots.length > 10 ? `
          <div class="mt-2.5 flex items-center justify-between text-xs text-slate-500">
            <span>Đang hiển thị <strong>${visibleLots.length}</strong> / ${this.allLots.length} mục</span>
            <div class="flex gap-2">
              ${remainingLots > 0 ? `<button type="button" onclick="TraceModule.loadMoreLots()" class="px-3.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold rounded-lg border border-blue-200">Xem thêm (+${nextLotStep} mục)</button>` : ""}
              ${this.lotLimit > 10 ? `<button type="button" onclick="TraceModule.collapseLots()" class="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg">Thu gọn</button>` : ""}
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
              ${remainingTxs > 0 ? `<button type="button" onclick="TraceModule.loadMoreTxs()" class="px-3.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold rounded-lg border border-blue-200">Xem thêm (+${nextTxStep} mục)</button>` : ""}
              ${this.txLimit > 10 ? `<button type="button" onclick="TraceModule.collapseTxs()" class="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg">Thu gọn</button>` : ""}
            </div>
          </div>
        ` : ""}
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div>
          <h3 class="text-sm font-bold text-slate-700 mb-2">3. Tem bọc & Tem thùng đã phát hành (${this.allLabels.length})</h3>
          <div class="table-responsive border border-slate-200 rounded-lg max-h-72 overflow-y-auto">
            <table>
              <thead>
                <tr>
                  <th>Mã tem</th>
                  <th>Loại tem</th>
                  <th>LOTNO</th>
                  <th>Số lượng</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                ${this.allLabels.slice(0, 30).map(lb => `
                  <tr>
                    <td class="font-mono text-xs font-bold text-indigo-700">${lb.label_code}</td>
                    <td class="text-xs">${lb.label_type}</td>
                    <td class="text-xs font-semibold">${lb.lot_no}</td>
                    <td class="font-bold">${lb.qty}</td>
                    <td class="text-xs">${lb.status || 'ACTIVE'}</td>
                  </tr>
                `).join("") || `<tr><td colspan="5" class="text-center text-slate-400 py-4">Chưa có dữ liệu tem</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <h3 class="text-sm font-bold text-slate-700 mb-2">4. Hồ sơ đo lực phá QC (${this.allForces.length})</h3>
          <div class="table-responsive border border-slate-200 rounded-lg max-h-72 overflow-y-auto">
            <table>
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>LOTNO</th>
                  <th>Lực đo (N)</th>
                  <th>Chuẩn (N)</th>
                  <th>Kết quả</th>
                </tr>
              </thead>
              <tbody>
                ${this.allForces.slice(0, 30).map(f => `
                  <tr>
                    <td class="text-xs font-mono text-slate-500">${f.measured_at}</td>
                    <td class="text-xs font-semibold">${f.lot_no}</td>
                    <td class="font-bold ${f.result === 'OK' ? 'text-emerald-700' : 'text-rose-600'}">${Number(f.peak_force_n).toFixed(2)} N</td>
                    <td class="text-xs text-slate-500">${f.min_spec_n}-${f.max_spec_n}</td>
                    <td><span class="badge ${f.result === 'OK' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}">${f.result}</span></td>
                  </tr>
                `).join("") || `<tr><td colspan="5" class="text-center text-slate-400 py-4">Chưa có dữ liệu đo lực</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }
};
