@echo off
echo Установка агента мониторинга...
pip install psutil requests pywin32
python agent.py install

rem Автоперезапуск службы, если она упадёт (например, watchdog в agent.py
rem принудительно завершит процесс после зависания) — без этого Windows
rem оставит службу в состоянии Stopped до ручного вмешательства.
sc failure MonitorAgent reset= 86400 actions= restart/60000/restart/60000/restart/60000

python agent.py start
echo.
echo Агент установлен и запущен!
echo Проверьте: services.msc -^> MonitorAgent
pause
