@echo off
chcp 65001 > nul
echo ========================================================
echo   HE THONG QUAN LY KHO & QC - NISSEI ELECTRIC
echo ========================================================
echo [1/2] Dang kiem tra va cai dat thu vien Python...
pip install -r requirements.txt
echo [2/2] Dang khoi dong may chu tai http://127.0.0.1:8000 ...
start http://127.0.0.1:8000
python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
pause
 
 