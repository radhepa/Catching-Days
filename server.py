#!/usr/bin/env python3
"""Tiny local server for Catching Days.

Serves the app's files exactly like a normal static server (GET), but also
accepts POST requests that write a file into this same folder — that's how
the app saves focus-data.json to disk instead of trusting browser storage,
which is what used to get thrown away on every restart.

It also reads your calendar for the planner: GET /cal-feed?u=<address> fetches
a calendar's .ics address (Google Calendar's "secret address in iCal format")
and hands it back to the app, because a browser page isn't allowed to read
another site directly. Only https addresses, only calendar files.

Only ever binds to 127.0.0.1 — never reachable from outside this PC.
"""
import http.server
import ipaddress
import os
import re
import sys
import threading
import urllib.error
import urllib.parse
import urllib.request

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
CAL_MAX = 15 * 1024 * 1024

# Requests are handled on their own threads so a slow calendar fetch never
# holds up a save. Every file read and write still takes this one lock, so
# file access stays strictly one at a time, exactly as before.
FILE_LOCK = threading.Lock()


def _private_host(host):
    host = (host or '').strip('[]').lower()
    if host == 'localhost' or host.endswith('.localhost') or host.endswith('.local'):
        return True
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return False
    return ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_unspecified


# Only this computer's own pages may use the server. Binding to 127.0.0.1 keeps
# other machines out, but any website open in the browser can still send
# requests here: refuse the ones that come from another site (Origin), or that
# reach us under another name (Host, a DNS-rebinding trick).
LOCAL = re.compile(r'(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?', re.I)


def _write_whole(name, body):
    """Replace a file in one step, so a crash or a full disk half way through
    can't leave half a file behind."""
    tmp = '%s.%d-%d.tmp' % (name, os.getpid(), threading.get_ident())
    try:
        with open(tmp, 'wb') as f:
            f.write(body)
        try:
            os.replace(tmp, name)
            return
        except OSError:
            pass        # something (a sync tool, a virus scanner) is holding the old file
        with open(name, 'wb') as f:
            f.write(body)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


class Handler(http.server.SimpleHTTPRequestHandler):
    def _ours(self):
        origin = self.headers.get('Origin')
        if LOCAL.fullmatch(self.headers.get('Host') or '') and (
                not origin or LOCAL.fullmatch(re.sub(r'^https?://', '', origin))):
            return True
        self._plain(403, 'Only Catching Days on this computer can use this.')
        return False

    def send_head(self):
        # Keep the author's scene/expression previews off the app server.
        name = os.path.basename(self.translate_path(self.path)).lower()
        if name.startswith(('pond-moments-library.', 'pond-expressions-library.')):
            self.send_error(404, 'Not found')
            return None
        # "it isn't there" and "it can't be read right now" are different answers:
        # the app starts a new save file on the first, and must not on the second
        full = self.translate_path(self.path)
        if os.path.isfile(full):
            try:
                open(full, 'rb').close()
            except OSError:
                self.send_error(500, 'Could not read that file')
                return None
        return super().send_head()

    def do_GET(self):
        if not self._ours():
            return
        if urllib.parse.urlparse(self.path).path == '/cal-feed':
            self.cal_feed()
            return
        with FILE_LOCK:
            super().do_GET()

    def do_HEAD(self):
        if not self._ours():
            return
        with FILE_LOCK:
            super().do_HEAD()

    def do_POST(self):
        if not self._ours():
            return
        name = self.path.lstrip('/')
        ok_name = name and '/' not in name and '\\' not in name and '..' not in name
        ok_ext = name.endswith('.json') or name.endswith('.md')
        if not (ok_name and ok_ext):
            self.send_response(400)
            self.end_headers()
            return
        length = int(self.headers.get('Content-Length', 0))
        body = self.rfile.read(length)
        if len(body) < length:      # the page went away mid-send: keep the file we have
            return
        with FILE_LOCK:
            try:
                _write_whole(name, body)
            except OSError:
                self.send_response(500)
                self.end_headers()
                return
        self.send_response(200)
        self.send_header('Content-Type', 'text/plain')
        self.end_headers()
        self.wfile.write(b'ok')

    def _plain(self, code, text):
        body = text.encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'text/plain; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def cal_feed(self):
        query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        addr = (query.get('u') or [''])[0].strip()
        if addr.lower().startswith('webcal://'):
            addr = 'https://' + addr[9:]
        parts = urllib.parse.urlparse(addr)
        if parts.scheme != 'https' or not parts.hostname or _private_host(parts.hostname):
            self._plain(400, 'Only https calendar addresses work here.')
            return
        req = urllib.request.Request(addr, headers={
            'User-Agent': 'CatchingDays/1.0 (calendar reader)',
            'Accept': 'text/calendar, text/plain, */*'})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                body = r.read(CAL_MAX + 1)
        except urllib.error.HTTPError as e:
            self._plain(502, 'The calendar server answered %d.' % e.code)
            return
        except Exception:
            self._plain(502, 'Could not reach that address.')
            return
        if len(body) > CAL_MAX:
            self._plain(502, 'That calendar is too big to read.')
            return
        if b'BEGIN:VCALENDAR' not in body[:4096].upper():
            self._plain(502, "That address didn't return a calendar (.ics).")
            return
        self.send_response(200)
        self.send_header('Content-Type', 'text/calendar; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        http.server.SimpleHTTPRequestHandler.end_headers(self)


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True


if __name__ == '__main__':
    os.chdir(os.path.dirname(os.path.abspath(__file__)) or '.')
    httpd = Server(('127.0.0.1', PORT), Handler)
    print(f"Catching Days — serving http://127.0.0.1:{PORT}  (Ctrl+C to stop)")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
