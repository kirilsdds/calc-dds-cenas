#!/bin/bash
cd "$(dirname "$0")/server"
pip3 install -r requirements.txt -q
python3 seed.py 2>/dev/null || true
python3 app.py
