@echo off
cd /d %~dp0
echo [1/2] Analyzing image shape with Python...
python generate_hitbox.py
echo [2/2] Starting Game...
start "" "index.html"
exit
