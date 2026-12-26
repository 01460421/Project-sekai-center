"""IEEE-754 single precision helpers mirroring JavaScript Math.fround semantics."""
import struct

_S = struct.Struct("<f")


def fround(x: float) -> float:
    """Round a double to the nearest float32 (identical to JS Math.fround)."""
    try:
        return _S.unpack(_S.pack(x))[0]
    except OverflowError:
        return float("inf") if x > 0 else float("-inf")
