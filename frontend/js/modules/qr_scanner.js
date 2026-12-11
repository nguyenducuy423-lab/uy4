const QrScannerModal = {
  stream: null,
  scanTimer: null,
  detector: null,
  onResultCallback: null,
  devices: [],
  scanCount: 0,

  async open(title, onResult) {
    this.onResultCallback = onResult;
    this.scanCount = 0;
    let modal = document.getElementById("globalQrScannerModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "globalQrScannerModal";
      modal.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,0.78);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;";
      document.body.appendChild(modal);
    }

    modal.innerHTML = `
      <div style="background:#fff;width:100%;max-width:440px;border-radius:16px;overflow:hidden;box-shadow:0 20px 40px rgba(0,0,0,0.35);">
        <div style="background:#0f172a;color:#fff;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:14px;">${title || "Quét mã QR"}</strong>
          <button type="button" onclick="QrScannerModal.close()" style="background:#e11d48;color:#fff;border:none;border-radius:8px;padding:4px 10px;font-size:12px;font-weight:bold;cursor:pointer;">Đóng</button>
        </div>
        <div style="padding:14px;display:flex;flex-direction:column;gap:10px;font-size:12px;">
          <div id="qrCamSelectWrap" style="display:none;">
            <select id="qrCamSelect" onchange="QrScannerModal.startStream(this.value)" style="width:100%;padding:6px 8px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;"></select>
          </div>
          <div style="position:relative;width:100%;background:#020617;border-radius:10px;overflow:hidden;min-height:220px;display:flex;align-items:center;justify-content:center;">
            <video id="qrVideoEl" playsinline autoplay muted style="width:100%;max-height:250px;object-fit:cover;"></video>
          </div>
          <div id="qrCamStatus" style="color:#334155;text-align:center;font-weight:600;">Đang khởi động camera và bộ quét QR...</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <label style="padding:8px;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;border-radius:8px;font-weight:700;text-align:center;cursor:pointer;">
              Chọn ảnh QR
              <input type="file" accept="image/*" capture="environment" style="display:none;" onchange="QrScannerModal.handleImageFile(this)" />
            </label>
            <button type="button" onclick="QrScannerModal.focusManualInput()" style="padding:8px;background:#f1f5f9;color:#0f172a;border:1px solid #cbd5e1;border-radius:8px;font-weight:700;cursor:pointer;">
              Nhập mã tay
            </button>
          </div>
          <div style="display:flex;gap:8px;">
            <input id="qrManualInput" type="text" placeholder="Nhập hoặc dán mã (CTN-... / BAG-...)" style="flex:1;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;" />
            <button type="button" onclick="QrScannerModal.submitManual()" style="background:#1d4ed8;color:#fff;border:none;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer;">Tra</button>
          </div>
        </div>
      </div>
    `;
    modal.style.display = "flex";

    if ("BarcodeDetector" in window) {
      try {
        this.detector = new window.BarcodeDetector({ formats: ["qr_code", "code_128", "code_39", "data_matrix", "ean_13"] });
      } catch (_) {
        this.detector = null;
      }
    }

    await this.initCameras();
  },

  async initCameras() {
    const statusEl = document.getElementById("qrCamStatus");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (statusEl) statusEl.textContent = "Trình duyệt chặn camera; hãy dùng 'Chọn ảnh QR' hoặc 'Nhập mã tay'.";
      return;
    }
    try {
      const tempStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      tempStream.getTracks().forEach(t => t.stop());

      const allDevs = await navigator.mediaDevices.enumerateDevices();
      this.devices = allDevs.filter(d => d.kind === "videoinput");
      const selWrap = document.getElementById("qrCamSelectWrap");
      const sel = document.getElementById("qrCamSelect");
      if (this.devices.length > 1 && sel && selWrap) {
        selWrap.style.display = "block";
        sel.innerHTML = this.devices.map((d, i) => `<option value="${d.deviceId}">${d.label || "Camera #" + (i + 1)}</option>`).join("");
        const backCam = this.devices.find(d => /back|rear|environment/i.test(d.label || ""));
        if (backCam) sel.value = backCam.deviceId;
      }
      await this.startStream(sel && sel.value ? sel.value : null);
    } catch (err) {
      if (statusEl) statusEl.textContent = "Lỗi quyền camera (" + (err.name || err.message) + "). Hãy dùng 'Chọn ảnh QR' hoặc nhập mã tay.";
    }
  },

  async startStream(deviceId) {
    this.stopStream();
    const video = document.getElementById("qrVideoEl");
    const statusEl = document.getElementById("qrCamStatus");
    if (!video) return;

    const videoConstraint = deviceId
      ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
      : { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } };

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraint, audio: false });
      video.srcObject = this.stream;
      await video.play();
      const engineName = typeof window.jsQR === "function" ? "jsQR" : (this.detector ? "BarcodeDetector" : "Không có bộ giải mã");
      if (statusEl) statusEl.textContent = "Camera đã bật (" + engineName + ") — đưa mã QR cách đều khung hình...";
      this.startScanLoop(video);
    } catch (err) {
      if (statusEl) statusEl.textContent = "Không mở được luồng camera: " + (err.message || err.name);
    }
  },

  decodeFromCanvas(canvas, ctx) {
    if (typeof window.jsQR === "function") {
      try {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const qr = window.jsQR(imgData.data, imgData.width, imgData.height, { inversionAttempts: "attemptBoth" });
        if (qr && qr.data && qr.data.trim()) return qr.data.trim();
      } catch (_) {}
    }
    return null;
  },

  startScanLoop(video) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    this.scanTimer = setInterval(async () => {
      if (!video.videoWidth || !video.videoHeight) return;
      this.scanCount += 1;

      const maxDim = 640;
      const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const jsQrVal = this.decodeFromCanvas(canvas, ctx);
      if (jsQrVal) {
        this.emitResult(jsQrVal);
        return;
      }

      if (this.detector) {
        try {
          const codes = await this.detector.detect(canvas);
          if (codes && codes.length > 0 && codes[0].rawValue && codes[0].rawValue.trim()) {
            this.emitResult(codes[0].rawValue.trim());
            return;
          }
        } catch (_) {}
      }

      const statusEl = document.getElementById("qrCamStatus");
      if (statusEl && this.scanCount % 4 === 0) {
        statusEl.textContent = "Đang quét... (" + this.scanCount + " lượt) — giữ QR đủ sáng & không bị lóa";
      }
    }, 300);
  },

  async handleImageFile(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    const statusEl = document.getElementById("qrCamStatus");
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      const maxDim = 900;
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      const val = this.decodeFromCanvas(canvas, ctx);
      if (val) {
        this.emitResult(val);
        return;
      }
      if (this.detector) {
        const codes = await this.detector.detect(canvas);
        if (codes && codes.length > 0 && codes[0].rawValue && codes[0].rawValue.trim()) {
          this.emitResult(codes[0].rawValue.trim());
          return;
        }
      }
    } catch (_) {}
    if (statusEl) statusEl.textContent = "Chưa đọc được mã từ ảnh " + file.name + ". Hãy chụp rõ mã QR hoặc nhập mã tay bên dưới.";
    this.focusManualInput();
  },

  focusManualInput() {
    const el = document.getElementById("qrManualInput");
    if (el) el.focus();
  },

  submitManual() {
    const el = document.getElementById("qrManualInput");
    const val = (el && el.value || "").trim();
    if (!val) return;
    this.emitResult(val);
  },

  emitResult(code) {
    const cb = this.onResultCallback;
    this.close();
    if (typeof cb === "function") cb(code);
  },

  stopStream() {
    if (this.scanTimer) {
      clearInterval(this.scanTimer);
      this.scanTimer = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop());
      this.stream = null;
    }
  },

  close() {
    this.stopStream();
    const modal = document.getElementById("globalQrScannerModal");
    if (modal) modal.style.display = "none";
  }
};
