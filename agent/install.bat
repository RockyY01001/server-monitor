@echo off
echo Установка агента мониторинга...
pip install psutil requests pywin32
python agent.py install
python agent.py start
echo.
echo Агент установлен и запущен!
echo Проверьте: services.msc -^> MonitorAgent
pause
