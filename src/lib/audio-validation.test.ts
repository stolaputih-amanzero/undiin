import { describe, expect, it } from "vitest";
import { detectSafeAudioFormat } from "./audio-validation";

describe("detectSafeAudioFormat", () => {
  it("detects MP3 with ID3 header and raw MPEG frame sync", () => {
    const id3 = Buffer.from([
      0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    ]);
    expect(detectSafeAudioFormat(id3)).toEqual({
      ext: "mp3",
      mime: "audio/mpeg",
    });

    const rawMp3 = Buffer.from([
      0xff, 0xfb, 0x90, 0x64, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    ]);
    expect(detectSafeAudioFormat(rawMp3)).toEqual({
      ext: "mp3",
      mime: "audio/mpeg",
    });
  });

  it("detects WAV, OGG, and M4A headers and rejects non-audio payloads", () => {
    const wav = Buffer.from("RIFF\x24\x00\x00\x00WAVEfmt ", "binary");
    expect(detectSafeAudioFormat(wav)).toEqual({
      ext: "wav",
      mime: "audio/wav",
    });

    const ogg = Buffer.from("OggS\x00\x02\x00\x00\x00\x00\x00\x00", "binary");
    expect(detectSafeAudioFormat(ogg)).toEqual({
      ext: "ogg",
      mime: "audio/ogg",
    });

    const m4a = Buffer.from("\x00\x00\x00\x20ftypM4A ", "binary");
    expect(detectSafeAudioFormat(m4a)).toEqual({
      ext: "m4a",
      mime: "audio/mp4",
    });

    expect(detectSafeAudioFormat(Buffer.from("<script>alert(1)</script>"))).toBeNull();
  });
});

