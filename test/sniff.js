"use strict";
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { MIMEType, computedMIMEType } = require("..");

// Try to import Node.js built-in MIMEType (available in Node v22+)
let NodeMIMEType = null;
try {
  NodeMIMEType = require("node:util").MIMEType;
} catch {
  // Not available in this Node version
}

// Helper to create Uint8Array from byte values
function bytes(...values) {
  return new Uint8Array(values);
}

// Helper to create Uint8Array from string
function stringBytes(str) {
  return new TextEncoder().encode(str);
}

describe("image sniffing", () => {
  it("should detect PNG", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    assert.equal(computedMIMEType(png).essence, "image/png");
  });

  it("should detect JPEG", () => {
    const jpeg = bytes(0xff, 0xd8, 0xff);
    assert.equal(computedMIMEType(jpeg).essence, "image/jpeg");
  });

  it("should detect GIF87a", () => {
    const gif = bytes(0x47, 0x49, 0x46, 0x38, 0x37, 0x61);
    assert.equal(computedMIMEType(gif).essence, "image/gif");
  });

  it("should detect GIF89a", () => {
    const gif = bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61);
    assert.equal(computedMIMEType(gif).essence, "image/gif");
  });

  it("should detect BMP", () => {
    const bmp = bytes(0x42, 0x4d);
    assert.equal(computedMIMEType(bmp).essence, "image/bmp");
  });

  it("should detect ICO", () => {
    const ico = bytes(0x00, 0x00, 0x01, 0x00);
    assert.equal(computedMIMEType(ico).essence, "image/x-icon");
  });
});

describe("audio/video sniffing", () => {
  it("should detect MP3 with ID3", () => {
    const mp3 = bytes(0x49, 0x44, 0x33);
    assert.equal(computedMIMEType(mp3).essence, "audio/mpeg");
  });

  it("should detect OGG", () => {
    const ogg = bytes(0x4f, 0x67, 0x67, 0x53, 0x00);
    assert.equal(computedMIMEType(ogg).essence, "application/ogg");
  });

  it("should require the trailing NUL in the Ogg signature", () => {
    assert.equal(computedMIMEType(stringBytes("OggS")).essence, "text/plain");
  });

  it("should detect MIDI", () => {
    const midi = bytes(0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06);
    assert.equal(computedMIMEType(midi).essence, "audio/midi");
  });
});

describe("archive sniffing", () => {
  it("should detect ZIP", () => {
    const zip = bytes(0x50, 0x4b, 0x03, 0x04);
    assert.equal(computedMIMEType(zip).essence, "application/zip");
  });

  it("should detect GZIP", () => {
    const gzip = bytes(0x1f, 0x8b, 0x08);
    assert.equal(computedMIMEType(gzip).essence, "application/x-gzip");
  });

  it("should detect RAR", () => {
    const rar = bytes(0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x00);
    assert.equal(computedMIMEType(rar).essence, "application/x-rar-compressed");
  });
});

describe("text/binary distinction", () => {
  it("should detect plain text", () => {
    const text = stringBytes("Hello, world!");
    assert.equal(computedMIMEType(text).essence, "text/plain");
  });

  it("should detect binary data", () => {
    for (const byte of [0x00, 0x08, 0x0b, 0x0e, 0x1a, 0x1c, 0x1f]) {
      const binary = bytes(0x41, byte);
      assert.equal(
        computedMIMEType(binary).essence,
        "application/octet-stream",
        `Byte 0x${byte.toString(16)}`,
      );
    }
  });

  it("should treat a BOM as text even when binary bytes follow", () => {
    for (const bom of [
      [0xef, 0xbb, 0xbf],
      [0xfe, 0xff],
      [0xff, 0xfe],
    ]) {
      const resource = bytes(...bom, 0x41, 0x00);
      assert.equal(
        computedMIMEType(resource).essence,
        "text/plain",
        `BOM ${bom} without a supplied type`,
      );
      const result = computedMIMEType(resource, { contentTypeHeader: "text/plain" });
      assert.equal(result.essence, "text/plain", `BOM ${bom} with the Apache check`);
    }
  });
});

describe("scriptable types (HTML, XML, PDF)", () => {
  it("should detect HTML when no supplied type", () => {
    const html = stringBytes("<html>");
    assert.equal(computedMIMEType(html).essence, "text/html");
  });

  it("should accept only space and > as HTML tag-terminating bytes", () => {
    const prefixes = [
      "<!doctype html",
      "<HtMl",
      "<head",
      "<script",
      "<iframe",
      "<h1",
      "<div",
      "<font",
      "<table",
      "<a",
      "<style",
      "<title",
      "<b",
      "<body",
      "<br",
      "<p",
      "<!--",
    ];
    for (const prefix of prefixes) {
      const start = stringBytes(`  ${prefix}`);
      assert.equal(computedMIMEType(start).essence, "text/plain", prefix);
      for (let byte = 0; byte <= 0xff; ++byte) {
        const result = computedMIMEType(bytes(...start, byte));
        assert.equal(
          result.isHTML(),
          byte === 0x20 || byte === 0x3e,
          `${prefix} followed by 0x${byte.toString(16)}`,
        );
      }
    }
  });

  it("should detect XML when no supplied type", () => {
    const xml = stringBytes("<?xml version='1.0'?>");
    assert.equal(computedMIMEType(xml).essence, "text/xml");
  });

  it("should detect PDF when no supplied type", () => {
    const pdf = stringBytes("%PDF-1.4");
    assert.equal(computedMIMEType(pdf).essence, "application/pdf");
  });
});

describe("supplied MIME type handling", () => {
  it("should return HTML type without sniffing", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    assert.equal(computedMIMEType(png, { contentTypeHeader: "text/html" }).essence, "text/html");
  });

  it("should return text/xml type without sniffing", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    assert.equal(computedMIMEType(png, { contentTypeHeader: "text/xml" }).essence, "text/xml");
  });

  it("should return application/xml type without sniffing", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    const result = computedMIMEType(png, { contentTypeHeader: "application/xml" });
    assert.equal(result.essence, "application/xml");
  });

  it("should return +xml type without sniffing", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    const result = computedMIMEType(png, { contentTypeHeader: "image/svg+xml" });
    assert.equal(result.essence, "image/svg+xml");
  });

  it("should not treat image/xml as XML MIME type", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    // "image/xml" is NOT an XML MIME type per spec - only text/xml, application/xml, and +xml are
    // Since it's an image type, it should be sniffed and return "image/png"
    assert.equal(computedMIMEType(png, { contentTypeHeader: "image/xml" }).essence, "image/png");
  });

  it("should sniff when supplied type is unknown/unknown", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    assert.equal(
      computedMIMEType(png, { contentTypeHeader: "unknown/unknown" }).essence,
      "image/png",
    );
  });

  it("should sniff when supplied type is application/unknown", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    const result = computedMIMEType(png, { contentTypeHeader: "application/unknown" });
    assert.equal(result.essence, "image/png");
  });
});

describe("noSniff flag", () => {
  it("should respect noSniff and return supplied type", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    const result = computedMIMEType(png, { contentTypeHeader: "text/plain", noSniff: true });
    assert.equal(result.essence, "text/plain");
  });

  it("should still sniff when noSniff is set but type is unknown", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    // noSniff doesn't prevent sniffing for unknown types - it only affects sniff-scriptable
    const result = computedMIMEType(png, { contentTypeHeader: "unknown/unknown", noSniff: true });
    assert.equal(result.essence, "image/png");
  });

  it("should not sniff scriptable types when noSniff is set and type is unknown", () => {
    const html = stringBytes("<html>");
    // With unknown type and noSniff, sniff-scriptable is false, so HTML won't be detected
    const result = computedMIMEType(html, { contentTypeHeader: "unknown/unknown", noSniff: true });
    assert.equal(result.essence, "text/plain");
  });

  it("should preserve a supplied HTML type with noSniff", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    const result = computedMIMEType(png, { contentTypeHeader: "text/html", noSniff: true });
    assert.equal(result.essence, "text/html");
  });

  it("should preserve a supplied XML type with noSniff", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    const result = computedMIMEType(png, { contentTypeHeader: "application/xml", noSniff: true });
    assert.equal(result.essence, "application/xml");
  });
});

describe("Apache bug handling", () => {
  it("should return plain text without the supplied charset after the Apache check", () => {
    const result = computedMIMEType(stringBytes("Hello, world!"), {
      contentTypeHeader: "text/plain; charset=UTF-8",
    });
    assert.equal(result.toString(), "text/plain");
  });

  it("should apply the Apache bug check to both text/plain strings and MIMEType objects", () => {
    for (const contentTypeHeader of ["text/plain", new MIMEType("text/plain")]) {
      const result = computedMIMEType(bytes(0x00), { contentTypeHeader });
      assert.equal(result.essence, "application/octet-stream");
    }
  });

  it("should stringify the header once and check its exact spelling before parsing", () => {
    let calls = 0;
    const contentTypeHeader = {
      toString() {
        ++calls;
        return "text/plain; charset=UTF-8";
      },
    };
    const result = computedMIMEType(bytes(0x00), { contentTypeHeader });
    assert.equal(calls, 1);
    assert.equal(result.essence, "application/octet-stream");
  });

  it("should skip the Apache bug check for a header that only matches after parsing", () => {
    const result = computedMIMEType(bytes(0x00), { contentTypeHeader: "TEXT/PLAIN" });
    assert.equal(result.essence, "text/plain");
  });

  it("should apply the Apache check to both listed spellings of ISO-8859-1", () => {
    for (const charset of ["ISO-8859-1", "iso-8859-1"]) {
      const result = computedMIMEType(bytes(0x00), {
        contentTypeHeader: `text/plain; charset=${charset}`,
      });
      assert.equal(result.essence, "application/octet-stream");
    }
  });

  it("should not apply Apache bug for other text types", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    // text/csv is not an Apache bug value, so it goes through normal sniffing
    assert.equal(computedMIMEType(png, { contentTypeHeader: "text/csv" }).essence, "text/csv");
  });
});

describe("image type sniffing with supplied type", () => {
  it("should sniff image content when supplied type is image/*", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    assert.equal(computedMIMEType(png, { contentTypeHeader: "image/gif" }).essence, "image/png");
  });

  it("should return supplied image type when content doesn't match known signatures", () => {
    const unknown = bytes(0x00, 0x00, 0x00, 0x00);
    assert.equal(
      computedMIMEType(unknown, { contentTypeHeader: "image/gif" }).essence,
      "image/gif",
    );
  });
});

describe("isSupported predicate", () => {
  it("should skip sniffing for unsupported image types", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    const result = computedMIMEType(png, {
      contentTypeHeader: "image/webp",
      isSupported: () => false,
    });
    assert.equal(result.essence, "image/webp");
  });

  it("should sniff for supported image types", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    const result = computedMIMEType(png, {
      contentTypeHeader: "image/webp",
      isSupported: (mimeType) => mimeType.subtype === "webp",
    });
    assert.equal(result.essence, "image/png");
  });
});

describe("providedType option", () => {
  it("should ignore providedType even when the Content-Type header is empty", () => {
    const result = computedMIMEType(bytes(0x00), {
      contentTypeHeader: "",
      providedType: {
        toString() {
          assert.fail("The unused providedType should not be stringified");
        },
      },
    });
    assert.equal(result.essence, "application/octet-stream");
  });

  it("should sniff image content for providedType", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    assert.equal(computedMIMEType(png, { providedType: "image/gif" }).essence, "image/png");
  });

  it("should not check Apache bug for providedType", () => {
    const result = computedMIMEType(bytes(0x00), { providedType: "text/plain" });
    assert.equal(result.essence, "text/plain");
  });

  it("should return providedType when content doesn't match any signature", () => {
    const unknown = bytes(0x00, 0x00, 0x00, 0x00);
    assert.equal(computedMIMEType(unknown, { providedType: "text/css" }).essence, "text/css");
  });

  it("should return providedType image type when content doesn't match image signatures", () => {
    const unknown = bytes(0x00, 0x00, 0x00, 0x00);
    assert.equal(computedMIMEType(unknown, { providedType: "image/gif" }).essence, "image/gif");
  });
});

describe("MIME type input formats", () => {
  describe("contentTypeHeader", () => {
    it("should accept a string", () => {
      const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
      const result = computedMIMEType(png, { contentTypeHeader: "text/html; charset=utf-8" });
      assert.equal(result.essence, "text/html");
    });

    it("should accept a whatwg-mimetype MIMEType", () => {
      const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
      const mimeType = new MIMEType("text/html; charset=utf-8");
      const result = computedMIMEType(png, { contentTypeHeader: mimeType });
      assert.equal(result.essence, "text/html");
      assert.equal(result.parameters.get("charset"), "utf-8");
    });

    if (NodeMIMEType) {
      it("should accept a Node.js util.MIMEType", () => {
        const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
        const mimeType = new NodeMIMEType("text/html; charset=utf-8");
        const result = computedMIMEType(png, { contentTypeHeader: mimeType });
        assert.equal(result.essence, "text/html");
        // Return type is always whatwg-mimetype, so use .parameters
        assert.equal(result.parameters.get("charset"), "utf-8");
      });
    }
  });

  describe("providedType", () => {
    it("should accept a string", () => {
      const unknown = bytes(0x00, 0x00, 0x00, 0x00);
      const result = computedMIMEType(unknown, { providedType: "text/css; charset=utf-8" });
      assert.equal(result.essence, "text/css");
    });

    it("should accept a whatwg-mimetype MIMEType", () => {
      const unknown = bytes(0x00, 0x00, 0x00, 0x00);
      const mimeType = new MIMEType("text/css; charset=utf-8");
      const result = computedMIMEType(unknown, { providedType: mimeType });
      assert.equal(result.essence, "text/css");
      assert.equal(result.parameters.get("charset"), "utf-8");
    });

    if (NodeMIMEType) {
      it("should accept a Node.js util.MIMEType", () => {
        const unknown = bytes(0x00, 0x00, 0x00, 0x00);
        const mimeType = new NodeMIMEType("text/css; charset=utf-8");
        const result = computedMIMEType(unknown, { providedType: mimeType });
        assert.equal(result.essence, "text/css");
        // Return type is always whatwg-mimetype, so use .parameters
        assert.equal(result.parameters.get("charset"), "utf-8");
      });
    }
  });
});

describe("input canonicalization", () => {
  it("should lowercase type and subtype", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    const result = computedMIMEType(png, { contentTypeHeader: "TEXT/HTML" });
    assert.equal(result.type, "text");
    assert.equal(result.subtype, "html");
    assert.equal(result.essence, "text/html");
  });

  it("should lowercase parameter names", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    const result = computedMIMEType(png, { contentTypeHeader: "text/html; CHARSET=utf-8" });
    assert.equal(result.parameters.get("charset"), "utf-8");
    const keys = [...result.parameters.keys()];
    assert.deepEqual(keys, ["charset"]);
  });

  it("should handle messy input with multiple semicolons", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    const result = computedMIMEType(png, { contentTypeHeader: "TEXT/html;;;charSET=utf-8" });
    assert.equal(result.essence, "text/html");
    assert.equal(result.parameters.get("charset"), "utf-8");
    assert.equal(result.parameters.size, 1);
  });

  it("should canonicalize providedType input", () => {
    const unknown = bytes(0x00, 0x00, 0x00, 0x00);
    const result = computedMIMEType(unknown, { providedType: "TEXT/CSS; CHARSET=UTF-8" });
    assert.equal(result.essence, "text/css");
    assert.equal(result.parameters.get("charset"), "UTF-8");
  });
});

describe("parameter preservation", () => {
  it("should preserve parameters when returning HTML type", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    const result = computedMIMEType(png, { contentTypeHeader: "text/html; charset=utf-8" });
    assert.equal(result.essence, "text/html");
    assert.equal(result.parameters.get("charset"), "utf-8");
  });

  it("should preserve parameters when returning XML type", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    const result = computedMIMEType(png, { contentTypeHeader: "application/xml; charset=utf-8" });
    assert.equal(result.essence, "application/xml");
    assert.equal(result.parameters.get("charset"), "utf-8");
  });

  it("should preserve the supplied type and parameters with noSniff", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    const contentTypeHeader = "image/gif;foo=bar";
    const result = computedMIMEType(png, { contentTypeHeader, noSniff: true });
    assert.equal(result.toString(), contentTypeHeader);
  });

  it("should preserve parameters when returning supplied type unchanged", () => {
    const unknown = bytes(0x00, 0x00, 0x00, 0x00);
    const result = computedMIMEType(unknown, { contentTypeHeader: "text/css; charset=utf-8" });
    assert.equal(result.essence, "text/css");
    assert.equal(result.parameters.get("charset"), "utf-8");
  });

  it("should preserve parameters from providedType", () => {
    const unknown = bytes(0x00, 0x00, 0x00, 0x00);
    const result = computedMIMEType(unknown, { providedType: "text/css; charset=utf-8" });
    assert.equal(result.essence, "text/css");
    assert.equal(result.parameters.get("charset"), "utf-8");
  });

  it("should not have parameters when sniffing detects a type", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    const result = computedMIMEType(png, { contentTypeHeader: "image/gif;foo=bar" });
    assert.equal(result.essence, "image/png");
    assert.equal(result.parameters.size, 0);
  });
});

describe("resource header truncation", () => {
  it("should inspect exactly the first 1445 bytes of a longer resource", () => {
    const resource = new Uint8Array(1446).fill(0x41);
    resource[1445] = 0x00;
    assert.equal(computedMIMEType(resource).essence, "text/plain");
    resource[1444] = 0x00;
    assert.equal(computedMIMEType(resource).essence, "application/octet-stream");
  });
});

describe("HTML with leading whitespace", () => {
  it("should detect HTML with leading spaces", () => {
    const html = stringBytes("   <html>");
    assert.equal(computedMIMEType(html).essence, "text/html");
  });

  it("should detect HTML with leading tabs and newlines", () => {
    const html = stringBytes("\t\n\r<HTML>");
    assert.equal(computedMIMEType(html).essence, "text/html");
  });

  it("should detect <!DOCTYPE HTML with leading whitespace", () => {
    const html = stringBytes("  <!DOCTYPE HTML ");
    assert.equal(computedMIMEType(html).essence, "text/html");
  });

  it("should detect <HEAD with leading whitespace", () => {
    const html = stringBytes(" <head ");
    assert.equal(computedMIMEType(html).essence, "text/html");
  });

  it("should detect <SCRIPT with leading whitespace", () => {
    const html = stringBytes(" <script ");
    assert.equal(computedMIMEType(html).essence, "text/html");
  });

  it("should detect <BODY with leading whitespace", () => {
    const html = stringBytes("\n<body ");
    assert.equal(computedMIMEType(html).essence, "text/html");
  });

  it("should detect XML with leading whitespace", () => {
    const xml = stringBytes("  <?xml");
    assert.equal(computedMIMEType(xml).essence, "text/xml");
  });
});

describe("MP4 detection", () => {
  it("should match an mp4 prefix in the major brand regardless of the fourth byte", () => {
    const resource = bytes(0, 0, 0, 12, ...stringBytes("ftypmp4X"));
    assert.equal(computedMIMEType(resource).essence, "video/mp4");
  });

  it("should require ftyp before the major brand", () => {
    const resource = bytes(0, 0, 0, 12, ...stringBytes("freemp41"));
    assert.equal(computedMIMEType(resource).essence, "application/octet-stream");
  });

  it("should require all three bytes of the mp4 brand prefix", () => {
    const resource = bytes(0, 0, 0, 12, ...stringBytes("ftypmp3X"));
    assert.equal(computedMIMEType(resource).essence, "application/octet-stream");
  });

  it("should not match isom alone", () => {
    const resource = bytes(0, 0, 0, 12, ...stringBytes("ftypisom"));
    assert.equal(computedMIMEType(resource).essence, "application/octet-stream");
  });

  it("should match an mp4 prefix in a later compatible brand", () => {
    const resource = bytes(0, 0, 0, 24, ...stringBytes("ftypXXXX0000YYYYmp4X"));
    assert.equal(computedMIMEType(resource).essence, "video/mp4");
  });

  it("should reject compatible brands without a lowercase mp4 prefix", () => {
    const resource = bytes(0, 0, 0, 24, ...stringBytes("ftypXXXX0000isomMP41"));
    assert.equal(computedMIMEType(resource).essence, "application/octet-stream");
  });

  it("should skip the minor version and stop at the declared box size", () => {
    const resource = bytes(0, 0, 0, 20, ...stringBytes("ftypXXXXmp41YYYYmp42"));
    assert.equal(computedMIMEType(resource).essence, "application/octet-stream");
  });

  it("should require 12 bytes of input even when the declared box size is smaller", () => {
    const resource = bytes(0, 0, 0, 8, ...stringBytes("ftypmp41"));
    assert.equal(computedMIMEType(resource.subarray(0, 11)).essence, "application/octet-stream");
    assert.equal(computedMIMEType(resource).essence, "video/mp4");
  });

  it("should reject a box size that is not a multiple of four", () => {
    const resource = bytes(0, 0, 0, 13, ...stringBytes("ftypmp41!"));
    assert.equal(computedMIMEType(resource).essence, "application/octet-stream");
  });

  it("should reject a box size larger than the input", () => {
    const resource = bytes(0, 0, 0, 16, ...stringBytes("ftypmp41"));
    assert.equal(computedMIMEType(resource).essence, "application/octet-stream");
  });

  it("should read the box size as an unsigned big-endian integer", () => {
    const resource = bytes(0x80, 0, 0, 12, ...stringBytes("ftypmp41"));
    assert.equal(computedMIMEType(resource).essence, "application/octet-stream");
  });
});

describe("WebM detection", () => {
  it("should detect WebM with EBML header and DocType", () => {
    // EBML header (0x1A 0x45 0xDF 0xA3) + DocType element (0x42 0x82) + vint length + "webm" + extra bytes
    const webm = bytes(
      0x1a,
      0x45,
      0xdf,
      0xa3, // EBML header
      0x42,
      0x82, // DocType element ID
      0x84, // VINT: length = 4 (0x80 | 4)
      0x77,
      0x65,
      0x62,
      0x6d, // "webm"
      0x00,
      0x00,
      0x00,
      0x00, // extra bytes to ensure enough length
    );
    assert.equal(computedMIMEType(webm).essence, "video/webm");
  });

  it("should detect WebM with padded DocType value", () => {
    // WebM with leading 0x00 bytes before "webm"
    const webm = bytes(
      0x1a,
      0x45,
      0xdf,
      0xa3,
      0x42,
      0x82,
      0x86, // VINT: length = 6 (0x80 | 6)
      0x00,
      0x00, // padding
      0x77,
      0x65,
      0x62,
      0x6d, // "webm"
      0x00,
      0x00,
      0x00,
      0x00, // extra bytes
    );
    assert.equal(computedMIMEType(webm).essence, "video/webm");
  });

  it("should require the EBML header even with a valid WebM DocType", () => {
    const resource = bytes(0x1a, 0x45, 0xdf, 0xa2, 0x42, 0x82, 0x84, ...stringBytes("webm"), 0x00);
    assert.equal(computedMIMEType(resource).essence, "application/octet-stream");
  });

  it("should skip both bytes of a two-byte VINT", () => {
    const resource = bytes(
      0x1a,
      0x45,
      0xdf,
      0xa3,
      0x42,
      0x82,
      0x40,
      0x04,
      ...stringBytes("webm"),
      0x00,
    );
    assert.equal(computedMIMEType(resource).essence, "video/webm");
  });

  it("should not detect WebM with too short resource", () => {
    const notWebm = bytes(0x1a, 0x45, 0xdf);
    assert.notEqual(computedMIMEType(notWebm).essence, "video/webm");
  });

  it("should not detect WebM when DocType element is at end of resource (no VINT)", () => {
    // EBML header + DocType element but no room for VINT
    const notWebm = bytes(0x1a, 0x45, 0xdf, 0xa3, 0x42, 0x82);
    assert.notEqual(computedMIMEType(notWebm).essence, "video/webm");
  });

  it("should not detect WebM when VINT indicates length exceeding resource", () => {
    // A 0x00 VINT byte has no leading 1 bit, so parseVint returns 8 (max VINT length).
    // Adding 8 to iter exceeds the resource length, so WebM is not detected.
    const notWebm = bytes(0x1a, 0x45, 0xdf, 0xa3, 0x42, 0x82, 0x00, 0x77, 0x65, 0x62, 0x6d, 0x00);
    assert.notEqual(computedMIMEType(notWebm).essence, "video/webm");
  });

  it("should not detect WebM when not enough bytes after VINT for pattern", () => {
    // EBML header + DocType + valid VINT but resource ends before "webm" can fit
    const notWebm = bytes(0x1a, 0x45, 0xdf, 0xa3, 0x42, 0x82, 0x84, 0x77, 0x65);
    assert.notEqual(computedMIMEType(notWebm).essence, "video/webm");
  });

  it("should stop when exactly four bytes remain after the VINT", () => {
    const resource = bytes(0x1a, 0x45, 0xdf, 0xa3, 0x42, 0x82, 0x84, ...stringBytes("webm"));
    assert.equal(computedMIMEType(resource).essence, "application/octet-stream");
  });

  it("should not detect WebM when DocType value is not 'webm'", () => {
    // EBML header + DocType + valid VINT + wrong content ("matr" not "webm")
    const notWebm = bytes(
      0x1a,
      0x45,
      0xdf,
      0xa3,
      0x42,
      0x82,
      0x84,
      0x6d,
      0x61,
      0x74,
      0x72,
      0x00,
      0x00,
      0x00,
      0x00,
    );
    assert.notEqual(computedMIMEType(notWebm).essence, "video/webm");
  });

  it("should scan for WebM DocType up to and including offset 37", () => {
    for (const offset of [37, 38]) {
      const resource = new Uint8Array(46);
      resource.set([0x1a, 0x45, 0xdf, 0xa3]);
      resource.set([0x42, 0x82, 0x84, ...stringBytes("webm")], offset);
      const expected = offset === 37 ? "video/webm" : "application/octet-stream";
      assert.equal(computedMIMEType(resource).essence, expected);
    }
  });

  it("should not detect WebM when padded zeros push offset beyond available bytes", () => {
    // After VINT, matchPaddedSequence skips 0x00 bytes. If there are many zeros,
    // the offset can exceed the available space for the "webm" pattern.
    // VINT 0x8A means 10 bytes follow. 7 zeros then "web" (3 bytes) - not enough for "webm"
    const notWebm = bytes(
      0x1a,
      0x45,
      0xdf,
      0xa3,
      0x42,
      0x82,
      0x8a,
      0x00,
      0x00,
      0x00,
      0x00,
      0x00,
      0x00,
      0x00,
      0x77,
      0x65,
      0x62,
    );
    assert.notEqual(computedMIMEType(notWebm).essence, "video/webm");
  });
});

describe("MP3 without ID3 detection", () => {
  it("should detect MP3 without ID3 tag (two valid frames)", () => {
    // MP3 frame sync: 0xFF 0xFB (MPEG1 Layer3)
    // We need two consecutive valid frames
    // Frame header: 0xFF 0xFB 0x90 0x00 = MPEG1 Layer3, 128kbps, 44100Hz, no padding
    // Frame size = 144 * 128000 / 44100 = 417 bytes
    const mp3Header = [0xff, 0xfb, 0x90, 0x00];
    const frameSize = 417;
    const mp3 = new Uint8Array(frameSize + 4);
    mp3.set(mp3Header, 0);
    mp3.set(mp3Header, frameSize);
    assert.equal(computedMIMEType(mp3).essence, "audio/mpeg");
  });

  it("should only accept Layer III in the second frame header", () => {
    const mp3 = new Uint8Array(417 + 4);
    mp3.set([0xff, 0xfb, 0x90, 0x00]);
    for (const byte of [0xf9, 0xfb, 0xfd, 0xff]) {
      mp3.set([0xff, byte, 0x90, 0x00], 417);
      const expected = byte === 0xfb ? "audio/mpeg" : "application/octet-stream";
      assert.equal(computedMIMEType(mp3).essence, expected);
    }
  });

  it("should check the sync bits and rate indexes in the second MP3 header", () => {
    const mp3 = new Uint8Array(417 + 4);
    mp3.set([0xff, 0xfb, 0x90, 0x00]);
    for (const [field, header] of [
      ["first sync byte", [0xfe, 0xfb, 0x90, 0x00]],
      ["remaining sync bits", [0xff, 0xdb, 0x90, 0x00]],
      ["bitrate index 15", [0xff, 0xfb, 0xf0, 0x00]],
      ["sample rate index 3", [0xff, 0xfb, 0x9c, 0x00]],
    ]) {
      mp3.set(header, 417);
      assert.equal(computedMIMEType(mp3).essence, "application/octet-stream", field);
    }
  });

  it("should use a scale of 72 for the reserved version bits 01", () => {
    const mp3Header = [0xff, 0xeb, 0x90, 0x00];
    const frameSize = 208;
    const mp3 = new Uint8Array(frameSize + 4);
    mp3.set(mp3Header, 0);
    mp3.set(mp3Header, frameSize);
    assert.equal(computedMIMEType(mp3).essence, "audio/mpeg");
  });
});

describe("audio/video type sniffing with supplied type", () => {
  it("should sniff audio content when supplied type is audio/*", () => {
    const mp3 = bytes(0x49, 0x44, 0x33); // ID3 tag
    const result = computedMIMEType(mp3, { contentTypeHeader: "audio/wav" });
    assert.equal(result.essence, "audio/mpeg");
  });

  it("should sniff video in a subarray when the supplied type is video/*", () => {
    const mp4 = bytes(0xff, 0, 0, 0, 20, ...stringBytes("ftypisom0000mp42")).subarray(1);
    const result = computedMIMEType(mp4, { contentTypeHeader: "video/webm" });
    assert.equal(result.essence, "video/mp4");
  });

  it("should sniff audio when the supplied type is application/ogg", () => {
    const result = computedMIMEType(stringBytes("ID3"), {
      contentTypeHeader: "application/ogg;foo=bar",
    });
    assert.equal(result.toString(), "audio/mpeg");
  });

  it("should detect Ogg when the supplied type is audio/wav", () => {
    const ogg = bytes(0x4f, 0x67, 0x67, 0x53, 0x00);
    const result = computedMIMEType(ogg, { contentTypeHeader: "audio/wav" });
    assert.equal(result.essence, "application/ogg");
  });

  it("should return supplied audio type when content doesn't match signatures", () => {
    const unknown = bytes(0x00, 0x00, 0x00, 0x00);
    const result = computedMIMEType(unknown, { contentTypeHeader: "audio/wav" });
    assert.equal(result.essence, "audio/wav");
  });

  it("should skip audio/video sniffing for unsupported types", () => {
    const ogg = bytes(0x4f, 0x67, 0x67, 0x53, 0x00);
    const result = computedMIMEType(ogg, {
      contentTypeHeader: "audio/wav",
      isSupported: () => false,
    });
    assert.equal(result.essence, "audio/wav");
  });
});

describe("additional audio/video signatures", () => {
  it("should detect AIFF", () => {
    // FORM....AIFF
    const aiff = bytes(
      0x46,
      0x4f,
      0x52,
      0x4d, // "FORM"
      0x01,
      0x02,
      0x03,
      0x04, // size (ignored)
      0x41,
      0x49,
      0x46,
      0x46, // "AIFF"
    );
    assert.equal(computedMIMEType(aiff).essence, "audio/aiff");
  });

  it("should detect AVI", () => {
    // RIFF....AVI
    const avi = bytes(
      0x52,
      0x49,
      0x46,
      0x46, // "RIFF"
      0x01,
      0x02,
      0x03,
      0x04, // size (ignored)
      0x41,
      0x56,
      0x49,
      0x20, // "AVI "
    );
    assert.equal(computedMIMEType(avi).essence, "video/avi");
  });

  it("should detect WAV", () => {
    // RIFF....WAVE
    const wav = bytes(
      0x52,
      0x49,
      0x46,
      0x46, // "RIFF"
      0x01,
      0x02,
      0x03,
      0x04, // size (ignored)
      0x57,
      0x41,
      0x56,
      0x45, // "WAVE"
    );
    assert.equal(computedMIMEType(wav).essence, "audio/wave");
  });

  it("should detect WebP", () => {
    // RIFF....WEBPVP
    const webp = bytes(
      0x52,
      0x49,
      0x46,
      0x46, // "RIFF"
      0x01,
      0x02,
      0x03,
      0x04, // size (ignored)
      0x57,
      0x45,
      0x42,
      0x50, // "WEBP"
      0x56,
      0x50, // "VP"
    );
    assert.equal(computedMIMEType(webp).essence, "image/webp");
  });

  it("should detect CUR (cursor) as image/x-icon", () => {
    const cur = bytes(0x00, 0x00, 0x02, 0x00);
    assert.equal(computedMIMEType(cur).essence, "image/x-icon");
  });
});

describe("PostScript detection", () => {
  it("should detect PostScript", () => {
    const ps = stringBytes("%!PS-Adobe-");
    assert.equal(computedMIMEType(ps).essence, "application/postscript");
  });
});

describe("sniffing when type is */*", () => {
  it("should sniff when supplied type is */*", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    const result = computedMIMEType(png, { contentTypeHeader: "*/*" });
    assert.equal(result.essence, "image/png");
  });
});

describe("MP3 edge cases", () => {
  it("should detect MP3 with padding bit set", () => {
    // Frame header with padding: 0xFF 0xFB 0x92 0x00 = MPEG1 Layer3, 128kbps, 44100Hz, padding
    // Frame size = 144 * 128000 / 44100 + 1 = 418 bytes
    const mp3Header = [0xff, 0xfb, 0x92, 0x00];
    const frameSize = 418;
    const mp3 = new Uint8Array(frameSize + 4);
    mp3.set(mp3Header, 0);
    mp3.set(mp3Header, frameSize);
    assert.equal(computedMIMEType(mp3).essence, "audio/mpeg");
  });

  it("should use the unadjusted frequency for MPEG-2 and MPEG-2.5 frame sizes", () => {
    // Both headers use the table frequency of 44100 Hz for the frame size calculation.
    const frameSize = 104;
    for (const byte of [0xf3, 0xe3]) {
      const mp3Header = [0xff, byte, 0x40, 0x00];
      const mp3 = new Uint8Array(frameSize + 4);
      mp3.set(mp3Header, 0);
      mp3.set(mp3Header, frameSize);
      assert.equal(computedMIMEType(mp3).essence, "audio/mpeg");
    }
  });

  it("should not detect MP3 when second frame header is invalid", () => {
    // Valid first frame but second frame doesn't match
    const mp3Header = [0xff, 0xfb, 0x90, 0x00];
    const frameSize = 417;
    const mp3 = new Uint8Array(frameSize + 4);
    mp3.set(mp3Header, 0);
    // Don't set a valid header at frameSize - leave as zeros
    assert.notEqual(computedMIMEType(mp3).essence, "audio/mpeg");
  });

  it("should not detect MP3 when frame size is too small", () => {
    // Frame header with bitrate index 0 results in 0 bitrate -> frame size calculation issue
    const notMp3 = bytes(0xff, 0xfb, 0x00, 0x00);
    assert.notEqual(computedMIMEType(notMp3).essence, "audio/mpeg");
  });
});

describe("WebM detection via matchAudioOrVideoType", () => {
  it("should detect WebM when supplied type is video/*", () => {
    const webm = bytes(
      0x1a,
      0x45,
      0xdf,
      0xa3,
      0x42,
      0x82,
      0x84,
      0x77,
      0x65,
      0x62,
      0x6d,
      0x00,
      0x00,
      0x00,
      0x00,
    );
    const result = computedMIMEType(webm, { contentTypeHeader: "video/x-unknown" });
    assert.equal(result.essence, "video/webm");
  });
});

describe("MP3 without ID3 via matchAudioOrVideoType", () => {
  it("should detect MP3 without ID3 when supplied type is audio/*", () => {
    const mp3Header = [0xff, 0xfb, 0x90, 0x00];
    const frameSize = 417;
    const mp3 = new Uint8Array(frameSize + 4);
    mp3.set(mp3Header, 0);
    mp3.set(mp3Header, frameSize);
    const result = computedMIMEType(mp3, { contentTypeHeader: "audio/x-unknown" });
    assert.equal(result.essence, "audio/mpeg");
  });
});
