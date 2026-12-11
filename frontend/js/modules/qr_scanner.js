const QrScannerModal = {
  stream: null,
  scanTimer: null,
  detector: null,
  onResultCallback: null,
  devices: [],

  async open(title, onResult) {
    this.onResultCallback = onResult;
    let modal = document.getElementById("globalQrScannerModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "globalQrScannerModal";
      modal.className = "fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4";
      document.body.appendChild(modal);
    }

    modal.innerHTML = `
      <div class="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden">
        <div class="p-4 bg-slate-900 text-white flex items-center justify-between">
          <span class="font-bold text-sm">${title || "Quét mã QR"}</span>
          <button type="button" onclick="QrScannerModal.close()" class="px-3 py-1 bg-rose-600 hover:bg-rose-700 rounded-lg text-xs font-bold">Đóng</button>
        </div>
        <div class="p-4 space-y-3 text-xs">
          <div id="qrCamSelectWrap" class="hidden">
            <select id="qrCamSelect" onchange="QrScannerModal.startStream(this.value)" class="w-full px-2.5 py-1.5 border rounded-lg bg-white"></select>
          </div>
          <div id="qrReaderBox" class="w-full rounded-xl overflow-hidden bg-slate-950 min-h-[240px] flex items-center justify-center text-white p-3 text-center">
            <video id="qrVideoEl" playsinline autoplay muted class="w-full max-h-[260px] object-cover rounded-lg"></video>
          </div>
          <div id="qrCamStatus" class="text-slate-600 text-center font-medium">Đang kết nối Camera...</div>
          <div class="grid grid-cols-2 gap-2 pt-1">
            <label class="px-3 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg font-bold text-center cursor-pointer">
              Chọn ảnh QR
              <input type="file" accept="image/*" capture="environment" class="hidden" onchange="QrScannerModal.handleImageFile(this)" />
            </label>
            <button type="button" onclick="QrScannerModal.focusManualInput()" class="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-bold">
              Nhập mã tay
            </button>
          </div>
          <div id="qrManualWrap" class="flex gap-2">
            <input id="qrManualInput" type="text" placeholder="Dán hoặc nhập mã CTN-... / BAG-..." class="flex-1 px-3 py-2 border rounded-lg" />
            <button type="button" onclick="QrScannerModal.submitManual()" class="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold">Tra</button>
          </div>
        </div>
      </div>
    `;
    modal.classList.remove("hidden");

    if ("BarcodeDetector" in window) {
      try {
        this.detector = new window.BarcodeDetector({ formats: ["qr_code", "code_128", "code_39"] });
      } catch (_) {
        this.detector = null;
      }
    }

    await this.initCameras();
  },

  async initCameras() {
    const statusEl = document.getElementById("qrCamStatus");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (statusEl) statusEl.textContent = "Trình duyệt chặn Camera trên HTTP; hãy dùng 'Chọn ảnh QR' hoặc 'Nhập mã tay'.";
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
        selWrap.classList.remove("hidden");
        sel.innerHTML = this.devices.map((d, i) => `<option value="${d.deviceId}">${d.label || "Camera #" + (i + 1)}</option>`).join("");
        const backCam = this.devices.find(d => /back|rear|environment/i.test(d.label || ""));
        if (backCam) sel.value = backCam.deviceId;
      }
      await this.startStream(sel && sel.value ? sel.value : null);
    } catch (err) {
      if (statusEl) statusEl.textContent = "Không mở được Camera (" + (err.name || err.message) + "). Hãy dùng 'Chọn ảnh QR' hoặc nhập mã.";
    }
  },

  async startStream(deviceId) {
    this.stopStream();
    const video = document.getElementById("qrVideoEl");
    const statusEl = document.getElementById("qrCamStatus");
    if (!video) return;

    const constraints = {
      video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: "environment" } },
      audio: false
    };
    try {
      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
      video.srcObject = this.stream;
      await video.play();
      if (statusEl) statusEl.textContent = "Đang mở Camera — đưa mã QR vào khung hình...";
      this.startScanLoop(video);
    } catch (err) {
      if (statusEl) statusEl.textContent = "Lỗi luồng Camera: " + (err.message || err.name);
    }
  },

  startScanLoop(video) {
    if (!this.detector) return;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    this.scanTimer = setInterval(async () => {
      if (!video.videoWidth || !video.videoHeight) return;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      try {
        const codes = await this.detector.detect(canvas);
        if (codes && codes.length > 0 && codes[0].rawValue) {
          this.emitResult(codes[0].rawValue.trim());
        }
      } catch (_) {}
    }, 350);
  },

  async handleImageFile(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    const statusEl = document.getElementById("qrCamStatus");
    if (this.detector) {
      try {
        const bitmap = await createImageBitmap(file);
        const codes = await this.detector.detect(bitmap);
        if (codes && codes.length > 0 && codes[0].rawValue) {
          this.emitResult(codes[0].rawValue.trim());
          return;
        }
      } catch (_) {}
    }
    if (statusEl) statusEl.textContent = "Đã chọn ảnh: " + file.name + ". Hãy nhập/dán mã QR vào ô bên dưới để tra ngay.";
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
    if (modal) modal.classList.add("hidden");
  }
};
