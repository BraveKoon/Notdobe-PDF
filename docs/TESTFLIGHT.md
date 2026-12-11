# TestFlight 배포 가이드

두 가지 방법이 있습니다.
- **A. GitHub Actions (권장 — EAS 빌드 한도와 무관)**: 아래 "GitHub Actions로 TestFlight 올리기"
- **B. EAS Build**: 이 문서의 1~5단계. 무료 플랜은 월 빌드 한도가 있어 소진되면 다음 달까지 막힙니다.

---

## A. GitHub Actions로 TestFlight 올리기

`.github/workflows/testflight.yml`이 macOS 러너에서 `expo prebuild` → `pod install` → `xcodebuild archive` → 업로드까지 수행합니다.
서명(인증서/프로비저닝)은 **App Store Connect API 키**로 Xcode가 자동 관리하므로, 인증서 파일을 직접 만들 필요가 없습니다.

### ⚠️ 1) 먼저 필요한 것 (본인)
- Apple Developer Program 가입 (연 $99)
- App Store Connect에 앱 레코드 만들기: **앱 → ＋ 신규 앱**, 번들 ID `com.notdobe.pdf` (이미 쓰이면 `app.json`의 `ios.bundleIdentifier`를 바꾸세요). *API 키는 앱 레코드를 대신 만들어 주지 않습니다.*

### ⚠️ 2) GitHub Secrets 4개 만들기 (본인)
| Secret 이름 | 값 | 어디서 얻나 |
|---|---|---|
| `ASC_KEY_ID` | API 키 ID (10자리 영숫자) | App Store Connect → **사용자 및 액세스 → 통합 → App Store Connect API**의 키 목록 "키 ID" |
| `ASC_ISSUER_ID` | Issuer ID (UUID) | 같은 페이지 맨 위 "Issuer ID" |
| `ASC_KEY_P8` | `.p8` 파일의 **전체 텍스트** (`-----BEGIN PRIVATE KEY-----` ~ `-----END PRIVATE KEY-----` 포함) | 같은 페이지에서 **＋** 로 키 생성 → 다운로드(**딱 한 번만** 가능, 분실 시 새로 생성) |
| `APPLE_TEAM_ID` | Team ID (10자리) | https://developer.apple.com/account → **멤버십 세부 정보**의 "팀 ID" |

API 키를 만들 때 **액세스 권한은 `관리자(Admin)`** 로 하세요. 자동 서명이 배포 인증서와 프로비저닝 프로필을 대신 만들려면 이 권한이 필요합니다 (앱 관리자 권한은 부족할 수 있습니다).

Secret 등록: GitHub 저장소 → **Settings → Secrets and variables → Actions → New repository secret**. `.p8`은 메모장으로 열어 전체를 복사해 붙여 넣으면 됩니다. 이 값들은 채팅·이슈·커밋에 절대 붙여 넣지 마세요.

### 3) 실행
- GitHub → **Actions → TestFlight → Run workflow**, 또는
- 태그 푸시: `git tag v0.1.0 && git push origin v0.1.0`

빌드 번호는 실행 번호(`github.run_number`)를 써서 업로드마다 자동으로 올라갑니다. 업로드 후 App Store Connect 처리에 10~30분이 걸리고, 이후 TestFlight 테스터 초대는 아래 5단계와 같습니다.

### 비용과 주의
- macOS 러너는 분당 요금이 Linux의 10배입니다. 비공개 저장소의 무료 분량(월 2,000분)이면 macOS 약 200분이고, 한 번 빌드에 20~40분쯤 걸립니다. 그래서 푸시마다가 아니라 **수동 실행/태그**에서만 돌도록 했습니다.
- 러너 이미지 `macos-26`을 쓰도록 했습니다(Apple이 최신 Xcode로 빌드한 앱만 받기 때문). 이 이름이 계정에서 안 잡히면 저장소 **Variables**에 `MAC_RUNNER`(예: `macos-15`)를 추가하세요.
- 실패하면 Actions 실행 화면의 `xcode-logs` 아티팩트에 로그가 남습니다.
- 이 워크플로는 이 환경(Linux)에서 **실행해 보지 못했습니다.** 문법은 actionlint로 검사했지만, 첫 실행에서 서명·Pod 단계 등이 실패할 수 있으니 로그를 알려 주세요.

---

## B. EAS Build로 올리기

이 저장소는 **EAS Build**(Expo의 클라우드 빌드)로 iOS 앱을 빌드하고 TestFlight에 올리도록 준비돼 있습니다.
Mac이나 Xcode 없이도 가능합니다. 아래 ⚠️ 표시는 **Apple/Expo 계정이 필요해서 본인이 직접 해야 하는 단계**입니다.

## 0. 준비 완료된 것 (코드 쪽)
- `eas.json` 빌드/제출 프로필, `app.json`(번들 ID `com.notdobe.pdf`, 빌드 번호, 1024px 아이콘, 사진 권한 문구, 암호화 신고 `ITSAppUsesNonExemptEncryption=false`)
- 의존성을 Expo SDK 58 호환 버전으로 고정 (`react-native 0.88.2` 등)
- `expo prebuild`로 네이티브 iOS 프로젝트가 생성되는 것까지 확인

## 1. ⚠️ 계정 준비 (본인)
1. **Apple Developer Program 가입** — 연 $99. TestFlight에 올리려면 필수입니다. https://developer.apple.com/programs/
2. **Expo 계정 생성** — 무료. https://expo.dev/signup
3. 번들 ID `com.notdobe.pdf`가 이미 다른 사람에게 등록돼 있으면 충돌합니다. 그럴 땐 `app.json`의 `ios.bundleIdentifier`를 본인 도메인 기반(예: `com.내이름.notdobepdf`)으로 바꾸세요.

## 2. ⚠️ App Store Connect에 앱 만들기 (본인)
1. https://appstoreconnect.apple.com → **앱** → **＋ 신규 앱**
2. 플랫폼 iOS, 이름 `Notdobe PDF`(이미 쓰이면 다른 이름), 기본 언어 한국어, 번들 ID는 `com.notdobe.pdf` 선택, SKU는 아무 문자열.
3. 만들어진 앱의 **Apple ID(숫자)** 를 메모해 두세요 (`eas submit`에서 쓸 수 있음).

## 3. ⚠️ 빌드 (본인 터미널)
```bash
npm install
npx eas-cli login          # Expo 계정 로그인
npx eas-cli init           # 프로젝트를 Expo 계정에 연결 (app.json에 projectId가 추가됨 → 커밋하세요)
npm run build:ios          # = eas build --platform ios --profile production
```
첫 빌드 때 EAS가 **Apple 로그인**(Apple ID, 2단계 인증 코드)을 물어보고, 배포 인증서·프로비저닝 프로필을 **자동으로 생성/관리**해 줍니다. 직접 인증서를 만들 필요는 없습니다. 빌드는 보통 15~30분 걸립니다.

## 4. ⚠️ TestFlight 제출 (본인)
```bash
npm run submit:ios         # = eas submit ... --latest
```
App Store Connect API 키 또는 Apple 로그인을 묻습니다. 제출 후 처리에 10~30분이 걸리고, 메일로 "처리 완료"가 옵니다.

## 5. ⚠️ 테스터 초대 (본인)
- **내부 테스트**(최대 100명, 심사 없음): App Store Connect → 앱 → TestFlight → 내부 그룹 → 테스터 추가. 테스터는 App Store Connect 사용자여야 합니다.
- **외부 테스트**(최대 10,000명): 첫 빌드는 Apple **베타 앱 심사**(보통 1일 이내)가 필요하고, 테스트 정보·연락처를 입력해야 합니다.
- 테스터 기기에 **TestFlight 앱**을 설치하고 초대 메일의 링크/코드로 참여합니다.

## 자주 막히는 곳
| 증상 | 원인 / 해결 |
|---|---|
| `Bundle identifier is not available` | 번들 ID가 이미 사용 중 → 위 1-3처럼 변경 |
| 제출 시 아이콘 오류 | `assets/icon.png`는 알파 없는 1024×1024로 준비돼 있음. 교체한다면 투명 배경 금지 |
| 같은 빌드 번호 거부 | `production` 프로필이 `autoIncrement`로 자동 증가시킴 |
| 수출 규정(암호화) 질문 | `ITSAppUsesNonExemptEncryption=false`로 설정됨. 앱은 표준 암호화(PDF AES)만 쓰는데 이는 면제 대상일 수 있으나, 최종 판단은 본인이 App Store Connect 질문에서 확인하세요 |
| 개인정보 보호 질문 | 이 앱은 서버로 데이터를 보내지 않음(분석·광고 SDK 없음). "데이터 수집 안 함"으로 답할 수 있는지 본인이 최종 확인 |

## 이 환경에서 하지 못한 것
- 실제 EAS 빌드 실행, Apple 로그인, App Store Connect 설정 — 계정 로그인이 필요하고 이 세션에선 Expo/Apple 서버에 접근할 수 없습니다.
- iOS 실기기/시뮬레이터 실행 — 이 환경은 Linux입니다. **첫 TestFlight 빌드가 사실상 첫 실기기 테스트**이므로, 화면 동작(드래그, 서명 패드, 폰트 로딩)은 그때 확인하고 문제가 있으면 알려 주세요.
