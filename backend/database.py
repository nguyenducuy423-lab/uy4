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
            [
                        "13W4C-A124F4",
                        "Q2295-13W4C",
                        "NIKON",
                        150,
                        2,
                        "Giấy màu xanh DA TRỜI",
                        "#38bdf8",
                        15.0,
                        35.0,
                        "Form: NIKON | Model: Q2295 | Tem bọc: 1/6 tờ A4  ngang = 150 × 70 mm | Tem thùng: 1/6 tờ A4 dọc = 105 × 99 mm | LOT: dd-mm-yyyy"
            ],
            [
                        "A-1987-420-A",
                        "MBN CONTACT UNIT (2000)",
                        "SONY",
                        450,
                        1,
                        "giấy trắng",
                        "#f1f5f9",
                        15.0,
                        35.0,
                        "Form: NEX+MBX | Model: EDX2000 | Tem bọc: 1/6 tờ A4 dọc = 105 × 99 mm | Tem thùng: 1/4 tờ A4 dọc = 105 × 148.5 mm | LOT: dd-mm-yyyy"
            ],
            [
                        "A-2080-154-A",
                        "MB N CONTACT UNIT  (3000)",
                        "SONY",
                        360,
                        1,
                        "giấy màu xanh lam",
                        "#2563eb",
                        15.0,
                        35.0,
                        "Form: NEX+MBX | Model: EDX-5100 | Tem bọc: 1/6 tờ A4 dọc = 105 × 99 mm | Tem thùng: 1/4 tờ A4 dọc = 105 × 148.5 mm | LOT: dd-mm-yyyy"
            ],
            [
                        "A2231470C",
                        "MB CHARGE UNIT (5600)",
                        "SONY",
                        72,
                        2,
                        "GIẤY trắng",
                        "#f1f5f9",
                        15.0,
                        35.0,
                        "Form: NEX+MBX | Model: EDX5600 | Tem bọc: 1/6 tờ A4 dọc = 105 × 99 mm | Tem thùng: 1/4 tờ A4 dọc = 105 × 148.5 mm | LOT: dd-mm-yyyy"
            ],
            [
                        "A5018404A",
                        "MB N CONTACT UNIT (6000)",
                        "SONY",
                        360,
                        1,
                        "giấy phòng sạch",
                        "#e2e8f0",
                        15.0,
                        35.0,
                        "Form: NEX+MBX | Model: EDX6000 | Tem bọc: 1/6 tờ A4 dọc = 105 × 99 mm | Tem thùng: 1/4 tờ A4 dọc = 105 × 148.5 mm | LOT: dd-mm-yyyy"
            ],
            [
                        "A5029975A",
                        "MB N CONTACT UNIT (5510)",
                        "SONY",
                        360,
                        1,
                        "giấy phòng sạch",
                        "#e2e8f0",
                        15.0,
                        35.0,
                        "Form: NEX+MBX | Model: EDX-5510 | Tem bọc: 1/6 tờ A4 dọc = 105 × 99 mm | Tem thùng: 1/4 tờ A4 dọc = 105 × 148.5 mm | LOT: dd-mm-yyyy"
            ],
            [
                        "A5042183A",
                        "MB N CONTACT UNIT(4200)",
                        "SONY",
                        360,
                        1,
                        "GIẤY MÀU VÀNG",
                        "#eab308",
                        15.0,
                        35.0,
                        "Form: NEX+MBX | Model: EDX-4200 | Tem bọc: 1/6 tờ A4 dọc = 105 × 99 mm | Tem thùng: 1/4 tờ A4 dọc = 105 × 148.5 mm | LOT: dd-mm-yyyy"
            ],
            [
                        "A5053250A",
                        "MB N CONTACT UNIT (6100)",
                        "SONY",
                        450,
                        1,
                        "giấy trắng in màu xanh dương nhạt",
                        "#38bdf8",
                        15.0,
                        35.0,
                        "Form: NEX+MBX | Model: EDX6100 | Tem bọc: 1/6 tờ A4 dọc = 105 × 99 mm | Tem thùng: 1/4 tờ A4 dọc = 105 × 148.5 mm | LOT: dd-mm-yyyy"
            ],
            [
                        "A5084004A",
                        "MB CHARGE UNIT (5510)",
                        "SONY",
                        72,
                        2,
                        "Giấy xanh lá cây đậm",
                        "#15803d",
                        15.0,
                        35.0,
                        "Form: NEX+MBX | Model: EDX-5510 | Tem bọc: 1/6 tờ A4 dọc = 105 × 99 mm | Tem thùng: 1/4 tờ A4 dọc = 105 × 148.5 mm | LOT: dd-mm-yyyy"
            ],
            [
                        "A5084098A",
                        "MB CHARGE UNIT (5500)",
                        "SONY",
                        72,
                        2,
                        "Giấy màu tím",
                        "#9333ea",
                        15.0,
                        35.0,
                        "Form: NEX+MBX | Model: EDX-5500 | Tem bọc: 1/6 tờ A4 dọc = 105 × 99 mm | Tem thùng: 1/4 tờ A4 dọc = 105 × 148.5 mm | LOT: dd-mm-yyyy"
            ],
            [
                        "A5083511A",
                        "MB N CONTACT UNIT (8100)",
                        "SONY",
                        360,
                        1,
                        "Giấy màu tím nhạt",
                        "#c084fc",
                        15.0,
                        35.0,
                        "Form: NEX+MBX | Model: EDX-8100 | Tem bọc: 1/6 tờ A4 dọc = 105 × 99 mm | Tem thùng: 1/4 tờ A4 dọc = 105 × 148.5 mm | LOT: dd-mm-yyyy"
            ],
            [
                        "X-2592-905-1",
                        "MB N CONTACT UNIT (TC)",
                        "SONY",
                        450,
                        1,
                        "giấy trắng in màu",
                        "#f1f5f9",
                        15.0,
                        35.0,
                        "Form: NEX+MBX | Model: VX-9148 | Tem bọc: 1/6 tờ A4 dọc = 105 × 99 mm | Tem thùng: 1/4 tờ A4 dọc = 105 × 148.5 mm | LOT: dd-mm-yyyy"
            ],
            [
                        "X50050341",
                        "VF MODULE ASSY (EP5N)",
                        "SONY",
                        125,
                        4,
                        "GIẤY MÀU XANH DƯƠNG",
                        "#2563eb",
                        15.0,
                        35.0,
                        "Form: LENS | Model: EP5N | Tem bọc: 1/8 tờ A4 dọc = 52,5 × 74,25 mm | Tem thùng: 1/6 tờ A4  ngang = 150 × 70 mm | LOT: yymdd"
            ],
            [
                        "X-2593-720-4",
                        "VF UNIT ASSY EP3N",
                        "SONY",
                        125,
                        4,
                        "giấy phòng sạch",
                        "#e2e8f0",
                        15.0,
                        35.0,
                        "Form: LENS | Model: EP3N | Tem bọc: 1/8 tờ A4 dọc = 52,5 × 74,25 mm | Tem thùng: 1/6 tờ A4  ngang = 150 × 70 mm | LOT: yymdd"
            ],
            [
                        "X-2593-721-1",
                        "VF ADAPTER ASSY EP3N",
                        "SONY",
                        1020,
                        4,
                        "giấy phòng sạch",
                        "#e2e8f0",
                        15.0,
                        35.0,
                        "Form: LENS | Model: EP3N ADAPTER CX79700 | Tem bọc: 1/8 tờ A4 dọc = 52,5 × 74,25 mm | Tem thùng: 1/6 tờ A4  ngang = 150 × 70 mm | LOT: yymdd"
            ],
            [
                        "X50032632",
                        "VF UNIT ASSY (EP3C)",
                        "SONY",
                        125,
                        4,
                        "GIẤY MÀU XANH LÁ CÂY NHẠT",
                        "#4ade80",
                        15.0,
                        35.0,
                        "Form: LENS | Model: EP3C | Tem bọc: 1/8 tờ A4 dọc = 52,5 × 74,25 mm | Tem thùng: 1/6 tờ A4  ngang = 150 × 70 mm | LOT: yymdd"
            ],
            [
                        "101833611",
                        "LENS ASSY W200 F2.0 (A11A)",
                        "SONY",
                        250,
                        2,
                        "Trắng (QR sẵn)",
                        "#f8fafc",
                        15.0,
                        35.0,
                        "Form: Tem có sẵn QR  code k cần tạo tem | Model: A11A | Tem bọc: Tem có sẵn QR code | Tem thùng: Tem có sẵn QR code | LOT: Tem có sẵn QR code"
            ],
            [
                        "102046711",
                        "LENS ASSY W190 F2.0 (N1872A)",
                        "SONY",
                        250,
                        4,
                        "Trắng (QR sẵn)",
                        "#f8fafc",
                        15.0,
                        35.0,
                        "Model: N1872A | Tem bọc: Tem có sẵn QR code | Tem thùng: Tem có sẵn QR code | LOT: Tem có sẵn QR code"
            ]
]
        cur.executemany(
            "INSERT INTO packaging_master (part_code, part_name, customer_code, qty_per_bag, bags_per_box, label_color, color_hex, min_force_n, max_force_n, notes) VALUES (?,?,?,?,?,?,?,?,?,?)",
            masters_seed
        )

        pos_seed = [tuple(r) + (now,) for r in [
            [
                        "7T012AE",
                        "ASUE CO., LTD",
                        "102046711",
                        3000,
                        5000,
                        "2026-07-10",
                        "Hoàn thành"
            ],
            [
                        "160275601500010",
                        "NIKON (THAILAND) CO., LTD.",
                        "13W4C-A124F4",
                        6000,
                        0,
                        "2026-08-03",
                        "Chờ xuất kho"
            ],
            [
                        "1334575001",
                        "Hichain Logistics (SONY)",
                        "101833611",
                        10000,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "1336415001",
                        "Hichain Logistics (SONY)",
                        "101833611",
                        20000,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "1336204002",
                        "Hichain Logistics (SONY)",
                        "A-1987-420-A",
                        5400,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "1336770002",
                        "Hichain Logistics (SONY)",
                        "A-1987-420-A",
                        3600,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "1333166002",
                        "Hichain Logistics (SONY)",
                        "A2231470C",
                        9792,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "1336204003",
                        "Hichain Logistics (SONY)",
                        "A5029975A",
                        10800,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "1335756003",
                        "Hichain Logistics (SONY)",
                        "A5042183A",
                        3240,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "1333166004",
                        "Hichain Logistics (SONY)",
                        "A5084004A",
                        4896,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "1333767004",
                        "Hichain Logistics (SONY)",
                        "A5084004A",
                        2448,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "9121466001",
                        "Hichain Logistics (SONY)",
                        "A5084098A",
                        2448,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "1333166009",
                        "Hichain Logistics (SONY)",
                        "X50050341",
                        5000,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "1333570001",
                        "Hichain Logistics (SONY)",
                        "X50050341",
                        5000,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "1334344013",
                        "Hichain Logistics (SONY)",
                        "X50050341",
                        7000,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "1336557001",
                        "Hichain Logistics (SONY)",
                        "X-2592-905-1",
                        450,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "1336204006",
                        "Hichain Logistics (SONY)",
                        "X-2593-720-4",
                        5000,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "1336204007",
                        "Hichain Logistics (SONY)",
                        "X-2593-721-1",
                        4080,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "1336770009",
                        "Hichain Logistics (SONY)",
                        "X-2593-721-1",
                        4080,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "1334344012",
                        "Hichain Logistics (SONY)",
                        "X50032632",
                        5000,
                        0,
                        "2026-08-07",
                        "Chờ xuất kho"
            ],
            [
                        "26107-1",
                        "NISSEI TECHNOLOGY CORP (Yokohama)",
                        "A5053250A",
                        10,
                        0,
                        "2026-07-24",
                        "Chờ xuất kho"
            ],
            [
                        "26107-2",
                        "NISSEI TECHNOLOGY CORP (Yokohama)",
                        "A5018404A",
                        4,
                        0,
                        "2026-07-24",
                        "Chờ xuất kho"
            ],
            [
                        "26107-3",
                        "NISSEI TECHNOLOGY CORP (Yokohama)",
                        "A-2080-154-A",
                        4,
                        0,
                        "2026-07-24",
                        "Chờ xuất kho"
            ],
            [
                        "26107-4",
                        "NISSEI TECHNOLOGY CORP (Yokohama)",
                        "A5053250A",
                        6,
                        200,
                        "2026-07-24",
                        "Hoàn thành"
            ],
            [
                        "1243332001",
                        "SONY DIGITAL PRODUCTS (WUXI)",
                        "A5084004A",
                        4896,
                        0,
                        "2026-08-06",
                        "Chờ xuất kho"
            ],
            [
                        "1244040003",
                        "SONY DIGITAL PRODUCTS (WUXI)",
                        "X50032632",
                        5000,
                        0,
                        "2026-08-06",
                        "Chờ xuất kho"
            ],
            [
                        "867820",
                        "SONY ELECTRONICS OPERATIONS (CHINA)",
                        "A5083511A",
                        720,
                        200,
                        "2026-07-08",
                        "Đang giao một phần"
            ]
]]
        cur.executemany(
            "INSERT INTO purchase_orders (po_number, customer_name, part_code, order_qty, shipped_qty, due_date, status, created_at) VALUES (?,?,?,?,?,?,?,?)",
            pos_seed
        )

        lots_seed = [tuple(r) + (now,) for r in [
            [
                        "LOT260701-01",
                        "102046711",
                        5000,
                        5000,
                        0,
                        "KỆ-A01",
                        "OK",
                        "admin"
            ],
            [
                        "LOT260702-01",
                        "13W4C-A124F4",
                        9000,
                        9000,
                        0,
                        "KỆ-A02",
                        "OK",
                        "admin"
            ],
            [
                        "LOT260703-01",
                        "101833611",
                        35000,
                        35000,
                        0,
                        "KỆ-A03",
                        "OK",
                        "admin"
            ],
            [
                        "LOT260704-01",
                        "A-1987-420-A",
                        12000,
                        12000,
                        0,
                        "KỆ-B01",
                        "OK",
                        "admin"
            ],
            [
                        "LOT260705-01",
                        "A2231470C",
                        12000,
                        12000,
                        0,
                        "KỆ-B02",
                        "OK",
                        "admin"
            ],
            [
                        "LOT260706-01",
                        "A5029975A",
                        15000,
                        15000,
                        0,
                        "KỆ-B03",
                        "OK",
                        "admin"
            ],
            [
                        "LOT260707-01",
                        "A5042183A",
                        5000,
                        5000,
                        0,
                        "KỆ-B04",
                        "OK",
                        "admin"
            ],
            [
                        "LOT260708-01",
                        "A5084004A",
                        15000,
                        15000,
                        0,
                        "KỆ-C01",
                        "OK",
                        "admin"
            ],
            [
                        "LOT260709-01",
                        "A5084098A",
                        5000,
                        5000,
                        0,
                        "KỆ-C02",
                        "OK",
                        "admin"
            ],
            [
                        "LOT260710-01",
                        "X50050341",
                        20000,
                        20000,
                        0,
                        "KỆ-C03",
                        "OK",
                        "admin"
            ],
            [
                        "LOT260711-01",
                        "X-2592-905-1",
                        1800,
                        1800,
                        0,
                        "KỆ-C04",
                        "OK",
                        "admin"
            ],
            [
                        "LOT260712-01",
                        "X-2593-720-4",
                        8000,
                        8000,
                        0,
                        "KỆ-D01",
                        "OK",
                        "admin"
            ],
            [
                        "LOT260713-01",
                        "X-2593-721-1",
                        12240,
                        12240,
                        0,
                        "KỆ-D02",
                        "OK",
                        "admin"
            ],
            [
                        "LOT260714-01",
                        "X50032632",
                        12000,
                        12000,
                        0,
                        "KỆ-D03",
                        "OK",
                        "admin"
            ],
            [
                        "LOT260715-01",
                        "A5053250A",
                        900,
                        700,
                        0,
                        "KỆ-E01",
                        "OK",
                        "admin"
            ],
            [
                        "LOT260716-01",
                        "A5018404A",
                        720,
                        720,
                        0,
                        "KỆ-E02",
                        "OK",
                        "admin"
            ],
            [
                        "LOT260717-01",
                        "A-2080-154-A",
                        720,
                        720,
                        0,
                        "KỆ-E03",
                        "OK",
                        "admin"
            ],
            [
                        "LOT260718-01",
                        "A5083511A",
                        1440,
                        1440,
                        0,
                        "KỆ-E04",
                        "OK",
                        "admin"
            ]
]]
        cur.executemany(
            "INSERT INTO inventory_lots (lot_no, part_code, qty_in, qty_available, qty_damaged, location, qc_status, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
            lots_seed
        )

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


    if cur.execute("SELECT COUNT(*) FROM labels").fetchone()[0] == 0:
        seed_lots = cur.execute('''
            SELECT l.lot_no, l.part_code, l.created_at, m.qty_per_bag, m.bags_per_box, m.label_color
            FROM inventory_lots l
            LEFT JOIN packaging_master m ON l.part_code = m.part_code
            ORDER BY l.id ASC
        ''').fetchall()
        for i, sl in enumerate(seed_lots, start=1):
            q_bag = int(sl["qty_per_bag"] or 100)
            q_box = q_bag * int(sl["bags_per_box"] or 10)
            c_lbl = sl["label_color"] or "Trắng tiêu chuẩn"
            p_at = sl["created_at"] or "2026-12-01 08:00:00"
            for lc, lt, lq in [
                (f"BOX-{sl['part_code']}-{i:03d}", "BOX", q_box),
                (f"BAG-{sl['part_code']}-{i:03d}-01", "BAG", q_bag),
                (f"BAG-{sl['part_code']}-{i:03d}-02", "BAG", q_bag),
            ]:
                cur.execute(
                    "INSERT INTO labels (label_code, label_type, lot_no, part_code, qty, label_color, status, printed_by, printed_at) VALUES (?,?,?,?,?,?,?,?,?)",
                    (lc, lt, sl["lot_no"], sl["part_code"], lq, c_lbl, "ACTIVE", "admin", p_at)
                )

    ensure_multilevel_packaging_tables(conn)
    conn.commit()
    conn.close()


def ensure_multilevel_packaging_tables(conn):
    conn.executescript("""
CREATE TABLE IF NOT EXISTS packages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    qr_code TEXT UNIQUE NOT NULL,
    package_type TEXT NOT NULL CHECK(package_type IN ('CARTON', 'BAG')),
    parent_id INTEGER NULL REFERENCES packages(id) ON DELETE RESTRICT,
    part_code TEXT NOT NULL,
    lot_no TEXT NULL,
    quantity INTEGER NOT NULL DEFAULT 0,
    lot_mode TEXT NOT NULL DEFAULT 'SINGLE_LOT' CHECK(lot_mode IN ('SINGLE_LOT', 'MIXED_LOT')),
    mix_reason TEXT DEFAULT '',
    approved_by TEXT DEFAULT '',
    approved_at TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN (
        'DRAFT', 'PACKING', 'PENDING_APPROVAL', 'READY', 'IN_STOCK', 'OUTBOUND', 'BLOCKED',
        'CREATED', 'IN_CARTON', 'DAMAGED', 'REWORK'
    )),
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (
        (package_type = 'CARTON' AND parent_id IS NULL)
        OR
        (package_type = 'BAG' AND lot_no IS NOT NULL AND TRIM(lot_no) != '' AND quantity > 0)
    )
);

CREATE INDEX IF NOT EXISTS idx_packages_qr ON packages(qr_code);
CREATE INDEX IF NOT EXISTS idx_packages_parent ON packages(parent_id);
CREATE INDEX IF NOT EXISTS idx_packages_lot ON packages(lot_no);
CREATE INDEX IF NOT EXISTS idx_packages_part ON packages(part_code);
CREATE INDEX IF NOT EXISTS idx_packages_status ON packages(status);

CREATE TRIGGER IF NOT EXISTS trg_packages_no_self_parent_ins
BEFORE INSERT ON packages
WHEN NEW.parent_id IS NOT NULL
BEGIN
    SELECT CASE
        WHEN (SELECT package_type FROM packages WHERE id = NEW.parent_id) != 'CARTON'
        THEN RAISE(ABORT, 'parent_id phai la mot CARTON hop le')
    END;
END;

CREATE TRIGGER IF NOT EXISTS trg_packages_no_self_parent_upd
BEFORE UPDATE OF parent_id ON packages
WHEN NEW.parent_id IS NOT NULL
BEGIN
    SELECT CASE
        WHEN NEW.parent_id = NEW.id THEN RAISE(ABORT, 'Thung/boc khong the chua chinh no')
        WHEN (SELECT package_type FROM packages WHERE id = NEW.parent_id) != 'CARTON'
        THEN RAISE(ABORT, 'parent_id phai la mot CARTON hop le')
    END;
END;

CREATE TABLE IF NOT EXISTS outbound_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    document_no TEXT UNIQUE NOT NULL,
    po_number TEXT DEFAULT '',
    customer_code TEXT DEFAULT '',
    idempotency_key TEXT UNIQUE NULL,
    status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK(status IN ('DRAFT', 'CONFIRMED', 'CANCELLED')),
    created_by TEXT NOT NULL,
    confirmed_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    confirmed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS outbound_cartons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    document_id INTEGER NOT NULL REFERENCES outbound_documents(id) ON DELETE CASCADE,
    carton_id INTEGER UNIQUE NOT NULL REFERENCES packages(id) ON DELETE RESTRICT,
    total_quantity INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_outbound_cartons_doc ON outbound_cartons(document_id);

CREATE TABLE IF NOT EXISTS package_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    transaction_type TEXT NOT NULL CHECK(transaction_type IN (
        'CREATE_CARTON', 'CREATE_BAG', 'PACK_BAG', 'UNPACK_BAG',
        'REQUEST_MIX_LOT', 'APPROVE_MIX_LOT', 'REJECT_MIX_LOT',
        'INBOUND_CARTON', 'INBOUND_BAG_SCAN', 'OUTBOUND_CARTON',
        'STATUS_CHANGE', 'REWORK_RETURN'
    )),
    package_id INTEGER NOT NULL REFERENCES packages(id) ON DELETE RESTRICT,
    reference_no TEXT DEFAULT '',
    from_status TEXT DEFAULT '',
    to_status TEXT NOT NULL,
    note TEXT DEFAULT '',
    operator TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pkg_tx_pkg ON package_transactions(package_id);
CREATE INDEX IF NOT EXISTS idx_pkg_tx_ref ON package_transactions(reference_no);

CREATE TABLE IF NOT EXISTS package_transaction_details (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    transaction_id INTEGER NOT NULL REFERENCES package_transactions(id) ON DELETE CASCADE,
    bag_id INTEGER NOT NULL,
    bag_qr_snapshot TEXT NOT NULL,
    part_code_snapshot TEXT NOT NULL,
    lot_no_snapshot TEXT NOT NULL,
    quantity_snapshot INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pkg_tx_det_tx ON package_transaction_details(transaction_id);
CREATE INDEX IF NOT EXISTS idx_pkg_tx_det_lot ON package_transaction_details(lot_no_snapshot);
""")
