import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, degrees, rgb, LineCapStyle, StandardFonts, PDFTextField, PDFCheckBox, PDFDropdown } from 'pdf-lib-plus-encrypt';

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

let cjkFontBytes: Bytes | undefined;
/** Register a TTF/OTF with Korean glyphs; used automatically for non-Latin text. */
export function registerCjkFont(bytes: Bytes | undefined) { cjkFontBytes = bytes; }
export const isLatin = (text: string) => !/[^\u0020-\u00ff]/.test(text);

/** Helvetica for Latin-1 text, otherwise the registered font (embedded as a subset). */
async function fontFor(doc: PDFDocument, text: string) {
  if (isLatin(text)) return doc.embedFont(StandardFonts.Helvetica);
  if (!cjkFontBytes) throw new Error('한글 폰트를 불러오지 못했습니다.');
  doc.registerFontkit(fontkit);
  return doc.embedFont(cjkFontBytes, { subset: true });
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
  if (!text.trim()) throw new Error('워터마크 문구를 입력해 주세요.');
  const doc = await PDFDocument.load(pdf);
  const font = await fontFor(doc, text);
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
  const font = await fontFor(doc, '0');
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
export async function addTextAnnotation(pdf: Bytes, text: string, page: number, xPct: number, yPct: number, size = 14, hPct?: number): Promise<Bytes> {
  if (!text.trim()) throw new Error('텍스트를 입력해 주세요.');
  const doc = await PDFDocument.load(pdf);
  if (page < 1 || page > doc.getPageCount()) throw new Error('잘못된 페이지 번호입니다.');
  const p = doc.getPage(page - 1);
  const font = await fontFor(doc, text);
  if (hPct) size = Math.max(6, Math.min(200, (p.getHeight() * hPct) / 100 * 0.75));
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
export async function stampImage(pdf: Bytes, img: ImageInput, page: number, xPct: number, yPct: number, wPct: number, hPct?: number): Promise<Bytes> {
  const doc = await PDFDocument.load(pdf);
  if (page < 1 || page > doc.getPageCount()) throw new Error('잘못된 페이지 번호입니다.');
  const p = doc.getPage(page - 1);
  const emb = img.type === 'png' ? await doc.embedPng(img.bytes) : await doc.embedJpg(img.bytes);
  let w = (p.getWidth() * wPct) / 100;
  let h = (w * emb.height) / emb.width;
  const boxH = hPct ? (p.getHeight() * hPct) / 100 : undefined;
  if (boxH && h > boxH) { h = boxH; w = (h * emb.width) / emb.height; }   // fit inside the box
  const left = (p.getWidth() * xPct) / 100;
  const top = (p.getHeight() * yPct) / 100;
  p.drawImage(emb, { x: left, y: p.getHeight() - top - (boxH ?? h) + ((boxH ?? h) - h) / 2, width: w, height: h });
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
  let needFont = false;
  for (const pair of values.split(';').map((s) => s.trim()).filter(Boolean)) {
    const eq = pair.indexOf('=');
    if (eq < 1) throw new Error(`"이름=값" 형식이 아닙니다: ${pair}`);
    const name = pair.slice(0, eq).trim(), val = pair.slice(eq + 1).trim();
    const field = form.getFieldMaybe(name);
    if (!field) throw new Error(`양식 필드를 찾을 수 없습니다: ${name}`);
    if (field instanceof PDFTextField) { if (!isLatin(val)) needFont = true; field.setText(val); }
    else if (field instanceof PDFCheckBox) { /^(true|1|yes|y|on)$/i.test(val) ? field.check() : field.uncheck(); }
    else if (field instanceof PDFDropdown) field.select(val);
    else throw new Error(`지원하지 않는 필드 형식: ${name}`);
  }
  if (needFont) form.updateFieldAppearances(await fontFor(doc, '한'));
  if (flatten) form.flatten();
  return doc.save();
}

export async function flattenForm(pdf: Bytes): Promise<Bytes> {
  const doc = await PDFDocument.load(pdf);
  doc.getForm().flatten();
  return doc.save();
}

// ───────────── Notdobe originals ─────────────
import { PDFName, PDFDict, PDFArray, PDFRawStream, decodePDFRawStream, PDFPage } from 'pdf-lib-plus-encrypt';

export interface PrivacyReport {
  pages: number;
  infoFields: string[];       // e.g. Author, Creator ...
  hasXmp: boolean;
  hasJavaScript: boolean;
  embeddedFiles: number;
  formFields: number;
  annotations: number;
}

function namesDict(doc: PDFDocument): PDFDict | undefined {
  return doc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
}
function infoDict(doc: PDFDocument): PDFDict | undefined {
  const ref = doc.context.trailerInfo.Info;
  return ref ? doc.context.lookupMaybe(ref, PDFDict) : undefined;
}

/** What would leak if you shared this file as-is? */
export async function inspectPrivacy(pdf: Bytes): Promise<PrivacyReport> {
  const doc = await PDFDocument.load(pdf, { updateMetadata: false });
  const names = namesDict(doc);
  const ef = names?.lookupMaybe(PDFName.of('EmbeddedFiles'), PDFDict);
  const efNames = ef?.lookupMaybe(PDFName.of('Names'), PDFArray);
  const pageAA = doc.getPages().some((p) => p.node.has(PDFName.of('AA')));
  const annots = doc.getPages().reduce((n, p) => n + (p.node.lookupMaybe(PDFName.of('Annots'), PDFArray)?.size() ?? 0), 0);
  return {
    pages: doc.getPageCount(),
    infoFields: (infoDict(doc)?.keys() ?? []).map((k) => k.asString().slice(1)),
    hasXmp: doc.catalog.has(PDFName.of('Metadata')),
    hasJavaScript: !!names?.has(PDFName.of('JavaScript')) || doc.catalog.has(PDFName.of('OpenAction')) || doc.catalog.has(PDFName.of('AA')) || pageAA,
    embeddedFiles: efNames ? efNames.size() / 2 : 0,
    formFields: doc.getForm().getFields().length,
    annotations: annots,
  };
}

/**
 * "Safe to share" scrub: removes document info (author, creator, dates…), XMP metadata,
 * JavaScript / auto-run actions and embedded attachments. Page content is untouched.
 */
export async function scrubPrivacy(pdf: Bytes): Promise<Bytes> {
  const doc = await PDFDocument.load(pdf, { updateMetadata: false });
  const info = infoDict(doc);
  info?.keys().forEach((k) => info.delete(k));
  for (const key of ['Metadata', 'OpenAction', 'AA', 'PieceInfo', 'Lang']) doc.catalog.delete(PDFName.of(key));
  const names = namesDict(doc);
  names?.delete(PDFName.of('JavaScript'));
  names?.delete(PDFName.of('EmbeddedFiles'));
  doc.getPages().forEach((p) => { p.node.delete(PDFName.of('AA')); p.node.delete(PDFName.of('PieceInfo')); });
  return doc.save({ updateMetadata: false } as never);
}

/** Several source pages per sheet (handouts / printing). cols×rows grid on A4. */
export async function nUp(pdf: Bytes, cols: number, rows: number): Promise<Bytes> {
  if (![cols, rows].every((n) => Number.isInteger(n) && n >= 1 && n <= 4)) throw new Error('열/행은 1~4 사이의 정수여야 합니다.');
  const src = await PDFDocument.load(pdf);
  const out = await PDFDocument.create();
  const embedded = await out.embedPages(src.getPages());
  const landscape = cols > rows;
  const [SW, SH] = landscape ? [841.89, 595.28] : [595.28, 841.89];
  const m = 24, gap = 10;
  const cw = (SW - 2 * m - gap * (cols - 1)) / cols;
  const ch = (SH - 2 * m - gap * (rows - 1)) / rows;
  const per = cols * rows;
  for (let i = 0; i < embedded.length; i += per) {
    const sheet = out.addPage([SW, SH]);
    for (let j = 0; j < per && i + j < embedded.length; j++) {
      const e = embedded[i + j];
      const scale = Math.min(cw / e.width, ch / e.height);
      const w = e.width * scale, h = e.height * scale;
      const c = j % cols, r = Math.floor(j / cols);
      const x = m + c * (cw + gap) + (cw - w) / 2;
      const y = SH - m - r * (ch + gap) - ch + (ch - h) / 2;
      sheet.drawPage(e, { x, y, width: w, height: h });
      sheet.drawRectangle({ x, y, width: w, height: h, borderColor: rgb(0.8, 0.8, 0.8), borderWidth: 0.5 });
    }
  }
  return out.save();
}

function pageIsBlank(page: PDFPage): boolean {
  if (page.node.lookupMaybe(PDFName.of('Annots'), PDFArray)?.size()) return false;
  const contents = page.node.Contents();
  if (!contents) return true;
  const streams = contents instanceof PDFArray ? contents.asArray().map((r) => page.doc.context.lookup(r)) : [contents];
  let text = '';
  for (const s of streams) {
    if (!(s instanceof PDFRawStream)) return false;
    text += new TextDecoder('latin1').decode(decodePDFRawStream(s).decode());
  }
  // Only graphics-state / text-state boilerplate and no painting ops => blank.
  const painting = /(\bDo\b|\bsh\b|\bBI\b|\bTj\b|\bTJ\b|['"]\s|\b[fFSsBb]\*?\b|\bf\*)/;
  return !painting.test(text.replace(/\bq\b|\bQ\b|\bBT\b|\bET\b|\bn\b|\bW\*?\b/g, ''));
}

export async function findBlankPages(pdf: Bytes): Promise<number[]> {
  const doc = await PDFDocument.load(pdf);
  return doc.getPages().flatMap((p, i) => (pageIsBlank(p) ? [i + 1] : []));
}

/** Drops completely empty pages (typical after merging or duplex scans). */
export async function removeBlankPages(pdf: Bytes): Promise<{ bytes: Bytes; removed: number[] }> {
  const blanks = await findBlankPages(pdf);
  if (!blanks.length) return { bytes: pdf, removed: [] };
  const doc = await PDFDocument.load(pdf);
  if (blanks.length >= doc.getPageCount()) throw new Error('모든 페이지가 비어 있습니다.');
  [...blanks].sort((a, b) => b - a).forEach((n) => doc.removePage(n - 1));
  return { bytes: await doc.save(), removed: blanks };
}

export interface SharePackOptions { watermark?: string; pageNumbers?: boolean; password?: string }

/** One tap: flatten forms → scrub private data → compress → (stamp) → (lock). */
export async function safeSharePackage(pdf: Bytes, o: SharePackOptions = {}): Promise<Bytes> {
  let b = pdf;
  if ((await listFormFields(b)).length) b = await flattenForm(b);
  b = await scrubPrivacy(b);
  b = await compressPdf(b);
  b = await scrubPrivacy(b); // compress re-stamps Producer; scrub again
  if (o.pageNumbers) b = await addPageNumbers(b);
  if (o.watermark?.trim()) b = await addTextWatermark(b, o.watermark.trim());
  if (o.pageNumbers || o.watermark?.trim()) b = await scrubPrivacy(b);
  if (o.password) b = await encryptPdf(b, o.password);
  return b;
}

export interface Pt { x: number; y: number }
export type Stroke = Pt[];

export function strokesBBox(strokes: Stroke[]) {
  const pts = strokes.flat();
  if (!pts.length) throw new Error('서명을 그려 주세요.');
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  return { minX, minY, w: Math.max(Math.max(...xs) - minX, 1e-6), h: Math.max(Math.max(...ys) - minY, 1e-6) };
}

/** Width/height of the drawn signature, for locking the placement box's aspect. */
export function signatureAspect(strokes: Stroke[]): number {
  const b = strokesBBox(strokes);
  return b.w / b.h;
}

/** Draws a hand-drawn signature as vector strokes (no image needed). Position/width in % of page. */
export async function drawSignature(pdf: Bytes, strokes: Stroke[], page: number, xPct: number, yPct: number, wPct: number): Promise<Bytes> {
  const b = strokesBBox(strokes);
  const doc = await PDFDocument.load(pdf);
  if (page < 1 || page > doc.getPageCount()) throw new Error('잘못된 페이지 번호입니다.');
  const p = doc.getPage(page - 1);
  const W = p.getWidth(), H = p.getHeight();
  const scale = (W * wPct) / 100 / b.w;
  const left = (W * xPct) / 100, top = (H * yPct) / 100;
  const thickness = Math.max(1, ((W * wPct) / 100) * 0.012);
  const map = (pt: Pt) => ({ x: left + (pt.x - b.minX) * scale, y: H - top - (pt.y - b.minY) * scale });
  for (const s of strokes) {
    if (s.length === 1) { const c = map(s[0]); p.drawCircle({ x: c.x, y: c.y, size: thickness / 2, color: rgb(0.05, 0.05, 0.35) }); continue; }
    for (let i = 1; i < s.length; i++) {
      p.drawLine({ start: map(s[i - 1]), end: map(s[i]), thickness, color: rgb(0.05, 0.05, 0.35), lineCap: LineCapStyle.Round });
    }
  }
  return doc.save();
}

export async function getPageSizes(pdf: Bytes): Promise<{ w: number; h: number }[]> {
  return (await PDFDocument.load(pdf)).getPages().map((p) => ({ w: p.getWidth(), h: p.getHeight() }));
}
