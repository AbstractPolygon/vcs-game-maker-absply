# For each frame line in a range of a PNG (from tests/js7800/framepng.cjs), the colors on it with their pixel counts.
#   py -3 tests/js7800/pnglines.py frame.png first last
import struct
import sys
import zlib

path, first, last = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
data = open(path, 'rb').read()
pos = 8
idat = b''
while pos < len(data):
    length, kind = struct.unpack('>I4s', data[pos:pos + 8])
    body = data[pos + 8:pos + 8 + length]
    if kind == b'IHDR':
        width, height, depth, ctype = struct.unpack('>IIBB', body[:10])
    elif kind == b'IDAT':
        idat += body
    pos += 12 + length
bpp = {2: 3, 6: 4}[ctype]
raw = zlib.decompress(idat)
stride = width * bpp
rows = []
prev = bytearray(stride)
i = 0
for y in range(height):
    f = raw[i]
    line = bytearray(raw[i + 1:i + 1 + stride])
    i += 1 + stride
    for x in range(stride):
        a = line[x - bpp] if x >= bpp else 0
        b = prev[x]
        c = prev[x - bpp] if x >= bpp else 0
        if f == 1:
            line[x] = (line[x] + a) & 255
        elif f == 2:
            line[x] = (line[x] + b) & 255
        elif f == 3:
            line[x] = (line[x] + (a + b) // 2) & 255
        elif f == 4:
            p = a + b - c
            pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
            line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
    rows.append(line)
    prev = line
for y in range(first, last + 1):
    counts = {}
    for x in range(width):
        k = '#%02x%02x%02x' % tuple(rows[y][x * bpp:x * bpp + 3])
        counts[k] = counts.get(k, 0) + 1
    print(y, ' '.join('%s:%d' % kv for kv in sorted(counts.items(), key=lambda kv: -kv[1])))
