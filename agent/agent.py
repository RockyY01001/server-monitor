import sys
import os
import json
import time
import logging
from datetime import datetime, timezone

import psutil
import requests

try:
    import servicemanager
    import win32event
    import win32service
    import win32serviceutil
    WIN32 = True
except ImportError:
    WIN32 = False

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
CONFIG_FILE = os.path.join(BASE_DIR, 'config.json')
LOG_FILE = os.path.join(BASE_DIR, 'agent.log')

logging.basicConfig(
    filename=LOG_FILE,
    level=logging.INFO,
    format='%(asctime)s %(levelname)s %(message)s',
    encoding='utf-8',
)


def load_config():
    with open(CONFIG_FILE, 'r', encoding='utf-8-sig') as f:
        return json.load(f)


def get_process_data(processes_config):
    result = {}
    for proc_name, cfg in processes_config.items():
        expected = cfg.get('expected_count', 1)
        instances = []
        for proc in psutil.process_iter(['pid', 'name', 'memory_info']):
            try:
                if proc.info['name'].lower() == proc_name.lower():
                    ram_mb = round(proc.info['memory_info'].rss / (1024 * 1024), 1)
                    instances.append({'pid': proc.info['pid'], 'ram_mb': ram_mb})
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                pass
        result[proc_name] = {
            'running': len(instances),
            'expected': expected,
            'instances': instances,
        }
    return result


def send_heartbeat(config):
    vm = psutil.virtual_memory()
    payload = {
        'server_id': config['server_id'],
        'server_name': config['server_name'],
        'secret_key': config['secret_key'],
        'timestamp': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S'),
        'uptime_seconds': int(time.time() - psutil.boot_time()),
        'cpu_percent': psutil.cpu_percent(interval=1),
        'ram_total_gb': round(vm.total / 1024 ** 3, 1),
        'ram_used_gb': round(vm.used / 1024 ** 3, 1),
        'processes': get_process_data(config.get('processes', {})),
    }
    resp = requests.post(config['central_url'], json=payload, timeout=10)
    resp.raise_for_status()
    logging.info('Heartbeat sent OK status=%s', resp.status_code)


def run_loop():
    logging.info('Agent started')
    while True:
        try:
            config = load_config()
            send_heartbeat(config)
            interval = config.get('check_interval', 30)
        except Exception as exc:
            logging.error('Error: %s', exc)
            interval = 30
        time.sleep(interval)


# ── Windows Service ───────────────────────────────────────────────────────────

if WIN32:
    class MonitorAgentService(win32serviceutil.ServiceFramework):
        _svc_name_ = 'MonitorAgent'
        _svc_display_name_ = 'Monitor Agent'
        _svc_description_ = 'Агент мониторинга серверов'

        def __init__(self, args):
            win32serviceutil.ServiceFramework.__init__(self, args)
            self._stop_event = win32event.CreateEvent(None, 0, 0, None)
            self._running = True

        def SvcStop(self):
            self.ReportServiceStatus(win32service.SERVICE_STOP_PENDING)
            win32event.SetEvent(self._stop_event)
            self._running = False

        def SvcDoRun(self):
            servicemanager.LogMsg(
                servicemanager.EVENTLOG_INFORMATION_TYPE,
                servicemanager.PYS_SERVICE_STARTED,
                (self._svc_name_, ''),
            )
            logging.info('Service started')
            while self._running:
                try:
                    config = load_config()
                    send_heartbeat(config)
                    interval = config.get('check_interval', 30)
                except Exception as exc:
                    logging.error('Error: %s', exc)
                    interval = 30
                # Sleep in 1-second chunks to respond to stop quickly
                for _ in range(interval):
                    if not self._running:
                        break
                    time.sleep(1)


if __name__ == '__main__':
    if not WIN32:
        # Non-Windows: just run loop directly (for testing)
        run_loop()
    elif len(sys.argv) == 1:
        servicemanager.Initialize()
        servicemanager.PrepareToHostSingle(MonitorAgentService)
        servicemanager.StartServiceCtrlDispatcher()
    else:
        win32serviceutil.HandleCommandLine(MonitorAgentService)
