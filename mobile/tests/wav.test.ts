import { describe, expect, it, jest } from "@jest/globals";

const mockWrite = jest.fn<(data: Uint8Array) => Promise<void>>(
  async () => undefined,
);
jest.mock("expo-file-system", () => ({
  Paths: { cache: "file:///cache/" },
  File: class {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = parts.join("");
    }
    create() {}
    write(data: Uint8Array) {
      return mockWrite(data);
    }
    delete() {}
  },
}));

const { pcm16ToWav, saveWavToCache } =
  require("../src/audio/wav") as typeof import("../src/audio/wav");

const ascii = (view: DataView, at: number, n: number) =>
  String.fromCharCode(
    ...Array.from({ length: n }, (_, i) => view.getUint8(at + i)),
  );

describe("pcm16ToWav", () => {
  const pcm = new Int16Array([1, -2, 3, 32767]).buffer;
  const wav = pcm16ToWav(pcm);
  const v = new DataView(wav);
  it("writes a 44-byte RIFF/WAVE header for 16 kHz mono 16-bit PCM", () => {
    expect(wav.byteLength).toBe(44 + 8);
    expect(ascii(v, 0, 4)).toBe("RIFF");
    expect(v.getUint32(4, true)).toBe(36 + 8);
    expect(ascii(v, 8, 4)).toBe("WAVE");
    expect(ascii(v, 12, 4)).toBe("fmt ");
    expect(v.getUint32(16, true)).toBe(16);
    expect(v.getUint16(20, true)).toBe(1); // PCM
    expect(v.getUint16(22, true)).toBe(1); // mono
    expect(v.getUint32(24, true)).toBe(16000);
    expect(v.getUint32(28, true)).toBe(32000); // byte rate
    expect(v.getUint16(32, true)).toBe(2); // block align
    expect(v.getUint16(34, true)).toBe(16);
    expect(ascii(v, 36, 4)).toBe("data");
    expect(v.getUint32(40, true)).toBe(8);
  });
  it("keeps the samples after the header", () => {
    expect(v.getInt16(44, true)).toBe(1);
    expect(v.getInt16(46, true)).toBe(-2);
    expect(v.getInt16(50, true)).toBe(32767);
  });
  it("drops a dangling odd byte and handles empty input", () => {
    expect(pcm16ToWav(new Uint8Array([1, 2, 3]).buffer).byteLength).toBe(46);
    const empty = new DataView(pcm16ToWav(new ArrayBuffer(0)));
    expect(empty.byteLength).toBe(44);
    expect(empty.getUint32(40, true)).toBe(0);
  });
});

it("saveWavToCache writes the WAV into the cache folder", async () => {
  const uri = await saveWavToCache("a.wav", new Int16Array([5]).buffer);
  expect(uri).toBe("file:///cache/a.wav");
  const written = mockWrite.mock.calls[0][0];
  expect(written.byteLength).toBe(46);
  expect(String.fromCharCode(...written.slice(0, 4))).toBe("RIFF");
});
