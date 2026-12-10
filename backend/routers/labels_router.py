from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from datetime import datetime
import random
from backend.database import get_db
from backend.auth import require_roles

router = APIRouter(prefix="/api", tags=["Labels & PO"])

class CreateLabelReq(BaseModel):
    label_type: str  # BAG hoặc BOX
    lot_no: str
    part_code: str
    qty: int

class DeleteLabelReq(BaseModel):
    reason: str

class CreatePOReq(BaseModel):
    po_number: str
    customer_name: str
    part_code: str
    order_qty: int
    due_date: str

# Tem bọc / Tem thùng (Admin, NV Kho)
@router.get("/labels")
def list_labels(user=Depends(require_roles(["admin", "warehouse"]))):
    conn = get_db()
    rows = conn.execute(
        """SELECT l.*, m.part_name, m.customer_code, m.qty_per_bag, m.bags_per_box, m.color_hex, m.notes
           FROM labels l
           LEFT JOIN packaging_master m ON l.part_code = m.part_code
           WHERE l.status != 'DELETED'
           ORDER BY l.id DESC"""
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]

@router.post("/labels")
def create_label(req: CreateLabelReq, user=Depends(require_roles(["admin", "warehouse"]))):
    if req.label_type not in ("BAG", "BOX"):
        raise HTTPException(status_code=400, detail="Loại tem phải là BAG (Tem bọc) hoặc BOX (Tem thùng)")
    conn = get_db()
    master = conn.execute("SELECT label_color FROM packaging_master WHERE part_code = ?", (req.part_code.strip(),)).fetchone()
    color = master["label_color"] if master else "Trắng tiêu chuẩn"
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    code = f"{req.label_type}-{datetime.now().strftime('%y%m%d')}-{random.randint(1000,9999)}"

    conn.execute(
        """INSERT INTO labels (label_code, label_type, lot_no, part_code, qty, label_color, status, printed_by, printed_at)
           VALUES (?,?,?,?,?,?,'ACTIVE',?,?)""",
        (code, req.label_type, req.lot_no.strip(), req.part_code.strip(), req.qty, color, user["username"], now)
    )
    new_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]
    created_row = conn.execute(
        """SELECT l.*, m.part_name, m.customer_code, m.qty_per_bag, m.bags_per_box, m.color_hex, m.notes
           FROM labels l
           LEFT JOIN packaging_master m ON l.part_code = m.part_code
           WHERE l.id = ?""",
        (new_id,)
    ).fetchone()
    conn.commit()
    conn.close()
    return {
        "message": f"Đã tạo và in tem {code} (Màu tem: {color})",
        "label": dict(created_row) if created_row else None
    }

# Xóa tem & chuyển sang mục Tem đã xóa (Admin, NV Kho)
@router.post("/labels/{label_id}/delete")
def delete_label(label_id: int, req: DeleteLabelReq, user=Depends(require_roles(["admin", "warehouse"]))):
    conn = get_db()
    lbl = conn.execute("SELECT * FROM labels WHERE id = ?", (label_id,)).fetchone()
    if not lbl:
        conn.close()
        raise HTTPException(status_code=404, detail="Không tìm thấy mã tem")

    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    conn.execute("UPDATE labels SET status = 'DELETED' WHERE id = ?", (label_id,))
    conn.execute(
        """INSERT INTO deleted_labels (label_code, label_type, lot_no, part_code, qty, delete_reason, deleted_by, deleted_at)
           VALUES (?,?,?,?,?,?,?,?)""",
        (lbl["label_code"], lbl["label_type"], lbl["lot_no"], lbl["part_code"], lbl["qty"], req.reason or "Hủy tem lỗi in", user["username"], now)
    )
    conn.commit()
    conn.close()
    return {"message": f"Đã hủy tem {lbl['label_code']} và lưu vào nhật ký Tem đã xóa"}

# Danh sách Tem đã xóa (Admin, NV Kho)
@router.get("/deleted-labels")
def list_deleted_labels(user=Depends(require_roles(["admin", "warehouse"]))):
    conn = get_db()
    rows = conn.execute("SELECT * FROM deleted_labels ORDER BY id DESC").fetchall()
    conn.close()
    return [dict(r) for r in rows]

# Đơn hàng / PO / Khách hàng (Admin, NV Kho, NV QC đều xem được; Admin & NV Kho thêm PO)
@router.get("/orders")
def list_orders(user=Depends(require_roles(["admin", "warehouse", "qc"]))):
    conn = get_db()
    rows = conn.execute(
        """SELECT p.*, m.part_name
           FROM purchase_orders p
           LEFT JOIN packaging_master m ON p.part_code = m.part_code
           ORDER BY p.id DESC"""
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]

@router.post("/orders")
def create_order(req: CreatePOReq, user=Depends(require_roles(["admin", "warehouse"]))):
    conn = get_db()
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    try:
        conn.execute(
            """INSERT INTO purchase_orders (po_number, customer_name, part_code, order_qty, shipped_qty, due_date, status, created_at)
               VALUES (?,?,?,?,0,?,'Đang xử lý',?)""",
            (req.po_number.strip(), req.customer_name.strip(), req.part_code.strip(), req.order_qty, req.due_date, now)
        )
        conn.commit()
    except Exception:
        conn.close()
        raise HTTPException(status_code=400, detail="Số PO đã tồn tại trong hệ thống")
    conn.close()
    return {"message": f"Đã tạo đơn hàng {req.po_number} thành công"}
