#!/usr/bin/env python3
"""產生 data/song-edge.js：每個完整版音源的 [開頭有聲秒, 結尾有聲秒, 響度 LUFS]（剪頭尾空白、接歌、音量拉平共用）。

音源清單讀 data/hi-vocals.js（先跑 tools/build-hi-vocals.py）；已經量過的沿用，只補新的，所以可以隨時中斷再跑。
不整檔下載：用 HTTP Range 抓開頭約 15 秒、結尾約 8 秒、中段 5 小段共約 30 秒，解碼後量。
  時間：以網頁播放器的 currentTime 為準（扣掉編碼器延遲）。從檔案切一段出來時，先自己對齊 MP3 影格再解碼；
        結尾由總影格數（檔頭 Info／Xing，沒有就用固定位元率換算）往回數，所以可變位元率也不會偏。
        20 毫秒一格、音量超過 -50 dBFS 算有聲；要在半秒內持續出現才算，單一雜點不算。範圍裡找不到就往內多抓，最多兩次。
  響度：開頭有聲之後＋中段（照實際長度加權）＋結尾有聲之前接起來做 EBU R128 整體響度；抽樣，和整檔的差距用 --verify 量。
量不到的不列，下次再試。對素材站客氣：預設同時 3 個連線（最多 4），每個請求之間會停一下；404 不重試；
被限流或伺服器錯誤就整體暫停（15、60 秒），再遇到就存檔結束，留給下次。
用法：
  python3 tools/build-song-edge.py                    補沒量過的
  python3 tools/build-song-edge.py --budget 420       最多跑 420 秒（排程用）
  python3 tools/build-song-edge.py --only vs_0001_01  只量指定的（重量，逗號分隔）
  python3 tools/build-song-edge.py --verify 資料夾    用資料夾裡整首的 mp3 比對「抽樣」與「整檔」，不寫檔
需要 ffmpeg 與 numpy。寫完要跑 python3 tools/stamp-assets.py。
"""
import argparse
import concurrent.futures as cf
import json
import os
import pathlib
import re
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'data' / 'song-edge.js'
HOST = 'https://storage.pjsk.moe/sekai-'
UA = {'User-Agent': 'Mozilla/5.0 (song-edge builder)'}
HEAD_S, TAIL_S, MID_S, MIDS = 15, 8, 6, 5
WIN, DB = .02, -50
SKIP = 12   # 從中間切出來的段落，前幾格缺少前面的位元儲存區，丟掉

BR = {3: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], 2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]}
SR = {3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000]}


class Stop(Exception):
    """被限流或素材站有問題：這輪到此為止"""


class Bad(Exception):
    """這個音源量不到"""


# ---------- MP3 影格 ----------
def frame(b, i):
    """b[i:] 是不是一個 Layer III 影格；是就回 (長度, 取樣率, 每格取樣數, 聲道數)"""
    if i + 4 > len(b) or b[i] != 0xFF or b[i + 1] & 0xE6 != 0xE2:
        return None
    ver, br, sr = b[i + 1] >> 3 & 3, b[i + 2] >> 4, b[i + 2] >> 2 & 3
    if ver == 1 or br in (0, 15) or sr == 3:
        return None
    rate, n = SR[ver][sr], 1152 if ver == 3 else 576
    return n // 8 * BR[3 if ver == 3 else 2][br] * 1000 // rate + (b[i + 2] >> 1 & 1), rate, n, 1 if b[i + 3] >> 6 == 3 else 2


def frames(b, i=0, rate=None):
    """對齊後的影格起點與結束位置；要連續 4 格都對才算對齊（到檔尾為止則放寬）"""
    while i < len(b) - 4:
        j, out = i, []
        while (f := frame(b, j)) and (rate is None or f[1] == rate) and j + f[0] <= len(b):
            out.append(j)
            j += f[0]
        if len(out) >= 4:
            return out, j
        i += 1
    raise Bad('找不到 MP3 影格')


def info(b):
    """檔頭：回 {start 音訊影格起點, rate, n, ch, frames 總格數（不含檔頭那格；沒寫就 0）, skip 播放器會略過的開頭取樣數, bps 位元組／秒}"""
    i = 0
    if b[:3] == b'ID3':
        i = 10 + (b[6] << 21 | b[7] << 14 | b[8] << 7 | b[9])
    fs, _ = frames(b, i)
    ln, rate, n, ch = frame(b, fs[0])
    r = {'start': fs[0], 'rate': rate, 'n': n, 'ch': ch, 'frames': 0, 'skip': 0}
    x = fs[0] + 4 + ((32 if ch == 2 else 17) if n == 1152 else (17 if ch == 2 else 9))
    if b[x:x + 4] in (b'Xing', b'Info'):
        r['start'] = fs[1]
        fl, p = int.from_bytes(b[x + 4:x + 8], 'big'), x + 8
        if fl & 1:
            r['frames'] = int.from_bytes(b[p:p + 4], 'big')
        p += (4 if fl & 1 else 0) + (4 if fl & 2 else 0) + (100 if fl & 4 else 0) + (4 if fl & 8 else 0)
        if b[p:p + 4] in (b'LAME', b'Lavf', b'Lavc'):
            d = int.from_bytes(b[p + 21:p + 24], 'big')
            r['skip'], r['pad'] = (d >> 12) + 529, d & 4095
    g = [f for f in fs if f >= r['start']]
    r['cbr'] = len({b[f + 2] >> 4 for f in g}) == 1
    r['bps'] = (g[-1] - g[0]) / ((len(g) - 1) * n / rate)
    return r


def ff(args, data):
    p = subprocess.run(['ffmpeg', '-v', 'error', '-nostdin', '-threads', '1', *args], input=data, capture_output=True, timeout=120)
    return p.stdout, p.stderr


def decode(b, h, i=0, whole=False):
    """解一段對齊好的影格 → (PCM [取樣, 聲道], 影格數)；whole＝從第一格開始，不必丟前幾格。PCM 由尾端對齊，長度＝格數×n"""
    fs, end = frames(b, i, h['rate'])
    raw, _ = ff(['-f', 'mp3', '-i', 'pipe:0', '-f', 'f32le', '-ac', '2', '-ar', str(h['rate']), 'pipe:1'], b[fs[0]:end])
    a = np.frombuffer(raw, '<f4').reshape(-1, 2)
    want = len(fs) * h['n']
    if abs(len(a) - want) > (SKIP - 2) * h['n']:
        raise Bad(f'解碼長度不對（{len(a)}／{want}）')
    a = a[-want:] if len(a) >= want else np.vstack([np.zeros((want - len(a), 2), 'f4'), a])
    return (a if whole else a[SKIP * h['n']:]), len(fs)


# ---------- 有聲的頭尾 ----------
def loud_mask(a, rate):
    w = int(rate * WIN)
    k = len(a) // w
    e = np.sqrt((a[:k * w].astype('f8') ** 2).reshape(k, w * 2).mean(1))
    on, m = e > 10 ** (DB / 20), 25
    if not k:
        return on, on, w
    c = np.r_[0, np.cumsum(on)]
    at = np.arange(k)
    fwd = c[np.minimum(at + m, k)] - c[at]
    back = c[at + 1] - c[np.maximum(at + 1 - m, 0)]
    return on & (fwd >= 8), on & (back >= 8), w


def first_sound(a, rate):
    f, _, w = loud_mask(a, rate)
    i = np.flatnonzero(f)
    return int(i[0]) * w if len(i) else None


def last_sound(a, rate):
    """從尾端往回分格，尾端才對得準"""
    f, _, w = loud_mask(a[::-1], rate)
    i = np.flatnonzero(f)
    return len(a) - int(i[0]) * w if len(i) else None


def lufs(a, rate):
    p = subprocess.run(['ffmpeg', '-v', 'info', '-nostats', '-threads', '1', '-f', 'f32le', '-ac', '2', '-ar', str(rate), '-i', 'pipe:0', '-af', 'ebur128', '-f', 'null', '-'],
                       input=a.astype('<f4').tobytes(), capture_output=True, timeout=120)
    m = re.findall(rb'I:\s+(-?[\d.]+) LUFS', p.stderr)
    if not m or float(m[-1]) < -40:
        raise Bad('量不到響度')
    return float(m[-1])


# ---------- 量一個音源 ----------
def measure(get, cfg=(MIDS, MID_S)):
    """get(起, 迄) → (位元組, 檔案大小)；起是負數＝最後幾個位元組"""
    b, size = get(0, int(HEAD_S * 32000 + 4000))
    h = info(b)
    rate, n = h['rate'], h['n']
    if h['bps'] * HEAD_S > len(b) * 1.15 and len(b) < size:   # 位元率比預期高：補到 15 秒
        b += get(len(b), int(h['bps'] * HEAD_S))[0]
    for more in (0, 15, 20):
        if more and len(b) < size:
            b += get(len(b), min(size, len(b) + int(h['bps'] * more)))[0]
        head, _ = decode(b, h, h['start'], True)
        a0 = first_sound(head, rate)
        if a0 is not None or len(b) >= size:
            break
    if a0 is None:
        raise Bad('開頭找不到聲音')
    # 結尾：由總格數往回數
    want, tail, z = TAIL_S + SKIP * n / rate, b'', None
    for more in (want, 12, 20):
        lo = max(h['start'], size - len(tail) - int(h['bps'] * more))
        tail = get(lo, size - len(tail))[0] + tail
        t = tail[:-128] if tail[-128:-125] == b'TAG' else tail
        pcm, nt = decode(t, h)
        z = last_sound(pcm, rate)
        if z is not None or lo <= h['start']:
            break
    if z is None:
        raise Bad('結尾找不到聲音')
    total = h['frames'] or (round((size - h['start'] - (len(tail) - len(t))) / h['bps'] * rate / n) if h['cbr'] else 0)
    if not total:
        raise Bad('可變位元率而且沒有總長')
    end = total * n - (len(pcm) - z)
    # 中段：在兩端之間平均取幾段
    x0, x1, k, sec = len(b), size - len(tail), cfg[0], cfg[1]
    parts, span, rep = [], int(h['bps'] * (sec + SKIP * n / rate)), 1
    if x1 - x0 <= k * span:
        if x1 > x0:
            parts.append(decode(get(x0, x1)[0], h)[0])
    else:
        gap, rep = (x1 - x0 - k * span) / (k + 1), max(1, round((x1 - x0) / h['bps'] / (k * sec)))   # 中段照實際長度加權，前奏與尾奏才不會佔太多
        for i in range(k):
            s = int(x0 + gap * (i + 1) + span * i)
            parts.append(decode(get(s, s + span)[0], h)[0])
    v = lufs(np.vstack([head[a0:], *parts * rep, pcm[:z]]), rate)
    a, z = (a0 - h['skip']) / rate, (end - h['skip']) / rate
    dur = (total * n - h['skip'] - max(0, h.get('pad', 0) - 529)) / rate
    a, z = max(0, a), min(z, dur)
    if z - a < 20:
        raise Bad(f'有聲長度不合理（{a:.2f}～{z:.2f}）')
    return round(a, 2), round(z, 2), round(v, 1)


def whole(path):
    """整檔量一次（解碼交給 ffmpeg，時間軸就是播放器的 currentTime）"""
    raw, _ = ff(['-i', str(path), '-f', 'f32le', '-ac', '2', '-ar', '44100', 'pipe:1'], b'')
    a = np.frombuffer(raw, '<f4').reshape(-1, 2)
    return first_sound(a, 44100) / 44100, last_sound(a, 44100) / 44100, lufs(a, 44100)


def verify(folder, configs):
    files = sorted(pathlib.Path(folder).glob('*.mp3'))
    ref = {p.name: whole(p) for p in files}
    for cfg in configs:
        d = []
        for p in files:
            raw = p.read_bytes()
            r = measure(lambda s, e: (raw[s:e], len(raw)), cfg)
            d.append([r[i] - ref[p.name][i] for i in range(3)])
        d = np.array(d)
        print(f'{len(files)} 首，中段 {cfg[0]} 段×{cfg[1]} 秒')
        for i, t in enumerate(('開頭秒', '結尾秒', '響度 LUFS')):
            e = np.abs(d[:, i])
            w = int(e.argmax())
            print(f'  {t}：平均差 {e.mean():.3f}、中位數 {np.median(e):.3f}、最大 {e.max():.3f}（{files[w].stem}）、偏移 {d[:, i].mean():+.3f}')


# ---------- 下載 ----------
class Net:
    def __init__(self, gap):
        self.gap, self.lock, self.until, self.hits, self.dead, self.bytes, self.reqs = gap, threading.Lock(), 0, 0, False, 0, 0

    def trouble(self, why):
        with self.lock:
            if time.time() < self.until:   # 同一波裡別的連線已經喊停
                return
            self.hits += 1
            if self.hits > 2:
                self.dead = True
                return
            wait = (15, 60)[self.hits - 1]
            self.until = time.time() + wait
            print(f'素材站回 {why}，暫停 {wait} 秒', flush=True)

    def get(self, url, s, e):
        for _ in range(4):
            while (w := self.until - time.time()) > 0 and not self.dead:
                time.sleep(min(w, 5))
            if self.dead:
                raise Stop
            time.sleep(self.gap)
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers={**UA, 'Range': f'bytes={s}-{e - 1}'}), timeout=60) as r:
                    if r.status != 206:
                        raise Bad('不支援分段下載')
                    size, b = int(r.headers['Content-Range'].rsplit('/', 1)[1]), r.read()
                if len(b) != min(e, size) - s:
                    self.trouble('不完整的內容')
                    continue
                with self.lock:
                    self.bytes += len(b)
                    self.reqs += 1
                return b, size
            except urllib.error.HTTPError as x:
                if x.code in (404, 410):
                    raise FileNotFoundError(url)
                self.trouble(x.code)
            except (OSError, ValueError) as x:
                self.trouble(type(x).__name__)
        raise Bad('下載失敗')


def fetch(net, abn, tw):
    path = f'-assets/music/long/{abn}/{abn}.mp3'
    for srv in (('tw', 'jp') if tw else ('jp', 'tw')):
        url = HOST + srv + path
        try:
            return measure(lambda s, e: net.get(url, s, e))
        except FileNotFoundError:
            continue
    raise Bad('素材站沒有這個檔')


# ---------- 讀寫 ----------
def vocals():
    s = (ROOT / 'data' / 'hi-vocals.js').read_text(encoding='utf-8')
    rows = json.loads(s[s.index('HI_VOCALS = ') + 12:].rstrip().rstrip(';'))
    return {v[0]: len(v) > 4 and v[4] == 1 for r in rows for v in r[5]}


def load():
    if not OUT.exists():
        return {}
    m = re.search(r'EDGE = (\{.*\});', OUT.read_text(encoding='utf-8'), re.S)
    return {k: tuple(v) for k, v in json.loads(m.group(1)).items()}


def num(v):
    return f'{v:g}' if v != int(v) else str(int(v))


def save(edge):
    body = ('/* 由 tools/build-song-edge.py 產生，勿手改。完整版音源：[開頭有聲秒, 結尾有聲秒, 響度 LUFS]；沒量到的不列 */\n'
            'export const EDGE = {\n' + ',\n'.join(f'"{k}":[{num(a)},{num(z)},{num(v)}]' for k, (a, z, v) in edge.items()) + '\n};\n')
    if OUT.exists() and OUT.read_text(encoding='utf-8') == body:
        return
    tmp = OUT.with_suffix('.tmp')
    tmp.write_text(body, encoding='utf-8')
    os.replace(tmp, OUT)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--verify')
    ap.add_argument('--mids', default=f'{MIDS}x{MID_S}')
    ap.add_argument('--only')
    ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--budget', type=int, default=0)
    ap.add_argument('--jobs', type=int, default=3)
    ap.add_argument('--gap', type=float, default=.1)
    o = ap.parse_args()
    if o.verify:
        return verify(o.verify, [tuple(map(int, c.split('x'))) for c in o.mids.split(',')])
    want, edge = vocals(), load()
    todo = [a for a in want if a not in edge]
    if o.only:
        todo = [a for a in o.only.split(',') if a in want]
    if o.limit:
        todo = todo[:o.limit]
    t0, net, bad, done = time.time(), Net(o.gap), {}, 0

    def one(abn):
        if net.dead or (o.budget and time.time() - t0 > o.budget):
            raise Stop
        return fetch(net, abn, want[abn])

    with cf.ThreadPoolExecutor(max(1, min(4, o.jobs))) as ex:
        fs = {ex.submit(one, a): a for a in todo}
        for f in cf.as_completed(fs):
            abn = fs[f]
            try:
                edge[abn] = f.result()
                done += 1
            except Stop:
                continue
            except (Bad, subprocess.SubprocessError, IndexError) as x:
                bad[abn] = str(x)
                print(f'{abn}：{x}', flush=True)
            if done and done % 50 == 0:
                save({a: edge[a] for a in want if a in edge})
                print(f'{done}/{len(todo)}，{net.bytes / 1e6:.0f} MB、{net.reqs} 個請求、{time.time() - t0:.0f} 秒', flush=True)
    edge = {a: edge[a] for a in want if a in edge}
    if edge:
        save(edge)
    print(f'song-edge.js：{len(edge)}/{len(want)} 個音源，這次新增 {done}、量不到 {len(bad)}，{net.bytes / 1e6:.0f} MB、{net.reqs} 個請求、{time.time() - t0:.0f} 秒')
    if net.dead:
        print('素材站連續出錯，先停；下次再跑會接著補', file=sys.stderr)


if __name__ == '__main__':
    main()
