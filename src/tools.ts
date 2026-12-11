import * as ops from './pdf/ops';
import type { Bytes } from './pdf/ops';

export type ToolId = 'merge' | 'split' | 'compress' | 'encrypt' | 'rotate' | 'delete' | 'extract' | 'images';

export interface ToolInput { label: string; placeholder: string; secure?: boolean; optional?: boolean }
export interface Output { name: string; bytes: Bytes }
export interface Tool {
  id: ToolId; icon: string; title: string; desc: string;
  source: 'pdfs' | 'pdf' | 'images';
  input?: ToolInput;
  run(files: { name: string; bytes: Bytes }[], text: string, images?: ops.ImageInput[]): Promise<Output[]>;
}

const base = (n: string) => n.replace(/\.pdf$/i, '');

export const TOOLS: Tool[] = [
  { id: 'merge', icon: '🧩', title: 'PDF 병합', desc: '여러 PDF를 하나로 합칩니다', source: 'pdfs',
    run: async (f) => [{ name: 'merged.pdf', bytes: await ops.mergePdfs(f.map((x) => x.bytes)) }] },
  { id: 'split', icon: '✂️', title: 'PDF 분할', desc: '범위별로 나눕니다 (예: 1-3, 4-6)', source: 'pdf',
    input: { label: '분할 범위', placeholder: '1-3, 4-6' },
    run: async (f, t) => (await ops.splitPdf(f[0].bytes, t)).map((b, i) => ({ name: `${base(f[0].name)}_part${i + 1}.pdf`, bytes: b })) },
  { id: 'compress', icon: '🗜️', title: 'PDF 압축', desc: '구조 최적화로 용량을 줄입니다', source: 'pdf',
    run: async (f) => [{ name: `${base(f[0].name)}_compressed.pdf`, bytes: await ops.compressPdf(f[0].bytes) }] },
  { id: 'encrypt', icon: '🔒', title: 'PDF 암호화', desc: '비밀번호로 열람을 보호합니다', source: 'pdf',
    input: { label: '비밀번호', placeholder: '4자 이상', secure: true },
    run: async (f, t) => [{ name: `${base(f[0].name)}_locked.pdf`, bytes: await ops.encryptPdf(f[0].bytes, t) }] },
  { id: 'rotate', icon: '🔄', title: '페이지 회전', desc: '90° 시계 방향 회전 (비우면 전체)', source: 'pdf',
    input: { label: '페이지 (선택)', placeholder: '비우면 전체, 예: 2-4', optional: true },
    run: async (f, t) => [{ name: `${base(f[0].name)}_rotated.pdf`, bytes: await ops.rotatePages(f[0].bytes, 90, t) }] },
  { id: 'delete', icon: '🗑️', title: '페이지 삭제', desc: '원하지 않는 페이지를 제거합니다', source: 'pdf',
    input: { label: '삭제할 페이지', placeholder: '2, 5-6' },
    run: async (f, t) => [{ name: `${base(f[0].name)}_edited.pdf`, bytes: await ops.deletePages(f[0].bytes, t) }] },
  { id: 'extract', icon: '📑', title: '페이지 추출', desc: '필요한 페이지만 뽑아 새 PDF로', source: 'pdf',
    input: { label: '추출할 페이지', placeholder: '1, 3-5' },
    run: async (f, t) => [{ name: `${base(f[0].name)}_extract.pdf`, bytes: await ops.extractPages(f[0].bytes, t) }] },
  { id: 'images', icon: '🖼️', title: '이미지 → PDF', desc: '사진을 PDF로 변환합니다', source: 'images',
    run: async (_f, _t, imgs) => [{ name: 'images.pdf', bytes: await ops.imagesToPdf(imgs ?? []) }] },
];
