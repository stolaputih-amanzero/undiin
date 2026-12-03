export type DetectedAudioFormat = {
  ext: "mp3" | "wav" | "ogg" | "m4a";
  mime: string;
};

/**
 * Validates audio files by inspecting binary magic bytes so spoofed
 * extensions/MIME types are rejected. Supports MP3, WAV, OGG, and M4A/AAC.
 */
export function detectSafeAudioFormat(
  buffer: Buffer,
): DetectedAudioFormat | null {
  if (buffer.length < 12) return null;

  // MP3 with ID3v2 tag ("ID3")
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) {
    return { ext: "mp3", mime: "audio/mpeg" };
  }

  // Raw MP3 frame sync (0xFF followed by 0xE0..0xFF MPEG audio frame header)
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) {
    return { ext: "mp3", mime: "audio/mpeg" };
  }

  // WAV ("RIFF" .... "WAVE")
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x41 &&
    buffer[10] === 0x56 &&
    buffer[11] === 0x45
  ) {
    return { ext: "wav", mime: "audio/wav" };
  }

  // OGG ("OggS")
  if (
    buffer[0] === 0x4f &&
    buffer[1] === 0x67 &&
    buffer[2] === 0x67 &&
    buffer[3] === 0x53
  ) {
    return { ext: "ogg", mime: "audio/ogg" };
  }

  // M4A / MP4 audio ("ftyp" at byte offset 4)
  if (
    buffer[4] === 0x66 &&
    buffer[5] === 0x74 &&
    buffer[6] === 0x79 &&
    buffer[7] === 0x70
  ) {
    return { ext: "m4a", mime: "audio/mp4" };
  }

  return null;
}

