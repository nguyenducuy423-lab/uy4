#!/bin/bash
echo "=== KHOI DONG HE THONG QUAN LY KHO & QC NISSEI ==="
pip3 install -r requirements.txt
python3 -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload



python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload


cd C:\Users\fa2technical_08\Desktop\uy3\NISSEI_WMS
python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload