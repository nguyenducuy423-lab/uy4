import asyncio
import random
from datetime import datetime
from backend.database import get_db

SIMULATOR_STATE = {
    "running": True,
    "interval_seconds": 10,
    "machine_id": "PULL-TESTER-01",
    "active_lot": "LOT260701-01",
    "active_part": "102046711",
    "ng_rate": 0.12  # 12% tỷ lệ giả lập vượt ngưỡng để QC dễ quan sát cảnh báo
}


def get_simulator_status() -> dict:
    return {
        "running": bool(SIMULATOR_STATE["running"]),
        "interval_seconds": SIMULATOR_STATE["interval_seconds"],
        "machine_id": SIMULATOR_STATE["machine_id"],
        "active_lot": SIMULATOR_STATE["active_lot"],
        "active_part": SIMULATOR_STATE["active_part"],
        "ng_rate": SIMULATOR_STATE["ng_rate"],
    }


def set_simulator_running(running: bool) -> dict:
    SIMULATOR_STATE["running"] = bool(running)
    return get_simulator_status()


def toggle_simulator_running() -> dict:
    SIMULATOR_STATE["running"] = not bool(SIMULATOR_STATE["running"])
    return get_simulator_status()


def generate_single_measurement():
    conn = get_db()
    cur = conn.cursor()
    lot_no = SIMULATOR_STATE["active_lot"]
    part_code = SIMULATOR_STATE["active_part"]
    lot_row = cur.execute("SELECT part_code FROM inventory_lots WHERE lot_no = ?", (lot_no,)).fetchone()
    if lot_row and lot_row["part_code"]:
        part_code = lot_row["part_code"]
        SIMULATOR_STATE["active_part"] = part_code

    master = cur.execute(
        "SELECT min_force_n, max_force_n FROM packaging_master WHERE part_code = ?",
        (part_code,)
    ).fetchone()
    min_spec = master["min_force_n"] if master else 18.0
    max_spec = master["max_force_n"] if master else 32.0

    # Sinh giá trị lực kéo (Newton)
    if random.random() < SIMULATOR_STATE["ng_rate"]:
        # Tạo mẫu NG (thấp hơn min hoặc cao hơn max)
        if random.random() < 0.5:
            force_val = round(random.uniform(max(5.0, min_spec - 6.0), min_spec - 0.5), 2)
        else:
            force_val = round(random.uniform(max_spec + 0.5, max_spec + 7.0), 2)
        result = "NG"
    else:
        force_val = round(random.uniform(min_spec + 1.2, max_spec - 1.2), 2)
        result = "OK"

    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    cur.execute(
        """INSERT INTO force_measurements
           (machine_id, lot_no, part_code, peak_force_n, min_spec_n, max_spec_n, result, measured_at)
           VALUES (?,?,?,?,?,?,?,?)""",
        (SIMULATOR_STATE["machine_id"], lot_no, part_code, force_val, min_spec, max_spec, result, now)
    )
    conn.commit()
    conn.close()
    return {
        "machine_id": SIMULATOR_STATE["machine_id"],
        "lot_no": lot_no,
        "part_code": part_code,
        "peak_force_n": force_val,
        "min_spec_n": min_spec,
        "max_spec_n": max_spec,
        "result": result,
        "measured_at": now
    }


async def force_machine_background_loop():
    while True:
        await asyncio.sleep(SIMULATOR_STATE["interval_seconds"])
        if SIMULATOR_STATE["running"]:
            try:
                generate_single_measurement()
            except Exception as e:
                print(f"[Lỗi giả lập máy đo lực]: {e}")
                