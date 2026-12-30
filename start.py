#!/usr/bin/env python3
"""Liberty Ski im Heimnetz: liefert das Spiel aus, reicht Skelettpunkte vom Laptop an den Fernseher weiter
und bringt bis zu fünf Geräte in einem Raum zusammen. Bild, Ton und Spielstand laufen danach direkt zwischen den Geräten (WebRTC).
Start:  python3 start.py [Port]     Nur Python 3, keine weiteren Pakete. Beenden mit Strg+C."""
import base64, hashlib, ipaddress, json, os, re, secrets, select, socket, ssl, struct, subprocess, sys, threading, time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'spiel')
HERE = os.path.dirname(ROOT)
BOARD = os.path.join(HERE, 'rangliste.json')
TLS_PORT = PORT + 363                            # 8080 -> 8443
clients, home, lock = {}, set(), threading.Lock()   # alle Verbindungen mit Schreibsperre, davon home = Fernseher und Kamera-Seite

# Räume für das Spiel zu fünft
MAX_PLAYERS, MAX_ROOMS, KEEP = 5, 40, 120        # KEEP: so viele Sekunden bleibt ein leerer Raum für Rückkehrer offen
ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'     # ohne I, L, O, 0 und 1, die verwechselt man leicht
rooms, tls_ready = {}, False


def ice_servers():
    """Hilft Geräten in verschiedenen Netzen, sich zu finden. Eigene Server (z. B. TURN) stehen in netz.json."""
    try:
        with open(os.path.join(HERE, 'netz.json'), encoding='utf-8') as f:
            return json.load(f)['iceServers']
    except (OSError, ValueError, KeyError, TypeError):
        return [{'urls': 'stun:stun.l.google.com:19302'}]


def is_private(host):
    """Wurde die Seite über eine Adresse aus dem Heimnetz geöffnet?"""
    name = (host or '').strip().lower()
    name = name[1:name.find(']')] if name.startswith('[') else name.split(':')[0]
    try:
        return ipaddress.ip_address(name).is_private
    except ValueError:
        return name == 'localhost' or name.endswith('.local') or name.endswith('.fritz.box') or bool(name) and '.' not in name


def load_board():
    try:
        with open(BOARD, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return []


def lan_ip():
    """Adresse im WLAN oder LAN. VPN- und Docker-Netze zählen nicht, dort findet uns kein anderes Gerät."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        import fcntl                             # nur Linux, sonst greift der Weg darunter
        for _, name in socket.if_nameindex():
            if re.match(r'lo$|docker|br-|veth|virbr|ppp|tun|tap|wg|tailscale|zt', name):
                continue
            try:
                ip = socket.inet_ntoa(fcntl.ioctl(s.fileno(), 0x8915, struct.pack('256s', name.encode()[:15]))[20:24])
            except OSError:
                continue
            if ipaddress.ip_address(ip).is_private and not ip.startswith('169.254.'):
                return ip
    except (ImportError, AttributeError, OSError):
        pass
    try:
        s.connect(('192.0.2.1', 9))              # sendet nichts, ermittelt nur die eigene Adresse
        return s.getsockname()[0]
    except OSError:
        return '127.0.0.1'
    finally:
        s.close()


def tls_context():
    """Selbst erstelltes Zertifikat: ohne HTTPS geben Browser auf anderen Geräten Kamera und Mikrofon nicht frei."""
    d = os.path.join(HERE, 'zertifikat')
    key, crt = os.path.join(d, 'key.pem'), os.path.join(d, 'cert.pem')
    if not (os.path.exists(key) and os.path.exists(crt)):
        os.makedirs(d, mode=0o700, exist_ok=True)
        cmd = ['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '820', '-subj', '/CN=Liberty Ski', '-keyout', key, '-out', crt]
        san = ['-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1,IP:' + lan_ip()]
        if subprocess.run(cmd + san, capture_output=True).returncode:
            subprocess.run(cmd, capture_output=True, check=True)
        os.chmod(key, 0o600)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(crt, key)
    return ctx


class Handler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.wasm': 'application/wasm', '.js': 'text/javascript',
                      '.woff2': 'font/woff2', '.tflite': 'application/octet-stream', '.binarypb': 'application/octet-stream'}

    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def do_GET(self):
        path = self.path.split('?')[0]
        local = is_private(self.headers.get('Host'))
        if path == '/ws':                       # Kamera und Fernseher: nur im Heimnetz, nie über das Internet
            return self.websocket(self.relay) if local else self.send_error(403)
        if path == '/netz':
            return self.websocket(self.room)
        if path == '/info':
            ip = lan_ip()
            return self.reply({'skiServer': True, 'netz': True, 'home': local, 'urls': ['http://%s:%d' % (ip, PORT)] if local else [],
                               'https': 'https://%s:%d' % (ip, TLS_PORT) if local and tls_ready else None})
        if path == '/board':
            with lock:
                return self.reply({'entries': load_board()})
        if path == '/kamera':
            self.path = '/kamera.html'
        super().do_GET()

    def do_POST(self):                          # Wochen-Rangliste der Familie, liegt als Datei neben diesem Skript
        size = int(self.headers.get('Content-Length') or 0)
        if self.path != '/board' or not 0 < size < 6000 or self.headers.get('Origin', '').split('://')[-1] != self.headers.get('Host'):
            return self.send_error(403)
        try:
            e = json.loads(self.rfile.read(size))
            e = {'w': str(e['w'])[:9], 'r': str(e['r'])[:24], 'n': str(e['n'])[:16], 'p': int(e['p']), 't': int(e['t']), 'g': str(e['g'])[:9],
                 'h': int(e['h']), 'j': int(e['j']), 'tr': str(e['tr'])[:2400], 'at': str(e['at'])[:25]}
        except (ValueError, KeyError, TypeError):
            return self.send_error(400)
        with lock:
            all_ = [x for x in load_board() if (x['w'], x['n']) != (e['w'], e['n']) or x['p'] > e['p']]
            if not any((x['w'], x['n']) == (e['w'], e['n']) for x in all_):
                all_.append(e)
            with open(BOARD, 'w', encoding='utf-8') as f:
                json.dump(all_[-500:], f, ensure_ascii=False)
        self.reply({'ok': True})

    def reply(self, obj):
        body = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def websocket(self, serve):
        key, origin = self.headers.get('Sec-WebSocket-Key'), self.headers.get('Origin', '')
        if not key or origin.split('://')[-1] != self.headers.get('Host') or len(clients) > 200:   # fremde Webseiten bleiben draußen
            return self.send_error(403)
        self.close_connection = True
        accept = base64.b64encode(hashlib.sha1((key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').encode()).digest()).decode()
        self.wfile.write(('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
                          'Sec-WebSocket-Accept: %s\r\n\r\n' % accept).encode())
        sock = self.connection
        sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        sock.settimeout(60)
        self.buf = b''
        with lock:
            clients[sock] = threading.Lock()
        try:
            serve(sock)
        except (OSError, EOFError):
            pass
        finally:
            with lock:
                clients.pop(sock, None)
                home.discard(sock)

    def messages(self, sock):
        while True:
            b0, b1 = self.read(2)
            op, n = b0 & 15, b1 & 127
            if n == 126:
                n = struct.unpack('>H', self.read(2))[0]
            elif n == 127:
                n = struct.unpack('>Q', self.read(8))[0]
            if n > 65536 or not b1 & 128:
                return
            mask, data = self.read(4), self.read(n)
            data = bytes(c ^ mask[i & 3] for i, c in enumerate(data))
            if op == 8:
                return
            if op == 9:
                self.push(sock, data, 10)
            elif op == 1:
                yield data

    def relay(self, sock):                      # Kamera-Seite und Fernseher: jede Nachricht geht an alle anderen
        with lock:
            home.add(sock)
        for data in self.messages(sock):
            with lock:
                others = [c for c in home if c is not sock]
            for c in others:
                self.push(c, data, 1)

    def tell(self, sock, obj):
        self.push(sock, json.dumps(obj, ensure_ascii=False).encode(), 1)

    def room(self, sock):
        """Vermittlung: führt die Teilnehmerliste und reicht Verbindungsdaten weiter. Bild und Ton kommen hier nie vorbei."""
        code, me, wrong, far = None, None, 0, not is_private(self.headers.get('Host'))
        try:
            for data in self.messages(sock):
                try:
                    m = json.loads(data)
                    kind = m['t']
                except (ValueError, KeyError, TypeError):
                    continue
                if kind in ('open', 'join') and not me:
                    code, me, why = self.enter(sock, m, far)
                    if why:
                        self.tell(sock, {'t': 'error', 'why': why})
                        wrong += why == 'code'
                        if wrong:                # Raten soll sich nicht lohnen
                            time.sleep(1)
                        if wrong > 7:
                            return
                elif kind == 'sig' and me:
                    with lock:
                        to = rooms[code]['who'].get(m.get('to')) if code in rooms else None
                    if to:
                        self.tell(to['sock'], {'t': 'sig', 'from': me['id'], 'd': m.get('d')})
                elif kind == 'bye':
                    return
        finally:
            if me:
                self.leave(code, me)

    def enter(self, sock, m, far):
        name = re.sub(r'[^\w .-]', '', str(m.get('name') or '')).strip()[:16] or 'Gast'
        key, code, now = str(m.get('key') or '')[:40], str(m.get('code') or '').upper()[:12], time.time()
        with lock:
            for c in [c for c, r in rooms.items() if not r['who'] and now - r['idle'] > KEEP]:
                del rooms[c]
            if m['t'] == 'open':
                if len(rooms) >= MAX_ROOMS:
                    return None, None, 'busy'
                code = ''.join(secrets.choice(ALPHABET) for _ in range(6))
                rooms[code] = {'who': {}, 'host': 0, 'idle': now, 'ids': {}, 'slots': {}}
            r = rooms.get(code)
            if not r:
                return None, None, 'code'
            old = [p for p in r['who'].values() if key and p['key'] == key]     # dieselbe Person kommt nach einem Abbruch zurück
            was = bool(old) and old[0]['id'] == r['host']
        for p in old:
            self.leave(code, p)
        with lock:
            r = rooms.get(code)
            if not r or len(r['who']) >= MAX_PLAYERS:
                return None, None, 'full'
            free = set(range(MAX_PLAYERS)) - {p['slot'] for p in r['who'].values()}
            slot = r['slots'].get(key) if r['slots'].get(key) in free else min(free)
            key = key or secrets.token_hex(8)    # wer zurückkommt, behält Nummer und Farbe und fährt im laufenden Rennen weiter
            r['slots'][key] = slot
            me = {'id': r['ids'].setdefault(key, len(r['ids']) + 1), 'slot': slot, 'name': name, 'key': key, 'sock': sock, 'far': far}
            others = list(r['who'].values())
            r['who'][me['id']] = me
            if was or not others:
                r['host'] = me['id']
            host = r['host']
        ice = ice_servers()                     # im Heimnetz finden sich die Geräte ohne fremde Hilfe
        card = lambda p, q: {'id': p['id'], 'slot': p['slot'], 'name': p['name'], 'ice': ice if p['far'] or q['far'] else []}
        self.tell(sock, {'t': 'joined', 'code': code, 'id': me['id'], 'slot': slot, 'name': name, 'host': host, 'peers': [card(p, me) for p in others]})
        for p in others:
            self.tell(p['sock'], {'t': 'peer', 'host': host, 'peer': card(me, p)})
        return code, me, None

    def leave(self, code, me):
        with lock:
            r = rooms.get(code)
            if not r or r['who'].get(me['id']) is not me:
                return
            del r['who'][me['id']]
            r['idle'] = time.time()
            if r['host'] == me['id'] and r['who']:
                r['host'] = min(r['who'])        # wer am längsten da ist, übernimmt
            others, host = list(r['who'].values()), r['host']
        for p in others:
            self.tell(p['sock'], {'t': 'leave', 'id': me['id'], 'host': host})

    def read(self, n):
        """Liest n Bytes. Lesen und Schreiben teilen sich eine Sperre, denn eine TLS-Verbindung verträgt nicht beides zugleich."""
        sock = self.connection
        while len(self.buf) < n:
            with clients[sock]:
                sock.settimeout(0)
                try:
                    part = sock.recv(65536)
                except (ssl.SSLWantReadError, ssl.SSLWantWriteError, BlockingIOError):
                    part = None
                finally:
                    sock.settimeout(60)
            if part is None:
                if not select.select([sock], [], [], 60)[0]:
                    raise EOFError
            elif part:
                self.buf += part
            else:
                raise EOFError
        data, self.buf = self.buf[:n], self.buf[n:]
        return data

    @staticmethod
    def push(sock, data, op):
        head = bytes([128 | op]) + (bytes([len(data)]) if len(data) < 126 else b'\x7e' + struct.pack('>H', len(data)) if len(data) < 65536 else b'\x7f' + struct.pack('>Q', len(data)))
        guard = clients.get(sock)
        if guard:
            try:
                with guard:
                    sock.sendall(head + data)
            except OSError:
                pass


class Server(ThreadingHTTPServer):
    daemon_threads = True
    ctx = None

    def finish_request(self, request, client_address):
        if not self.ctx:
            return super().finish_request(request, client_address)
        request.settimeout(15)                   # der Handschlag läuft im eigenen Thread, damit niemand andere aufhält
        try:
            request = self.ctx.wrap_socket(request, server_side=True)
        except (OSError, ValueError):
            return
        try:
            request.settimeout(None)
            super().finish_request(request, client_address)
        finally:
            request.close()

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], OSError):      # abgebrochene Verbindungen sind normal
            super().handle_error(request, client_address)


if __name__ == '__main__':
    server, ip = Server(('', PORT), Handler), lan_ip()
    try:
        safe = Server(('', TLS_PORT), Handler)
        safe.ctx = tls_context()
        threading.Thread(target=safe.serve_forever, daemon=True).start()
        tls_ready = True
        other = 'https://%s:%d   (Warnung zum Zertifikat einmal bestätigen)' % (ip, TLS_PORT)
    except (OSError, subprocess.SubprocessError, ssl.SSLError) as e:
        other = 'nicht möglich, HTTPS ließ sich nicht starten: %s' % e
    print('\n  Liberty Ski läuft.\n\n  Mit Fernseher:\n  1. Am Laptop öffnen:     http://localhost:%d/kamera\n  2. Am Fernseher öffnen:  http://%s:%d\n\n  Nur am Laptop spielen:   http://localhost:%d\n  Weitere Geräte im WLAN:  %s\n  Über das Internet:       siehe LIESMICH.md\n\n  Beenden mit Strg+C\n' % (PORT, ip, PORT, PORT, other), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
