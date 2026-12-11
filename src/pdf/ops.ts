import { PDFDocument, degrees, rgb, StandardFonts, PDFTextField, PDFCheckBox, PDFDropdown } from 'pdf-lib-plus-encrypt';

export type Bytes = Uint8Array;

/** "1-3, 5, 8-" -> zero-based page indexes. Throws on invalid input. */
export function parsePageRanges(input: string, pageCount: number): number[] {
  const out: number[] = [];
  for (const raw of input.split(',')) {
    const part = raw.trim();
    if (!part) continue;
    const m = /^(\d*)\s*-\s*(\d*)$/.exec(part) ?? /^(\d+)$/.exec(part);
    if (!m) throw new Error(`잘못된 범위: "${part}"`);
    let start: number, end: number;
    if (m.length === 2) {
      start = end = Number(m[1]);
    } else {
      start = m[1] ? Number(m[1]) : 1;
      end = m[2] ? Number(m[2]) : pageCount;
    }
    if (start < 1 || end > pageCount || start > end) {
      throw new Error(`페이지 범위를 벗어났습니다: "${part}" (총 ${pageCount}쪽)`);
    }
    for (let p = start; p <= end; p++) out.push(p - 1);
  }
  if (!out.length) throw new Error('페이지를 지정해 주세요.');
  return out;
}

export async function getPageCount(pdf: Bytes): Promise<number> {
  return (await PDFDocument.load(pdf)).getPageCount();
}

export async function mergePdfs(files: Bytes[]): Promise<Bytes> {
  if (files.length < 2) throw new Error('병합하려면 PDF가 2개 이상 필요합니다.');
  const out = await PDFDocument.create();
  for (const f of files) {
    const src = await PDFDocument.load(f);
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }
  return out.save();
}

/** Keep only the given pages, in the given order (used for split / extract). */
export async function extractPages(pdf: Bytes, ranges: string): Promise<Bytes> {
  const src = await PDFDocument.load(pdf);
  const idx = parsePageRanges(ranges, src.getPageCount());
  const out = await PDFDocument.create();
  const pages = await out.copyPages(src, idx);
  pages.forEach((p) => out.addPage(p));
  return out.save();
}

/** Split into one PDF per range group, e.g. "1-3, 4-6" -> two files. */
export async function splitPdf(pdf: Bytes, groups: string): Promise<Bytes[]> {
  const parts = groups.split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) throw new Error('분할할 범위를 입력해 주세요.');
  return Promise.all(parts.map((p) => extractPages(pdf, p)));
}

export async function deletePages(pdf: Bytes, ranges: string): Promise<Bytes> {
  const doc = await PDFDocument.load(pdf);
  const idx = new Set(parsePageRanges(ranges, doc.getPageCount()));
  if (idx.size >= doc.getPageCount()) throw new Error('모든 페이지를 삭제할 수 없습니다.');
  [...idx].sort((a, b) => b - a).forEach((i) => doc.removePage(i));
  return doc.save();
}

export async function rotatePages(pdf: Bytes, angle: 90 | 180 | 270, ranges?: string): Promise<Bytes> {
  const doc = await PDFDocument.load(pdf);
  const idx = ranges?.trim() ? parsePageRanges(ranges, doc.getPageCount()) : doc.getPageIndices();
  for (const i of idx) {
    const page = doc.getPage(i);
    page.setRotation(degrees((page.getRotation().angle + angle) % 360));
  }
  return doc.save();
}

export interface ImageInput { bytes: Bytes; type: 'jpg' | 'png' }

export async function imagesToPdf(images: ImageInput[]): Promise<Bytes> {
  if (!images.length) throw new Error('이미지를 선택해 주세요.');
  const doc = await PDFDocument.create();
  for (const img of images) {
    const emb = img.type === 'png' ? await doc.embedPng(img.bytes) : await doc.embedJpg(img.bytes);
    const page = doc.addPage([emb.width, emb.height]);
    page.drawImage(emb, { x: 0, y: 0, width: emb.width, height: emb.height });
  }
  return doc.save();
}

/**
 * Lossless structural compression: rebuilds the file with compressed object
 * streams and drops metadata. It does not recompress embedded images, so
 * image-heavy scans may shrink only a little.
 */
export async function compressPdf(pdf: Bytes): Promise<Bytes> {
  const src = await PDFDocument.load(pdf, { updateMetadata: false });
  const out = await PDFDocument.create({ updateMetadata: false });
  const pages = await out.copyPages(src, src.getPageIndices());
  pages.forEach((p) => out.addPage(p));
  out.setTitle(''); out.setAuthor(''); out.setSubject(''); out.setKeywords([]);
  out.setProducer('Notdobe PDF'); out.setCreator('Notdobe PDF');
  const optimized = await out.save({ useObjectStreams: true });
  // Never return something larger than the input.
  return optimized.length < pdf.length ? optimized : pdf;
}

export async function encryptPdf(pdf: Bytes, password: string): Promise<Bytes> {
  if (password.length < 4) throw new Error('비밀번호는 4자 이상이어야 합니다.');
  const doc = await PDFDocument.load(pdf);
  await doc.encrypt({
    userPassword: password,
    ownerPassword: password + '\u0000owner',
    permissions: { printing: 'highResolution', copying: true, modifying: false, annotating: false },
  });
  return doc.save({ useObjectStreams: false });
}

export async function isEncrypted(pdf: Bytes): Promise<boolean> {
  try {
    await PDFDocument.load(pdf);
    return false;
  } catch {
    return true;
  }
}

// ───────────── Acrobat-style extras ─────────────

async function latinFont(doc: PDFDocument) {
  return doc.embedFont(StandardFonts.Helvetica);
}
function assertLatin(text: string) {
  // Standard PDF fonts only cover WinAnsi (Latin-1). Fail clearly instead of crashing.
  if (/[^ -ÿ]/.test(text)) throw new Error('이 기능은 현재 영문/숫자/기호만 지원합니다.');
}

/** New page order, e.g. "3,1,2". Must list every page exactly once. */
export async function reorderPages(pdf: Bytes, order: string): Promise<Bytes> {
  const n = await getPageCount(pdf);
  const idx = parsePageRanges(order, n);
  if (idx.length !== n || new Set(idx).size !== n) throw new Error(`1~${n}쪽을 한 번씩 모두 지정해 주세요.`);
  return extractPages(pdf, order);
}

export async function duplicatePages(pdf: Bytes, ranges: string): Promise<Bytes> {
  const src = await PDFDocument.load(pdf);
  const dup = new Set(parsePageRanges(ranges, src.getPageCount()));
  const seq: number[] = [];
  src.getPageIndices().forEach((i) => { seq.push(i); if (dup.has(i)) seq.push(i); });
  const out = await PDFDocument.create();
  (await out.copyPages(src, seq)).forEach((p) => out.addPage(p));
  return out.save();
}

/** Insert a blank page after page `after` (0 = at the start). */
export async function insertBlankPage(pdf: Bytes, after: number): Promise<Bytes> {
  const doc = await PDFDocument.load(pdf);
  if (!Number.isInteger(after) || after < 0 || after > doc.getPageCount()) throw new Error('잘못된 페이지 번호입니다.');
  const ref = doc.getPage(Math.min(Math.max(after - 1, 0), doc.getPageCount() - 1));
  doc.insertPage(after, [ref.getWidth(), ref.getHeight()]);
  return doc.save();
}

export async function addTextWatermark(pdf: Bytes, text: string, opts: { opacity?: number } = {}): Promise<Bytes> {
  assertLatin(text);
  if (!text.trim()) throw new Error('워터마크 문구를 입력해 주세요.');
  const doc = await PDFDocument.load(pdf);
  const font = await latinFont(doc);
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    const size = Math.min(width, height) / Math.max(6, text.length * 0.6);
    const tw = font.widthOfTextAtSize(text, size);
    const a = Math.PI / 4;
    page.drawText(text, {
      x: width / 2 - (tw / 2) * Math.cos(a), y: height / 2 - (tw / 2) * Math.sin(a),
      size, font, rotate: degrees(45), color: rgb(0.5, 0.5, 0.5), opacity: opts.opacity ?? 0.25,
    });
  }
  return doc.save();
}

export async function addPageNumbers(pdf: Bytes, position: 'bottom' | 'top' = 'bottom'): Promise<Bytes> {
  const doc = await PDFDocument.load(pdf);
  const font = await latinFont(doc);
  const total = doc.getPageCount();
  doc.getPages().forEach((page, i) => {
    const label = `${i + 1} / ${total}`;
    const size = 10;
    const w = font.widthOfTextAtSize(label, size);
    page.drawText(label, {
      x: (page.getWidth() - w) / 2, y: position === 'bottom' ? 20 : page.getHeight() - 28,
      size, font, color: rgb(0.2, 0.2, 0.2),
    });
  });
  return doc.save();
}

/** Crop `margin` points from every side of the selected pages. */
export async function cropPages(pdf: Bytes, margin: number, ranges?: string): Promise<Bytes> {
  if (!(margin > 0)) throw new Error('여백 값은 0보다 커야 합니다.');
  const doc = await PDFDocument.load(pdf);
  const idx = ranges?.trim() ? parsePageRanges(ranges, doc.getPageCount()) : doc.getPageIndices();
  for (const i of idx) {
    const p = doc.getPage(i);
    const { x, y, width, height } = p.getCropBox();
    if (width <= margin * 2 || height <= margin * 2) throw new Error('여백이 페이지보다 큽니다.');
    p.setCropBox(x + margin, y + margin, width - margin * 2, height - margin * 2);
  }
  return doc.save();
}

export interface Metadata { title?: string; author?: string; subject?: string; keywords?: string }
export async function getMetadata(pdf: Bytes): Promise<Metadata> {
  const d = await PDFDocument.load(pdf, { updateMetadata: false });
  return { title: d.getTitle(), author: d.getAuthor(), subject: d.getSubject(), keywords: d.getKeywords() };
}
export async function setMetadata(pdf: Bytes, m: Metadata): Promise<Bytes> {
  const d = await PDFDocument.load(pdf, { updateMetadata: false });
  if (m.title !== undefined) d.setTitle(m.title);
  if (m.author !== undefined) d.setAuthor(m.author);
  if (m.subject !== undefined) d.setSubject(m.subject);
  if (m.keywords !== undefined) d.setKeywords(m.keywords.split(',').map((s) => s.trim()).filter(Boolean));
  return d.save();
}

/** Place free text on a page. x,y are percentages from the top-left. */
export async function addTextAnnotation(pdf: Bytes, text: string, page: number, xPct: number, yPct: number, size = 14): Promise<Bytes> {
  assertLatin(text);
  const doc = await PDFDocument.load(pdf);
  if (page < 1 || page > doc.getPageCount()) throw new Error('잘못된 페이지 번호입니다.');
  const p = doc.getPage(page - 1);
  const font = await latinFont(doc);
  p.drawText(text, { x: (p.getWidth() * xPct) / 100, y: p.getHeight() - (p.getHeight() * yPct) / 100 - size, size, font, color: rgb(0, 0, 0) });
  return doc.save();
}

/** Yellow highlight box. Coordinates in percent of page, origin top-left. */
export async function addHighlight(pdf: Bytes, page: number, xPct: number, yPct: number, wPct: number, hPct: number): Promise<Bytes> {
  const doc = await PDFDocument.load(pdf);
  if (page < 1 || page > doc.getPageCount()) throw new Error('잘못된 페이지 번호입니다.');
  const p = doc.getPage(page - 1);
  const W = p.getWidth(), H = p.getHeight();
  p.drawRectangle({ x: (W * xPct) / 100, y: H - (H * (yPct + hPct)) / 100, width: (W * wPct) / 100, height: (H * hPct) / 100,
    color: rgb(1, 0.92, 0.2), opacity: 0.4, borderWidth: 0 });
  return doc.save();
}

/** Stamp an image (e.g. a signature) on a page. Position/width in percent. */
export async function stampImage(pdf: Bytes, img: ImageInput, page: number, xPct: number, yPct: number, wPct: number): Promise<Bytes> {
  const doc = await PDFDocument.load(pdf);
  if (page < 1 || page > doc.getPageCount()) throw new Error('잘못된 페이지 번호입니다.');
  const p = doc.getPage(page - 1);
  const emb = img.type === 'png' ? await doc.embedPng(img.bytes) : await doc.embedJpg(img.bytes);
  const w = (p.getWidth() * wPct) / 100;
  const h = (w * emb.height) / emb.width;
  p.drawImage(emb, { x: (p.getWidth() * xPct) / 100, y: p.getHeight() - (p.getHeight() * yPct) / 100 - h, width: w, height: h });
  return doc.save();
}

export async function listFormFields(pdf: Bytes): Promise<{ name: string; type: string }[]> {
  const form = (await PDFDocument.load(pdf)).getForm();
  return form.getFields().map((f) => ({ name: f.getName(), type: f.constructor.name.replace('PDF', '') }));
}

/** values: "name=John; agree=true" */
export async function fillForm(pdf: Bytes, values: string, flatten = false): Promise<Bytes> {
  const doc = await PDFDocument.load(pdf);
  const form = doc.getForm();
  for (const pair of values.split(';').map((s) => s.trim()).filter(Boolean)) {
    const eq = pair.indexOf('=');
    if (eq < 1) throw new Error(`"이름=값" 형식이 아닙니다: ${pair}`);
    const name = pair.slice(0, eq).trim(), val = pair.slice(eq + 1).trim();
    const field = form.getFieldMaybe(name);
    if (!field) throw new Error(`양식 필드를 찾을 수 없습니다: ${name}`);
    if (field instanceof PDFTextField) { assertLatin(val); field.setText(val); }
    else if (field instanceof PDFCheckBox) { /^(true|1|yes|y|on)$/i.test(val) ? field.check() : field.uncheck(); }
    else if (field instanceof PDFDropdown) field.select(val);
    else throw new Error(`지원하지 않는 필드 형식: ${name}`);
  }
  if (flatten) form.flatten();
  return doc.save();
}

export async function flattenForm(pdf: Bytes): Promise<Bytes> {
  const doc = await PDFDocument.load(pdf);
  doc.getForm().flatten();
  return doc.save();
}
