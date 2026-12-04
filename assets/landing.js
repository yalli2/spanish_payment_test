/* 후안샘의 기초 스페인어 문법 — 첫 화면: 커리큘럼, 수강료, 수강신청(토스페이먼츠 결제위젯) */
(function () {
  "use strict";
  var C = window.SB_CONFIG, HC = window.HC, esc = HC.esc, LS = window.SB_LESSONS;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var DEMO = !C.workerUrl || !C.tossClientKey;
  var api = function (p) { return C.workerUrl.replace(/\/+$/, "") + p; };
  var won = function (n) { return Number(n).toLocaleString("ko-KR"); };
  function mins(s) { return Math.round(s / 60) + "분"; }
  function label(l) { return l.n === 0 ? "서론" : l.n + "장"; }

  /* ---------- 커리큘럼 ---------- */
  $("#parts").innerHTML = window.SB_PARTS.map(function (p, pi) {
    var ls = LS.filter(function (l) { return l.part === pi; });
    return '<div class="block reveal' + (pi % 2 ? " b" : "") + '"><h3><span class="tag">Parte ' + (pi + 1) + "</span>" + esc(p[0].replace(/^Parte \d · /, "")) + "</h3><p>" + esc(p[1]) + "</p>" +
      ls.map(function (l) {
        return '<div class="lesson"><div class="num">' + label(l) + '</div><div><div class="t">' + l.icon + " " + esc(l.title) +
          (C.freeLessons.indexOf(l.n) >= 0 ? '<span class="free">GRATIS</span>' : "") + '</div><div class="s"><span class="es" style="font-size:17px">' + esc(l.es) + '</span></div></div><div class="d">' + mins(l.dur) + "</div></div>";
      }).join("") + "</div>";
  }).join("");

  /* ---------- 무료 강의 ---------- */
  var pv = $("#previewVideo"), msg = $("#previewMsg");
  function setFree(n) {
    var l = LS[n]; msg.classList.remove("show");
    pv.src = C.videoBase + l.video;
    fetch(pv.src, { method: "HEAD" }).then(function (r) { if (!r.ok) msg.classList.add("show"); }).catch(function () {});
    $$("#freeTabs button").forEach(function (b) { b.classList.toggle("on", +b.dataset.n === n); });
  }
  pv.addEventListener("error", function () { msg.classList.add("show"); });
  $("#freeTabs").innerHTML = C.freeLessons.map(function (n) { return '<button type="button" data-n="' + n + '">' + label(LS[n]) + " · " + esc(LS[n].title) + "</button>"; }).join("");
  $$("#freeTabs button").forEach(function (b) { b.onclick = function () { setFree(+b.dataset.n); }; });
  setFree(C.freeLessons[0]);

  /* ---------- 판매자 정보 ---------- */
  var S = C.seller, parts = [["상호", S.name], ["대표", S.ceo], ["사업자등록번호", S.bizNo], ["통신판매업 신고번호", S.mailOrderNo], ["주소", S.address], ["전화", S.phone], ["이메일", S.email], ["개인정보 보호책임자", S.privacyOfficer]];
  $("#biz").innerHTML = parts.filter(function (p) { return p[1]; }).map(function (p) { return "<span>" + esc(p[0]) + " " + esc(p[1]) + "</span>"; }).join("") + "<br>© " + new Date().getFullYear() + " DAINEDU. All rights reserved.";

  /* ---------- 수강료 ---------- */
  var plans = C.plans.slice();
  function renderPlans() {
    $("#plans").innerHTML = plans.map(function (p) {
      var month = Math.round(p.price / (p.days / 30) / 10) * 10;
      return '<div class="plan' + (p.popular ? " pop" : "") + '">' + (p.popular ? '<span class="badge">가장 많이 선택</span>' : "") +
        "<h3>" + esc(p.name) + '</h3><div class="price-krw">' + won(p.price) + "<small>원</small></div><div class=\"per\">월 " + won(month) + "원꼴 · 1회 결제</div>" +
        "<ul><li>31강 필기노트 영상 전체</li><li>30개 장 연습문제·종합 퀴즈·오답노트</li><li>동사변화 연습장·후안샘 봇</li><li>" + esc(p.note || "") + "</li></ul>" +
        '<button class="btn ' + (p.popular ? "btn-pri" : "btn-ghost") + '" data-buy="' + esc(p.id) + '">' + esc(p.name) + " 신청</button></div>";
    }).join("");
    var min = plans.reduce(function (m, p) { return Math.min(m, p.price); }, Infinity);
    $$("[data-minprice]").forEach(function (e) { e.textContent = won(min); });
  }
  renderPlans();
  if (!DEMO) fetch(api("/api/plans")).then(function (r) { return r.json(); }).then(function (d) {
    if (d && d.plans && d.plans.length) { plans = d.plans.map(function (w) { var loc = C.plans.filter(function (p) { return p.id === w.id; })[0] || {}; return Object.assign({}, loc, w); }); renderPlans(); }
  }).catch(function () {});

  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }); }, { threshold: .1 });
    $$(".reveal").forEach(function (el) { io.observe(el); });
  } else $$(".reveal").forEach(function (el) { el.classList.add("in"); });

  /* ================= 수강신청 ================= */
  var modal = $("#buy"), body = $("#buyBody"), cur = null, step = 0, authReady = false;
  // 토스 결제위젯은 한 번만 그려야 하므로 모달 안에 고정 영역을 둡니다
  var tossBox = document.createElement("div");
  tossBox.innerHTML = '<div id="payment-method"></div><div id="agreement"></div>';
  tossBox.hidden = true;
  $(".mbox", modal).appendChild(tossBox);
  var payBtnBox = document.createElement("div");
  payBtnBox.hidden = true;
  $(".mbox", modal).appendChild(payBtnBox);

  function planById(id) { return plans.filter(function (p) { return p.id === id; })[0] || plans.filter(function (p) { return p.popular; })[0] || plans[0]; }
  function setStep(n) { step = n; $$(".stepper span", modal).forEach(function (s, i) { s.classList.toggle("on", i < n); }); }
  function renderSum() {
    $("#planpick").innerHTML = plans.map(function (p) { return '<button type="button" data-p="' + esc(p.id) + '" class="' + (p.id === cur.id ? "on" : "") + '">' + esc(p.name) + "</button>"; }).join("");
    $$("#planpick button").forEach(function (b) { b.onclick = function () { cur = planById(b.dataset.p); renderSum(); if (widgets) widgets.setAmount({ currency: "KRW", value: cur.price }); }; });
    $("#sum").innerHTML = "<div><b>" + esc(cur.name) + "</b><small>31강 영상 + 인터랙티브 학습 사이트</small></div><div class=\"p\">" + won(cur.price) + "원</div>";
  }
  function open(planId) {
    cur = planById(planId);
    modal.classList.add("open"); document.body.style.overflow = "hidden";
    renderSum();
    body.innerHTML = '<div class="spin"></div>';
    HC.initAuth().then(function () {
      if (!authReady) { authReady = true; HC.onUser(function () { if (modal.classList.contains("open")) route(); }); } else route();
    }).catch(function () { body.innerHTML = '<div class="au-msg au-err">연결에 문제가 있어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.</div>'; });
  }
  function close() { modal.classList.remove("open"); document.body.style.overflow = ""; }
  $$("[data-close]", modal).forEach(function (b) { b.onclick = close; });
  modal.addEventListener("click", function (e) { if (e.target === modal) close(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && modal.classList.contains("open")) close(); });
  document.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-buy]"); if (b) { e.preventDefault(); open(b.getAttribute("data-buy")); } });
  if (/[?&]buy/.test(location.search)) setTimeout(function () { open(); }, 300);

  function route() {
    var u = HC.currentUser();
    if (u === undefined) return;
    if (!u) { tossBox.hidden = payBtnBox.hidden = true; setStep(1); HC.renderLogin(body, "up", "<b>1단계.</b> 수강권을 보관할 계정을 만들어 주세요. 이 계정으로 강의실에 들어갑니다."); return; }
    setStep(2); renderPay();
  }
  function fail(t) { var o = $(".au-out", body); if (o) o.innerHTML = t ? '<div class="au-msg au-err">' + esc(t) + "</div>" : ""; }

  function renderPay() {
    var u = HC.currentUser(), ini = (u.displayName || u.email || "?").trim().charAt(0).toUpperCase();
    body.innerHTML = '<div class="who"><span class="av">' + esc(ini) + "</span><div>수강권이 저장될 계정<br><b>" + esc(u.email) + '</b></div><button type="button" data-a="switch">변경</button></div><div id="already"></div><div class="au-out"></div>' +
      (DEMO ? '<div class="demo"><b>데모 모드</b> — 아직 결제가 연결되지 않았어요(<code>assets/config.js</code>에 토스페이먼츠 키와 결제 서버 주소를 넣으면 실제 결제창이 나옵니다). 아래 버튼은 결제 후 흐름만 보여 줍니다.</div><button class="btn btn-pri btn-block" data-a="demo">결제 흐름 미리보기 (데모)</button>' : "");
    $('[data-a="switch"]', body).onclick = function () { HC.signOut(); };
    HC.checkAccess(u).then(function (r) {
      if (r.ok && $("#already")) $("#already").innerHTML = '<div class="au-msg au-ok" style="margin:0 0 12px">이미 수강 중이에요' + (r.expiresAt ? " (" + esc(r.expiresAt) + "까지)" : "") + '. 다시 구매하면 기간이 이어서 늘어납니다. <a href="aula/">강의실로 →</a></div>';
    }).catch(function () {});
    if (DEMO) { $('[data-a="demo"]', body).onclick = function () { location.href = "success.html?demo=1"; }; return; }
    mountToss(u);
  }

  /* ---------- 토스페이먼츠 결제위젯 ---------- */
  var widgets = null, tossLoading = null, widgetsFor = null;
  function loadToss() {
    if (window.TossPayments) return Promise.resolve();
    if (tossLoading) return tossLoading;
    tossLoading = new Promise(function (res, rej) {
      var s = document.createElement("script"); s.src = "https://js.tosspayments.com/v2/standard";
      s.onload = res; s.onerror = function () { tossLoading = null; rej(); }; document.head.appendChild(s);
    });
    return tossLoading;
  }
  function mountToss(u) {
    tossBox.hidden = false;
    payBtnBox.hidden = false;
    payBtnBox.innerHTML = '<button class="btn btn-pri btn-block" id="payNow" disabled>결제하기</button><div class="secure">🔒 결제는 토스페이먼츠가 처리하며, 카드 정보는 저장하지 않습니다.</div>';
    loadToss().then(function () {
      if (widgets && widgetsFor === u.uid) return widgets.setAmount({ currency: "KRW", value: cur.price });
      if (widgets && widgetsFor !== u.uid) { location.reload(); return; } // 계정이 바뀌면 위젯을 새로 그림
      widgetsFor = u.uid;
      widgets = window.TossPayments(C.tossClientKey).widgets({ customerKey: u.uid });
      return widgets.setAmount({ currency: "KRW", value: cur.price }).then(function () {
        return Promise.all([
          widgets.renderPaymentMethods({ selector: "#payment-method", variantKey: "DEFAULT" }),
          widgets.renderAgreement({ selector: "#agreement", variantKey: "AGREEMENT" })
        ]);
      });
    }).then(function () {
      var btn = $("#payNow"); btn.disabled = false;
      btn.onclick = function () { pay(u, btn); };
    }).catch(function () { fail("결제창을 불러오지 못했어요. 광고 차단 기능을 끄거나 다른 브라우저로 시도해 주세요."); });
  }
  function post(path, data) {
    return fetch(api(path), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data || {}) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) { var e = new Error(j.error || "error"); e.data = j; throw e; } return j; }); });
  }
  function pay(u, btn) {
    btn.disabled = true; fail("");
    post("/api/orders", { plan: cur.id, email: HC.emailOf(u), name: u.displayName || "" }).then(function (o) {
      return widgets.requestPayment({
        orderId: o.orderId, orderName: o.orderName,
        successUrl: C.root + "success.html", failUrl: C.root + "fail.html",
        customerEmail: u.email, customerName: (u.displayName || "").slice(0, 100) || undefined
      });
    }).catch(function (e) {
      btn.disabled = false;
      if (e && e.code === "USER_CANCEL") return fail("결제를 취소했어요. 원하실 때 다시 시도해 주세요.");
      fail((e && e.data && e.data.message) || (e && e.message) || "결제를 시작하지 못했어요. 잠시 후 다시 시도해 주세요.");
    });
  }
})();
