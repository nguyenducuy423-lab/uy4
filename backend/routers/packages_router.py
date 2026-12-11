import sqlite3
import random
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Header
from pydantic import BaseModel, Field
from ..database import get_db
from ..auth import require_roles

router = APIRouter(prefix="/api", tags=["Multi-Level Packaging (Carton & Bag)"])


class CreateCartonReq(BaseModel):
    qr_code: Optional[str] = ""
    part_code: str
    note: Optional[str] = ""


class CreateBagItem(BaseModel):
    qr_code: Optional[str] = ""
    lot_no: str
    quantity: int = Field(..., gt=0)


class CreateBagsReq(BaseModel):
    part_code: str
    bags: List[CreateBagItem]
    carton_qr: Optional[str] = ""
    mix_reason: Optional[str] = ""


class PackBagsReq(BaseModel):
    carton_qr: str
    bag_qrs: List[str]
    mix_reason: Optional[str] = ""
    mark_ready: bool = True


class ApproveMixLotReq(BaseModel):
    carton_qr: str
    approve: bool = True
    note: Optional[str] = ""


class InboundCartonScanReq(BaseModel):
    carton_qr: str


class InboundBagScanReq(BaseModel):
    carton_qr: str
    bag_qr: str
    mix_reason: Optional[str] = ""


class InboundConfirmReq(BaseModel):
    carton_qr: str
    location: str = "KỆ-A01"
    note: Optional[str] = ""


class OutboundScanReq(BaseModel):
    carton_qr: str


class OutboundConfirmReq(BaseModel):
    carton_qr: str
    po_number: Optional[str] = ""
    customer_code: Optional[str] = ""
    export_mode: Optional[str] = "Xuất thùng nguyên kiện"
    note: Optional[str] = ""


class BagStatusUpdateReq(BaseModel):
    bag_qr: str
    status: str  # DAMAGED, REWORK, BLOCKED, IN_CARTON, IN_STOCK
    reason: Optional[str] = ""


def _now():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _log_pkg_tx(conn, tx_type: str, package_id: int, ref_no: str, from_st: str, to_st: str, operator: str, note: str = "", bags_snapshot: Optional[list] = None):
    now = _now()
    cur = conn.execute(
        """INSERT INTO package_transactions (transaction_type, package_id, reference_no, from_status, to_status, note, operator, created_at)
           VALUES (?,?,?,?,?,?,?,?)""",
        (tx_type, package_id, ref_no, from_st, to_st, note, operator, now)
    )
    tx_id = cur.lastrowid
    if bags_snapshot:
        for b in bags_snapshot:
            conn.execute(
                """INSERT INTO package_transaction_details (transaction_id, bag_id, bag_qr_snapshot, part_code_snapshot, lot_no_snapshot, quantity_snapshot)
                   VALUES (?,?,?,?,?,?)""",
                (tx_id, b["id"], b["qr_code"], b["part_code"], b["lot_no"], b["quantity"])
            )
    return tx_id


def _build_carton_summary(conn, carton_row):
    c = dict(carton_row)
    bags = [dict(r) for r in conn.execute(
        "SELECT * FROM packages WHERE parent_id = ? AND package_type = 'BAG' ORDER BY id ASC",
        (c["id"],)
    ).fetchall()]

    total_qty = sum(int(b["quantity"]) for b in bags)
    lot_breakdown = {}
    for b in bags:
        ln = b["lot_no"]
        if ln not in lot_breakdown:
            lot_breakdown[ln] = {"lot_no": ln, "bag_count": 0, "total_qty": 0}
        lot_breakdown[ln]["bag_count"] += 1
        lot_breakdown[ln]["total_qty"] += int(b["quantity"])

    lots_list = list(lot_breakdown.values())
    lot_mode = "MIXED_LOT" if len(lots_list) > 1 else "SINGLE_LOT"
    part_info = conn.execute("SELECT part_name, customer_code, label_color, color_hex FROM packaging_master WHERE part_code = ?", (c["part_code"],)).fetchone()

    c["total_bags"] = len(bags)
    c["total_quantity"] = total_qty
    c["lot_mode_computed"] = lot_mode
    c["lots"] = lots_list
    c["bags"] = bags
    c["part_name"] = part_info["part_name"] if part_info else c["part_code"]
    c["customer_code"] = part_info["customer_code"] if part_info else ""
    c["label_color"] = part_info["label_color"] if part_info else ""
    c["color_hex"] = part_info["color_hex"] if part_info else "#2563eb"
    return c


def _sync_inbound_to_inventory_lots(conn, carton_summary: dict, location: str, operator: str, ref_no: str, note: str):
    now = _now()
    for lot_item in carton_summary["lots"]:
        lot_no = lot_item["lot_no"]
        qty = int(lot_item["total_qty"])
        part_code = carton_summary["part_code"]
        existing = conn.execute("SELECT * FROM inventory_lots WHERE lot_no = ?", (lot_no,)).fetchone()
        if existing:
            conn.execute(
                "UPDATE inventory_lots SET qty_in = qty_in + ?, qty_available = qty_available + ?, location = ? WHERE lot_no = ?",
                (qty, qty, location, lot_no)
            )
        else:
            conn.execute(
                """INSERT INTO inventory_lots (lot_no, part_code, qty_in, qty_available, qty_damaged, location, qc_status, created_by, created_at)
                   VALUES (?,?,?,?,0,?,'OK',?,?)""",
                (lot_no, part_code, qty, qty, location, operator, now)
            )
        tx_code = f"PNK-{datetime.now().strftime('%y%m%d')}-{random.randint(100,999)}"
        conn.execute(
            """INSERT INTO stock_transactions (tx_code, tx_type, lot_no, part_code, qty, po_number, export_mode, note, operator, created_at)
               VALUES (?,?,?,?,?,?,?,?,?,?)""",
            (tx_code, "IN", lot_no, part_code, qty, "", f"Nhập thùng {carton_summary['qr_code']}", note or f"Ref: {ref_no}", operator, now)
        )


# ==================== 1. QUAN LY CARTON & BAG ====================

@router.get("/packages/list")
def list_packages(package_type: str = "", status: str = "", user=Depends(require_roles(["admin", "warehouse", "qc"]))):
    conn = get_db()
    sql = "SELECT * FROM packages WHERE 1=1"
    params = []
    if package_type:
        sql += " AND package_type = ?"
        params.append(package_type)
    if status:
        sql += " AND status = ?"
        params.append(status)
    sql += " ORDER BY id DESC LIMIT 200"
    rows = conn.execute(sql, params).fetchall()
    result = []
    for r in rows:
        if r["package_type"] == "CARTON":
            result.append(_build_carton_summary(conn, r))
        else:
            d = dict(r)
            if d["parent_id"]:
                p = conn.execute("SELECT qr_code FROM packages WHERE id = ?", (d["parent_id"],)).fetchone()
                d["parent_qr"] = p["qr_code"] if p else ""
            else:
                d["parent_qr"] = ""
            result.append(d)
    conn.close()
    return result


@router.post("/packages/cartons")
def create_carton(req: CreateCartonReq, user=Depends(require_roles(["admin", "warehouse"]))):
    part_code = req.part_code.strip()
    if not part_code:
        raise HTTPException(status_code=400, detail="Mã sản phẩm không được để trống")
    conn = get_db()
    pm = conn.execute("SELECT part_code FROM packaging_master WHERE part_code = ?", (part_code,)).fetchone()
    if not pm:
        conn.close()
        raise HTTPException(status_code=404, detail=f"Không tìm thấy mã sản phẩm '{part_code}' trong Master")

    qr = (req.qr_code or "").strip() or f"CTN-{part_code}-{datetime.now().strftime('%y%m%d%H%M%S')}-{random.randint(10,99)}"
    if conn.execute("SELECT 1 FROM packages WHERE qr_code = ?", (qr,)).fetchone():
        conn.close()
        raise HTTPException(status_code=400, detail=f"Mã QR thùng '{qr}' đã tồn tại")

    now = _now()
    cur = conn.execute(
        """INSERT INTO packages (qr_code, package_type, parent_id, part_code, lot_no, quantity, lot_mode, status, created_by, created_at, updated_at)
           VALUES (?, 'CARTON', NULL, ?, NULL, 0, 'SINGLE_LOT', 'DRAFT', ?, ?, ?)""",
        (qr, part_code, user["username"], now, now)
    )
    cid = cur.lastrowid
    _log_pkg_tx(conn, "CREATE_CARTON", cid, qr, "", "DRAFT", user["username"], req.note or "Tạo QR thùng mới")
    conn.commit()
    row = conn.execute("SELECT * FROM packages WHERE id = ?", (cid,)).fetchone()
    res = _build_carton_summary(conn, row)
    conn.close()
    return {"message": f"Đã tạo thùng {qr}", "carton": res}


@router.post("/packages/bags")
def create_bags(req: CreateBagsReq, user=Depends(require_roles(["admin", "warehouse"]))):
    part_code = req.part_code.strip()
    if not req.bags:
        raise HTTPException(status_code=400, detail="Danh sách bọc cần tạo không được trống")

    conn = get_db()
    pm = conn.execute("SELECT part_code FROM packaging_master WHERE part_code = ?", (part_code,)).fetchone()
    if not pm:
        conn.close()
        raise HTTPException(status_code=404, detail=f"Không tìm thấy mã sản phẩm '{part_code}' trong Master")

    now = _now()
    created_bags = []
    for idx, item in enumerate(req.bags, start=1):
        lot_no = item.lot_no.strip()
        if not lot_no:
            conn.close()
            raise HTTPException(status_code=400, detail="Mỗi bọc bắt buộc phải có LOTNO")
        if item.quantity <= 0:
            conn.close()
            raise HTTPException(status_code=400, detail="Số lượng sản phẩm trong bọc phải > 0")

        b_qr = (item.qr_code or "").strip() or f"BAG-{part_code}-{datetime.now().strftime('%y%m%d%H%M%S')}-{idx:02d}-{random.randint(10,99)}"
        if conn.execute("SELECT 1 FROM packages WHERE qr_code = ?", (b_qr,)).fetchone():
            conn.close()
            raise HTTPException(status_code=400, detail=f"Mã QR bọc '{b_qr}' đã tồn tại")

        cur = conn.execute(
            """INSERT INTO packages (qr_code, package_type, parent_id, part_code, lot_no, quantity, lot_mode, status, created_by, created_at, updated_at)
               VALUES (?, 'BAG', NULL, ?, ?, ?, 'SINGLE_LOT', 'CREATED', ?, ?, ?)""",
            (b_qr, part_code, lot_no, item.quantity, user["username"], now, now)
        )
        bid = cur.lastrowid
        _log_pkg_tx(conn, "CREATE_BAG", bid, b_qr, "", "CREATED", user["username"], f"LOT: {lot_no} | SL: {item.quantity}")
        created_bags.append(dict(conn.execute("SELECT * FROM packages WHERE id = ?", (bid,)).fetchone()))

    conn.commit()
    conn.close()

    if req.carton_qr and req.carton_qr.strip():
        pack_res = pack_bags_into_carton(
            PackBagsReq(
                carton_qr=req.carton_qr.strip(),
                bag_qrs=[b["qr_code"] for b in created_bags],
                mix_reason=req.mix_reason or "",
                mark_ready=True
            ),
            user=user
        )
        return {"message": f"Đã tạo {len(created_bags)} bọc và đóng vào thùng {req.carton_qr.strip()}", "bags": created_bags, "carton": pack_res["carton"]}

    return {"message": f"Đã tạo thành công {len(created_bags)} QR bọc", "bags": created_bags}


@router.post("/packages/pack")
def pack_bags_into_carton(req: PackBagsReq, user=Depends(require_roles(["admin", "warehouse"]))):
    carton_qr = req.carton_qr.strip()
    bag_qrs = [q.strip() for q in req.bag_qrs if q.strip()]
    if not bag_qrs:
        raise HTTPException(status_code=400, detail="Cần chọn ít nhất 1 QR bọc để đóng thùng")

    conn = get_db()
    try:
        conn.execute("BEGIN IMMEDIATE")
        carton = conn.execute("SELECT * FROM packages WHERE qr_code = ? AND package_type = 'CARTON'", (carton_qr,)).fetchone()
        if not carton:
            raise HTTPException(status_code=404, detail=f"Không tìm thấy QR thùng '{carton_qr}'")
        if carton["status"] in ("OUTBOUND", "BLOCKED", "IN_STOCK"):
            raise HTTPException(status_code=400, detail=f"Thùng '{carton_qr}' đang ở trạng thái '{carton['status']}', không thể đóng thêm bọc")

        existing_bags = [dict(r) for r in conn.execute("SELECT * FROM packages WHERE parent_id = ? AND package_type = 'BAG'", (carton["id"],)).fetchall()]
        incoming_bags = []
        seen = set()
        for bqr in bag_qrs:
            if bqr in seen:
                raise HTTPException(status_code=400, detail=f"Trùng QR bọc '{bqr}' trong danh sách")
            seen.add(bqr)
            bag = conn.execute("SELECT * FROM packages WHERE qr_code = ? AND package_type = 'BAG'", (bqr,)).fetchone()
            if not bag:
                raise HTTPException(status_code=404, detail=f"Không tìm thấy QR bọc '{bqr}'")
            if bag["part_code"] != carton["part_code"]:
                raise HTTPException(status_code=400, detail=f"Từ chối ghép khác mã hàng! Bọc '{bqr}' thuộc mã '{bag['part_code']}', khác với thùng '{carton['part_code']}'")
            if bag["parent_id"] is not None and bag["parent_id"] != carton["id"]:
                other_ctn = conn.execute("SELECT qr_code FROM packages WHERE id = ?", (bag["parent_id"],)).fetchone()
                raise HTTPException(status_code=400, detail=f"Bọc '{bqr}' đã thuộc thùng khác ({other_ctn['qr_code'] if other_ctn else bag['parent_id']})")
            if bag["status"] in ("OUTBOUND", "DAMAGED", "REWORK", "BLOCKED"):
                raise HTTPException(status_code=400, detail=f"Không thể đưa bọc '{bqr}' (đang '{bag['status']}') vào thùng")
            incoming_bags.append(dict(bag))

        all_bags = existing_bags + [b for b in incoming_bags if b["parent_id"] != carton["id"]]
        distinct_lots = sorted(list({b["lot_no"] for b in all_bags}))
        is_mixed = len(distinct_lots) > 1
        mix_reason = (req.mix_reason or "").strip() or (carton["mix_reason"] or "").strip()

        if is_mixed and not mix_reason:
            raise HTTPException(status_code=400, detail=f"Thùng ghép nhiều LOTNO ({', '.join(distinct_lots)}) bắt buộc phải nhập lý do ghép lô!")

        now = _now()
        for b in incoming_bags:
            if b["parent_id"] != carton["id"]:
                conn.execute(
                    "UPDATE packages SET parent_id = ?, status = 'IN_CARTON', updated_at = ? WHERE id = ?",
                    (carton["id"], now, b["id"])
                )
                _log_pkg_tx(conn, "PACK_BAG", b["id"], carton_qr, b["status"], "IN_CARTON", user["username"], f"Đưa vào thùng {carton_qr}")

        total_qty = sum(int(b["quantity"]) for b in all_bags)
        lot_mode = "MIXED_LOT" if is_mixed else "SINGLE_LOT"
        if is_mixed:
            new_status = "PENDING_APPROVAL"
        else:
            new_status = "READY" if req.mark_ready else "PACKING"

        conn.execute(
            """UPDATE packages
               SET quantity = ?, lot_mode = ?, mix_reason = ?, status = ?, updated_at = ?
               WHERE id = ?""",
            (total_qty, lot_mode, mix_reason, new_status, now, carton["id"])
        )
        _log_pkg_tx(
            conn,
            "REQUEST_MIX_LOT" if is_mixed else "PACK_BAG",
            carton["id"],
            carton_qr,
            carton["status"],
            new_status,
            user["username"],
            f"Tổng {len(all_bags)} bọc ({total_qty} pcs) | LOTs: {', '.join(distinct_lots)}" + (f" | Lý do ghép: {mix_reason}" if is_mixed else "")
        )
        conn.commit()
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        updated_row = conn.execute("SELECT * FROM packages WHERE qr_code = ?", (carton_qr,)).fetchone()
        summary = _build_carton_summary(conn, updated_row) if updated_row else None
        conn.close()

    return {
        "message": (
            f"Thùng {carton_qr} là thùng ghép LOTNO (MIXED_LOT), đã chuyển trạng thái chờ Admin phê duyệt!"
            if summary and summary["lot_mode"] == "MIXED_LOT"
            else f"Đã đóng {summary['total_bags']} bọc ({summary['total_quantity']} pcs) vào thùng {carton_qr} ({summary['status']})"
        ),
        "carton": summary
    }


@router.post("/packages/approve-mix")
def approve_mixed_lot(req: ApproveMixLotReq, user=Depends(require_roles(["admin"]))):
    carton_qr = req.carton_qr.strip()
    conn = get_db()
    carton = conn.execute("SELECT * FROM packages WHERE qr_code = ? AND package_type = 'CARTON'", (carton_qr,)).fetchone()
    if not carton:
        conn.close()
        raise HTTPException(status_code=404, detail=f"Không tìm thấy thùng '{carton_qr}'")
    if carton["status"] != "PENDING_APPROVAL":
        conn.close()
        raise HTTPException(status_code=400, detail=f"Thùng '{carton_qr}' không ở trạng thái chờ phê duyệt ghép lô (hiện tại: {carton['status']})")

    now = _now()
    if req.approve:
        conn.execute(
            """UPDATE packages SET status = 'READY', approved_by = ?, approved_at = ?, updated_at = ? WHERE id = ?""",
            (user["username"], now, now, carton["id"])
        )
        _log_pkg_tx(conn, "APPROVE_MIX_LOT", carton["id"], carton_qr, "PENDING_APPROVAL", "READY", user["username"], req.note or "Phê duyệt thùng ghép LOTNO")
        msg = f"Đã phê duyệt ghép LOTNO cho thùng {carton_qr} -> READY"
    else:
        conn.execute(
            """UPDATE packages SET status = 'BLOCKED', updated_at = ? WHERE id = ?""",
            (now, carton["id"])
        )
        _log_pkg_tx(conn, "REJECT_MIX_LOT", carton["id"], carton_qr, "PENDING_APPROVAL", "BLOCKED", user["username"], req.note or "Từ chối ghép LOTNO")
        msg = f"Đã từ chối ghép LOTNO cho thùng {carton_qr} -> BLOCKED"

    conn.commit()
    summary = _build_carton_summary(conn, conn.execute("SELECT * FROM packages WHERE id = ?", (carton["id"],)).fetchone())
    conn.close()
    return {"message": msg, "carton": summary}


@router.post("/packages/bag-status")
def update_bag_status(req: BagStatusUpdateReq, user=Depends(require_roles(["admin", "warehouse", "qc"]))):
    allowed = {"DAMAGED", "REWORK", "BLOCKED", "IN_CARTON", "IN_STOCK"}
    if req.status not in allowed:
        raise HTTPException(status_code=400, detail=f"Trạng thái không hợp lệ: {req.status}")
    conn = get_db()
    bag = conn.execute("SELECT * FROM packages WHERE qr_code = ? AND package_type = 'BAG'", (req.bag_qr.strip(),)).fetchone()
    if not bag:
        conn.close()
        raise HTTPException(status_code=404, detail=f"Không tìm thấy QR bọc '{req.bag_qr}'")
    if bag["status"] == "OUTBOUND":
        conn.close()
        raise HTTPException(status_code=400, detail="Bọc đã xuất kho, không thể thay đổi trạng thái")

    now = _now()
    conn.execute("UPDATE packages SET status = ?, updated_at = ? WHERE id = ?", (req.status, now, bag["id"]))
    _log_pkg_tx(conn, "STATUS_CHANGE", bag["id"], bag["qr_code"], bag["status"], req.status, user["username"], req.reason or "")
    conn.commit()
    conn.close()
    return {"message": f"Đã cập nhật bọc {bag['qr_code']} sang trạng thái {req.status}"}


@router.get("/packages/{qr}")
def get_package_detail(qr: str, user=Depends(require_roles(["admin", "warehouse", "qc"]))):
    conn = get_db()
    pkg = conn.execute("SELECT * FROM packages WHERE qr_code = ?", (qr.strip(),)).fetchone()
    if not pkg:
        conn.close()
        raise HTTPException(status_code=404, detail=f"Không tìm thấy mã QR '{qr}'")
    if pkg["package_type"] == "CARTON":
        res = _build_carton_summary(conn, pkg)
    else:
        res = dict(pkg)
        if res["parent_id"]:
            p = conn.execute("SELECT * FROM packages WHERE id = ?", (res["parent_id"],)).fetchone()
            res["parent_carton"] = dict(p) if p else None
    conn.close()
    return res


@router.get("/packages/{qr}/contents")
def get_carton_contents(qr: str, user=Depends(require_roles(["admin", "warehouse", "qc"]))):
    conn = get_db()
    pkg = conn.execute("SELECT * FROM packages WHERE qr_code = ? AND package_type = 'CARTON'", (qr.strip(),)).fetchone()
    if not pkg:
        conn.close()
        raise HTTPException(status_code=404, detail=f"Không tìm thấy QR thùng '{qr}'")
    res = _build_carton_summary(conn, pkg)
    conn.close()
    return res


@router.get("/packages/{qr}/history")
def get_package_history(qr: str, user=Depends(require_roles(["admin", "warehouse", "qc"]))):
    conn = get_db()
    pkg = conn.execute("SELECT * FROM packages WHERE qr_code = ?", (qr.strip(),)).fetchone()
    if not pkg:
        conn.close()
        raise HTTPException(status_code=404, detail=f"Không tìm thấy mã QR '{qr}'")
    txs = [dict(r) for r in conn.execute(
        "SELECT * FROM package_transactions WHERE package_id = ? OR reference_no = ? ORDER BY id DESC",
        (pkg["id"], pkg["qr_code"])
    ).fetchall()]
    conn.close()
    return {"package": dict(pkg), "history": txs}


# ==================== 2. NHAP KHO (PHUONG THUC A & B) ====================

@router.post("/inbound/scan-carton")
def inbound_scan_carton(req: InboundCartonScanReq, user=Depends(require_roles(["admin", "warehouse"]))):
    conn = get_db()
    carton = conn.execute("SELECT * FROM packages WHERE qr_code = ? AND package_type = 'CARTON'", (req.carton_qr.strip(),)).fetchone()
    if not carton:
        conn.close()
        raise HTTPException(status_code=404, detail=f"Không tìm thấy QR thùng '{req.carton_qr}'")
    summary = _build_carton_summary(conn, carton)
    conn.close()
    if summary["total_bags"] == 0:
        raise HTTPException(status_code=400, detail=f"Thùng '{req.carton_qr}' chưa có bọc nào bên trong!")
    if summary["status"] == "PENDING_APPROVAL":
        raise HTTPException(status_code=400, detail=f"Thùng '{req.carton_qr}' là MIXED_LOT đang chờ Admin phê duyệt ghép lô!")
    if summary["status"] != "READY":
        raise HTTPException(status_code=400, detail=f"Thùng '{req.carton_qr}' phải ở trạng thái READY mới được nhập kho (hiện tại: {summary['status']})")
    return {"message": "Kiểm tra thùng hợp lệ, sẵn sàng xác nhận nhập kho", "carton": summary}


@router.post("/inbound/scan-bag")
def inbound_scan_bag(req: InboundBagScanReq, user=Depends(require_roles(["admin", "warehouse"]))):
    res = pack_bags_into_carton(
        PackBagsReq(
            carton_qr=req.carton_qr,
            bag_qrs=[req.bag_qr],
            mix_reason=req.mix_reason or "",
            mark_ready=True
        ),
        user=user
    )
    return res


@router.post("/inbound/confirm")
def inbound_confirm(req: InboundConfirmReq, user=Depends(require_roles(["admin", "warehouse"]))):
    carton_qr = req.carton_qr.strip()
    conn = get_db()
    try:
        conn.execute("BEGIN IMMEDIATE")
        carton = conn.execute("SELECT * FROM packages WHERE qr_code = ? AND package_type = 'CARTON'", (carton_qr,)).fetchone()
        if not carton:
            raise HTTPException(status_code=404, detail=f"Không tìm thấy QR thùng '{carton_qr}'")
        summary = _build_carton_summary(conn, carton)
        if summary["total_bags"] == 0:
            raise HTTPException(status_code=400, detail="Thùng rỗng, không thể nhập kho")
        if summary["status"] == "PENDING_APPROVAL":
            raise HTTPException(status_code=400, detail="Thùng MIXED_LOT chưa được phê duyệt ghép lô")
        if summary["status"] != "READY":
            raise HTTPException(status_code=400, detail=f"Trạng thái thùng không hợp lệ để nhập kho: {summary['status']}")

        for b in summary["bags"]:
            if b["status"] in ("DAMAGED", "REWORK", "BLOCKED", "OUTBOUND"):
                raise HTTPException(status_code=400, detail=f"Bọc '{b['qr_code']}' không hợp lệ ({b['status']})")

        now = _now()
        ref_no = f"INB-{datetime.now().strftime('%y%m%d')}-{random.randint(100,999)}"
        conn.execute("UPDATE packages SET status = 'IN_STOCK', quantity = ?, updated_at = ? WHERE id = ?", (summary["total_quantity"], now, carton["id"]))
        for b in summary["bags"]:
            conn.execute("UPDATE packages SET status = 'IN_STOCK', updated_at = ? WHERE id = ?", (now, b["id"]))
            _log_pkg_tx(conn, "INBOUND_CARTON", b["id"], ref_no, b["status"], "IN_STOCK", user["username"], f"Nhập kho cùng thùng {carton_qr}")

        _log_pkg_tx(conn, "INBOUND_CARTON", carton["id"], ref_no, carton["status"], "IN_STOCK", user["username"], f"Nhập kho {summary['total_bags']} bọc / {summary['total_quantity']} pcs", summary["bags"])
        _sync_inbound_to_inventory_lots(conn, summary, req.location.strip() or "KỆ-A01", user["username"], ref_no, req.note or "")
        conn.commit()
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        final_c = _build_carton_summary(conn, conn.execute("SELECT * FROM packages WHERE qr_code = ?", (carton_qr,)).fetchone())
        conn.close()

    return {"message": f"Đã nhập kho thành công thùng {carton_qr} ({final_c['total_bags']} bọc - {final_c['total_quantity']} pcs)", "carton": final_c}


# ==================== 3. XUAT KHO (CHI BANG QR THUNG) ====================

def _validate_carton_for_outbound(conn, carton_qr: str):
    pkg = conn.execute("SELECT * FROM packages WHERE qr_code = ?", (carton_qr,)).fetchone()
    if not pkg:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy mã QR '{carton_qr}'")
    if pkg["package_type"] != "CARTON":
        raise HTTPException(status_code=400, detail="QUY TẮC BẮT BUỘC: Chỉ được quét QR THÙNG khi xuất kho! Không cho phép xuất riêng từng bọc.")
    if pkg["status"] == "OUTBOUND":
        raise HTTPException(status_code=400, detail=f"Thùng '{carton_qr}' đã được xuất kho trước đó! Từ chối xuất trùng.")
    if pkg["status"] != "IN_STOCK":
        raise HTTPException(status_code=400, detail=f"Thùng '{carton_qr}' chưa ở trạng thái IN_STOCK (hiện tại: {pkg['status']})")

    summary = _build_carton_summary(conn, pkg)
    if summary["total_bags"] == 0:
        raise HTTPException(status_code=400, detail=f"Thùng '{carton_qr}' không có bọc nào bên trong")

    for b in summary["bags"]:
        if b["status"] == "DAMAGED":
            raise HTTPException(status_code=400, detail=f"Từ chối xuất thùng: Bọc '{b['qr_code']}' đang bị hỏng (DAMAGED)")
        if b["status"] == "REWORK":
            raise HTTPException(status_code=400, detail=f"Từ chối xuất thùng: Bọc '{b['qr_code']}' đang làm lại (REWORK)")
        if b["status"] == "BLOCKED":
            raise HTTPException(status_code=400, detail=f"Từ chối xuất thùng: Bọc '{b['qr_code']}' đang bị khóa (BLOCKED)")
        if b["status"] == "OUTBOUND":
            raise HTTPException(status_code=400, detail=f"Từ chối xuất thùng: Bọc '{b['qr_code']}' đã xuất trước đó")
        if b["status"] != "IN_STOCK":
            raise HTTPException(status_code=400, detail=f"Từ chối xuất thùng: Bọc '{b['qr_code']}' chưa IN_STOCK ({b['status']})")

    return summary


@router.post("/outbound/scan-carton")
def outbound_scan_carton(req: OutboundScanReq, user=Depends(require_roles(["admin", "warehouse"]))):
    conn = get_db()
    try:
        summary = _validate_carton_for_outbound(conn, req.carton_qr.strip())
    finally:
        conn.close()
    return {"message": f"Thùng {summary['qr_code']} hợp lệ để xuất kho", "carton": summary}


@router.post("/outbound/confirm")
def outbound_confirm(
    req: OutboundConfirmReq,
    x_idempotency_key: Optional[str] = Header(default=None),
    user=Depends(require_roles(["admin", "warehouse"]))
):
    carton_qr = req.carton_qr.strip()
    idem_key = (x_idempotency_key or "").strip() or None
    conn = get_db()
    try:
        conn.execute("BEGIN IMMEDIATE")

        if idem_key:
            dup_doc = conn.execute("SELECT * FROM outbound_documents WHERE idempotency_key = ?", (idem_key,)).fetchone()
            if dup_doc:
                conn.commit()
                return {"message": f"Yêu cầu đã được xử lý trước đó (Phiếu {dup_doc['document_no']})", "document": dict(dup_doc), "idempotent_replay": True}

        summary = _validate_carton_for_outbound(conn, carton_qr)
        po_num = (req.po_number or "").strip()
        if po_num:
            po_row = conn.execute("SELECT * FROM purchase_orders WHERE po_number = ?", (po_num,)).fetchone()
            if not po_row:
                raise HTTPException(status_code=404, detail=f"Không tìm thấy đơn hàng PO '{po_num}'")
            if po_row["part_code"].strip() != summary["part_code"].strip():
                raise HTTPException(status_code=400, detail=f"Sai mã hàng! Thùng thuộc mã '{summary['part_code']}', PO {po_num} đặt '{po_row['part_code']}'")

        # Ki?m tra t?n kho kh? d?ng theo t?ng LOTNO trong inventory_lots
        for lot_item in summary["lots"]:
            ln = lot_item["lot_no"]
            need_qty = int(lot_item["total_qty"])
            inv_lot = conn.execute("SELECT * FROM inventory_lots WHERE lot_no = ?", (ln,)).fetchone()
            if not inv_lot:
                raise HTTPException(status_code=400, detail=f"Không tìm thấy tồn kho của LOTNO '{ln}'")
            if inv_lot["qc_status"] in ("HOLD", "NG"):
                raise HTTPException(status_code=400, detail=f"LOTNO '{ln}' đang ở trạng thái QC '{inv_lot['qc_status']}', không được xuất kho!")
            if int(inv_lot["qty_available"]) < need_qty:
                raise HTTPException(status_code=400, detail=f"Tồn kho LOTNO '{ln}' chỉ còn {inv_lot['qty_available']} pcs, không đủ xuất {need_qty} pcs")

        now = _now()
        doc_no = f"PXK-CTN-{datetime.now().strftime('%y%m%d%H%M%S')}-{random.randint(10,99)}"
        cur_doc = conn.execute(
            """INSERT INTO outbound_documents (document_no, po_number, customer_code, idempotency_key, status, created_by, confirmed_by, created_at, confirmed_at)
               VALUES (?, ?, ?, ?, 'CONFIRMED', ?, ?, ?, ?)""",
            (doc_no, po_num, (req.customer_code or summary["customer_code"] or "").strip(), idem_key, user["username"], user["username"], now, now)
        )
        doc_id = cur_doc.lastrowid

        # R?ng bu?c UNIQUE(carton_id) ch?ng xu?t tr?ng ??ng th?i ? t?ng DB
        conn.execute(
            "INSERT INTO outbound_cartons (document_id, carton_id, total_quantity) VALUES (?, ?, ?)",
            (doc_id, summary["id"], summary["total_quantity"])
        )

        # C?p nh?t tr?ng th?i OUTBOUND cho th?ng v? to?n b? b?c b?n trong
        conn.execute("UPDATE packages SET status = 'OUTBOUND', updated_at = ? WHERE id = ?", (now, summary["id"]))
        for b in summary["bags"]:
            conn.execute("UPDATE packages SET status = 'OUTBOUND', updated_at = ? WHERE id = ?", (now, b["id"]))
            _log_pkg_tx(conn, "OUTBOUND_CARTON", b["id"], doc_no, "IN_STOCK", "OUTBOUND", user["username"], f"Xuất cùng thùng {carton_qr}")

        # L?u snapshot b?t bi?n to?n b? danh s?ch b?c v? LOTNO t?i th?i ?i?m xu?t
        _log_pkg_tx(
            conn, "OUTBOUND_CARTON", summary["id"], doc_no, "IN_STOCK", "OUTBOUND", user["username"],
            f"Xuất thùng {carton_qr} ({summary['total_bags']} bọc / {summary['total_quantity']} pcs)",
            summary["bags"]
        )

        # Tr? t?n kho inventory_lots + ghi stock_transactions theo t?ng LOTNO
        for lot_item in summary["lots"]:
            ln = lot_item["lot_no"]
            q_out = int(lot_item["total_qty"])
            conn.execute("UPDATE inventory_lots SET qty_available = qty_available - ? WHERE lot_no = ?", (q_out, ln))
            tx_code = f"PXK-{datetime.now().strftime('%y%m%d')}-{random.randint(100,999)}"
            conn.execute(
                """INSERT INTO stock_transactions (tx_code, tx_type, lot_no, part_code, qty, po_number, export_mode, note, operator, created_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?)""",
                (tx_code, "OUT", ln, summary["part_code"], q_out, po_num, req.export_mode or "Xuất thùng", f"Phiếu {doc_no} | Thùng {carton_qr}", user["username"], now)
            )

        if po_num:
            conn.execute(
                """UPDATE purchase_orders
                   SET shipped_qty = shipped_qty + ?,
                       status = CASE WHEN shipped_qty + ? >= order_qty THEN 'Hoàn thành' ELSE 'Đang giao một phần' END
                   WHERE po_number = ?""",
                (summary["total_quantity"], summary["total_quantity"], po_num)
            )

        conn.commit()
    except sqlite3.IntegrityError:
        conn.rollback()
        raise HTTPException(status_code=409, detail=f"Xung đột giao dịch: Thùng '{carton_qr}' vừa được xuất bởi phiên khác!")
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        doc_row = conn.execute("SELECT * FROM outbound_documents WHERE document_no = ?", (doc_no,)).fetchone() if 'doc_no' in locals() else None
        conn.close()

    return {
        "message": f"Xuất kho thành công thùng {carton_qr} ({summary['total_quantity']} pcs) - Phiếu {doc_no}",
        "document": dict(doc_row) if doc_row else None,
        "carton": summary
    }


@router.get("/outbound/history")
def get_outbound_history(user=Depends(require_roles(["admin", "warehouse", "qc"]))):
    conn = get_db()
    docs = [dict(r) for r in conn.execute(
        """SELECT d.*, oc.total_quantity, p.qr_code AS carton_qr, p.part_code, p.lot_mode
           FROM outbound_documents d
           JOIN outbound_cartons oc ON d.id = oc.document_id
           JOIN packages p ON oc.carton_id = p.id
           ORDER BY d.id DESC LIMIT 100"""
    ).fetchall()]
    conn.close()
    return docs


@router.get("/outbound/{doc_id}")
def get_outbound_detail(doc_id: int, user=Depends(require_roles(["admin", "warehouse", "qc"]))):
    conn = get_db()
    doc = conn.execute("SELECT * FROM outbound_documents WHERE id = ?", (doc_id,)).fetchone()
    if not doc:
        conn.close()
        raise HTTPException(status_code=404, detail="Không tìm thấy phiếu xuất kho")
    tx = conn.execute("SELECT * FROM package_transactions WHERE reference_no = ? AND transaction_type = 'OUTBOUND_CARTON' ORDER BY id DESC LIMIT 1", (doc["document_no"],)).fetchone()
    snapshot_bags = []
    if tx:
        snapshot_bags = [dict(r) for r in conn.execute("SELECT * FROM package_transaction_details WHERE transaction_id = ?", (tx["id"],)).fetchall()]
    conn.close()
    return {"document": dict(doc), "snapshot_bags": snapshot_bags}


# ==================== 4. TRUY XUAT NGUON GOC 360 DO ====================

@router.get("/trace/carton/{qr}")
def trace_carton(qr: str, user=Depends(require_roles(["admin", "warehouse", "qc"]))):
    conn = get_db()
    carton = conn.execute("SELECT * FROM packages WHERE qr_code = ? AND package_type = 'CARTON'", (qr.strip(),)).fetchone()
    if not carton:
        conn.close()
        raise HTTPException(status_code=404, detail=f"Không tìm thấy QR thùng '{qr}'")
    summary = _build_carton_summary(conn, carton)
    history = [dict(r) for r in conn.execute(
        "SELECT * FROM package_transactions WHERE package_id = ? OR reference_no = ? ORDER BY id DESC",
        (carton["id"], carton["qr_code"])
    ).fetchall()]
    out_doc = conn.execute(
        """SELECT d.* FROM outbound_documents d
           JOIN outbound_cartons oc ON d.id = oc.document_id
           WHERE oc.carton_id = ?""",
        (carton["id"],)
    ).fetchone()
    conn.close()
    return {
        "carton": summary,
        "history": history,
        "outbound_document": dict(out_doc) if out_doc else None
    }


@router.get("/trace/bag/{qr}")
def trace_bag(qr: str, user=Depends(require_roles(["admin", "warehouse", "qc"]))):
    conn = get_db()
    bag = conn.execute("SELECT * FROM packages WHERE qr_code = ? AND package_type = 'BAG'", (qr.strip(),)).fetchone()
    if not bag:
        conn.close()
        raise HTTPException(status_code=404, detail=f"Không tìm thấy QR bọc '{qr}'")
    bag_dict = dict(bag)
    parent_carton = None
    if bag_dict["parent_id"]:
        p = conn.execute("SELECT * FROM packages WHERE id = ?", (bag_dict["parent_id"],)).fetchone()
        if p:
            parent_carton = _build_carton_summary(conn, p)
    history = [dict(r) for r in conn.execute(
        "SELECT * FROM package_transactions WHERE package_id = ? ORDER BY id DESC",
        (bag_dict["id"],)
    ).fetchall()]
    conn.close()
    return {"bag": bag_dict, "parent_carton": parent_carton, "history": history}


@router.get("/trace/lot/{lot_no}")
def trace_lot_multilevel(lot_no: str, user=Depends(require_roles(["admin", "warehouse", "qc"]))):
    ln = lot_no.strip()
    conn = get_db()
    bags = [dict(r) for r in conn.execute(
        "SELECT * FROM packages WHERE package_type = 'BAG' AND lot_no = ? ORDER BY id ASC",
        (ln,)
    ).fetchall()]
    carton_ids = sorted(list({b["parent_id"] for b in bags if b["parent_id"] is not None}))
    cartons = []
    for cid in carton_ids:
        crow = conn.execute("SELECT * FROM packages WHERE id = ?", (cid,)).fetchone()
        if crow:
            csum = _build_carton_summary(conn, crow)
            out_doc = conn.execute(
                """SELECT d.* FROM outbound_documents d
                   JOIN outbound_cartons oc ON d.id = oc.document_id
                   WHERE oc.carton_id = ?""",
                (cid,)
            ).fetchone()
            csum["outbound_document"] = dict(out_doc) if out_doc else None
            cartons.append(csum)

    inv_lot = conn.execute("SELECT * FROM inventory_lots WHERE lot_no = ?", (ln,)).fetchone()
    txs = [dict(r) for r in conn.execute("SELECT * FROM stock_transactions WHERE lot_no = ? ORDER BY id DESC", (ln,)).fetchall()]
    snapshots = [dict(r) for r in conn.execute(
        """SELECT d.*, pt.reference_no, pt.operator, pt.created_at
           FROM package_transaction_details d
           JOIN package_transactions pt ON d.transaction_id = pt.id
           WHERE d.lot_no_snapshot = ? AND pt.transaction_type = 'OUTBOUND_CARTON'
           ORDER BY d.id DESC""",
        (ln,)
    ).fetchall()]
    conn.close()

    qty_outbound_bags = sum(int(b["quantity"]) for b in bags if b["status"] == "OUTBOUND")
    qty_instock_bags = sum(int(b["quantity"]) for b in bags if b["status"] == "IN_STOCK")

    return {
        "lot_no": ln,
        "inventory_lot": dict(inv_lot) if inv_lot else None,
        "total_bags": len(bags),
        "qty_in_stock_packages": qty_instock_bags,
        "qty_outbound_packages": qty_outbound_bags,
        "bags": bags,
        "cartons": cartons,
        "single_lot_cartons": [c for c in cartons if c["lot_mode_computed"] == "SINGLE_LOT"],
        "mixed_lot_cartons": [c for c in cartons if c["lot_mode_computed"] == "MIXED_LOT"],
        "stock_transactions": txs,
        "outbound_snapshots": snapshots
    }
