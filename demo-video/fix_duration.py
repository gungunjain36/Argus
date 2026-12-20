"""Writes the duration into a WebM recorded by MediaRecorder, which leaves it out (so players show no length).

Usage: python fix_duration.py out/argus-demo.webm 163.4     -> rewrites the file in place
"""
import struct
import sys

SEGMENT, INFO, TIMECODE_SCALE, DURATION = 0x18538067, 0x1549A966, 0x2AD7B1, 0x4489


def read_id(b, i):
    first = b[i]
    length = 1
    while length <= 4 and not (first & (0x80 >> (length - 1))):
        length += 1
    return int.from_bytes(b[i:i + length], 'big'), length


def read_size(b, i):
    first = b[i]
    length = 1
    while length <= 8 and not (first & (0x80 >> (length - 1))):
        length += 1
    value = first & (0xFF >> length)
    for k in range(1, length):
        value = (value << 8) | b[i + k]
    unknown = value == (1 << (7 * length)) - 1
    return value, length, unknown


def encode_size(value, length):
    return (value | (1 << (7 * length))).to_bytes(length, 'big')


def main(path, seconds):
    b = bytearray(open(path, 'rb').read())
    # EBML header, then the Segment
    _, idl = read_id(b, 0)
    size, sl, _ = read_size(b, idl)
    i = idl + sl + size
    seg_id, idl = read_id(b, i)
    assert seg_id == SEGMENT, 'no Segment'
    seg_size, seg_sl, seg_unknown = read_size(b, i + idl)
    seg_size_at = i + idl
    j = i + idl + seg_sl
    # find Info among the Segment's children
    while True:
        eid, idl = read_id(b, j)
        esize, esl, _ = read_size(b, j + idl)
        if eid == INFO:
            break
        j += idl + esl + esize
    info_start, info_body = j, j + idl + esl
    body = bytes(b[info_body:info_body + esize])
    # timecode scale (default 1 ms) and whether a Duration is already there
    k, scale, has_duration = 0, 1_000_000, False
    while k < len(body):
        eid, idl2 = read_id(body, k)
        s2, sl2, _ = read_size(body, k + idl2)
        if eid == TIMECODE_SCALE:
            scale = int.from_bytes(body[k + idl2 + sl2:k + idl2 + sl2 + s2], 'big')
        if eid == DURATION:
            has_duration = True
        k += idl2 + sl2 + s2
    if has_duration:
        print('already has a duration')
        return
    duration = struct.pack('>d', seconds * 1e9 / scale)
    new_body = body + bytes([0x44, 0x89, 0x88]) + duration
    new_size = encode_size(len(new_body), esl if len(new_body) < (1 << (7 * esl)) - 1 else 8)
    new_info = bytes(b[info_start:info_start + idl]) + new_size + new_body
    grow = len(new_info) - (idl + esl + esize)
    b[info_start:info_body + esize] = new_info
    if not seg_unknown:  # a known Segment size grows by the same amount
        b[seg_size_at:seg_size_at + seg_sl] = encode_size(seg_size + grow, seg_sl)
    open(path, 'wb').write(b)
    print(f'duration set to {seconds:.2f}s')


if __name__ == '__main__':
    main(sys.argv[1], float(sys.argv[2]))
