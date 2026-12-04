from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from datetime import datetime
from backend.database import get_db, hash_password
from backend.auth import get_current_user, require_roles, create_session, ACTIVE_SESSIONS

router = APIRouter(prefix="/api/users", tags=["Users & Auth"])

class LoginReq(BaseModel):
    username: str
    password: str

class CreateUserReq(BaseModel):
    username: str
    password: str
    full_name: str
    role: str
    department: str = ""

class UpdateUserReq(BaseModel):
    full_name: str
    role: str
    department: str
    status: str
    new_password: str = ""

class ChangePasswordReq(BaseModel):
    old_password: str
    new_password: str

@router.post("/login")
def login(req: LoginReq):
    conn = get_db()
    user = conn.execute("SELECT * FROM users WHERE username = ?", (req.username.strip(),)).fetchone()
    conn.close()
    if not user or user["password_hash"] != hash_password(req.password):
        raise HTTPException(status_code=401, detail="Sai tên đăng nhập hoặc mật khẩu")
    if user["status"] == "suspended":
        raise HTTPException(status_code=403, detail="Tài khoản đang bị tạm ngừng. Liên hệ Admin NISSEI!")

    token = create_session(user)
    return {
        "token": token,
        "user": {
            "id": user["id"],
            "username": user["username"],
            "full_name": user["full_name"],
            "role": user["role"],
            "department": user["department"],
            "status": user["status"]
        }
    }

@router.get("/me")
def get_me(user=Depends(get_current_user)):
    return {
        "id": user["id"],
        "username": user["username"],
        "full_name": user["full_name"],
        "role": user["role"],
        "department": user["department"],
        "status": user["status"]
    }

# Tất cả tài khoản (Admin, NV Kho, NV QC) đều có quyền đổi mật khẩu của chính mình
@router.post("/change-password")
def change_own_password(req: ChangePasswordReq, user=Depends(get_current_user)):
    if len(req.new_password) < 4:
        raise HTTPException(status_code=400, detail="Mật khẩu mới phải có ít nhất 4 ký tự")
    if user["password_hash"] != hash_password(req.old_password):
        raise HTTPException(status_code=400, detail="Mật khẩu hiện tại không chính xác")

    conn = get_db()
    conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(req.new_password), user["id"]))
    conn.execute(
        "INSERT INTO system_logs (action, detail, actor, created_at) VALUES (?,?,?,?)",
        ("ĐỔI MẬT KHẨU", f"Người dùng {user['username']} tự đổi mật khẩu cá nhân", user["username"], datetime.now().strftime("%Y-%m-%d %H:%M:%S"))
    )
    conn.commit()
    conn.close()
    return {"message": "Đổi mật khẩu thành công!"}

# CHỈ ADMIN: Danh sách toàn bộ user
@router.get("")
def list_users(admin=Depends(require_roles(["admin"]))):
    conn = get_db()
    rows = conn.execute("SELECT id, username, full_name, role, department, status, created_at FROM users ORDER BY id ASC").fetchall()
    conn.close()
    return [dict(r) for r in rows]

# CHỈ ADMIN: Thêm tài khoản mới
@router.post("")
def create_user(req: CreateUserReq, admin=Depends(require_roles(["admin"]))):
    if req.role not in ("admin", "warehouse", "qc"):
        raise HTTPException(status_code=400, detail="Vai trò không hợp lệ")
    conn = get_db()
    try:
        now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        conn.execute(
            "INSERT INTO users (username, password_hash, full_name, role, department, status, created_at) VALUES (?,?,?,?,?,?,?)",
            (req.username.strip(), hash_password(req.password), req.full_name.strip(), req.role, req.department.strip(), "active", now)
        )
        conn.execute(
            "INSERT INTO system_logs (action, detail, actor, created_at) VALUES (?,?,?,?)",
            ("THÊM TÀI KHOẢN", f"Tạo user '{req.username}' ({req.role})", admin["username"], now)
        )
        conn.commit()
    except Exception:
        conn.close()
        raise HTTPException(status_code=400, detail="Tên đăng nhập đã tồn tại")
    conn.close()
    return {"message": f"Đã tạo tài khoản {req.username} thành công"}

# CHỈ ADMIN: Sửa / Tạm ngừng / Mở khóa tài khoản
@router.put("/{user_id}")
def update_user(user_id: int, req: UpdateUserReq, admin=Depends(require_roles(["admin"]))):
    conn = get_db()
    target = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if not target:
        conn.close()
        raise HTTPException(status_code=404, detail="Không tìm thấy người dùng")
    if target["username"] == "admin" and req.status == "suspended":
        conn.close()
        raise HTTPException(status_code=400, detail="Không thể tạm ngừng tài khoản Quản trị gốc (admin)")

    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    if req.new_password.strip():
        conn.execute(
            "UPDATE users SET full_name=?, role=?, department=?, status=?, password_hash=? WHERE id=?",
            (req.full_name, req.role, req.department, req.status, hash_password(req.new_password.strip()), user_id)
        )
    else:
        conn.execute(
            "UPDATE users SET full_name=?, role=?, department=?, status=? WHERE id=?",
            (req.full_name, req.role, req.department, req.status, user_id)
        )

    conn.execute(
        "INSERT INTO system_logs (action, detail, actor, created_at) VALUES (?,?,?,?)",
        ("CẬP NHẬT TÀI KHOẢN", f"Cập nhật user '{target['username']}' -> trạng thái: {req.status}", admin["username"], now)
    )
    conn.commit()
    conn.close()
    return {"message": "Cập nhật thông tin tài khoản thành công"}

# CHỈ ADMIN: Xóa tài khoản
@router.delete("/{user_id}")
def delete_user(user_id: int, admin=Depends(require_roles(["admin"]))):
    conn = get_db()
    target = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if not target:
        conn.close()
        raise HTTPException(status_code=404, detail="Không tìm thấy người dùng")
    if target["username"] == "admin":
        conn.close()
        raise HTTPException(status_code=400, detail="Không thể xóa tài khoản Quản trị tối cao (admin)")

    conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
    conn.execute(
        "INSERT INTO system_logs (action, detail, actor, created_at) VALUES (?,?,?,?)",
        ("XÓA TÀI KHOẢN", f"Đã xóa tài khoản '{target['username']}'", admin["username"], datetime.now().strftime("%Y-%m-%d %H:%M:%S"))
    )
    conn.commit()
    conn.close()
    return {"message": f"Đã xóa tài khoản {target['username']}"}
