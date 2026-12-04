import sqlite3
import os
import hashlib
from datetime import datetime, timedelta
import random

DB_PATH = os.path.join(os.path.dirname(os.path.dirname(__file__)), "nissei_wms.db")

def get_db():
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn

def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode("utf-8")).hexdigest()

def init_db():
    conn = get_db()
    cur = conn.cursor()

    # 1. Bảng người dùng & phân quyền (Admin, NV Kho, NV QC)
    cur.execute("""
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        full_name TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('admin', 'warehouse', 'qc')),
        department TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended')),
        created_at TEXT NOT NULL
    );
    """)

    # 2. Bảng Master đóng gói & màu tem
    cur.execute("""
    CREATE TABLE IF NOT EXISTS packaging_master (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        part_code TEXT UNIQUE NOT NULL,
        part_name TEXT NOT NULL,
        customer_code TEXT NOT NULL,
        qty_per_bag INTEGER NOT NULL DEFAULT 100,
        bags_per_box INTEGER NOT NULL DEFAULT 10,
        label_color TEXT NOT NULL DEFAULT 'Xanh dương',
        color_hex TEXT NOT NULL DEFAULT '#2563eb',
        min_force_n REAL NOT NULL DEFAULT 15.0,
        max_force_n REAL NOT NULL DEFAULT 35.0,
        notes TEXT DEFAULT ''
    );
    """)

    # 3. Bảng khách hàng & Đơn hàng / PO
    cur.execute("""
    CREATE TABLE IF NOT EXISTS purchase_orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        po_number TEXT UNIQUE NOT NULL,
        customer_name TEXT NOT NULL,
        part_code TEXT NOT NULL,
        order_qty INTEGER NOT NULL,
        shipped_qty INTEGER NOT NULL DEFAULT 0,
        due_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Đang xử lý',
        created_at TEXT NOT NULL
    );
    """)

    # 4. Bảng tồn kho theo LOTNO
    cur.execute("""
    CREATE TABLE IF NOT EXISTS inventory_lots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lot_no TEXT UNIQUE NOT NULL,
        part_code TEXT NOT NULL,
        qty_in INTEGER NOT NULL DEFAULT 0,
        qty_available INTEGER NOT NULL DEFAULT 0,
        qty_damaged INTEGER NOT NULL DEFAULT 0,
        location TEXT NOT NULL DEFAULT 'KHO-A1',
        qc_status TEXT NOT NULL DEFAULT 'OK' CHECK(qc_status IN ('OK', 'HOLD', 'NG')),
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL
    );
    """)

    # 5. Bảng lịch sử Nhập / Xuất / Nhập lại kho
    cur.execute("""
    CREATE TABLE IF NOT EXISTS stock_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tx_code TEXT UNIQUE NOT NULL,
        tx_type TEXT NOT NULL CHECK(tx_type IN ('IN', 'OUT', 'REWORK_IN', 'DAMAGE')),
        lot_no TEXT NOT NULL,
        part_code TEXT NOT NULL,
        qty INTEGER NOT NULL,
        po_number TEXT DEFAULT '',
        export_mode TEXT DEFAULT '',
        note TEXT DEFAULT '',
        operator TEXT NOT NULL,
        created_at TEXT NOT NULL
    );
    """)

    # 6. Bảng Tem bọc / Tem thùng
    cur.execute("""
    CREATE TABLE IF NOT EXISTS labels (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        label_code TEXT UNIQUE NOT NULL,
        label_type TEXT NOT NULL CHECK(label_type IN ('BAG', 'BOX')),
        lot_no TEXT NOT NULL,
        part_code TEXT NOT NULL,
        qty INTEGER NOT NULL,
        label_color TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'EXPORTED', 'DELETED')),
        printed_by TEXT NOT NULL,
        printed_at TEXT NOT NULL
    );
    """)

    # 7. Bảng Tem đã xóa (Audit Log xóa tem)
    cur.execute("""
    CREATE TABLE IF NOT EXISTS deleted_labels (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        label_code TEXT NOT NULL,
        label_type TEXT NOT NULL,
        lot_no TEXT NOT NULL,
        part_code TEXT NOT NULL,
        qty INTEGER NOT NULL,
        delete_reason TEXT NOT NULL,
        deleted_by TEXT NOT NULL,
        deleted_at TEXT NOT NULL
    );
    """)

    # 8. Bảng Hàng hỏng & làm lại (Rework)
    cur.execute("""
    CREATE TABLE IF NOT EXISTS damaged_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        case_code TEXT UNIQUE NOT NULL,
        lot_no TEXT NOT NULL,
        part_code TEXT NOT NULL,
        qty_damaged INTEGER NOT NULL,
        qty_reworked INTEGER NOT NULL DEFAULT 0,
        defect_reason TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Chờ xử lý' CHECK(status IN ('Chờ xử lý', 'Đang làm lại', 'Đã nhập lại kho')),
        reported_by TEXT NOT NULL,
        updated_at TEXT NOT NULL
    );
    """)

    # 9. Bảng Dữ liệu máy đo lực phá (10 giây/lần)
    cur.execute("""
    CREATE TABLE IF NOT EXISTS force_measurements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        machine_id TEXT NOT NULL,
        lot_no TEXT NOT NULL,
        part_code TEXT NOT NULL,
        peak_force_n REAL NOT NULL,
        min_spec_n REAL NOT NULL,
        max_spec_n REAL NOT NULL,
        result TEXT NOT NULL CHECK(result IN ('OK', 'NG')),
        measured_at TEXT NOT NULL
    );
    """)

    # 10. Bảng Nhật ký cấu hình & sao lưu hệ thống
    cur.execute("""
    CREATE TABLE IF NOT EXISTS system_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action TEXT NOT NULL,
        detail TEXT NOT NULL,
        actor TEXT NOT NULL,
        created_at TEXT NOT NULL
    );
    """)

    # Seed dữ liệu mẫu nếu chưa có tài khoản admin
    cur.execute("SELECT COUNT(*) FROM users")
    if cur.fetchone()[0] == 0:
        now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        users_seed = [
            ("admin", hash_password("123456"), "Nguyễn Văn Quản Trị (Admin)", "admin", "Ban Quản Trị Hệ Thống", "active", now),
            ("kho01", hash_password("123456"), "Trần Minh Kho", "warehouse", "Phòng Kho Vận NISSEI", "active", now),
            ("qc01", hash_password("123456"), "Lê Thị Kiểm Định (QC)", "qc", "Phòng Đảm Bảo Chất Lượng", "active", now),
            ("kho02", hash_password("123456"), "Phạm Hoàng Nam", "warehouse", "Phòng Kho Vận NISSEI", "suspended", now),
        ]
        cur.executemany(
            "INSERT INTO users (username, password_hash, full_name, role, department, status, created_at) VALUES (?,?,?,?,?,?,?)",
            users_seed
        )

        masters_seed = [
            ("NS-CBL-101", "Dây cáp cảm biến ABS Type-A", "TOYOTA-VN", 100, 10, "Xanh dương", "#2563eb", 18.0, 32.0, "Chống tĩnh điện, dán tem góc trái"),
            ("NS-HRN-205", "Bộ dây dẫn động cơ chính", "HONDA-JP", 50, 8, "Xanh lá", "#16a34a", 22.0, 40.0, "Đóng túi hút chân không"),
            ("NS-CON-309", "Đầu nối tín hiệu 12-Pin", "DENSO-VN", 200, 12, "Vàng", "#eab308", 12.0, 25.0, "Kiểm tra lực rút 100% đầu lô"),
            ("NS-WIR-412", "Cáp chịu nhiệt cao áp EV", "NIDEC-VN", 80, 10, "Đỏ", "#dc2626", 25.0, 45.0, "Hàng xuất khẩu ưu tiên FIFO"),
        ]
        cur.executemany(
            "INSERT INTO packaging_master (part_code, part_name, customer_code, qty_per_bag, bags_per_box, label_color, color_hex, min_force_n, max_force_n, notes) VALUES (?,?,?,?,?,?,?,?,?,?)",
            masters_seed
        )

        pos_seed = [
            ("PO-2026-8801", "Toyota Motor Việt Nam", "NS-CBL-101", 5000, 3200, "2026-12-10", "Đang giao một phần", now),
            ("PO-2026-8802", "Honda Manufacturing", "NS-HRN-205", 2400, 2400, "2026-12-02", "Hoàn thành", now),
            ("PO-2026-8803", "Denso Việt Nam", "NS-CON-309", 9600, 1200, "2026-12-18", "Đang xử lý", now),
            ("PO-2026-8804", "Nidec Vietnam Corp", "NS-WIR-412", 3200, 0, "2026-12-22", "Chờ xuất kho", now),
        ]
        cur.executemany(
            "INSERT INTO purchase_orders (po_number, customer_name, part_code, order_qty, shipped_qty, due_date, status, created_at) VALUES (?,?,?,?,?,?,?,?)",
            pos_seed
        )

        lots_seed = [
            ("LOT261128-01", "NS-CBL-101", 3000, 2200, 20, "KỆ-A01", "OK", "kho01", now),
            ("LOT261129-02", "NS-HRN-205", 1600, 1600, 0, "KỆ-B04", "OK", "kho01", now),
            ("LOT261130-03", "NS-CON-309", 4800, 4800, 50, "KỆ-C02", "HOLD", "kho01", now),
            ("LOT261130-04", "NS-WIR-412", 2400, 1920, 15, "KỆ-A05", "OK", "kho01", now),
        ]
        cur.executemany(
            "INSERT INTO inventory_lots (lot_no, part_code, qty_in, qty_available, qty_damaged, location, qc_status, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
            lots_seed
        )

        tx_seed = [
            ("PNK-261128-01", "IN", "LOT261128-01", "NS-CBL-101", 3000, "", "Nhập từ sản xuất", "Nhập thành phẩm ca 1", "kho01", now),
            ("PXK-261129-01", "OUT", "LOT261128-01", "NS-CBL-101", 800, "PO-2026-8801", "FIFO (Nhập trước xuất trước)", "Xuất giao đợt 1", "kho01", now),
            ("PNK-261129-02", "IN", "LOT261129-02", "NS-HRN-205", 1600, "", "Nhập từ sản xuất", "Đạt kiểm tra ngoại quan", "kho01", now),
            ("PXK-261130-02", "OUT", "LOT261130-04", "NS-WIR-412", 480, "PO-2026-8804", "Chỉ định LOTNO", "Xuất mẫu kiểm định", "kho01", now),
        ]
        cur.executemany(
            "INSERT INTO stock_transactions (tx_code, tx_type, lot_no, part_code, qty, po_number, export_mode, note, operator, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
            tx_seed
        )

        labels_seed = [
            ("BAG-261128-0001", "BAG", "LOT261128-01", "NS-CBL-101", 100, "Xanh dương", "ACTIVE", "kho01", now),
            ("BOX-261128-0001", "BOX", "LOT261128-01", "NS-CBL-101", 1000, "Xanh dương", "ACTIVE", "kho01", now),
            ("BAG-261129-0002", "BAG", "LOT261129-02", "NS-HRN-205", 50, "Xanh lá", "ACTIVE", "kho01", now),
            ("BOX-261130-0003", "BOX", "LOT261130-03", "NS-CON-309", 2400, "Vàng", "ACTIVE", "kho01", now),
        ]
        cur.executemany(
            "INSERT INTO labels (label_code, label_type, lot_no, part_code, qty, label_color, status, printed_by, printed_at) VALUES (?,?,?,?,?,?,?,?,?)",
            labels_seed
        )

        deleted_seed = [
            ("BAG-261127-0099", "BAG", "LOT261128-01", "NS-CBL-101", 100, "In nhầm số lượng trên tem bọc", "kho01", now),
        ]
        cur.executemany(
            "INSERT INTO deleted_labels (label_code, label_type, lot_no, part_code, qty, delete_reason, deleted_by, deleted_at) VALUES (?,?,?,?,?,?,?,?)",
            deleted_seed
        )

        damaged_seed = [
            ("DMG-261129-01", "LOT261128-01", "NS-CBL-101", 20, 0, "Xước vỏ cách điện khi đóng thùng", "Chờ xử lý", "kho01", now),
            ("DMG-261130-02", "LOT261130-03", "NS-CON-309", 50, 35, "Cong chân pin đầu nối - đang nắn & test lại", "Đang làm lại", "kho01", now),
        ]
        cur.executemany(
            "INSERT INTO damaged_items (case_code, lot_no, part_code, qty_damaged, qty_reworked, defect_reason, status, reported_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
            damaged_seed
        )

        # Seed 15 mẫu đo lực ban đầu
        base_time = datetime.now() - timedelta(seconds=150)
        for i in range(15):
            t_str = (base_time + timedelta(seconds=i * 10)).strftime("%Y-%m-%d %H:%M:%S")
            val = round(random.uniform(21.5, 29.8), 2)
            cur.execute(
                "INSERT INTO force_measurements (machine_id, lot_no, part_code, peak_force_n, min_spec_n, max_spec_n, result, measured_at) VALUES (?,?,?,?,?,?,?,?)",
                ("PULL-TESTER-01", "LOT261128-01", "NS-CBL-101", val, 18.0, 32.0, "OK", t_str)
            )

        cur.execute(
            "INSERT INTO system_logs (action, detail, actor, created_at) VALUES (?,?,?,?)",
            ("KHỞI TẠO HỆ THỐNG", "Khởi tạo CSDL SQLite NISSEI WMS & QC thành công", "SYSTEM", now)
        )

    conn.commit()
    conn.close()
