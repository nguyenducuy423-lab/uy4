#!/bin/bash
echo "=== KHOI DONG HE THONG QUAN LY KHO & QC NISSEI ==="
pip3 install -r requirements.txt
python3 -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
