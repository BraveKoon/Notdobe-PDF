import { PDFDocument, degrees } from 'pdf-lib-plus-encrypt';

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
