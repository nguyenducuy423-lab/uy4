from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel
from datetime import datetime
import shutil
import os
from backend.database import get_db, DB_PATH
from backend.auth import require_roles
from backend.simulator import SIMULATOR_STATE, generate_single_measurement

router = APIRouter(prefix="/api/qc", tags=["QC & System Config"])

class MasterReq(BaseModel):
    part_code: str
    part_name: str
    customer_code: str
    qty_per_bag: int
    bags_per_box: int
    label_color: str
    color_hex: str
    min_force_n: float
    max_force_n: float
    notes: str = ""

class SimulatorConfigReq(BaseModel):
    running: bool
    active_lot: str
    active_part: str

class SimulatorToggleReq(BaseModel):
    running: bool | None = None

# Master đóng gói & màu tem (Admin, NV QC)
@router.get("/master")
def list_master(user=Depends(require_roles(["admin", "qc"]))):
    conn = get_db()
    rows = conn.execute("SELECT * FROM packaging_master ORDER BY id ASC").fetchall()
    conn.close()
    return [dict(r) for r in rows]

@router.post("/master")
def create_or_update_master(req: MasterReq, user=Depends(require_roles(["admin", "qc"]))):
    conn = get_db()
    existing = conn.execute("SELECT id FROM packaging_master WHERE part_code = ?", (req.part_code.strip(),)).fetchone()
    if existing:
        conn.execute(
            """UPDATE packaging_master
               SET part_name=?, customer_code=?, qty_per_bag=?, bags_per_box=?, label_color=?, color_hex=?, min_force_n=?, max_force_n=?, notes=?
               WHERE part_code=?""",
            (req.part_name, req.customer_code, req.qty_per_bag, req.bags_per_box, req.label_color, req.color_hex, req.min_force_n, req.max_force_n, req.notes, req.part_code.strip())
        )
        msg = f"Đã cập nhật tiêu chuẩn đóng gói cho mã {req.part_code}"
    else:
        conn.execute(
            """INSERT INTO packaging_master (part_code, part_name, customer_code, qty_per_bag, bags_per_box, label_color, color_hex, min_force_n, max_force_n, notes)
               VALUES (?,?,?,?,?,?,?,?,?,?)""",
            (req.part_code.strip(), req.part_name, req.customer_code, req.qty_per_bag, req.bags_per_box, req.label_color, req.color_hex, req.min_force_n, req.max_force_n, req.notes)
        )
        msg = f"Đã thêm mới tiêu chuẩn đóng gói cho mã {req.part_code}"
    conn.commit()
    conn.close()
    return {"message": msg}

# Dữ liệu máy đo lực phá (Admin, NV QC)
@router.get("/force-data")
def get_force_data(limit: int = 25, user=Depends(require_roles(["admin", "qc"]))):
    conn = get_db()
    rows = conn.execute("SELECT * FROM force_measurements ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    conn.close()
    data = [dict(r) for r in rows]
    return {
        "simulator": SIMULATOR_STATE,
        "measurements": data
    }

@router.post("/force-simulator/config")
def config_simulator(req: SimulatorConfigReq, user=Depends(require_roles(["admin", "qc"]))):
    SIMULATOR_STATE["running"] = req.running
    SIMULATOR_STATE["active_lot"] = req.active_lot.strip()
    SIMULATOR_STATE["active_part"] = req.active_part.strip()
    return {"message": "Đã cập nhật cấu hình máy đo lực", "simulator": SIMULATOR_STATE}

@router.post("/force-simulator/toggle")
def toggle_simulator(req: SimulatorToggleReq | None = None, user=Depends(require_roles(["admin", "qc"]))):
    if req is not None and req.running is not None:
        SIMULATOR_STATE["running"] = bool(req.running)
    else:
        SIMULATOR_STATE["running"] = not bool(SIMULATOR_STATE["running"])

    state_text = "ĐANG CHẠY (10s/lần)" if SIMULATOR_STATE["running"] else "ĐÃ TẮT"
    return {
        "message": f"Máy đo lực hiện {state_text}",
        "running": SIMULATOR_STATE["running"],
        "simulator": SIMULATOR_STATE
    }

@router.post("/force-simulator/trigger-now")
def trigger_now(user=Depends(require_roles(["admin", "qc"]))):
    record = generate_single_measurement()
    return {"message": "Đã nhận kết quả đo tức thì từ máy đo lực", "record": record}

# Cấu hình & Sao lưu hệ thống (CHỈ ADMIN - Đã sửa mở khóa toàn quyền cho Admin)
@router.get("/system-config")
def get_system_config(admin=Depends(require_roles(["admin"]))):
    conn = get_db()
    logs = conn.execute("SELECT * FROM system_logs ORDER BY id DESC LIMIT 30").fetchall()
    db_size_kb = round(os.path.getsize(DB_PATH) / 1024, 2) if os.path.exists(DB_PATH) else 0
    conn.close()
    return {
        "db_path": DB_PATH,
        "db_size_kb": db_size_kb,
        "simulator": SIMULATOR_STATE,
        "logs": [dict(r) for r in logs]
    }

@router.get("/backup-download")
def download_sqlite_backup(admin=Depends(require_roles(["admin"]))):
    if not os.path.exists(DB_PATH):
        raise HTTPException(status_code=404, detail="Không tìm thấy file CSDL SQLite")
    backup_name = f"nissei_wms_backup_{datetime.now().strftime('%Y%m%d_%H%M%S')}.db"
    backup_path = os.path.join(os.path.dirname(DB_PATH), backup_name)
    shutil.copy2(DB_PATH, backup_path)

    conn = get_db()
    conn.execute(
        "INSERT INTO system_logs (action, detail, actor, created_at) VALUES (?,?,?,?)",
        ("SAO LƯU CSDL", f"Xuất bản sao lưu SQLite: {backup_name}", admin["username"], datetime.now().strftime("%Y-%m-%d %H:%M:%S"))
    )
    conn.commit()
    conn.close()
    return FileResponse(backup_path, filename=backup_name, media_type="application/octet-stream")

class LotQcStatusReq(BaseModel):
    lot_no: str
    qc_status: str
    note: str = ""

@router.post("/lot-status")
def update_lot_qc_status(req: LotQcStatusReq, user=Depends(require_roles(["admin", "qc"]))):
    status_val = req.qc_status.strip().upper()
    if status_val not in ("OK", "HOLD", "NG"):
        raise HTTPException(status_code=400, detail="Trạng thái QC phải là OK, HOLD hoặc NG")
    conn = get_db()
    lot = conn.execute("SELECT * FROM inventory_lots WHERE lot_no = ?", (req.lot_no.strip(),)).fetchone()
    if not lot:
        conn.close()
        raise HTTPException(status_code=404, detail="Không tìm thấy số LOTNO này")
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    conn.execute("UPDATE inventory_lots SET qc_status = ? WHERE lot_no = ?", (status_val, req.lot_no.strip()))
    conn.execute(
        "INSERT INTO system_logs (action, detail, actor, created_at) VALUES (?,?,?,?)",
        ("KIỂM ĐỊNH QC", f"Chuyển trạng thái lô {req.lot_no.strip()} ({lot['part_code']}) sang {status_val}. Ghi chú: {req.note}", user["username"], now)
    )
    conn.commit()
    conn.close()
    return {"message": f"Đã cập nhật trạng thái QC lô {req.lot_no.strip()} thành {status_val}"}
