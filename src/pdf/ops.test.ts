import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict } from 'pdf-lib-plus-encrypt';
import * as ops from './ops';
import { readFileSync } from 'node:fs';

const FONT = new Uint8Array(readFileSync(new URL('../../assets/fonts/NotoSansKR-Regular.ttf', import.meta.url)));

async function baseFonts(bytes: Uint8Array): Promise<string[]> {
  const doc = await PDFDocument.load(bytes);
  const out: string[] = [];
  doc.context.enumerateIndirectObjects().forEach(([, o]) => {
    if (o instanceof PDFDict) { const b = o.get(PDFName.of('BaseFont')); if (b) out.push(String(b)); }
  });
  return out;
}

async function makePdf(pages: number) {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++) d.addPage([200, 200]).drawText(`p${i + 1}`);
  return d.save();
}
// 1x1 PNG
const PNG = Uint8Array.from(Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));

describe('pdf ops', () => {
  it('parses ranges', () => {
    expect(ops.parsePageRanges('1-2, 5, 4-', 6)).toEqual([0, 1, 4, 3, 4, 5]);
    expect(() => ops.parsePageRanges('9', 3)).toThrow();
    expect(() => ops.parsePageRanges('abc', 3)).toThrow();
  });
  it('merges', async () => {
    const m = await ops.mergePdfs([await makePdf(2), await makePdf(3)]);
    expect(await ops.getPageCount(m)).toBe(5);
  });
  it('splits / extracts / deletes', async () => {
    const p = await makePdf(6);
    const parts = await ops.splitPdf(p, '1-2, 3-6');
    expect([await ops.getPageCount(parts[0]), await ops.getPageCount(parts[1])]).toEqual([2, 4]);
    expect(await ops.getPageCount(await ops.deletePages(p, '1,3'))).toBe(4);
    await expect(ops.deletePages(p, '1-6')).rejects.toThrow();
  });
  it('rotates', async () => {
    const r = await ops.rotatePages(await makePdf(2), 90, '2');
    const d = await PDFDocument.load(r);
    expect(d.getPage(0).getRotation().angle).toBe(0);
    expect(d.getPage(1).getRotation().angle).toBe(90);
  });
  it('images to pdf', async () => {
    const out = await ops.imagesToPdf([{ bytes: PNG, type: 'png' }]);
    expect(await ops.getPageCount(out)).toBe(1);
  });
  it('compress never grows file and keeps pages', async () => {
    const p = await makePdf(20);
    const c = await ops.compressPdf(p);
    expect(c.length).toBeLessThanOrEqual(p.length);
    expect(await ops.getPageCount(c)).toBe(20);
  });
  it('encrypts so it cannot be opened without password', async () => {
    const e = await ops.encryptPdf(await makePdf(2), 'secret1');
    expect(await ops.isEncrypted(e)).toBe(true);
    expect(Buffer.from(e).includes('/Encrypt')).toBe(true);
    await expect(ops.encryptPdf(await makePdf(1), 'ab')).rejects.toThrow();
  });
});

describe('extras', () => {
  it('reorders and validates', async () => {
    const p = await makePdf(3);
    const r = await ops.reorderPages(p, '3,1,2');
    expect(await ops.getPageCount(r)).toBe(3);
    await expect(ops.reorderPages(p, '1,2')).rejects.toThrow();
    await expect(ops.reorderPages(p, '1,1,2')).rejects.toThrow();
  });
  it('duplicates and inserts blank', async () => {
    const p = await makePdf(3);
    expect(await ops.getPageCount(await ops.duplicatePages(p, '2'))).toBe(4);
    expect(await ops.getPageCount(await ops.insertBlankPage(p, 0))).toBe(4);
    expect(await ops.getPageCount(await ops.insertBlankPage(p, 3))).toBe(4);
    await expect(ops.insertBlankPage(p, 9)).rejects.toThrow();
  });
  it('watermark / page numbers / annotations keep page count', async () => {
    const p = await makePdf(2);
    for (const out of [
      await ops.addTextWatermark(p, 'CONFIDENTIAL'),
      await ops.addPageNumbers(p),
      await ops.addTextAnnotation(p, 'Hello', 1, 10, 10),
      await ops.addHighlight(p, 2, 10, 10, 30, 5),
      await ops.stampImage(p, { bytes: PNG, type: 'png' }, 1, 50, 50, 20),
    ]) expect(await ops.getPageCount(out)).toBe(2);
  });
  it('crops', async () => {
    const c = await ops.cropPages(await makePdf(1), 20);
    const box = (await PDFDocument.load(c)).getPage(0).getCropBox();
    expect([box.width, box.height]).toEqual([160, 160]);
    await expect(ops.cropPages(await makePdf(1), 150)).rejects.toThrow();
  });
  it('metadata round-trip', async () => {
    const m = await ops.setMetadata(await makePdf(1), { title: 'T', author: 'A', keywords: 'x, y' });
    expect(await ops.getMetadata(m)).toMatchObject({ title: 'T', author: 'A', keywords: 'x y' });
  });
  it('fills and flattens forms', async () => {
    const d = await PDFDocument.create();
    const page = d.addPage([300, 300]);
    const form = d.getForm();
    form.createTextField('name').addToPage(page, { x: 10, y: 200, width: 150, height: 20 });
    form.createCheckBox('agree').addToPage(page, { x: 10, y: 150, width: 20, height: 20 });
    const src = await d.save();
    expect((await ops.listFormFields(src)).map((f) => f.name).sort()).toEqual(['agree', 'name']);
    const filled = await ops.fillForm(src, 'name=Kim; agree=true');
    expect((await PDFDocument.load(filled)).getForm().getTextField('name').getText()).toBe('Kim');
    const flat = await ops.fillForm(src, 'name=Kim', true);
    expect((await PDFDocument.load(flat)).getForm().getFields().length).toBe(0);
    await expect(ops.fillForm(src, 'nope=1')).rejects.toThrow();
  });
});

describe('originals', () => {
  async function dirty() {
    const d = await PDFDocument.create();
    d.setAuthor('Secret Person'); d.setCreator('Private App'); d.setTitle('Salary 2026');
    d.addPage([200, 200]).drawText('hello');
    await d.attach(Buffer.from('secret'), 'notes.txt', { mimeType: 'text/plain' });
    d.catalog.set(PDFName.of('OpenAction'), d.context.obj({ S: 'JavaScript', JS: 'app.alert(1)' }));
    return d.save();
  }
  it('inspects and scrubs private data, keeps content', async () => {
    const src = await dirty();
    const before = await ops.inspectPrivacy(src);
    expect(before.infoFields).toEqual(expect.arrayContaining(['Author', 'Creator', 'Title']));
    expect(before.embeddedFiles).toBe(1);
    expect(before.hasJavaScript).toBe(true);
    const clean = await ops.scrubPrivacy(src);
    const after = await ops.inspectPrivacy(clean);
    expect(after.infoFields).toEqual([]);
    expect(after.embeddedFiles).toBe(0);
    expect(after.hasJavaScript).toBe(false);
    expect(after.pages).toBe(1);
    expect(Buffer.from(clean).includes('Secret Person')).toBe(false);
  });
  it('n-up combines pages', async () => {
    expect(await ops.getPageCount(await ops.nUp(await makePdf(5), 2, 1))).toBe(3);
    expect(await ops.getPageCount(await ops.nUp(await makePdf(5), 2, 2))).toBe(2);
    await expect(ops.nUp(await makePdf(1), 0, 2)).rejects.toThrow();
  });
  it('finds and removes blank pages only', async () => {
    const d = await PDFDocument.create();
    d.addPage([200, 200]).drawText('a'); d.addPage([200, 200]); d.addPage([200, 200]).drawText('c');
    const src = await d.save();
    expect(await ops.findBlankPages(src)).toEqual([2]);
    const r = await ops.removeBlankPages(src);
    expect(r.removed).toEqual([2]);
    expect(await ops.getPageCount(r.bytes)).toBe(2);
  });
  it('safe share package: scrubbed, stamped, locked', async () => {
    const out = await ops.safeSharePackage(await dirty(), { watermark: 'DRAFT', pageNumbers: true, password: 'pw1234' });
    expect(await ops.isEncrypted(out)).toBe(true);
    const open = await ops.safeSharePackage(await dirty());
    const rep = await ops.inspectPrivacy(open);
    expect(rep.infoFields).toEqual([]);
    expect(rep.embeddedFiles).toBe(0);
    expect(Buffer.from(open).includes('Secret Person')).toBe(false);
  });
});

describe('korean text', () => {
  it('fails clearly without a registered font', async () => {
    ops.registerCjkFont(undefined);
    await expect(ops.addTextWatermark(await makePdf(1), '기밀')).rejects.toThrow('폰트');
  });
  it('embeds a subset font for watermark, text and form values', async () => {
    ops.registerCjkFont(FONT);
    const p = await makePdf(1);
    const w = await ops.addTextWatermark(p, '대외비 기밀');
    const t = await ops.addTextAnnotation(p, '승인됨', 1, 10, 10);
    for (const out of [w, t]) {
      expect(await ops.getPageCount(out)).toBe(1);
      expect((await baseFonts(out)).some((n) => n.includes('NotoSansKR'))).toBe(true);
      expect(out.length).toBeLessThan(500_000);          // subset, not the 6 MB font
    }
    const d = await PDFDocument.create();
    d.getForm().createTextField('이름').addToPage(d.addPage([300, 300]), { x: 10, y: 200, width: 150, height: 20 });
    const filled = await ops.fillForm(await d.save(), '이름=홍길동');
    expect((await PDFDocument.load(filled)).getForm().getTextField('이름').getText()).toBe('홍길동');
    ops.registerCjkFont(undefined);
  });
});

describe('signature', () => {
  const strokes = [[{ x: 0, y: 0.2 }, { x: 0.5, y: 0.1 }, { x: 1, y: 0.3 }], [{ x: 0.4, y: 0.4 }]];
  it('computes aspect and draws vector strokes', async () => {
    expect(ops.signatureAspect(strokes)).toBeCloseTo(1 / 0.3, 3);
    const out = await ops.drawSignature(await makePdf(2), strokes, 2, 50, 80, 30);
    expect(await ops.getPageCount(out)).toBe(2);
    await expect(ops.drawSignature(await makePdf(1), [], 1, 0, 0, 10)).rejects.toThrow();
    await expect(ops.drawSignature(await makePdf(1), strokes, 3, 0, 0, 10)).rejects.toThrow();
  });
  it('gets page sizes', async () => {
    expect(await ops.getPageSizes(await makePdf(2))).toEqual([{ w: 200, h: 200 }, { w: 200, h: 200 }]);
  });
});
