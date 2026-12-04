/* ============================================================
   후안샘의 기초 스페인어 문법 — 판매 사이트 설정 (여기만 고치면 됩니다)
   ============================================================ */
window.SB_CONFIG = {
  brand: "후안샘의 기초 스페인어 문법",

  /* ① 결제 서버(Cloudflare Worker) 주소 — 비워 두면 '데모 모드'(실제 결제 없음) */
  workerUrl: "",

  /* ② 토스페이먼츠 '결제위젯 연동 키'의 클라이언트 키 (공개값)
        개발자센터 > API 키 > 결제위젯 연동 키. 테스트는 test_gck_..., 실결제는 live_gck_... */
  tossClientKey: "",

  /* ③ 요금제 — 화면 표시용. 실제 결제 금액은 Worker(worker/src/index.js의 PLANS)가 정합니다. */
  plans: [
    { id: "m3",  name: "3개월 수강권",  price: 19900, days: 90,
      note: "한 번 끝까지 완주하기 좋은 기간" },
    { id: "m12", name: "12개월 수강권", price: 39000, days: 365, popular: true,
      note: "복습까지 넉넉하게 · 월 3,250원꼴" }
  ],

  /* ④ 무료 공개 강의 (영상 번호: 0 = 서론) */
  freeLessons: [0, 1],

  /* ⑤ 접속 관리(site_main_control)와 연결 — 바꾸지 마세요 */
  siteId: "dainedu_spanish_basic_grammar",
  smcConfigUrl: "https://yalli2.github.io/site_main_control/config.js",
  firebaseVersion: "10.12.2",

  /* ⑥ 학습 사이트·영상 위치 — GitHub Actions가 dainedu_spanish_basic_grammar를 study/ 에 함께 배포합니다.
        영상을 Cloudflare R2 등으로 옮기면 videoBase만 그 주소로 바꾸세요 (예: "https://pub-xxxx.r2.dev/") */
  studyBase: "study/",
  videoBase: "video/",

  /* ⑦ 판매자 정보 (전자상거래법 표시 — 빈 칸은 화면에 안 나옵니다) */
  seller: {
    name: "다인원격평생교육직업학원 (DAINEDU)",
    ceo: "황부연",
    bizNo: "",          // 사업자등록번호
    mailOrderNo: "",    // 통신판매업 신고번호
    address: "",        // 사업장 주소
    phone: "031-429-0701",
    email: "admin@dainedu.net",
    privacyOfficer: "황부연"   // 개인정보 보호책임자
  }
};

/* 사이트 첫 주소 자동 계산 (GitHub Pages 하위 주소·자체 도메인 모두 동작) */
(function () {
  var C = window.SB_CONFIG, s = document.currentScript;
  var root = s && s.src ? s.src.replace(/assets\/config\.js.*$/, "") : "/";
  C.root = root;
  ["studyBase", "videoBase"].forEach(function (k) { if (!/^(https?:)?\/\//.test(C[k])) C[k] = root + C[k]; });
})();
