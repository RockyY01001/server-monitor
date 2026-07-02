import sys
import os
import json
import time
import logging
import threading
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeoutError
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


# ── Hang protection ──────────────────────────────────────────────────────────
# psutil process enumeration can block indefinitely on Windows (no timeout of
# its own), which used to freeze the whole service for hours with no error
# logged. send_heartbeat_safe bounds each attempt; watchdog_loop kills the
# process if nothing has succeeded for a while so the Windows Service Manager
# can restart it (see install.bat for the `sc failure` recovery config).
HEARTBEAT_TIMEOUT = 25
WATCHDOG_TIMEOUT = 180
WATCHDOG_CHECK_INTERVAL = 15

_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix='heartbeat')
_last_success = time.time()


def send_heartbeat_safe(config):
    global _last_success
    future = _executor.submit(send_heartbeat, config)
    try:
        future.result(timeout=HEARTBEAT_TIMEOUT)
        _last_success = time.time()
    except FutureTimeoutError:
        logging.error('Heartbeat timed out after %ss (hung call, likely psutil or network)', HEARTBEAT_TIMEOUT)
    except Exception as exc:
        logging.error('Error: %s', exc)


def watchdog_loop():
    while True:
        time.sleep(WATCHDOG_CHECK_INTERVAL)
        if time.time() - _last_success > WATCHDOG_TIMEOUT:
            logging.critical('No successful heartbeat in %ss, restarting process', WATCHDOG_TIMEOUT)
            os._exit(1)


# ── On-demand refresh ────────────────────────────────────────────────────────
# Instead of waiting for a normal 30s cycle, the agent checks in with the
# server every few seconds while "sleeping" between heartbeats. If the
# dashboard's refresh button requested it, it skips the rest of the wait and
# sends a fresh heartbeat right away.
COMMAND_POLL_INTERVAL = 3


def check_refresh_command(config):
    try:
        base = config['central_url'].rsplit('/api/heartbeat', 1)[0]
        resp = requests.get(f"{base}/api/command/{config['server_id']}", timeout=5)
        if resp.ok:
            return resp.json().get('refresh', False)
    except Exception:
        pass
    return False


def sleep_with_refresh_check(interval, config, should_continue=lambda: True):
    slept = 0
    while slept < interval and should_continue():
        if config and check_refresh_command(config):
            logging.info('Refresh requested from dashboard, sending heartbeat now')
            return
        time.sleep(COMMAND_POLL_INTERVAL)
        slept += COMMAND_POLL_INTERVAL


def run_loop():
    global _last_success
    logging.info('Agent started')
    _last_success = time.time()
    threading.Thread(target=watchdog_loop, daemon=True).start()
    while True:
        config = None
        try:
            config = load_config()
            send_heartbeat_safe(config)
            interval = config.get('check_interval', 30)
        except Exception as exc:
            logging.error('Error: %s', exc)
            interval = 30
        sleep_with_refresh_check(interval, config)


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
            global _last_success
            _last_success = time.time()
            threading.Thread(target=watchdog_loop, daemon=True).start()
            while self._running:
                config = None
                try:
                    config = load_config()
                    send_heartbeat_safe(config)
                    interval = config.get('check_interval', 30)
                except Exception as exc:
                    logging.error('Error: %s', exc)
                    interval = 30
                sleep_with_refresh_check(interval, config, lambda: self._running)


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
