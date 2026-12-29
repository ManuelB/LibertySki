#!/usr/bin/env python3
"""Liberty Ski im Heimnetz: liefert das Spiel aus und reicht Skelettpunkte vom Laptop an den Fernseher weiter.
Start:  python3 start.py [Port]     Nur Python 3, keine weiteren Pakete. Beenden mit Strg+C."""
import base64, hashlib, json, os, socket, struct, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'spiel')
BOARD = os.path.join(os.path.dirname(ROOT), 'rangliste.json')
clients, lock = {}, threading.Lock()


def load_board():
    try:
        with open(BOARD, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return []


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('192.0.2.1', 9))          # sendet nichts, ermittelt nur die eigene Adresse
        return s.getsockname()[0]
    except OSError:
        return '127.0.0.1'
    finally:
        s.close()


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
        if path == '/ws':
            return self.websocket()
        if path == '/info':
            return self.reply({'skiServer': True, 'urls': ['http://%s:%d' % (lan_ip(), PORT)]})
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

    def websocket(self):
        key, origin = self.headers.get('Sec-WebSocket-Key'), self.headers.get('Origin', '')
        if not key or origin.split('://')[-1] != self.headers.get('Host'):   # fremde Webseiten bleiben draußen
            return self.send_error(403)
        self.close_connection = True
        accept = base64.b64encode(hashlib.sha1((key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').encode()).digest()).decode()
        self.wfile.write(('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
                          'Sec-WebSocket-Accept: %s\r\n\r\n' % accept).encode())
        sock = self.connection
        sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        sock.settimeout(60)
        with lock:
            clients[sock] = threading.Lock()
        try:
            while True:
                b0, b1 = self.read(2)
                op, n = b0 & 15, b1 & 127
                if n == 126:
                    n = struct.unpack('>H', self.read(2))[0]
                elif n == 127:
                    n = struct.unpack('>Q', self.read(8))[0]
                if n > 65536 or not b1 & 128:
                    break
                mask, data = self.read(4), self.read(n)
                data = bytes(c ^ mask[i & 3] for i, c in enumerate(data))
                if op == 8:
                    break
                if op == 9:
                    self.push(sock, data, 10)
                elif op == 1:
                    with lock:
                        others = [c for c in clients if c is not sock]
                    for c in others:
                        self.push(c, data, 1)
        except (OSError, EOFError):
            pass
        finally:
            with lock:
                clients.pop(sock, None)

    def read(self, n):
        data = self.rfile.read(n) if n else b''
        if len(data) < n:
            raise EOFError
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


if __name__ == '__main__':
    server = ThreadingHTTPServer(('', PORT), Handler)
    server.daemon_threads = True
    print('\n  Liberty Ski läuft.\n\n  1. Am Laptop öffnen:     http://localhost:%d/kamera\n  2. Am Fernseher öffnen:  http://%s:%d\n\n  Nur am Laptop spielen:   http://localhost:%d\n  Beenden mit Strg+C\n' % (PORT, lan_ip(), PORT, PORT))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
