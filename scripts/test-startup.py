"""Exercise real listener replacement without using OpenAI or the normal demo port."""
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parent.parent


def ready(port):
    for _ in range(100):
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{port}/', timeout=.2) as response:
                if response.status == 200:
                    return
        except (OSError, urllib.error.URLError):
            pass
        time.sleep(.1)
    raise RuntimeError('Server did not become ready')


def gone(process):
    return process.wait(timeout=10)


with socket.socket() as reservation:
    reservation.bind(('127.0.0.1', 0))
    port = reservation.getsockname()[1]
children = []
with tempfile.TemporaryFile(mode='w+') as log:
    try:
        # This listener deliberately ignores SIGTERM to exercise SIGKILL fallback.
        old = subprocess.Popen(['node', '-e', "process.on('SIGTERM',()=>{});require('http').createServer((q,s)=>s.end('old')).listen(Number(process.env.PORT),'127.0.0.1')"], env={**os.environ, 'PORT': str(port)}, stdout=log, stderr=log)
        children.append(old)
        ready(port)
        for implementation, development in [('node', True), ('python', False), ('node', False), ('python', True), ('node', True)]:
            launcher = subprocess.Popen(['node', 'scripts/start.mjs', *(['--dev'] if development else []), implementation], cwd=ROOT, env={**os.environ, 'PORT': str(port)}, stdout=log, stderr=log)
            children.append(launcher)
            if implementation == 'node' and old.poll() is None:
                gone(old)
            # Require the replacement to finish startup, rather than accepting the old listener.
            time.sleep(3)
            ready(port)
            assert launcher.poll() is None, f'{implementation} launcher exited'
            with urllib.request.urlopen(f'http://127.0.0.1:{port}/projects') as response:
                assert b'<html' in response.read()
            request = urllib.request.Request(f'http://127.0.0.1:{port}/api/chat', data=b'{', headers={'Content-Type': 'application/json'})
            try:
                urllib.request.urlopen(request)
                raise AssertionError('Malformed request was accepted')
            except urllib.error.HTTPError as response:
                assert response.code == 400
            if len(children) > 2:
                gone(children[-2])
            print(f'{implementation} ({"dev" if development else "production"}): listener replacement, SPA route, and API verified', flush=True)
    except BaseException:
        log.seek(0)
        print(log.read())
        raise
    finally:
        for process in reversed(children):
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
