"""A tiny protobuf wire-format reader/writer.

Only what MigrationPayload needs: varints (wire type 0) and length-delimited
fields (wire type 2). Fixed32/fixed64 are skipped safely if they ever appear.
No compiled dependency, no generated code.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Union

WIRE_VARINT = 0
WIRE_FIXED64 = 1
WIRE_LEN = 2
WIRE_FIXED32 = 5

FieldValue = Union[int, bytes]


class ProtobufError(ValueError):
    """Raised when the payload is not valid protobuf."""


def read_varint(data: bytes, pos: int) -> tuple[int, int]:
    """Read a base-128 varint starting at pos. Returns (value, new_pos)."""
    result = 0
    shift = 0
    while True:
        if pos >= len(data):
            raise ProtobufError("truncated varint")
        byte = data[pos]
        pos += 1
        result |= (byte & 0x7F) << shift
        if not byte & 0x80:
            return result, pos
        shift += 7
        if shift >= 64:
            raise ProtobufError("varint too long")


def iter_fields(data: bytes) -> Iterator[tuple[int, int, FieldValue]]:
    """Yield (field_number, wire_type, value) for each field in a message."""
    pos = 0
    end = len(data)
    while pos < end:
        key, pos = read_varint(data, pos)
        field_no, wire_type = key >> 3, key & 0x07
        if field_no == 0:
            raise ProtobufError("invalid field number 0")
        if wire_type == WIRE_VARINT:
            value, pos = read_varint(data, pos)
            yield field_no, wire_type, value
        elif wire_type == WIRE_LEN:
            length, pos = read_varint(data, pos)
            if pos + length > end:
                raise ProtobufError("truncated length-delimited field")
            yield field_no, wire_type, data[pos : pos + length]
            pos += length
        elif wire_type == WIRE_FIXED64:
            if pos + 8 > end:
                raise ProtobufError("truncated fixed64 field")
            pos += 8
        elif wire_type == WIRE_FIXED32:
            if pos + 4 > end:
                raise ProtobufError("truncated fixed32 field")
            pos += 4
        else:
            raise ProtobufError(f"unsupported wire type {wire_type}")


def encode_varint(value: int) -> bytes:
    """Encode a non-negative int (or a negative int64 as two's complement)."""
    if value < 0:
        value += 1 << 64
    out = bytearray()
    while True:
        byte = value & 0x7F
        value >>= 7
        if value:
            out.append(byte | 0x80)
        else:
            out.append(byte)
            return bytes(out)


def encode_field(field_no: int, value: FieldValue) -> bytes:
    """Encode one field: ints as varints, bytes/str as length-delimited."""
    if isinstance(value, bool):
        value = int(value)
    if isinstance(value, int):
        return encode_varint(field_no << 3 | WIRE_VARINT) + encode_varint(value)
    if isinstance(value, str):
        value = value.encode("utf-8")
    return encode_varint(field_no << 3 | WIRE_LEN) + encode_varint(len(value)) + value
