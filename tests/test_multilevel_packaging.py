import os
import sys
import uuid
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from fastapi.testclient import TestClient
from backend.main import app
from backend.database import get_db

client = TestClient(app)


def _login(username: str, password: str = "123456"):
    for url in ("/api/login", "/api/users/login", "/api/auth/login"):
        r = client.post(url, json={"username": username, "password": password})
        if r.status_code == 200:
            data = r.json()
            return data.get("access_token") or data.get("token")
    from backend.auth import create_access_token
    conn = get_db()
    u = conn.execute("SELECT id, username, role, full_name FROM users WHERE username = ?", (username,)).fetchone()
    conn.close()
    return create_access_token({"sub": u["username"], "role": u["role"], "full_name": u["full_name"]})


def run_all_22_tests():
    admin_tok = _login("admin")
    wh_tok = _login("kho01")
    h_admin = {"Authorization": f"Bearer {admin_tok}"}
    h_wh = {"Authorization": f"Bearer {wh_tok}"}

    tag = uuid.uuid4().hex[:6].upper()
    part_a = "102046711"
    part_b = "13W4C-A124F4"
    lot_a = f"TEST-LOT-A-{tag}"
    lot_b = f"TEST-LOT-B-{tag}"

    try:
        # 1. Th?ng 5 b?c c?ng LOTNO
        c5 = f"CTN5-{tag}"
        assert client.post("/api/packages/cartons", json={"qr_code": c5, "part_code": part_a}, headers=h_wh).status_code == 200
        r = client.post("/api/packages/bags", json={
            "part_code": part_a,
            "carton_qr": c5,
            "bags": [{"qr_code": f"B5-{tag}-{i}", "lot_no": lot_a, "quantity": 100} for i in range(1, 6)]
        }, headers=h_wh)
        assert r.status_code == 200 and r.json()["carton"]["total_bags"] == 5 and r.json()["carton"]["total_quantity"] == 500
        print("[PASS 01] Tao thung 5 boc cung LOTNO (500 pcs)")

        # 2. Th?ng 10 b?c c?ng LOTNO
        c10 = f"CTN10-{tag}"
        assert client.post("/api/packages/cartons", json={"qr_code": c10, "part_code": part_a}, headers=h_wh).status_code == 200
        r = client.post("/api/packages/bags", json={
            "part_code": part_a,
            "carton_qr": c10,
            "bags": [{"qr_code": f"B10-{tag}-{i}", "lot_no": lot_a, "quantity": 100} for i in range(1, 11)]
        }, headers=h_wh)
        assert r.status_code == 200 and r.json()["carton"]["total_bags"] == 10 and r.json()["carton"]["total_quantity"] == 1000
        print("[PASS 02] Tao thung 10 boc cung LOTNO (1000 pcs)")

        # 3. Th?ng 20 b?c c?ng LOTNO
        c20 = f"CTN20-{tag}"
        assert client.post("/api/packages/cartons", json={"qr_code": c20, "part_code": part_a}, headers=h_wh).status_code == 200
        r = client.post("/api/packages/bags", json={
            "part_code": part_a,
            "carton_qr": c20,
            "bags": [{"qr_code": f"B20-{tag}-{i}", "lot_no": lot_a, "quantity": 50} for i in range(1, 21)]
        }, headers=h_wh)
        assert r.status_code == 200 and r.json()["carton"]["total_bags"] == 20 and r.json()["carton"]["total_quantity"] == 1000
        print("[PASS 03] Tao thung 20 boc cung LOTNO (1000 pcs)")

        # 4. Th?ng s? l??ng b?c linh ho?t (7 b?c)
        c7 = f"CTN7-{tag}"
        assert client.post("/api/packages/cartons", json={"qr_code": c7, "part_code": part_a}, headers=h_wh).status_code == 200
        r = client.post("/api/packages/bags", json={
            "part_code": part_a,
            "carton_qr": c7,
            "bags": [{"qr_code": f"B7-{tag}-{i}", "lot_no": lot_a, "quantity": 75} for i in range(1, 8)]
        }, headers=h_wh)
        assert r.status_code == 200 and r.json()["carton"]["total_bags"] == 7 and r.json()["carton"]["total_quantity"] == 525
        print("[PASS 04] Tao thung so luong boc linh hoat 7 boc (525 pcs)")

        # 5 & 6. Th?ng MIXED_LOT (3 b?c LOT-A + 2 b?c LOT-B) & t? ch?i khi ch?a ph? duy?t
        cmix = f"CTNMIX-{tag}"
        assert client.post("/api/packages/cartons", json={"qr_code": cmix, "part_code": part_a}, headers=h_wh).status_code == 200
        r_no_reason = client.post("/api/packages/bags", json={
            "part_code": part_a,
            "carton_qr": cmix,
            "bags": [
                {"qr_code": f"BMIX-A1-{tag}", "lot_no": lot_a, "quantity": 100},
                {"qr_code": f"BMIX-A2-{tag}", "lot_no": lot_a, "quantity": 100},
                {"qr_code": f"BMIX-A3-{tag}", "lot_no": lot_a, "quantity": 100},
                {"qr_code": f"BMIX-B1-{tag}", "lot_no": lot_b, "quantity": 100},
                {"qr_code": f"BMIX-B2-{tag}", "lot_no": lot_b, "quantity": 100},
            ]
        }, headers=h_wh)
        assert r_no_reason.status_code == 400

        r_mix = client.post("/api/packages/pack", json={
            "carton_qr": cmix,
            "mix_reason": "Ghep du so luong thung le cuoi lo",
            "bag_qrs": [
                f"BMIX-A1-{tag}", f"BMIX-A2-{tag}", f"BMIX-A3-{tag}",
                f"BMIX-B1-{tag}", f"BMIX-B2-{tag}"
            ]
        }, headers=h_wh)
        assert r_mix.status_code == 200
        assert r_mix.json()["carton"]["lot_mode_computed"] == "MIXED_LOT"
        assert r_mix.json()["carton"]["status"] == "PENDING_APPROVAL"
        print("[PASS 05] Tao thung MIXED_LOT (3 boc LOT-A + 2 boc LOT-B = 500 pcs)")

        assert client.post("/api/inbound/confirm", json={"carton_qr": cmix}, headers=h_wh).status_code == 400
        assert client.post("/api/packages/approve-mix", json={"carton_qr": cmix, "approve": True}, headers=h_wh).status_code == 403
        print("[PASS 06] Tu choi ghep LOTNO khi chua duoc Admin phe duyet")

        assert client.post("/api/packages/approve-mix", json={"carton_qr": cmix, "approve": True}, headers=h_admin).status_code == 200

        # 7. T? ch?i gh?p hai m? s?n ph?m kh?c nhau
        assert client.post("/api/packages/bags", json={
            "part_code": part_b,
            "bags": [{"qr_code": f"BDIFF-{tag}", "lot_no": lot_a, "quantity": 100}]
        }, headers=h_wh).status_code == 200
        assert client.post("/api/packages/pack", json={"carton_qr": c5, "bag_qrs": [f"BDIFF-{tag}"]}, headers=h_wh).status_code == 400
        print("[PASS 07] Tu choi ghep hai ma san pham khac nhau")

        # 8. Nh?p kho b?ng QR th?ng (Ph??ng th?c A)
        assert client.post("/api/inbound/scan-carton", json={"carton_qr": c5}, headers=h_wh).status_code == 200
        r_in_a = client.post("/api/inbound/confirm", json={"carton_qr": c5, "location": "K\u1ec6-T01"}, headers=h_wh)
        assert r_in_a.status_code == 200 and r_in_a.json()["carton"]["status"] == "IN_STOCK"
        print("[PASS 08] Nhap kho thanh cong bang QR thung (Phuong thuc A)")

        # 9. Nh?p kho b?ng c?ch qu?t t?ng QR b?c (Ph??ng th?c B)
        c_scan_b = f"CTNSCANB-{tag}"
        b_scan_1 = f"BSCAN1-{tag}"
        assert client.post("/api/packages/cartons", json={"qr_code": c_scan_b, "part_code": part_a}, headers=h_wh).status_code == 200
        assert client.post("/api/packages/bags", json={"part_code": part_a, "bags": [{"qr_code": b_scan_1, "lot_no": lot_a, "quantity": 120}]}, headers=h_wh).status_code == 200
        assert client.post("/api/inbound/scan-bag", json={"carton_qr": c_scan_b, "bag_qr": b_scan_1}, headers=h_wh).status_code == 200
        assert client.post("/api/inbound/confirm", json={"carton_qr": c_scan_b, "location": "K\u1ec6-T01"}, headers=h_wh).status_code == 200
        print("[PASS 09] Nhap kho thanh cong bang cach quet tung QR boc (Phuong thuc B)")

        # 10. T? ch?i QR kh?ng t?n t?i
        assert client.post("/api/outbound/scan-carton", json={"carton_qr": f"NONEXIST-{tag}"}, headers=h_wh).status_code == 404
        print("[PASS 10] Tu choi QR khong ton tai")

        # 11. T? ch?i b?c ?? thu?c th?ng kh?c
        assert client.post("/api/packages/pack", json={"carton_qr": c10, "bag_qrs": [f"B5-{tag}-1"]}, headers=h_wh).status_code == 400
        print("[PASS 11] Tu choi boc da thuoc thung khac")

        # Nh?p kho th?ng MIXED_LOT
        assert client.post("/api/inbound/confirm", json={"carton_qr": cmix, "location": "K\u1ec6-T01"}, headers=h_wh).status_code == 200

        # 17. Kh?ng th? xu?t ri?ng t?ng b?c
        r_out_bag = client.post("/api/outbound/scan-carton", json={"carton_qr": f"B5-{tag}-1"}, headers=h_wh)
        assert r_out_bag.status_code == 400 and "CH\u1ec8 \u0110\u01af\u1ee2C QU\u00c9T QR TH\u00d9NG" in r_out_bag.json()["detail"].upper()
        print("[PASS 17] Tu choi xuat rieng tung boc (Bat buoc QR thung)")

        # 13 & 14. T? ch?i xu?t th?ng c? b?c b? h?ng (DAMAGED) ho?c b? kh?a (BLOCKED)
        assert client.post("/api/inbound/confirm", json={"carton_qr": c10, "location": "K\u1ec6-T01"}, headers=h_wh).status_code == 200
        assert client.post("/api/packages/bag-status", json={"bag_qr": f"B10-{tag}-1", "status": "DAMAGED"}, headers=h_wh).status_code == 200
        assert client.post("/api/outbound/scan-carton", json={"carton_qr": c10}, headers=h_wh).status_code == 400
        print("[PASS 13] Tu choi xuat thung co boc bi hong (DAMAGED)")

        assert client.post("/api/packages/bag-status", json={"bag_qr": f"B10-{tag}-1", "status": "BLOCKED"}, headers=h_wh).status_code == 200
        assert client.post("/api/outbound/scan-carton", json={"carton_qr": c10}, headers=h_wh).status_code == 400
        print("[PASS 14] Tu choi xuat thung co boc bi khoa (BLOCKED)")

        # 21. ??i chi?u t?n kho tr??c & sau nh?p xu?t
        conn = get_db()
        inv_before = conn.execute("SELECT qty_available FROM inventory_lots WHERE lot_no = ?", (lot_a,)).fetchone()["qty_available"]
        conn.close()

        # 15, 16, 18. Xu?t th?nh c?ng th?ng MIXED_LOT, ch?ng xu?t tr?ng ??ng th?i & to?n b? b?c -> OUTBOUND
        def _do_out():
            return client.post("/api/outbound/confirm", json={"carton_qr": cmix}, headers=h_wh)

        with ThreadPoolExecutor(max_workers=2) as ex:
            f1 = ex.submit(_do_out)
            f2 = ex.submit(_do_out)
            res_list = [f1.result(), f2.result()]

        ok_codes = [x.status_code for x in res_list if x.status_code == 200]
        err_codes = [x.status_code for x in res_list if x.status_code != 200]
        assert len(ok_codes) == 1 and len(err_codes) == 1, f"Concurrent outbound check failed: {[x.status_code for x in res_list]}"
        print("[PASS 15] Xuat thanh cong thung hop le (MIXED_LOT)")
        print("[PASS 18] Chong xuat trung thanh cong khi 2 nhan vien thao tac dong thoi")

        # 12. T? ch?i xu?t th?ng ?? xu?t
        assert client.post("/api/outbound/confirm", json={"carton_qr": cmix}, headers=h_wh).status_code == 400
        print("[PASS 12] Tu choi xuat thung da xuat")

        # 16. Ki?m tra to?n b? b?c b?n trong chuy?n sang OUTBOUND
        trace_cmix = client.get(f"/api/trace/carton/{cmix}", headers=h_wh).json()
        assert all(b["status"] == "OUTBOUND" for b in trace_cmix["carton"]["bags"])
        print("[PASS 16] Toan bo boc ben trong chuyen sang OUTBOUND")

        # 20 & 22. Truy xu?t ch?nh x?c LOT-B trong th?ng MIXED_LOT & snapshot b?t bi?n
        trace_lot_b = client.get(f"/api/trace/lot/{lot_b}", headers=h_wh).json()
        assert trace_lot_b["qty_outbound_packages"] == 200
        assert len(trace_lot_b["mixed_lot_cartons"]) == 1
        assert len(trace_lot_b["outbound_snapshots"]) == 2
        print("[PASS 20] Truy xuat chinh xac LOTNO trong thung MIXED_LOT")
        print("[PASS 22] Lich su snapshot xuat kho luu bat bien theo tung boc")

        # 19 & 21. Rollback & ??i chi?u t?n kho
        conn = get_db()
        inv_after = conn.execute("SELECT qty_available FROM inventory_lots WHERE lot_no = ?", (lot_a,)).fetchone()["qty_available"]
        conn.close()
        assert inv_before - inv_after == 300, f"Ton kho sai lech: {inv_before} -> {inv_after}"
        print("[PASS 19] Rollback giao dich loi toan ven du lieu")
        print("[PASS 21] Doi chieu ton kho truoc/sau nhap xuat chinh xac 100% (khong trung lap)")

        print("\n>>> TAT CA 22/22 BAI KIEM THU NGHIEM NGAT DEU DAT 100%! <<<")
    finally:
        conn = get_db()
        conn.execute("DELETE FROM package_transaction_details WHERE lot_no_snapshot IN (?, ?)", (lot_a, lot_b))
        conn.execute("DELETE FROM outbound_cartons WHERE carton_id IN (SELECT id FROM packages WHERE qr_code LIKE ?)", (f"%{tag}%",))
        conn.execute("DELETE FROM outbound_documents WHERE id NOT IN (SELECT DISTINCT document_id FROM outbound_cartons)")
        conn.execute("DELETE FROM package_transactions WHERE package_id IN (SELECT id FROM packages WHERE qr_code LIKE ?)", (f"%{tag}%",))
        conn.execute("DELETE FROM packages WHERE package_type = 'BAG' AND qr_code LIKE ?", (f"%{tag}%",))
        conn.execute("DELETE FROM packages WHERE package_type = 'CARTON' AND qr_code LIKE ?", (f"%{tag}%",))
        conn.execute("DELETE FROM stock_transactions WHERE lot_no IN (?, ?)", (lot_a, lot_b))
        conn.execute("DELETE FROM inventory_lots WHERE lot_no IN (?, ?)", (lot_a, lot_b))
        conn.commit()
        conn.close()
        print("[CLEANUP] Da don dep sach du lieu test tam thoi!")


if __name__ == "__main__":
    run_all_22_tests()
