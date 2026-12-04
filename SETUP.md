# 후안샘의 기초 스페인어 문법 — 판매 사이트 설치 안내

한국인 대상 「기초 스페인어 문법」(서론+30장, 31강) 판매 사이트입니다.
**토스페이먼츠 결제 → 수강권 자동 발급 → 내 강의실(영상) → 장별 연습문제(학습 사이트)** 가 사람 손 없이 이어집니다.

```
고객 ─▶ 판매 사이트 (index.html)
         ① Google/이메일 가입  ② 토스 결제위젯(카드·카카오페이·네이버페이·토스페이·계좌이체)
         ▼
   Cloudflare Worker (worker/) ── 금액 검증 → 토스 결제 승인
         ③ Firestore(dainedu-sites) users/{이메일}.sites += dainedu_spanish_basic_grammar, expiresAt
         ▼
   aula/ 내 강의실 (31강 영상, 진도) ─▶ study/chNN.html 연습문제 (dainedu_spanish_basic_grammar)
```

- 회원·권한 데이터는 **기존 관리 콘솔(site_main_control)과 공유**합니다. 결제한 고객은 콘솔 [회원]에 자동으로 생깁니다(`buyer.source = spanish_basic`).
- 다시 구매하면 남은 기간에 이어서 연장. 이미 기한 없이 쓰던 회원(국제학교 학생 등)에게는 기한을 걸지 않습니다.
- 키를 넣기 전에는 **데모 모드**(결제 없음)로 열립니다.

---

## 1. 저장소에 올리고 사이트 열기
1. 저장소 **Settings → Pages → Source: GitHub Actions**
2. **Actions → Deploy spanish basic shop → Run workflow**
3. 몇 분 뒤 `https://yalli2.github.io/spanish_payment_test/` 에서 열립니다. 학습 사이트는 `/study/` 로 함께 배포돼요.

## 2. 강의 영상 31개 올리기 (둘 중 하나)
- **간단: 저장소 `video/` 폴더**에 `ch00.mp4`~`ch30.mp4` 이름으로 넣기 (원본 기준 약 750MB).
  GitHub Pages 한도(사이트 1GB, 월 트래픽 약 100GB) 때문에 한 달 수강생이 약 130명을 넘으면 아래 방식으로 옮기세요.
- **권장: Cloudflare R2**(10GB 무료, 전송료 무료) 버킷에 같은 이름으로 올리고 공개 주소를 `assets/config.js`의 `videoBase`에 넣기.

원본 위치: `C:\Users\다인에듀\Downloads\기초스페인어문법_강의영상\` (잡음제거본이 있는 장은 그쪽이 음질이 좋지만 용량이 2배입니다)

## 3. 학습 사이트를 '지정 회원만'으로
관리 콘솔 → 사이트 → **dainedu_spanish_basic_grammar** → **🔒 지정 회원만(private)**.
기존 수강생(ClassIn 등)은 그룹으로 묶어 권한을 주세요.

## 4. 토스페이먼츠
1. tosspayments.com 가입 → **개발자센터 → API 키 → 결제위젯 연동 키**
   - 클라이언트 키 `test_gck_...` → `assets/config.js`의 `tossClientKey`
   - 시크릿 키 `test_gsk_...` → Worker Secret `TOSS_SECRET_KEY` (사이트에 절대 넣지 마세요)
2. 테스트 키로 끝까지 시험한 뒤 **전자결제 신청(심사)** → 승인되면 `live_gck` / `live_gsk`로 교체
   - 심사 때 사이트에 상품·가격, 환불규정(terms.html), 사업자정보, 개인정보처리방침(privacy.html)이 보여야 합니다 → 아래 6단계 판매자 정보를 꼭 채우세요.
3. 상점관리자에서 결제위젯에 쓸 결제수단(카드·간편결제·계좌이체 등)을 고릅니다.
4. 가상계좌를 쓴다면 **개발자센터 → 웹훅**에 `https://(Worker 주소)/api/toss-webhook` 등록 (입금되면 자동 발급).

## 5. Cloudflare Worker (무료) — 결제 승인 서버
Hablemos Coreano와 같은 방식입니다.
1. Workers & Pages → Create → Worker 이름 `spanish-basic-pay` → `worker/src/index.js` 붙여넣고 Deploy
2. Settings → Variables and Secrets
   | 이름 | 종류 | 값 |
   |---|---|---|
   | `TOSS_SECRET_KEY` | **Secret** | 토스 시크릿 키 |
   | `GCP_SA_JSON` | **Secret** | Firebase 서비스 계정 키 JSON 전체 (Hablemos Coreano와 같은 파일 사용 가능) |
   | `ALLOWED_ORIGINS` | Text | `https://yalli2.github.io` (도메인을 사면 `,https://도메인` 추가) |
3. Worker 주소를 `assets/config.js`의 `workerUrl`에 넣고 커밋

## 6. 판매자 정보 — `assets/config.js`의 `seller`
사업자등록번호, 통신판매업 신고번호, 주소를 채우면 하단·약관·개인정보처리방침에 자동으로 표시됩니다.

## 7. 테스트 (토스 테스트 키)
1. 사이트 → 수강신청 → Google 로그인 → 결제위젯에서 테스트 결제 (테스트 키는 실제 돈이 나가지 않음)
2. 결제 완료 화면 → 내 강의실 → 영상·연습문제 링크 확인
3. 관리 콘솔 [회원]에 수강권·만료일이 생겼는지 확인

---

### 가격 바꾸기
`worker/src/index.js`의 `PLANS`(실제 결제 금액)와 `assets/config.js`의 `plans`(표시)를 함께 수정.

### 환불
토스페이먼츠 상점관리자 → 거래 → 결제 취소. 그다음 관리 콘솔에서 그 회원의 권한을 빼거나 정지.
주문 기록은 Firestore `orders/{주문번호}`, 결제 전 주문은 `pending_orders/{주문번호}`에 남습니다.

### 꼭 확인하세요
- `terms.html` 환불규정의 부분 환불 조항은 "관련 법령의 반환 기준에 따른다"로 적어 두었습니다. 학원법 시행령의 원격교습 수강료 반환 기준을 확인해 구체적인 비율로 바꾸시길 권합니다.
- 영상 파일 주소를 아는 사람은 로그인 없이 볼 수 있습니다(저가 판매에선 일반적인 수준). 더 막으려면 R2 + Worker 서명 URL 방식으로 바꿀 수 있어요.
