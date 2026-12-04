from fastapi import Header, HTTPException, Depends
from typing import Optional
import secrets
from backend.database import get_db, hash_password

# Lưu token phiên làm việc trong bộ nhớ (kèm hỗ trợ phục hồi theo header)
ACTIVE_SESSIONS = {}

def create_session(user_row) -> str:
    token = secrets.token_hex(24)
    ACTIVE_SESSIONS[token] = {
        "id": user_row["id"],
        "username": user_row["username"],
        "full_name": user_row["full_name"],
        "role": user_row["role"],
        "department": user_row["department"],
        "status": user_row["status"]
    }
    return token

def get_current_user(authorization: Optional[str] = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Vui lòng đăng nhập để tiếp tục")
    token = authorization.replace("Bearer ", "").strip()
    session = ACTIVE_SESSIONS.get(token)
    if not session:
        raise HTTPException(status_code=401, detail="Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại")

    # Kiểm tra trạng thái mới nhất từ SQLite (nếu bị Admin tạm ngừng thì chặn ngay)
    conn = get_db()
    user = conn.execute("SELECT * FROM users WHERE id = ?", (session["id"],)).fetchone()
    conn.close()
    if not user:
        raise HTTPException(status_code=401, detail="Tài khoản không tồn tại")
    if user["status"] == "suspended":
        raise HTTPException(status_code=403, detail="Tài khoản của bạn đã bị Quản trị viên tạm ngừng hoạt động")

    return dict(user)

def require_roles(allowed_roles: list):
    def role_checker(user=Depends(get_current_user)):
        if user["role"] not in allowed_roles:
            raise HTTPException(
                status_code=403,
                detail=f"Tài khoản vai trò '{user['role']}' không có quyền truy cập chức năng này"
            )
        return user
    return role_checker
