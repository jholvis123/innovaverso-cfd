import { crc32, deflateSync } from 'node:zlib';

/** Imagen PNG de un cielo con estrellas, con un texto guardado en sus metadatos si se indica. */
export function starryPng(width: number, height: number, random: () => number, comment?: string): Buffer {
  const row = width * 3 + 1;
  const pixels = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const glow = Math.exp(-(((x - width * 0.7) / width) ** 2 * 9 + ((y - height * 0.3) / height) ** 2 * 7));
      pixels.set([16 + glow * 70, 16 + glow * 40, 28 + glow * 130], y * row + 1 + x * 3);
    }
  for (let star = 0; star < 160; star++) {
    const x = 1 + Math.floor(random() * (width - 2));
    const y = 1 + Math.floor(random() * (height - 2));
    const light = 130 + random() * 125;
    for (const [dx, dy, share] of [
      [0, 0, 1],
      [1, 0, 0.5],
      [-1, 0, 0.5],
      [0, 1, 0.5],
      [0, -1, 0.5],
    ] as const)
      pixels.fill(
        Math.round(light * share),
        (y + dy) * row + 1 + (x + dx) * 3,
        (y + dy) * row + 4 + (x + dx) * 3,
      );
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    pngChunk('IHDR', header),
    ...(comment ? [pngChunk('tEXt', Buffer.from(`Comment\0${comment}`, 'latin1'))] : []),
    pngChunk('IDAT', deflateSync(pixels)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function pngChunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const chunk = Buffer.alloc(body.length + 8);
  chunk.writeUInt32BE(data.length, 0);
  chunk.set(body, 4);
  chunk.writeUInt32BE(crc32(body), body.length + 4);
  return chunk;
}

/** Archivo ZIP sin comprimir. */
export function zip(files: { name: string; content: string }[]): Buffer {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const content = Buffer.from(file.content, 'utf8');
    const common = Buffer.alloc(26);
    // Versión 2.0, nombres en UTF-8, sin compresión y fecha 1-1-2026.
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x0800, 2);
    common.writeUInt16LE(((2026 - 1980) << 9) | (1 << 5) | 1, 8);
    common.writeUInt32LE(crc32(content), 10);
    common.writeUInt32LE(content.length, 14);
    common.writeUInt32LE(content.length, 18);
    common.writeUInt16LE(name.length, 22);
    const local = Buffer.concat([Buffer.from('504b0304', 'hex'), common, name, content]);
    const position = Buffer.alloc(14);
    position.writeUInt32LE(offset, 10);
    directory.push(Buffer.concat([Buffer.from('504b01021400', 'hex'), common, position, name]));
    parts.push(local);
    offset += local.length;
  }
  const index = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.set(Buffer.from('504b0506', 'hex'));
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, index, end]);
}

interface Host {
  mac: string;
  ip: string;
  port: number;
}

/** Captura de red (pcap) de una conversación TCP completa: saludo, mensajes y despedida. */
export function tcpCapture(
  client: Host,
  server: Host,
  messages: { from: 'client' | 'server'; text: string }[],
  start: Date,
): Buffer {
  const header = Buffer.alloc(24);
  header.writeUInt32LE(0xa1b2c3d4, 0);
  header.writeUInt16LE(2, 4);
  header.writeUInt16LE(4, 6);
  header.writeUInt32LE(65_535, 16);
  header.writeUInt32LE(1, 20);

  const packets: Buffer[] = [header];
  const next = { client: 1000, server: 5000 };
  let time = start.getTime() * 1000;
  let identifier = 1;
  const send = (from: 'client' | 'server', flags: number, payload = Buffer.alloc(0)) => {
    const to = from === 'client' ? 'server' : 'client';
    const [source, target] = from === 'client' ? [client, server] : [server, client];
    const frame = tcpFrame(
      source,
      target,
      next[from],
      flags & 0x10 ? next[to] : 0,
      flags,
      payload,
      identifier++,
    );
    next[from] += payload.length + (flags & 0x03 ? 1 : 0);
    time += 900 + ((identifier * 7919) % 4000);
    const record = Buffer.alloc(16);
    record.writeUInt32LE(Math.floor(time / 1_000_000), 0);
    record.writeUInt32LE(time % 1_000_000, 4);
    record.writeUInt32LE(frame.length, 8);
    record.writeUInt32LE(frame.length, 12);
    packets.push(record, frame);
  };
  send('client', 0x02);
  send('server', 0x12);
  send('client', 0x10);
  for (const message of messages) {
    const data = Buffer.from(message.text, 'latin1');
    for (let position = 0; position < data.length; position += 1400)
      send(message.from, 0x18, data.subarray(position, position + 1400));
    send(message.from === 'client' ? 'server' : 'client', 0x10);
  }
  send('client', 0x11);
  send('server', 0x11);
  send('client', 0x10);
  return Buffer.concat(packets);
}

function tcpFrame(
  source: Host,
  target: Host,
  sequence: number,
  acknowledge: number,
  flags: number,
  payload: Buffer,
  id: number,
): Buffer {
  const address = (ip: string) => Buffer.from(ip.split('.').map(Number));
  const segment = Buffer.alloc(20 + payload.length);
  segment.writeUInt16BE(source.port, 0);
  segment.writeUInt16BE(target.port, 2);
  segment.writeUInt32BE(sequence, 4);
  segment.writeUInt32BE(acknowledge, 8);
  segment.set([0x50, flags], 12);
  segment.writeUInt16BE(64_240, 14);
  segment.set(payload, 20);
  const pseudo = Buffer.concat([
    address(source.ip),
    address(target.ip),
    Buffer.from([0, 6, segment.length >> 8, segment.length & 255]),
  ]);
  segment.writeUInt16BE(checksum(Buffer.concat([pseudo, segment])), 16);

  const ip = Buffer.alloc(20);
  ip.set([0x45, 0]);
  ip.writeUInt16BE(20 + segment.length, 2);
  ip.writeUInt16BE(id, 4);
  ip.set([0x40, 0, 64, 6], 6);
  ip.set(address(source.ip), 12);
  ip.set(address(target.ip), 16);
  ip.writeUInt16BE(checksum(ip), 10);
  const mac = (value: string) => Buffer.from(value.replaceAll(':', ''), 'hex');
  return Buffer.concat([mac(target.mac), mac(source.mac), Buffer.from([8, 0]), ip, segment]);
}

function checksum(data: Buffer): number {
  let sum = 0;
  for (let index = 0; index < data.length; index += 2) sum += (data[index]! << 8) | (data[index + 1] ?? 0);
  while (sum > 0xffff) sum = (sum & 0xffff) + (sum >>> 16);
  return ~sum & 0xffff;
}
