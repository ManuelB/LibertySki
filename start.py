#!/usr/bin/env python3
"""Liberty Ski on the home network: serves the game, passes skeleton points from the laptop to the TV
and brings up to five devices together in a room. After that, video, voice and game state go directly between the devices (WebRTC).
Run:  python3 start.py [port]     Only Python 3, no other packages. Stop with Ctrl+C."""
import base64, hashlib, ipaddress, json, os, re, secrets, select, socket, ssl, struct, subprocess, sys, threading, time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'game')
HERE = os.path.dirname(ROOT)
BOARD = os.path.join(HERE, 'leaderboard.json')
TLS_PORT = PORT + 363                            # 8080 -> 8443
clients, home, lock = {}, set(), threading.Lock()   # all connections with a write lock, of those home = TV and camera page

# Rooms for playing with up to five
MAX_PLAYERS, MAX_ROOMS, KEEP = 5, 40, 120        # KEEP: seconds an empty room stays open for people coming back
ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'     # without I, L, O, 0 and 1, which are easy to mix up
rooms, tls_ready = {}, False


def ice_servers():
    """Helps devices in different networks find each other. Your own servers (e.g. TURN) go into net.json."""
    try:
        with open(os.path.join(HERE, 'net.json'), encoding='utf-8') as f:
            return json.load(f)['iceServers']
    except (OSError, ValueError, KeyError, TypeError):
        return [{'urls': 'stun:stun.l.google.com:19302'}]


def is_private(host):
    """Was the page opened through a home network address?"""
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
    """Address in the Wi-Fi or LAN. VPN and Docker networks do not count, no other device can find us there."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        import fcntl                             # Linux only, otherwise the way below is used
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
        s.connect(('192.0.2.1', 9))              # sends nothing, only finds out our own address
        return s.getsockname()[0]
    except OSError:
        return '127.0.0.1'
    finally:
        s.close()


def tls_context():
    """Self-signed certificate: without HTTPS, browsers on other devices do not allow camera and microphone."""
    d = os.path.join(HERE, 'certificate')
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
        if path == '/ws':                       # camera and TV: home network only, never over the internet
            return self.websocket(self.relay) if local else self.send_error(403)
        if path == '/net':
            return self.websocket(self.room)
        if path == '/info':
            ip = lan_ip()
            return self.reply({'skiServer': True, 'net': True, 'home': local, 'urls': ['http://%s:%d' % (ip, PORT)] if local else [],
                               'https': 'https://%s:%d' % (ip, TLS_PORT) if local and tls_ready else None})
        if path == '/board':
            with lock:
                return self.reply({'entries': load_board()})
        if path == '/camera':
            self.path = '/camera.html'
        super().do_GET()

    def do_POST(self):                          # monthly family leaderboard for each trail, stored as a file next to this script
        size = int(self.headers.get('Content-Length') or 0)
        if self.path != '/board' or not 0 < size < 6000 or self.headers.get('Origin', '').split('://')[-1] != self.headers.get('Host'):
            return self.send_error(403)
        try:
            e = raw = json.loads(self.rfile.read(size))
            e = {'w': str(e['w'])[:9], 'r': str(e['r'])[:24], 'n': str(e['n'])[:16], 'p': int(e['p']), 't': int(e['t']), 'g': str(e['g'])[:9],
                 'h': int(e['h']), 'j': int(e['j']), 'm': int(e.get('m', 3)), 'tr': str(e['tr'])[:2400], 'at': str(e['at'])[:25]}
            was = str(raw.get('was'))
            names = (e['n'], was) if re.match(r'Player [0-9a-f]{5}$', was) else (e['n'],)     # whoever chooses a name keeps the run saved without one
        except (ValueError, KeyError, TypeError):
            return self.send_error(400)
        with lock:
            same = lambda x: x.get('w') == e['w'] and x.get('r') == e['r'] and x.get('n') in names       # month, trail and name
            all_ = load_board()
            best = max([x for x in all_ if same(x)] + [e], key=lambda x: x['p'])
            all_ = [x for x in all_ if not same(x)] + [dict(best, n=e['n'])]
            with open(BOARD, 'w', encoding='utf-8') as f:
                json.dump(all_[-2000:], f, ensure_ascii=False)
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
        if not key or origin.split('://')[-1] != self.headers.get('Host') or len(clients) > 200:   # other websites stay out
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

    def relay(self, sock):                      # camera page and TV: every message goes to all others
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
        """Signalling: keeps the list of participants and passes on connection data. Video and voice never come through here."""
        code, me, wrong, far = None, None, 0, not is_private(self.headers.get('Host'))
        try:
            for data in self.messages(sock):
                try:
                    m = json.loads(data)
                    kind = m['t']
                except (ValueError, KeyError, TypeError):
                    continue
                if kind in ('open', 'join', 'enter') and not me:
                    code, me, why = self.enter(sock, m, far)
                    if why:
                        self.tell(sock, {'t': 'error', 'why': why})
                        wrong += why == 'code'
                        if wrong:                # guessing should not pay off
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
        name = re.sub(r'[^\w .-]', '', str(m.get('name') or '')).strip()[:16] or 'Guest'
        key, code, now = str(m.get('key') or '')[:40], re.sub(r'[\W_]', '', str(m.get('code') or '').upper())[:12], time.time()
        with lock:
            for c in [c for c, r in rooms.items() if not r['who'] and now - r['idle'] > KEEP]:
                del rooms[c]
            if m['t'] == 'open' or m['t'] == 'enter' and len(code) > 2 and code not in rooms:     # enter: a room with a chosen name opens by itself
                if len(rooms) >= MAX_ROOMS:
                    return None, None, 'busy'
                if m['t'] == 'open':
                    code = ''.join(secrets.choice(ALPHABET) for _ in range(6))
                rooms[code] = {'who': {}, 'host': 0, 'idle': now, 'ids': {}, 'slots': {}}
            r = rooms.get(code)
            if not r:
                return None, None, 'code'
            old = [p for p in r['who'].values() if key and p['key'] == key]     # the same person returns after a dropped connection
            was = bool(old) and old[0]['id'] == r['host']
        for p in old:
            self.leave(code, p)
        with lock:
            r = rooms.get(code)
            if not r or len(r['who']) >= MAX_PLAYERS:
                return None, None, 'full'
            free = set(range(MAX_PLAYERS)) - {p['slot'] for p in r['who'].values()}
            slot = r['slots'].get(key) if r['slots'].get(key) in free else min(free)
            key = key or secrets.token_hex(8)    # whoever returns keeps number and colour and carries on in the running race
            r['slots'][key] = slot
            me = {'id': r['ids'].setdefault(key, len(r['ids']) + 1), 'slot': slot, 'name': name, 'key': key, 'sock': sock, 'far': far}
            others = list(r['who'].values())
            r['who'][me['id']] = me
            if was or not others:
                r['host'] = me['id']
            host = r['host']
        ice = ice_servers()                     # at home the devices find each other without outside help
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
                r['host'] = min(r['who'])        # whoever has been here longest takes over
            others, host = list(r['who'].values()), r['host']
        for p in others:
            self.tell(p['sock'], {'t': 'leave', 'id': me['id'], 'host': host})

    def read(self, n):
        """Reads n bytes. Reading and writing share a lock, because a TLS connection cannot handle both at once."""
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
        request.settimeout(15)                   # the handshake runs in its own thread so nobody holds up the others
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
        if not isinstance(sys.exc_info()[1], OSError):      # dropped connections are normal
            super().handle_error(request, client_address)


if __name__ == '__main__':
    server, ip = Server(('', PORT), Handler), lan_ip()
    try:
        safe = Server(('', TLS_PORT), Handler)
        safe.ctx = tls_context()
        threading.Thread(target=safe.serve_forever, daemon=True).start()
        tls_ready = True
        other = 'https://%s:%d   (accept the certificate warning once)' % (ip, TLS_PORT)
    except (OSError, subprocess.SubprocessError, ssl.SSLError) as e:
        other = 'not possible, HTTPS could not start: %s' % e
    print('\n  Liberty Ski is running.\n\n  With a TV:\n  1. Open on the laptop:    http://localhost:%d/camera\n  2. Open on the TV:        http://%s:%d\n\n  Play on the laptop only:  http://localhost:%d\n  More devices on Wi-Fi:    %s\n  Over the internet:        see README.md\n\n  Stop with Ctrl+C\n' % (PORT, ip, PORT, PORT, other), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
