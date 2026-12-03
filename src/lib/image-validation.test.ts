import { describe, expect, it } from "vitest";
import { detectSafeImageFormat } from "./image-validation";

describe("detectSafeImageFormat", () => {
  it("detects valid JPEG, PNG, and WEBP magic bytes", () => {
    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    expect(detectSafeImageFormat(jpeg)).toEqual({
      mime: "image/jpeg",
      ext: "jpg",
    });

    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
    ]);
    expect(detectSafeImageFormat(png)).toEqual({
      mime: "image/png",
      ext: "png",
    });

    const webp = Buffer.from("RIFF\x00\x00\x00\x00WEBP", "binary");
    expect(detectSafeImageFormat(webp)).toEqual({
      mime: "image/webp",
      ext: "webp",
    });
  });

  it("rejects SVG, HTML payloads, and short buffers", () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(detectSafeImageFormat(svg, { allowGif: true })).toBeNull();

    const html = Buffer.from("<!DOCTYPE html><html><body>evil</body></html>");
    expect(detectSafeImageFormat(html)).toBeNull();

    expect(detectSafeImageFormat(Buffer.from([0xff, 0xd8]))).toBeNull();
  });

  it("only allows GIF when allowGif is enabled", () => {
    const gif = Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00", "binary");
    expect(detectSafeImageFormat(gif)).toBeNull();
    expect(detectSafeImageFormat(gif, { allowGif: true })).toEqual({
      mime: "image/gif",
      ext: "gif",
    });
  });
});

