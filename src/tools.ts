import * as ops from './pdf/ops';
import type { Bytes, Stroke } from './pdf/ops';
import type { Placement } from './components/PlacementCanvas';

export type ToolId = string;

export interface ToolInput { label: string; placeholder: string; secure?: boolean; optional?: boolean }
export interface RunCtx { images?: ops.ImageInput[]; place?: Placement; strokes?: Stroke[] }
export interface PlaceSpec {
  kind: 'text' | 'rect' | 'image' | 'signature';
  /** index of the text input that holds the page number */
  pageInput: number;
  defaults: Placement;
}
export interface Output { name: string; bytes: Bytes; note?: string }
export interface Tool {
  id: ToolId; icon: string; title: string; desc: string;
  source: 'pdfs' | 'pdf' | 'images' | 'pdf+image';
  inputs?: ToolInput[];
  /** Text-only tools (inspections) set this instead of producing a file. */
  report?(files: { name: string; bytes: Bytes }[]): Promise<string>;
  /** needs the bundled Korean font loaded before run() */
  cjk?: boolean;
  /** drag-to-place UI */
  place?: PlaceSpec;
  /** hand-drawn signature pad */
  pad?: boolean;
  run(files: { name: string; bytes: Bytes }[], v: string[], ctx: RunCtx): Promise<Output[]>;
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
    run: async (_f, _v, c) => [{ name: 'images.pdf', bytes: await ops.imagesToPdf(c.images ?? []) }] },

  { id: 'reorder', icon: '↕️', title: '페이지 순서 변경', desc: '새 순서를 지정합니다 (예: 3,1,2)', source: 'pdf',
    inputs: [{ label: '새 순서 (모든 페이지)', placeholder: '3,1,2' }],
    run: async (f, [t]) => [{ name: `${base(f[0].name)}_reordered.pdf`, bytes: await ops.reorderPages(f[0].bytes, t) }] },
  { id: 'duplicate', icon: '📋', title: '페이지 복제', desc: '선택한 페이지를 바로 뒤에 복제', source: 'pdf',
    inputs: [{ label: '복제할 페이지', placeholder: '2, 4-5' }],
    run: async (f, [t]) => [{ name: `${base(f[0].name)}_dup.pdf`, bytes: await ops.duplicatePages(f[0].bytes, t) }] },
  { id: 'blank', icon: '⬜', title: '빈 페이지 삽입', desc: '지정한 페이지 뒤에 빈 페이지 추가', source: 'pdf',
    inputs: [{ label: '몇 쪽 뒤에? (0 = 맨 앞)', placeholder: '0' }],
    run: async (f, [t]) => [{ name: `${base(f[0].name)}_blank.pdf`, bytes: await ops.insertBlankPage(f[0].bytes, Number(t)) }] },
  { id: 'watermark', icon: '💧', title: '워터마크', desc: '모든 페이지에 대각선 문구 (한글 가능)', source: 'pdf', cjk: true,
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
  { id: 'text', icon: '🅣', title: '텍스트 추가', desc: '끌어서 원하는 위치에 글자 삽입 (한글 가능)', source: 'pdf', cjk: true,
    inputs: [{ label: '텍스트', placeholder: '승인됨' }, { label: '페이지', placeholder: '1' }],
    place: { kind: 'text', pageInput: 1, defaults: { x: 10, y: 10, w: 35, h: 4 } },
    run: async (f, [t, p], c) => [{ name: `${base(f[0].name)}_text.pdf`, bytes: await ops.addTextAnnotation(f[0].bytes, t, Number(p), c.place!.x, c.place!.y, 14, c.place!.h) }] },
  { id: 'highlight', icon: '🖍️', title: '형광펜', desc: '끌어서 영역에 노란 하이라이트 표시', source: 'pdf',
    inputs: [{ label: '페이지', placeholder: '1' }],
    place: { kind: 'rect', pageInput: 0, defaults: { x: 10, y: 10, w: 60, h: 4 } },
    run: async (f, [p], c) => [{ name: `${base(f[0].name)}_highlight.pdf`, bytes: await ops.addHighlight(f[0].bytes, Number(p), c.place!.x, c.place!.y, c.place!.w, c.place!.h) }] },
  { id: 'sign', icon: '🖼️', title: '서명 이미지 / 도장', desc: '서명·도장 이미지를 끌어서 배치', source: 'pdf+image',
    inputs: [{ label: '페이지', placeholder: '1' }],
    place: { kind: 'image', pageInput: 0, defaults: { x: 60, y: 82, w: 28, h: 10 } },
    run: async (f, [p], c) => {
      if (!c.images?.length) throw new Error('서명 이미지를 선택해 주세요.');
      return [{ name: `${base(f[0].name)}_signed.pdf`, bytes: await ops.stampImage(f[0].bytes, c.images[0], Number(p), c.place!.x, c.place!.y, c.place!.w, c.place!.h) }];
    } },
  { id: 'signdraw', icon: '✍️', title: '손으로 서명', desc: '손가락으로 서명하고 끌어서 배치', source: 'pdf', pad: true,
    inputs: [{ label: '페이지', placeholder: '1' }],
    place: { kind: 'signature', pageInput: 0, defaults: { x: 55, y: 80, w: 30, h: 8 } },
    run: async (f, [p], c) => [{ name: `${base(f[0].name)}_signed.pdf`, bytes: await ops.drawSignature(f[0].bytes, c.strokes ?? [], Number(p), c.place!.x, c.place!.y, c.place!.w) }] },
  { id: 'fill', icon: '📝', title: '양식 작성', desc: '입력 칸을 채우고 선택 시 평탄화 (한글 가능)', source: 'pdf', cjk: true,
    inputs: [{ label: '필드 값 (이름=값; 이름=값)', placeholder: 'name=Kim; agree=true' },
      { label: '평탄화 (yes 입력 시)', placeholder: 'yes', optional: true }],
    run: async (f, [v, fl]) => [{ name: `${base(f[0].name)}_filled.pdf`, bytes: await ops.fillForm(f[0].bytes, v, /^(y|yes|true|1)$/i.test(fl.trim())) }] },
  { id: 'flatten', icon: '🧱', title: '양식 평탄화', desc: '입력 칸을 고정해 수정 불가로', source: 'pdf',
    run: async (f) => [{ name: `${base(f[0].name)}_flat.pdf`, bytes: await ops.flattenForm(f[0].bytes) }] },

  // ── SketchPDF 독자 기능 ──
  { id: 'share', icon: '🛡️', title: '안전 공유 패키지', desc: '개인정보 정리 + 압축 + 워터마크 + 암호를 한 번에', source: 'pdf', cjk: true,
    inputs: [{ label: '워터마크 문구', placeholder: 'FOR REVIEW ONLY', optional: true },
      { label: '페이지 번호 넣기 (yes)', placeholder: 'yes', optional: true },
      { label: '비밀번호', placeholder: '4자 이상', optional: true, secure: true }],
    run: async (f, [w, n, pw]) => [{ name: `${base(f[0].name)}_shared.pdf`, bytes: await ops.safeSharePackage(f[0].bytes,
      { watermark: w, pageNumbers: /^(y|yes|true|1)$/i.test(n.trim()), password: pw || undefined }) }] },
  { id: 'privacy', icon: '🕵️', title: '개인정보 검사', desc: '공유 전 문서에 숨은 정보를 확인합니다', source: 'pdf',
    report: async (f) => {
      const r = await ops.inspectPrivacy(f[0].bytes);
      const risky = r.infoFields.length > 0 || r.hasXmp || r.hasJavaScript || r.embeddedFiles > 0;
      return [
        risky ? '⚠️ 공유 전에 정리를 권장합니다' : '✅ 눈에 띄는 숨은 정보가 없습니다',
        `페이지 ${r.pages}쪽 · 주석 ${r.annotations} · 양식 필드 ${r.formFields}`,
        `문서 정보: ${r.infoFields.length ? r.infoFields.join(', ') : '없음'}`,
        `XMP 메타데이터: ${r.hasXmp ? '있음' : '없음'}`,
        `자동 실행 스크립트: ${r.hasJavaScript ? '있음' : '없음'}`,
        `첨부 파일: ${r.embeddedFiles}개`,
      ].join('\n');
    },
    run: async () => [] },
  { id: 'scrub', icon: '🧼', title: '개인정보 정리', desc: '작성자·메타데이터·스크립트·첨부 제거', source: 'pdf',
    run: async (f) => [{ name: `${base(f[0].name)}_clean.pdf`, bytes: await ops.scrubPrivacy(f[0].bytes) }] },
  { id: 'nup', icon: '🗂️', title: '모아찍기', desc: 'A4 한 장에 여러 페이지 배치 (인쇄·요약본)', source: 'pdf',
    inputs: [{ label: '열 수 (1~4)', placeholder: '2' }, { label: '행 수 (1~4)', placeholder: '1' }],
    run: async (f, [c, r]) => [{ name: `${base(f[0].name)}_${c}x${r}.pdf`, bytes: await ops.nUp(f[0].bytes, Number(c), Number(r)) }] },
  { id: 'blanks', icon: '🧹', title: '빈 페이지 제거', desc: '병합·양면 스캔 후 남은 빈 페이지 자동 삭제', source: 'pdf',
    run: async (f) => {
      const { bytes, removed } = await ops.removeBlankPages(f[0].bytes);
      return [{ name: `${base(f[0].name)}_noblank.pdf`, bytes,
        note: removed.length ? `제거된 페이지: ${removed.join(', ')}` : '빈 페이지가 없어 그대로 저장했습니다.' }];
    } },
];
