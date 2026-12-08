import { backend, isTauriRuntime } from "../bridge";

/**
 * Screen media loader and animated GIF decoder for EasySMX X20 Pro 160x80 LCD.
 * Supports static PNG/JPG/WebP and multi-frame animated GIFs with full transform rendering
 * and RGBA frame extraction for LT165 White Flash Mode uploads.
 */

export interface DecodedScreenFrame {
  source: CanvasImageSource;
  width: number;
  height: number;
  delayMs: number;
  close?: () => void;
}

export interface DecodedScreenMedia {
  url: string;
  isAnimated: boolean;
  frames: DecodedScreenFrame[];
  defaultDelayMs: number;
  dispose: () => void;
}

export interface ScreenRenderParams {
  fitMode: "fill" | "fit";
  rotationDeg: number;
  zoom: number;
  panX: number;
  panY: number;
  brightness: number;
  contrast: number;
}

function isGifHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 6) return false;
  return (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  );
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode screen image"));
    img.src = src;
  });
}

function decodeDataUriBytes(dataUri: string): { bytes: Uint8Array; mime: string } {
  const commaIdx = dataUri.indexOf(",");
  if (commaIdx < 0) {
    throw new Error("Invalid data URI");
  }
  const header = dataUri.slice(5, commaIdx);
  const mime = header.split(";")[0] || "application/octet-stream";
  const payload = dataUri.slice(commaIdx + 1);
  if (/;base64/i.test(header)) {
    const bin = atob(payload);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return { bytes, mime };
  }
  const decoded = decodeURIComponent(payload);
  const bytes = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i += 1) {
    bytes[i] = decoded.charCodeAt(i);
  }
  return { bytes, mime };
}

async function fetchMediaBytes(url: string): Promise<{ bytes: Uint8Array; mime: string }> {
  if (url.startsWith("data:")) {
    return decodeDataUriBytes(url);
  }
  // In Tauri desktop runtime, fetch remote HTTPS Workshop assets natively in Rust so
  // WebView2 CORS / mixed-origin fetch policies can never block GIF or image decoding.
  if (isTauriRuntime() && /^https?:\/\//i.test(url)) {
    try {
      const dataUri = await backend.fetchScreenAssetDataUri(url);
      if (dataUri.startsWith("data:")) {
        return decodeDataUriBytes(dataUri);
      }
    } catch {
      // Fall through to browser fetch as secondary path
    }
  }
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Asset fetch failed (${res.status})`);
  }
  const mime = res.headers.get("content-type") || "";
  const buf = await res.arrayBuffer();
  return { bytes: new Uint8Array(buf), mime };
}

/**
 * Loads a static image or animated GIF URL (data URL, blob URL, or HTTPS Workshop asset)
 * into clean drawable frames without CORS canvas tainting.
 */
export async function loadScreenMedia(url: string): Promise<DecodedScreenMedia> {
  const trimmed = url.trim();
  const { bytes, mime } = await fetchMediaBytes(trimmed);
  const gif = isGifHeader(bytes) || mime.toLowerCase().includes("image/gif");

  // Prefer Chromium/WebView2 ImageDecoder for lossless multi-frame GIF playback and flashing
  const ImageDecoderCtor = (globalThis as unknown as {
    ImageDecoder?: new (init: { data: BufferSource; type: string }) => {
      tracks: { ready: Promise<void>; selectedTrack?: { frameCount: number } | null };
      decode: (opts: { frameIndex: number }) => Promise<{
        image: VideoFrame & {
          displayWidth: number;
          displayHeight: number;
          duration?: number | null;
          close: () => void;
        };
      }>;
      close: () => void;
    };
  }).ImageDecoder;

  if (gif && typeof ImageDecoderCtor === "function") {
    try {
      const ownedBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const decoder = new ImageDecoderCtor({ data: ownedBuf, type: "image/gif" });
      await decoder.tracks.ready;
      const count = Math.min(Math.max(1, decoder.tracks.selectedTrack?.frameCount ?? 1), 160);
      const frames: DecodedScreenFrame[] = [];
      let delaySum = 0;

      for (let idx = 0; idx < count; idx += 1) {
        const decoded = await decoder.decode({ frameIndex: idx });
        const vf = decoded.image;
        const bitmap = await createImageBitmap(vf);
        const delayMs =
          typeof vf.duration === "number" && vf.duration > 0
            ? Math.max(20, Math.round(vf.duration / 1000))
            : 80;
        vf.close();
        delaySum += delayMs;
        frames.push({
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          delayMs,
          close: () => bitmap.close(),
        });
      }
      decoder.close();

      if (frames.length > 0) {
        const avgDelay = Math.max(20, Math.round(delaySum / frames.length));
        return {
          url: trimmed,
          isAnimated: frames.length > 1,
          frames,
          defaultDelayMs: avgDelay,
          dispose: () => {
            for (const f of frames) {
              try {
                f.close?.();
              } catch {
                // ignore
              }
            }
          },
        };
      }
    } catch {
      // Fall back to standard Blob object URL image below
    }
  }

  const blob = new Blob([bytes as unknown as BlobPart], {
    type: mime || (gif ? "image/gif" : "image/png"),
  });
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await loadHtmlImage(objectUrl);
    return {
      url: trimmed,
      isAnimated: false,
      frames: [
        {
          source: img,
          width: img.naturalWidth || img.width || 160,
          height: img.naturalHeight || img.height || 80,
          delayMs: 100,
        },
      ],
      defaultDelayMs: 100,
      dispose: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export function drawScreenFrame(
  ctx: CanvasRenderingContext2D,
  frame: DecodedScreenFrame,
  params: ScreenRenderParams
): void {
  ctx.save();
  ctx.fillStyle = "#040812";
  ctx.fillRect(0, 0, 160, 80);
  ctx.translate(80 + params.panX, 40 + params.panY);
  ctx.rotate((params.rotationDeg * Math.PI) / 180);
  ctx.scale(params.zoom, params.zoom);
  ctx.filter = `brightness(${100 + params.brightness}%) contrast(${Math.round(params.contrast * 100)}%)`;
  const fw = Math.max(1, frame.width);
  const fh = Math.max(1, frame.height);
  const ratio =
    params.fitMode === "fill" ? Math.max(160 / fw, 80 / fh) : Math.min(160 / fw, 80 / fh);
  const dw = fw * ratio;
  const dh = fh * ratio;
  ctx.drawImage(frame.source, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

export function extractScreenAnimationRgbaFrames(
  media: DecodedScreenMedia,
  params: ScreenRenderParams,
  maxFrames = 120
): { frames: number[][]; delayMs: number } {
  const off = document.createElement("canvas");
  off.width = 160;
  off.height = 80;
  const ctx = off.getContext("2d");
  if (!ctx) return { frames: [], delayMs: 100 };

  const step = media.frames.length > maxFrames ? Math.ceil(media.frames.length / maxFrames) : 1;
  const out: number[][] = [];
  for (let i = 0; i < media.frames.length; i += step) {
    drawScreenFrame(ctx, media.frames[i], params);
    const img = ctx.getImageData(0, 0, 160, 80);
    out.push(Array.from(img.data));
  }
  const delayMs = Math.max(20, Math.min(2550, Math.round(media.defaultDelayMs * step)));
  return { frames: out, delayMs };
}
