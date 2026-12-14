import type { AudioStreamBuffer } from "expo-audio";
export function mono16k(buffer: AudioStreamBuffer): ArrayBuffer {
  if (buffer.sampleRate === 16000 && buffer.channels === 1) return buffer.data;
  const input = new Int16Array(buffer.data);
  const count = Math.floor(
    ((input.length / buffer.channels) * 16000) / buffer.sampleRate,
  );
  const out = new Int16Array(count);
  for (let i = 0; i < count; i++) {
    const frame = Math.floor((i * buffer.sampleRate) / 16000);
    let sum = 0;
    for (let c = 0; c < buffer.channels; c++)
      sum += input[frame * buffer.channels + c] || 0;
    out[i] = Math.round(sum / buffer.channels);
  }
  return out.buffer;
}
export function base64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let result = "";
  for (let i = 0; i < bytes.length; i += 8192)
    result += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(result);
}
export function joinPcm(chunks: ArrayBuffer[]) {
  const out = new Uint8Array(chunks.reduce((sum, c) => sum + c.byteLength, 0));
  let offset = 0;
  for (const c of chunks) {
    out.set(new Uint8Array(c), offset);
    offset += c.byteLength;
  }
  return out.buffer;
}
export function fromBase64(text: string) {
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes.buffer;
}
