/**
 * Official GameSir Connect share-code codec (`GAMESIR:...`).
 *
 * Format verified against MIT-licensed `KerbalSpace/gamesir-connect-codec`:
 *   `GAMESIR:` + base64( AES-256-CBC( PKCS7( base64( gzip( JSON ) ) ) ) )
 *   Key/IV derived via OpenSSL EVP_BytesToKey(MD5, password="SZHJC", no salt) -> 32-byte key + 16-byte IV.
 */

const GAMESIR_PREFIX = "GAMESIR:";
const GAMESIR_PASSWORD = "SZHJC";

// Pure-TS RFC 1321 MD5 (32-bit little-endian, used solely for OpenSSL EVP_BytesToKey compatibility)
function md5Bytes(input: Uint8Array): Uint8Array {
  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  const origLen = input.length;
  const padLen = ((56 - ((origLen + 1) % 64)) + 64) % 64;
  const padded = new Uint8Array(origLen + 1 + padLen + 8);
  padded.set(input, 0);
  padded[origLen] = 0x80;
  const view = new DataView(padded.buffer);
  const bitLen = origLen * 8;
  view.setUint32(padded.length - 8, bitLen >>> 0, true);
  view.setUint32(padded.length - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let offset = 0; offset < padded.length; offset += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(offset + j * 4, true);
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i++) {
      let F: number;
      let g: number;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      const rot = s[i];
      B = (B + (((F << rot) | (F >>> (32 - rot))) >>> 0)) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, a0, true);
  ov.setUint32(4, b0, true);
  ov.setUint32(8, c0, true);
  ov.setUint32(12, d0, true);
  return out;
}

function evpBytesToKey(password: string): { key: Uint8Array; iv: Uint8Array } {
  const pw = new TextEncoder().encode(password);
  const acc: number[] = [];
  let prev = new Uint8Array(0);
  while (acc.length < 48) {
    const combined = new Uint8Array(prev.length + pw.length);
    combined.set(prev, 0);
    combined.set(pw, prev.length);
    prev = md5Bytes(combined);
    for (const b of prev) acc.push(b);
  }
  return {
    key: new Uint8Array(acc.slice(0, 32)),
    iv: new Uint8Array(acc.slice(32, 48)),
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, "");
  const padded = clean + "=".repeat((4 - (clean.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function gzipCompress(data: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream("gzip");
  const readPromise = new Response(cs.readable).arrayBuffer();
  const writer = cs.writable.getWriter();
  await writer.write(data as unknown as BufferSource);
  await writer.close();
  const buf = await readPromise;
  return new Uint8Array(buf);
}

async function gzipDecompress(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("gzip");
  const readPromise = new Response(ds.readable).arrayBuffer();
  const writer = ds.writable.getWriter();
  await writer.write(data as unknown as BufferSource);
  await writer.close();
  const buf = await readPromise;
  return new Uint8Array(buf);
}

export async function encodeGameSirConnectCode(packet: Record<string, unknown>): Promise<string> {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(packet));
  const gz = await gzipCompress(jsonBytes);
  const innerB64Bytes = new TextEncoder().encode(bytesToBase64(gz));
  const { key, iv } = evpBytesToKey(GAMESIR_PASSWORD);
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key as unknown as BufferSource,
    { name: "AES-CBC" },
    false,
    ["encrypt"]
  );
  const ct = await crypto.subtle.encrypt(
    { name: "AES-CBC", iv: iv as unknown as BufferSource },
    cryptoKey,
    innerB64Bytes as unknown as BufferSource
  );
  return `${GAMESIR_PREFIX}${bytesToBase64(new Uint8Array(ct))}`;
}

export async function decodeGameSirConnectCode(code: string): Promise<Record<string, unknown> | null> {
  try {
    const trimmed = code.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith("GS1.") || trimmed.startsWith("GS2.")) {
      let b64 = trimmed.slice(4).replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4 !== 0) b64 += "=";
      const json = decodeURIComponent(escape(atob(b64)));
      return JSON.parse(json) as Record<string, unknown>;
    }
    const rawB64 = trimmed.startsWith(GAMESIR_PREFIX)
      ? trimmed.slice(GAMESIR_PREFIX.length).trim()
      : trimmed;
    const ct = base64ToBytes(rawB64);
    const { key, iv } = evpBytesToKey(GAMESIR_PASSWORD);
    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      key as unknown as BufferSource,
      { name: "AES-CBC" },
      false,
      ["decrypt"]
    );
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-CBC", iv: iv as unknown as BufferSource },
      cryptoKey,
      ct as unknown as BufferSource
    );
    const innerB64 = new TextDecoder().decode(new Uint8Array(plainBuf));
    const gzBytes = base64ToBytes(innerB64);
    const jsonBytes = await gzipDecompress(gzBytes);
    return JSON.parse(new TextDecoder().decode(jsonBytes)) as Record<string, unknown>;
  } catch {
    return null;
  }
}
