/** Hand-rolled CastMessage protobuf, covering the fields the Cast protocol uses. */

export interface CastFrame {
  sourceId: string;
  destinationId: string;
  namespace: string;
  payload: unknown;
}

function encodeVarint(value: number): number[] {
  const bytes: number[] = [];
  let remaining = value;
  while (remaining > 0x7f) {
    bytes.push((remaining & 0x7f) | 0x80);
    remaining >>>= 7;
  }
  bytes.push(remaining);
  return bytes;
}

function encodeString(field: number, value: string): number[] {
  const bytes = [...new TextEncoder().encode(value)];
  return [(field << 3) | 2, ...encodeVarint(bytes.length), ...bytes];
}

export function encodeCastFrame(frame: CastFrame): Uint8Array {
  const payload = [...new TextEncoder().encode(JSON.stringify(frame.payload))];
  const body = [
    0x08,
    0x00,
    ...encodeString(2, frame.sourceId),
    ...encodeString(3, frame.destinationId),
    ...encodeString(4, frame.namespace),
    0x28,
    0x00,
    0x32,
    ...encodeVarint(payload.length),
    ...payload,
  ];
  const framed = new Uint8Array(4 + body.length);
  new DataView(framed.buffer).setUint32(0, body.length, false);
  framed.set(body, 4);
  return framed;
}

function readVarint(buffer: Uint8Array, offset: number): { value: number; offset: number } {
  let value = 0;
  let shift = 0;
  let cursor = offset;
  while (cursor < buffer.length) {
    const byte = buffer[cursor]!;
    value |= (byte & 0x7f) << shift;
    cursor += 1;
    if ((byte & 0x80) === 0) break;
    shift += 7;
  }
  return { value, offset: cursor };
}

function decodeFrame(buffer: Uint8Array): CastFrame {
  const result: CastFrame = { sourceId: "", destinationId: "", namespace: "", payload: undefined };
  const decoder = new TextDecoder();
  let payloadText = "";
  let offset = 0;

  while (offset < buffer.length) {
    const tag = readVarint(buffer, offset);
    offset = tag.offset;
    const field = tag.value >> 3;
    const wire = tag.value & 0x07;

    if (wire === 0) {
      offset = readVarint(buffer, offset).offset;
      continue;
    }
    if (wire === 1) {
      offset += 8;
      continue;
    }
    if (wire === 5) {
      offset += 4;
      continue;
    }
    if (wire !== 2) break;

    const length = readVarint(buffer, offset);
    offset = length.offset;
    const slice = buffer.subarray(offset, offset + length.value);
    offset += length.value;

    if (field === 2) result.sourceId = decoder.decode(slice);
    else if (field === 3) result.destinationId = decoder.decode(slice);
    else if (field === 4) result.namespace = decoder.decode(slice);
    else if (field === 6) payloadText = decoder.decode(slice);
  }

  if (payloadText) {
    try {
      result.payload = JSON.parse(payloadText);
    } catch {
      result.payload = undefined;
    }
  }
  return result;
}

export function decodeCastFrames(buffer: Uint8Array): CastFrame[] {
  const frames: CastFrame[] = [];
  let offset = 0;
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);

  while (offset + 4 <= buffer.length) {
    const length = view.getUint32(offset, false);
    offset += 4;
    if (length === 0 || offset + length > buffer.length) break;
    frames.push(decodeFrame(buffer.subarray(offset, offset + length)));
    offset += length;
  }

  return frames;
}
