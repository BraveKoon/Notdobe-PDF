import * as ops from './pdf/ops';
import type { Bytes } from './pdf/ops';

export type ToolId = string;

export interface ToolInput { label: string; placeholder: string; secure?: boolean; optional?: boolean }
export interface Output { name: string; bytes: Bytes }
export interface Tool {
  id: ToolId; icon: string; title: string; desc: string;
  source: 'pdfs' | 'pdf' | 'images' | 'pdf+image';
  inputs?: ToolInput[];
  run(files: { name: string; bytes: Bytes }[], v: string[], images?: ops.ImageInput[]): Promise<Output[]>;
}

const base = (n: string) => n.replace(/\.pdf$/i, '');

export const TOOLS: Tool[] = [
  { id: 'merge', icon: '🧩', title: 'PDF 병합', desc: '여러 PDF를 하나로 합칩니다', source: 'pdfs',
    run: async (f) => [{ name: 'merged.pdf', bytes: await ops.mergePdfs(f.map((x) => x.bytes)) }] },
  { id: 'split', icon: '✂️', title: 'PDF 분할', desc: '범위별로 나눕니다 (예: 1-3, 4-6)', source: 'pdf',
    inputs: [{ label: '분할 범위', placeholder: '1-3, 4-6' }],
    run: async (f, [t]) => (await ops.splitPdf(f[0].bytes, t)).map((b, i) => ({ name: `${base(f[0].name)}_part${i + 1}.pdf`, bytes: b })) },
  { id: 'compress', icon: '🗜️', title: 'PDF 압축', desc: '구조 최적화로 용량을 줄입니다', source: 'pdf',
    run: async (f) => [{ name: `${base(f[0].name)}_compressed.pdf`, bytes: await ops.compressPdf(f[0].bytes) }] },
  { id: 'encrypt', icon: '🔒', title: 'PDF 암호화', desc: '비밀번호로 열람을 보호합니다', source: 'pdf',
    inputs: [{ label: '비밀번호', placeholder: '4자 이상', secure: true }],
    run: async (f, [t]) => [{ name: `${base(f[0].name)}_locked.pdf`, bytes: await ops.encryptPdf(f[0].bytes, t) }] },
  { id: 'rotate', icon: '🔄', title: '페이지 회전', desc: '90° 시계 방향 회전 (비우면 전체)', source: 'pdf',
    inputs: [{ label: '페이지 (선택)', placeholder: '비우면 전체, 예: 2-4', optional: true }],
    run: async (f, [t]) => [{ name: `${base(f[0].name)}_rotated.pdf`, bytes: await ops.rotatePages(f[0].bytes, 90, t) }] },
  { id: 'delete', icon: '🗑️', title: '페이지 삭제', desc: '원하지 않는 페이지를 제거합니다', source: 'pdf',
    inputs: [{ label: '삭제할 페이지', placeholder: '2, 5-6' }],
    run: async (f, [t]) => [{ name: `${base(f[0].name)}_edited.pdf`, bytes: await ops.deletePages(f[0].bytes, t) }] },
  { id: 'extract', icon: '📑', title: '페이지 추출', desc: '필요한 페이지만 뽑아 새 PDF로', source: 'pdf',
    inputs: [{ label: '추출할 페이지', placeholder: '1, 3-5' }],
    run: async (f, [t]) => [{ name: `${base(f[0].name)}_extract.pdf`, bytes: await ops.extractPages(f[0].bytes, t) }] },
  { id: 'images', icon: '🖼️', title: '이미지 → PDF', desc: '사진을 PDF로 변환합니다', source: 'images',
    run: async (_f, _v, imgs) => [{ name: 'images.pdf', bytes: await ops.imagesToPdf(imgs ?? []) }] },

  { id: 'reorder', icon: '↕️', title: '페이지 순서 변경', desc: '새 순서를 지정합니다 (예: 3,1,2)', source: 'pdf',
    inputs: [{ label: '새 순서 (모든 페이지)', placeholder: '3,1,2' }],
    run: async (f, [t]) => [{ name: `${base(f[0].name)}_reordered.pdf`, bytes: await ops.reorderPages(f[0].bytes, t) }] },
  { id: 'duplicate', icon: '📋', title: '페이지 복제', desc: '선택한 페이지를 바로 뒤에 복제', source: 'pdf',
    inputs: [{ label: '복제할 페이지', placeholder: '2, 4-5' }],
    run: async (f, [t]) => [{ name: `${base(f[0].name)}_dup.pdf`, bytes: await ops.duplicatePages(f[0].bytes, t) }] },
  { id: 'blank', icon: '⬜', title: '빈 페이지 삽입', desc: '지정한 페이지 뒤에 빈 페이지 추가', source: 'pdf',
    inputs: [{ label: '몇 쪽 뒤에? (0 = 맨 앞)', placeholder: '0' }],
    run: async (f, [t]) => [{ name: `${base(f[0].name)}_blank.pdf`, bytes: await ops.insertBlankPage(f[0].bytes, Number(t)) }] },
  { id: 'watermark', icon: '💧', title: '워터마크', desc: '모든 페이지에 대각선 문구 (영문)', source: 'pdf',
    inputs: [{ label: '문구', placeholder: 'CONFIDENTIAL' }],
    run: async (f, [t]) => [{ name: `${base(f[0].name)}_watermark.pdf`, bytes: await ops.addTextWatermark(f[0].bytes, t) }] },
  { id: 'pagenum', icon: '🔢', title: '페이지 번호', desc: '하단 중앙에 "1 / N" 추가', source: 'pdf',
    run: async (f) => [{ name: `${base(f[0].name)}_numbered.pdf`, bytes: await ops.addPageNumbers(f[0].bytes) }] },
  { id: 'crop', icon: '📐', title: '페이지 자르기', desc: '사방 여백을 잘라냅니다 (pt)', source: 'pdf',
    inputs: [{ label: '자를 여백 (pt)', placeholder: '20' }, { label: '페이지 (선택)', placeholder: '비우면 전체', optional: true }],
    run: async (f, [m, r]) => [{ name: `${base(f[0].name)}_cropped.pdf`, bytes: await ops.cropPages(f[0].bytes, Number(m), r) }] },
  { id: 'metadata', icon: '🏷️', title: '문서 속성', desc: '제목·작성자·주제·키워드 수정', source: 'pdf',
    inputs: [{ label: '제목', placeholder: '', optional: true }, { label: '작성자', placeholder: '', optional: true },
      { label: '주제', placeholder: '', optional: true }, { label: '키워드 (쉼표 구분)', placeholder: '', optional: true }],
    run: async (f, [title, author, subject, keywords]) => {
      const m: ops.Metadata = {};
      if (title) m.title = title; if (author) m.author = author; if (subject) m.subject = subject; if (keywords) m.keywords = keywords;
      return [{ name: `${base(f[0].name)}_meta.pdf`, bytes: await ops.setMetadata(f[0].bytes, m) }];
    } },
  { id: 'text', icon: '🅣', title: '텍스트 추가', desc: '원하는 위치에 글자 삽입 (영문)', source: 'pdf',
    inputs: [{ label: '텍스트', placeholder: 'Approved' }, { label: '페이지', placeholder: '1' },
      { label: '가로 위치 %', placeholder: '10' }, { label: '세로 위치 % (위에서)', placeholder: '10' }],
    run: async (f, [t, p, x, y]) => [{ name: `${base(f[0].name)}_text.pdf`, bytes: await ops.addTextAnnotation(f[0].bytes, t, Number(p), Number(x), Number(y)) }] },
  { id: 'highlight', icon: '🖍️', title: '형광펜', desc: '영역에 노란 하이라이트 표시', source: 'pdf',
    inputs: [{ label: '페이지', placeholder: '1' }, { label: '가로 위치 %', placeholder: '10' }, { label: '세로 위치 %', placeholder: '10' },
      { label: '너비 %', placeholder: '60' }, { label: '높이 %', placeholder: '4' }],
    run: async (f, [p, x, y, w, h]) => [{ name: `${base(f[0].name)}_highlight.pdf`, bytes: await ops.addHighlight(f[0].bytes, Number(p), Number(x), Number(y), Number(w), Number(h)) }] },
  { id: 'sign', icon: '✍️', title: '서명 / 도장', desc: '서명 이미지를 원하는 위치에 삽입', source: 'pdf+image',
    inputs: [{ label: '페이지', placeholder: '1' }, { label: '가로 위치 %', placeholder: '60' },
      { label: '세로 위치 % (위에서)', placeholder: '85' }, { label: '너비 %', placeholder: '25' }],
    run: async (f, [p, x, y, w], imgs) => {
      if (!imgs?.length) throw new Error('서명 이미지를 선택해 주세요.');
      return [{ name: `${base(f[0].name)}_signed.pdf`, bytes: await ops.stampImage(f[0].bytes, imgs[0], Number(p), Number(x), Number(y), Number(w)) }];
    } },
  { id: 'fill', icon: '📝', title: '양식 작성', desc: '입력 칸을 채우고 선택 시 평탄화', source: 'pdf',
    inputs: [{ label: '필드 값 (이름=값; 이름=값)', placeholder: 'name=Kim; agree=true' },
      { label: '평탄화 (yes 입력 시)', placeholder: 'yes', optional: true }],
    run: async (f, [v, fl]) => [{ name: `${base(f[0].name)}_filled.pdf`, bytes: await ops.fillForm(f[0].bytes, v, /^(y|yes|true|1)$/i.test(fl.trim())) }] },
  { id: 'flatten', icon: '🧱', title: '양식 평탄화', desc: '입력 칸을 고정해 수정 불가로', source: 'pdf',
    run: async (f) => [{ name: `${base(f[0].name)}_flat.pdf`, bytes: await ops.flattenForm(f[0].bytes) }] },
];
