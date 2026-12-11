from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from datetime import datetime
import random
from backend.database import get_db
from backend.auth import require_roles

router = APIRouter(prefix="/api/inventory", tags=["Inventory & Warehouse"])

class StockInReq(BaseModel):
    lot_no: str
    part_code: str
    qty: int
    location: str = "KỆ-A01"
    qc_status: str = "OK"
    note: str = ""

class StockOutReq(BaseModel):
    lot_no: str
    qty: int
    po_number: str = ""
    export_mode: str = "FIFO (Nhập trước xuất trước)"
    note: str = ""

class DamageReportReq(BaseModel):
    lot_no: str
    part_code: str
    qty_damaged: int
    defect_reason: str

class ReworkReturnReq(BaseModel):
    case_id: int
    qty_reworked: int

# 1. Tra cứu & truy xuất nguồn gốc (Admin, NV Kho, NV QC)
@router.get("/trace")
def trace_lookup(q: str = "", user=Depends(require_roles(["admin", "warehouse", "qc"]))):
    conn = get_db()
    kw = f"%{q.strip()}%"
    lots = conn.execute(
        """SELECT l.*, m.part_name, m.customer_code, m.label_color, m.color_hex
           FROM inventory_lots l
           LEFT JOIN packaging_master m ON l.part_code = m.part_code
           WHERE l.lot_no LIKE ? OR l.part_code LIKE ? OR m.part_name LIKE ?
           ORDER BY l.id DESC""",
        (kw, kw, kw)
    ).fetchall()

    txs = conn.execute(
        """SELECT * FROM stock_transactions
           WHERE lot_no LIKE ? OR part_code LIKE ? OR tx_code LIKE ? OR po_number LIKE ?
           ORDER BY id DESC LIMIT 50""",
        (kw, kw, kw, kw)
    ).fetchall()

    labels = conn.execute(
        """SELECT * FROM labels
           WHERE label_code LIKE ? OR lot_no LIKE ? OR part_code LIKE ?
           ORDER BY id DESC LIMIT 50""",
        (kw, kw, kw)
    ).fetchall()
    lot_list = [dict(r) for r in lots]
    lot_nos = [l["lot_no"] for l in lot_list if l.get("lot_no")]
    if lot_nos:
        ph = ",".join("?" for _ in lot_nos)
        forces = [dict(r) for r in conn.execute(
            f"SELECT * FROM force_measurements WHERE lot_no IN ({ph}) OR lot_no LIKE ? OR part_code LIKE ? ORDER BY id DESC LIMIT 100",
            (*lot_nos, kw, kw)
        ).fetchall()]
    else:
        forces = [dict(r) for r in conn.execute(
            "SELECT * FROM force_measurements WHERE lot_no LIKE ? OR part_code LIKE ? ORDER BY id DESC LIMIT 100",
            (kw, kw)
        ).fetchall()]
    conn.close()
    return {
        "lots": lot_list,
        "transactions": [dict(r) for r in txs],
        "labels": [dict(r) for r in labels],
        "force_measurements": forces
    }

# 2. Tồn kho sản phẩm / LOTNO + Dữ liệu biểu đồ (Admin, NV Kho, NV QC)
@router.get("/lots")
def get_inventory_lots(user=Depends(require_roles(["admin", "warehouse", "qc"]))):
    conn = get_db()
    lots = conn.execute(
        """SELECT l.*, m.part_name, m.customer_code, m.label_color, m.color_hex, m.qty_per_bag, m.bags_per_box
           FROM inventory_lots l
           LEFT JOIN packaging_master m ON l.part_code = m.part_code
           ORDER BY l.id DESC"""
    ).fetchall()

    # Tổng hợp số liệu cho biểu đồ theo mã sản phẩm
    chart_summary = conn.execute(
        """SELECT l.part_code, COALESCE(m.part_name, l.part_code) as part_name,
                  SUM(l.qty_available) as total_available,
                  SUM(l.qty_damaged) as total_damaged,
                  SUM(l.qty_in) as total_in
           FROM inventory_lots l
           LEFT JOIN packaging_master m ON l.part_code = m.part_code
           GROUP BY l.part_code"""
    ).fetchall()
    conn.close()
    return {
        "lots": [dict(r) for r in lots],
        "chart_data": [dict(r) for r in chart_summary]
    }

# 3. Quản lý nhập kho (Admin, NV Kho)
@router.get("/transactions")
def get_transactions(tx_type: str = "", user=Depends(require_roles(["admin", "warehouse"]))):
    conn = get_db()
    if tx_type:
        rows = conn.execute("SELECT * FROM stock_transactions WHERE tx_type = ? ORDER BY id DESC LIMIT 100", (tx_type,)).fetchall()
    else:
        rows = conn.execute("SELECT * FROM stock_transactions ORDER BY id DESC LIMIT 100").fetchall()
    conn.close()
    return [dict(r) for r in rows]




def _auto_generate_packages_for_stock_in(conn, tx_code: str, lot_no: str, part_code: str, total_qty: int, location: str, operator: str, now: str):
    master = conn.execute(
        "SELECT part_name, customer_code, qty_per_bag, bags_per_box, label_color, color_hex FROM packaging_master WHERE TRIM(part_code) = ?",
        (part_code.strip(),)
    ).fetchone()
    qty_per_bag = int(master["qty_per_bag"] or 100) if master else 100
    bags_per_box = int(master["bags_per_box"] or 1) if master else 1
    if qty_per_bag <= 0:
        qty_per_bag = 100
    if bags_per_box <= 0:
        bags_per_box = 1

    # Chia t?ng s? l??ng nh?p th?nh c?c b?c (BAG)
    bag_qtys = []
    rem = int(total_qty)
    while rem > 0:
        q = min(qty_per_bag, rem)
        bag_qtys.append(q)
        rem -= q

    # Gom c?c b?c th?nh t?ng th?ng (CARTON) theo bags_per_box
    carton_chunks = [bag_qtys[i:i + bags_per_box] for i in range(0, len(bag_qtys), bags_per_box)]
    ts_short = datetime.now().strftime("%y%m%d%H%M%S")
    created_cartons = []

    for c_idx, chunk in enumerate(carton_chunks, start=1):
        ctn_qty = sum(chunk)
        ctn_qr = f"CTN-{part_code.strip()}-{ts_short}-{c_idx:02d}-{random.randint(10,99)}"
        cur_ctn = conn.execute(
            """INSERT INTO packages (
                qr_code, package_type, parent_id, part_code, lot_no, lot_mode,
                quantity, status, location, created_by, created_at, updated_at
            ) VALUES (?, 'CARTON', NULL, ?, ?, 'SINGLE_LOT', ?, 'IN_STOCK', ?, ?, ?, ?)""",
            (ctn_qr, part_code.strip(), lot_no.strip(), ctn_qty, location, operator, now, now)
        )
        ctn_id = cur_ctn.lastrowid

        # Ghi l?ch s? giao d?ch IN cho th?ng g?n ??ng m? phi?u PNK
        cur_ptx = conn.execute(
            """INSERT INTO package_transactions (tx_code, tx_type, carton_id, carton_qr, part_code, total_qty, status, operator, created_at)
               VALUES (?, 'IN', ?, ?, ?, ?, 'COMPLETED', ?, ?)""",
            (tx_code, ctn_id, ctn_qr, part_code.strip(), ctn_qty, operator, now)
        )
        ptx_id = cur_ptx.lastrowid

        # T? ??ng t?o Tem th?ng (BOX) trong b?ng labels g?n k?m m? QR th?ng
        conn.execute(
            """INSERT INTO labels (label_code, label_type, lot_no, part_code, qty, printed_by, printed_at)
               VALUES (?, 'BOX', ?, ?, ?, ?, ?)""",
            (ctn_qr, lot_no.strip(), part_code.strip(), ctn_qty, operator, now)
        )

        bag_list = []
        for b_idx, b_qty in enumerate(chunk, start=1):
            bag_qr = f"BAG-{part_code.strip()}-{ts_short}-{c_idx:02d}{b_idx:02d}-{random.randint(10,99)}"
            cur_bag = conn.execute(
                """INSERT INTO packages (
                    qr_code, package_type, parent_id, part_code, lot_no, lot_mode,
                    quantity, status, location, created_by, created_at, updated_at
                ) VALUES (?, 'BAG', ?, ?, ?, 'SINGLE_LOT', ?, 'IN_STOCK', ?, ?, ?, ?)""",
                (bag_qr, ctn_id, part_code.strip(), lot_no.strip(), b_qty, location, operator, now, now)
            )
            bag_id = cur_bag.lastrowid
            conn.execute(
                """INSERT INTO package_transaction_details (package_tx_id, bag_id, bag_qr, lot_no, quantity)
                   VALUES (?, ?, ?, ?, ?)""",
                (ptx_id, bag_id, bag_qr, lot_no.strip(), b_qty)
            )
            # T? ??ng t?o Tem b?c (BAG) trong b?ng labels g?n k?m m? QR b?c
            conn.execute(
                """INSERT INTO labels (label_code, label_type, lot_no, part_code, qty, printed_by, printed_at)
                   VALUES (?, 'BAG', ?, ?, ?, ?, ?)""",
                (bag_qr, lot_no.strip(), part_code.strip(), b_qty, operator, now)
            )
            bag_list.append({"qr_code": bag_qr, "quantity": b_qty})

        created_cartons.append({"carton_qr": ctn_qr, "quantity": ctn_qty, "bags": bag_list})
    return created_cartons


def _auto_assign_packages_for_stock_out(conn, tx_code: str, lot_no: str, part_code: str, out_qty: int, po_number: str, operator: str, now: str):
    # T?m c?c b?c IN_STOCK thu?c lot_no n?y theo th? t? FIFO
    bags = conn.execute(
        """SELECT b.id AS bag_id, b.qr_code AS bag_qr, b.quantity, b.parent_id,
                  c.qr_code AS carton_qr
           FROM packages b
           LEFT JOIN packages c ON b.parent_id = c.id
           WHERE b.package_type = 'BAG' AND b.status = 'IN_STOCK' AND TRIM(b.lot_no) = ?
           ORDER BY b.id ASC""",
        (lot_no.strip(),)
    ).fetchall()

    rem = int(out_qty)
    selected_by_carton = {}
    affected_carton_ids = set()

    for b in bags:
        if rem <= 0:
            break
        b_qty = int(b["quantity"])
        if b_qty <= rem:
            conn.execute("UPDATE packages SET status = 'OUTBOUND', updated_at = ? WHERE id = ?", (now, b["bag_id"]))
            rem -= b_qty
            cid = b["parent_id"] or 0
            cqr = b["carton_qr"] or f"CTN-LE-{lot_no.strip()}"
            selected_by_carton.setdefault((cid, cqr), []).append({
                "bag_id": b["bag_id"], "bag_qr": b["bag_qr"], "quantity": b_qty
            })
            if cid:
                affected_carton_ids.add(cid)
        else:
            # T?ch b?c l? n?u xu?t m?t ph?n c?a b?c
            remain_in_bag = b_qty - rem
            conn.execute("UPDATE packages SET quantity = ?, updated_at = ? WHERE id = ?", (remain_in_bag, now, b["bag_id"]))
            split_qr = f"{b['bag_qr']}-OUT{random.randint(10,99)}"
            cur_sp = conn.execute(
                """INSERT INTO packages (qr_code, package_type, parent_id, part_code, lot_no, lot_mode, quantity, status, location, created_by, created_at, updated_at)
                   VALUES (?, 'BAG', ?, ?, ?, 'SINGLE_LOT', ?, 'OUTBOUND', '', ?, ?, ?)""",
                (split_qr, b["parent_id"], part_code.strip(), lot_no.strip(), rem, operator, now, now)
            )
            cid = b["parent_id"] or 0
            cqr = b["carton_qr"] or f"CTN-LE-{lot_no.strip()}"
            selected_by_carton.setdefault((cid, cqr), []).append({
                "bag_id": cur_sp.lastrowid, "bag_qr": split_qr, "quantity": rem
            })
            if cid:
                affected_carton_ids.add(cid)
            rem = 0

    # C?p nh?t tr?ng th?i th?ng n?u to?n b? b?c b?n trong ?? xu?t
    for cid in affected_carton_ids:
        still_in = conn.execute(
            "SELECT COUNT(*) AS cnt FROM packages WHERE parent_id = ? AND package_type = 'BAG' AND status = 'IN_STOCK'",
            (cid,)
        ).fetchone()["cnt"]
        if still_in == 0:
            conn.execute("UPDATE packages SET status = 'OUTBOUND', updated_at = ? WHERE id = ?", (now, cid))

    # Ghi l?ch s? giao d?ch OUT g?n ??ng m? phi?u PXK
    for (cid, cqr), blist in selected_by_carton.items():
        c_out_qty = sum(x["quantity"] for x in blist)
        cur_ptx = conn.execute(
            """INSERT INTO package_transactions (tx_code, tx_type, carton_id, carton_qr, part_code, total_qty, status, operator, created_at)
               VALUES (?, 'OUT', ?, ?, ?, ?, 'COMPLETED', ?, ?)""",
            (tx_code, cid if cid else None, cqr, part_code.strip(), c_out_qty, operator, now)
        )
        ptx_id = cur_ptx.lastrowid
        for item in blist:
            conn.execute(
                """INSERT INTO package_transaction_details (package_tx_id, bag_id, bag_qr, lot_no, quantity)
                   VALUES (?, ?, ?, ?, ?)""",
                (ptx_id, item["bag_id"], item["bag_qr"], lot_no.strip(), item["quantity"])
            )

@router.post("/stock-in")
def create_stock_in(req: StockInReq, user=Depends(require_roles(["admin", "warehouse"]))):
    if req.qty <= 0:
        raise HTTPException(status_code=400, detail="Số lượng nhập kho phải lớn hơn 0")
    conn = get_db()
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    tx_code = f"PNK-{datetime.now().strftime('%y%m%d')}-{random.randint(100,999)}"

    existing = conn.execute("SELECT * FROM inventory_lots WHERE lot_no = ?", (req.lot_no.strip(),)).fetchone()
    if existing:
        conn.execute(
            "UPDATE inventory_lots SET qty_in = qty_in + ?, qty_available = qty_available + ?, location = ?, qc_status = ? WHERE lot_no = ?",
            (req.qty, req.qty, req.location, req.qc_status, req.lot_no.strip())
        )
    else:
        conn.execute(
            """INSERT INTO inventory_lots (lot_no, part_code, qty_in, qty_available, qty_damaged, location, qc_status, created_by, created_at)
               VALUES (?,?,?,?,0,?,?,?,?)""",
            (req.lot_no.strip(), req.part_code.strip(), req.qty, req.qty, req.location, req.qc_status, user["username"], now)
        )

    conn.execute(
        """INSERT INTO stock_transactions (tx_code, tx_type, lot_no, part_code, qty, po_number, export_mode, note, operator, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?)""",
        (tx_code, "IN", req.lot_no.strip(), req.part_code.strip(), req.qty, "", "Nhập kho tiêu chuẩn", req.note, user["username"], now)
    )
    conn.commit()
    conn.close()
    return {"message": f"Nhập kho thành công {req.qty} pcs vào lô {req.lot_no} (Mã phiếu: {tx_code})"}


@router.get("/packaging-parts")
def get_packaging_parts(user=Depends(require_roles(["admin", "warehouse", "qc"]))):
    conn = get_db()
    rows = conn.execute(
        """
        SELECT id, part_code, part_name, customer_code, qty_per_bag, bags_per_box,
               label_color, color_hex, min_force_n, max_force_n, notes
        FROM packaging_master
        WHERE part_code IS NOT NULL AND TRIM(part_code) != ''
        ORDER BY id ASC
        """
    ).fetchall()
    conn.close()
    return [
        {
            "id": r["id"],
            "part_code": r["part_code"].strip(),
            "part_name": (r["part_name"] or "").strip(),
            "customer_code": (r["customer_code"] or "").strip(),
            "qty_per_bag": int(r["qty_per_bag"] or 100),
            "bags_per_box": int(r["bags_per_box"] or 1),
            "qty_per_box": int(r["qty_per_bag"] or 100) * int(r["bags_per_box"] or 1),
            "label_color": (r["label_color"] or "Trắng tiêu chuẩn").strip(),
            "color_hex": (r["color_hex"] or "#f8fafc").strip(),
            "min_force_n": float(r["min_force_n"] or 15.0),
            "max_force_n": float(r["max_force_n"] or 35.0),
            "notes": (r["notes"] or "").strip(),
        }
        for r in rows
    ]

# 4. Quản lý xuất hàng & chế độ xuất (Admin, NV Kho)
@router.post("/stock-out")
def create_stock_out(req: StockOutReq, user=Depends(require_roles(["admin", "warehouse"]))):
    if req.qty <= 0:
        raise HTTPException(status_code=400, detail="Số lượng xuất hàng phải lớn hơn 0")
    conn = get_db()
    lot = conn.execute("SELECT * FROM inventory_lots WHERE lot_no = ?", (req.lot_no.strip(),)).fetchone()
    if not lot:
        conn.close()
        raise HTTPException(status_code=404, detail="Không tìm thấy số LOTNO này trong kho")
    if lot["qc_status"] == "HOLD" or lot["qc_status"] == "NG":
        conn.close()
        raise HTTPException(status_code=400, detail=f"Lô hàng đang ở trạng thái QC '{lot['qc_status']}', không được phép xuất kho!")
    if lot["qty_available"] < req.qty:
        conn.close()
        raise HTTPException(status_code=400, detail=f"Tồn kho khả dụng chỉ còn {lot['qty_available']} pcs, không đủ xuất {req.qty} pcs")

    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    tx_code = f"PXK-{datetime.now().strftime('%y%m%d')}-{random.randint(100,999)}"

    conn.execute("UPDATE inventory_lots SET qty_available = qty_available - ? WHERE lot_no = ?", (req.qty, req.lot_no.strip()))
    conn.execute(
        """INSERT INTO stock_transactions (tx_code, tx_type, lot_no, part_code, qty, po_number, export_mode, note, operator, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?)""",
        (tx_code, "OUT", req.lot_no.strip(), lot["part_code"], req.qty, req.po_number.strip(), req.export_mode, req.note, user["username"], now)
    )

    if req.po_number.strip():
        po_row = conn.execute(
            "SELECT part_code, order_qty, shipped_qty FROM purchase_orders WHERE po_number = ?",
            (req.po_number.strip(),)
        ).fetchone()
        if not po_row:
            conn.close()
            raise HTTPException(status_code=404, detail=f"Không tìm thấy đơn hàng PO '{req.po_number.strip()}'")
        if po_row["part_code"].strip() != lot["part_code"].strip():
            conn.close()
            raise HTTPException(
                status_code=400,
                detail=f"Sai mã hàng! Lô {req.lot_no.strip()} thuộc mã '{lot['part_code']}', trong khi PO {req.po_number.strip()} đặt mã '{po_row['part_code']}'"
            )
        conn.execute(
            """UPDATE purchase_orders
               SET shipped_qty = shipped_qty + ?,
                   status = CASE WHEN shipped_qty + ? >= order_qty THEN 'Hoàn thành' ELSE 'Đang giao một phần' END
               WHERE po_number = ?""",
            (req.qty, req.qty, req.po_number.strip())
        )

    conn.commit()
    conn.close()
    return {"message": f"Đã xuất {req.qty} pcs từ lô {req.lot_no} (Mã phiếu: {tx_code})"}

# 5. Hàng hỏng & nhập lại kho (Admin, NV Kho)
@router.get("/damaged")
def list_damaged(user=Depends(require_roles(["admin", "warehouse"]))):
    conn = get_db()
    rows = conn.execute("SELECT * FROM damaged_items ORDER BY id DESC").fetchall()
    conn.close()
    return [dict(r) for r in rows]

@router.post("/damaged")
def report_damaged(req: DamageReportReq, user=Depends(require_roles(["admin", "warehouse"]))):
    if req.qty_damaged <= 0:
        raise HTTPException(status_code=400, detail="Số lượng hàng hỏng phải > 0")
    conn = get_db()
    lot = conn.execute("SELECT * FROM inventory_lots WHERE lot_no = ?", (req.lot_no.strip(),)).fetchone()
    if not lot or lot["qty_available"] < req.qty_damaged:
        conn.close()
        raise HTTPException(status_code=400, detail="Số lượng tồn khả dụng của LOTNO không đủ để tách hàng hỏng")

    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    case_code = f"DMG-{datetime.now().strftime('%y%m%d')}-{random.randint(10,99)}"

    conn.execute(
        "UPDATE inventory_lots SET qty_available = qty_available - ?, qty_damaged = qty_damaged + ? WHERE lot_no = ?",
        (req.qty_damaged, req.qty_damaged, req.lot_no.strip())
    )
    conn.execute(
        """INSERT INTO damaged_items (case_code, lot_no, part_code, qty_damaged, qty_reworked, defect_reason, status, reported_by, updated_at)
           VALUES (?,?,?,?,0,?,'Chờ xử lý',?,?)""",
        (case_code, req.lot_no.strip(), lot["part_code"], req.qty_damaged, req.defect_reason, user["username"], now)
    )
    conn.commit()
    conn.close()
    return {"message": f"Đã ghi nhận {req.qty_damaged} pcs hàng hỏng cần làm lại (Mã: {case_code})"}

@router.post("/damaged/rework-return")
def rework_return(req: ReworkReturnReq, user=Depends(require_roles(["admin", "warehouse"]))):
    if req.qty_reworked <= 0:
        raise HTTPException(status_code=400, detail="Số lượng nhập lại phải > 0")
    conn = get_db()
    item = conn.execute("SELECT * FROM damaged_items WHERE id = ?", (req.case_id,)).fetchone()
    if not item:
        conn.close()
        raise HTTPException(status_code=404, detail="Không tìm thấy phiếu hàng hỏng")

    remaining = item["qty_damaged"] - item["qty_reworked"]
    if req.qty_reworked > remaining:
        conn.close()
        raise HTTPException(status_code=400, detail=f"Số lượng nhập lại vượt quá số hàng lỗi còn lại ({remaining} pcs)")

    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    new_reworked = item["qty_reworked"] + req.qty_reworked
    new_status = "Đã nhập lại kho" if new_reworked >= item["qty_damaged"] else "Đang làm lại"

    conn.execute("UPDATE damaged_items SET qty_reworked = ?, status = ?, updated_at = ? WHERE id = ?",
                 (new_reworked, new_status, now, req.case_id))
    conn.execute("UPDATE inventory_lots SET qty_available = qty_available + ?, qty_damaged = qty_damaged - ? WHERE lot_no = ?",
                 (req.qty_reworked, req.qty_reworked, item["lot_no"]))

    tx_code = f"PNL-{datetime.now().strftime('%y%m%d')}-{random.randint(100,999)}"
    conn.execute(
        """INSERT INTO stock_transactions (tx_code, tx_type, lot_no, part_code, qty, po_number, export_mode, note, operator, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?)""",
        (tx_code, "REWORK_IN", item["lot_no"], item["part_code"], req.qty_reworked, "", "Nhập lại sau Rework", f"Từ phiếu {item['case_code']}", user["username"], now)
    )
    conn.commit()
    conn.close()
    return {"message": f"Đã nhập lại kho {req.qty_reworked} pcs đạt chuẩn sau khi làm lại!"}

@router.get("/tx-packages/{tx_code}")
def get_transaction_packages(tx_code: str, user=Depends(require_roles(["admin", "warehouse", "qc"]))):
    conn = get_db()
    try:
        tx = conn.execute("SELECT * FROM stock_transactions WHERE TRIM(tx_code) = ?", (tx_code.strip(),)).fetchone()
        if not tx:
            raise HTTPException(status_code=404, detail=f"Kh?ng t?m th?y phi?u {tx_code}")
        tx_d = dict(tx)

        has_ptx = conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='package_transactions'"
        ).fetchone()

        cartons = []
        if has_ptx:
            ptxs = conn.execute(
                "SELECT * FROM package_transactions WHERE TRIM(tx_code) = ? ORDER BY id ASC",
                (tx_code.strip(),)
            ).fetchall()
            for p in ptxs:
                pd = dict(p)
                cqr = pd.get("carton_qr") or ""
                dets = conn.execute(
                    "SELECT * FROM package_transaction_details WHERE package_tx_id = ? ORDER BY id ASC",
                    (pd["id"],)
                ).fetchall()
                bags = []
                for d in dets:
                    dd = dict(d)
                    bags.append({
                        "bag_qr": dd.get("bag_qr") or "",
                        "lot_no": dd.get("lot_no") or tx_d.get("lot_no") or "",
                        "quantity": int(dd.get("quantity") or 0),
                        "current_status": "IN_STOCK" if tx_d.get("tx_type") == "IN" else "OUTBOUND",
                    })
                cartons.append({
                    "carton_qr": cqr,
                    "part_code": pd.get("part_code") or tx_d.get("part_code") or "",
                    "total_qty": int(pd.get("total_qty") or tx_d.get("qty") or 0),
                    "carton_status": "IN_STOCK" if tx_d.get("tx_type") == "IN" else "OUTBOUND",
                    "location": "",
                    "bags": bags,
                })

        if not cartons:
            part_c = str(tx_d.get("part_code") or "").strip()
            master = conn.execute(
                "SELECT qty_per_bag, bags_per_box FROM packaging_master WHERE TRIM(part_code) = ?",
                (part_c,)
            ).fetchone()
            q_bag = int(master["qty_per_bag"] or 100) if master and master["qty_per_bag"] else 100
            b_box = int(master["bags_per_box"] or 1) if master and master["bags_per_box"] else 1

            bag_qtys = []
            rem = int(tx_d.get("qty") or 0)
            while rem > 0:
                q = min(q_bag, rem)
                bag_qtys.append(q)
                rem -= q

            chunks = [bag_qtys[i:i + b_box] for i in range(0, len(bag_qtys), b_box)]
            for c_idx, ch in enumerate(chunks, start=1):
                cqr = f"CTN-{part_c}-{tx_d['tx_code']}-{c_idx:02d}"
                blist = [
                    {
                        "bag_qr": f"BAG-{part_c}-{tx_d['tx_code']}-{c_idx:02d}{b_idx:02d}",
                        "lot_no": str(tx_d.get("lot_no") or ""),
                        "quantity": bq,
                        "current_status": "IN_STOCK" if tx_d.get("tx_type") == "IN" else "OUTBOUND",
                    }
                    for b_idx, bq in enumerate(ch, start=1)
                ]
                cartons.append({
                    "carton_qr": cqr,
                    "part_code": part_c,
                    "total_qty": sum(ch),
                    "carton_status": "IN_STOCK" if tx_d.get("tx_type") == "IN" else "OUTBOUND",
                    "location": "",
                    "bags": blist,
                })

        return {"transaction": tx_d, "cartons": cartons}
    finally:
        conn.close()
