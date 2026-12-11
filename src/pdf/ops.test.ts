import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib-plus-encrypt';
import * as ops from './ops';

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
