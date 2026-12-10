import { File, Paths } from "expo-file-system";

export const WAV_SAMPLE_RATE = 16000;
/** The microphone turn is limited to 30 s by the server; keep a little more than that. */
export const MAX_REPLAY_BYTES = WAV_SAMPLE_RATE * 2 * 35;

const HEADER_BYTES = 44;

/** Wraps raw PCM (16-bit little-endian, mono, 16 kHz) in a canonical 44-byte WAV (RIFF) header. */
export function pcm16ToWav(
  pcm: ArrayBuffer,
  sampleRate: number = WAV_SAMPLE_RATE,
): ArrayBuffer {
  const bytes = pcm.byteLength - (pcm.byteLength % 2);
  const out = new ArrayBuffer(HEADER_BYTES + bytes);
  const view = new DataView(out);
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++)
      view.setUint8(offset + i, text.charCodeAt(i));
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + bytes, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  ascii(36, "data");
  view.setUint32(40, bytes, true);
  new Uint8Array(out, HEADER_BYTES).set(new Uint8Array(pcm, 0, bytes));
  return out;
}

/** Writes the WAV to the app cache and returns its file:// URI. */
export async function saveWavToCache(
  name: string,
  pcm: ArrayBuffer,
): Promise<string> {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(new Uint8Array(pcm16ToWav(pcm)));
  return file.uri;
}

/** Best-effort removal of a cached WAV. */
export function removeCachedFile(uri: string | null | undefined) {
  if (!uri) return;
  try {
    new File(uri).delete();
  } catch {
    /* the cache is cleaned by the OS anyway */
  }
}
