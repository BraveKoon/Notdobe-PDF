# Notdobe PDF

Adobe Acrobat 모바일의 무료 대체를 목표로 하는 **iOS용 PDF 도구 앱** (Expo / React Native + TypeScript).
모든 처리는 기기 안에서 이루어지며 파일이 서버로 전송되지 않습니다.

## 기능
| 기능 | 설명 |
|---|---|
| PDF 병합 | 여러 PDF를 하나로 |
| PDF 분할 | 범위별로 나누기 (`1-3, 4-6`) |
| PDF 압축 | 구조 최적화(객체 스트림, 메타데이터 제거). **내장 이미지는 재압축하지 않아** 스캔본은 감소폭이 작을 수 있음 |
| PDF 암호화 | 비밀번호로 열람 보호 (AES, `pdf-lib-plus-encrypt`) |
| 페이지 회전 / 삭제 / 추출 | 페이지 범위 지정 |
| 이미지 → PDF | 사진 라이브러리에서 선택 |
| 미리보기 / 저장 | iOS Quick Look, 공유 시트("파일에 저장", AirDrop 등) |

## 개발
```bash
npm install
npm test            # PDF 처리 로직 단위 테스트 (Node)
npm run typecheck
npm run ios         # macOS + Xcode 필요 (또는 Expo Go / 개발 빌드)
```

- `src/pdf/ops.ts` — UI와 무관한 순수 PDF 처리 로직 (테스트 대상)
- `src/tools.ts` — 도구 정의, `src/screens/ToolScreen.tsx` — 공통 도구 화면
- `src/files.ts` — 파일/이미지 선택, 저장, 공유, 미리보기

## 알려진 한계 / 다음 단계
- 이미 암호화된 PDF의 해제·편집은 미지원
- 이미지 재압축 기반의 강력한 압축 (네이티브 모듈 필요)
- 앱 내 뷰어/주석/서명, 파일 목록 화면
- 실제 iOS 기기/시뮬레이터 검증은 아직 하지 못했습니다 (이 환경은 Linux)
