@echo off
rem Mostek Autodarts -^> Osmiornica (Windows)
chcp 65001 >nul
cd /d "%~dp0"
set PYTHONIOENCODING=utf-8
python -u bridge.py %*
pause
