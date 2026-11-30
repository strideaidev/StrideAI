// A one-page PDF that holds a single JPEG image, written by hand so no PDF library is needed. The page is A4 (portrait
// or landscape, whichever fits the image better) and the image is scaled to fit inside the margins.

const A4 = { long: 842, short: 595 };
const MARGIN = 28;

export function pdfFromJpeg(jpeg: Uint8Array, width: number, height: number): Uint8Array<ArrayBuffer> {
  const landscape = width > height;
  const pageWidth = landscape ? A4.long : A4.short;
  const pageHeight = landscape ? A4.short : A4.long;
  const scale = Math.min((pageWidth - MARGIN * 2) / width, (pageHeight - MARGIN * 2) / height);
  const drawWidth = Math.round(width * scale * 100) / 100;
  const drawHeight = Math.round(height * scale * 100) / 100;
  const x = MARGIN;
  const y = Math.round((pageHeight - MARGIN - drawHeight) * 100) / 100;
  const content = `q ${drawWidth} 0 0 ${drawHeight} ${x} ${y} cm /Im1 Do Q`;

  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (part: Uint8Array | string) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (body: () => void) => {
    offsets.push(length);
    push(`${offsets.length} 0 obj\n`);
    body();
    push("\nendobj\n");
  };

  push("%PDF-1.4\n");
  object(() => push("<< /Type /Catalog /Pages 2 0 R >>"));
  object(() => push("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"));
  object(() =>
    push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>`,
    ),
  );
  object(() => {
    push(
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    );
    push(jpeg);
    push("\nendstream");
  });
  object(() => push(`<< /Length ${encoder.encode(content).length} >>\nstream\n${content}\nendstream`));

  const xref = length;
  push(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
  for (const offset of offsets) push(`${String(offset).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(new ArrayBuffer(length));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
