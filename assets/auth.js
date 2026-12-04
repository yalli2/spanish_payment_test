/* 후안샘의 기초 스페인어 문법 — 로그인·수강권 확인
   site_main_control(guard.js)과 같은 Firebase 프로젝트·같은 권한 규칙을 씁니다.
   앱 이름('smc')을 guard.js와 맞춰, 같은 주소의 학습 사이트(study/)와 로그인이 이어집니다. */
(function () {
  "use strict";
  var C = window.SB_CONFIG;
  var HC = (window.HC = window.HC || {});

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function today() { return new Date().toLocaleDateString("sv-SE"); }
  HC.esc = esc; HC.today = today;

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement("script"); s.src = src; s.async = true; s.onload = res; s.onerror = rej;
      document.head.appendChild(s);
    });
  }

  var ready = null, user, listeners = [];
  HC.fb = null;

  HC.initAuth = function () {
    if (ready) return ready;
    var v = C.firebaseVersion;
    ready = loadScript(C.smcConfigUrl + "?v=" + Math.floor(Date.now() / 3600000)).then(function () {
      var cfg = window.SMC_CONFIG;
      if (!cfg || !cfg.firebase || !cfg.firebase.apiKey) throw new Error("no-config");
      return Promise.all([
        import("https://www.gstatic.com/firebasejs/" + v + "/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/" + v + "/firebase-auth.js"),
        import("https://www.gstatic.com/firebasejs/" + v + "/firebase-firestore.js")
      ]).then(function (m) {
        var A = m[0], Au = m[1], F = m[2];
        var app = A.getApps().filter(function (a) { return a.name === "smc"; })[0] || A.initializeApp(cfg.firebase, "smc");
        var auth = Au.getAuth(app); auth.languageCode = "ko";
        var db = F.getFirestore(app);
        HC.fb = { A: A, Au: Au, F: F, app: app, auth: auth, db: db, admins: (cfg.adminEmails || []).map(function (e) { return String(e).toLowerCase(); }) };
        Au.getRedirectResult(auth).catch(function () {});
        Au.onAuthStateChanged(auth, function (u) { user = u; listeners.forEach(function (fn) { fn(u); }); });
        return HC.fb;
      });
    });
    return ready;
  };
  HC.onUser = function (fn) { listeners.push(fn); if (user !== undefined) fn(user); };
  HC.currentUser = function () { return user; };
  HC.signOut = function () { return HC.fb.Au.signOut(HC.fb.auth); };
  HC.emailOf = function (u) { return u && u.email ? u.email.toLowerCase() : null; };

  /* ---------- 권한 판단: guard.js와 같은 규칙 ---------- */
  function lc(a) { return (a || []).map(function (s) { return String(s).toLowerCase(); }); }
  function hasSite(o) { var S = C.siteId; return !!o && (!!o.allSites || lc(o.sites).indexOf(S) >= 0 || lc(o.pkgSites).indexOf(S) >= 0); }
  function inPeriod(o) { var d = today(); return !(o.startsAt && o.startsAt > d) && !(o.expiresAt && o.expiresAt < d); }

  HC.checkAccess = function (u) {
    var fb = HC.fb, F = fb.F, email = HC.emailOf(u);
    if (!u) return Promise.resolve({ ok: false, reason: "login" });
    if (fb.admins.indexOf(email) >= 0 && u.emailVerified) return Promise.resolve({ ok: true, admin: true });
    if (!u.emailVerified) return Promise.resolve({ ok: false, reason: "verify" });
    function get(col, id) { return F.getDoc(F.doc(fb.db, col, id)).then(function (s) { return s.exists() ? s.data() : null; }, function () { return null; }); }
    return get("users", email).then(function (ud) {
      if (!ud) return { ok: false, reason: "nobuy" };
      if (ud.status === "suspended") return { ok: false, reason: "suspended" };
      if (ud.expiresAt && ud.expiresAt < today()) return { ok: false, reason: "expired", expiresAt: ud.expiresAt };
      if (hasSite(ud)) return { ok: true, expiresAt: ud.expiresAt || "" };
      var gs = ud.groups || [], os = ud.orgs || [];
      if (!gs.length && !os.length) return { ok: false, reason: "nobuy" };
      return Promise.all(gs.map(function (g) { return get("groups", g); }).concat(os.map(function (o) { return get("orgs", o); }))).then(function (list) {
        var groups = list.slice(0, gs.length), orgs = list.slice(gs.length);
        var ok = groups.some(function (G) { return G && inPeriod(G) && hasSite(G); }) ||
          orgs.some(function (O) { return O && O.status !== "paused" && O.status !== "ended" && inPeriod(O) && hasSite(O); });
        return ok ? { ok: true, expiresAt: ud.expiresAt || "" } : { ok: false, reason: "nobuy" };
      });
    });
  };

  /* ---------- 로그인 화면 ---------- */
  var inApp = /(KAKAOTALK|NAVER\(inapp|FBAN|FBAV|Instagram|Line\/|TikTok|musical_ly|Twitter)/i.test(navigator.userAgent || "");
  function errText(e) {
    var c = (e && e.code) || "";
    if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return "이메일 또는 비밀번호가 올바르지 않아요.";
    if (/email-already-in-use/.test(c)) return "이미 가입된 이메일이에요. '이미 회원이에요'로 로그인해 주세요.";
    if (/weak-password/.test(c)) return "비밀번호는 6자 이상으로 정해 주세요.";
    if (/invalid-email/.test(c)) return "이메일 형식을 확인해 주세요.";
    if (/popup-closed|cancelled-popup/.test(c)) return "Google 로그인 창이 닫혔어요. 다시 시도해 주세요.";
    if (/unauthorized-domain/.test(c)) return "이 주소가 아직 Firebase 허용 도메인에 없어요 (관리자 설정 필요).";
    if (/too-many-requests/.test(c)) return "시도가 너무 많아요. 잠시 후 다시 해 주세요.";
    if (/network/.test(c)) return "네트워크 오류가 발생했어요.";
    return (e && e.message) || String(e);
  }

  var G_ICON = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

  /* box 안에 로그인 폼을 그립니다. tab: 'up'(가입) | 'in'(로그인) */
  HC.renderLogin = function (box, tab, intro) {
    tab = tab || "up";
    box.innerHTML =
      (intro ? '<p class="au-intro">' + intro + "</p>" : "") +
      (inApp ? '<div class="au-msg au-warn">카카오톡·인스타그램 같은 앱 안에서는 Google 로그인이 막혀 있어요. 오른쪽 위 ⋯ 메뉴에서 <b>다른 브라우저로 열기</b>를 누르거나, 이메일로 가입해 주세요.</div>' : "") +
      '<button type="button" class="btn btn-google" data-a="google">' + G_ICON + "Google 계정으로 계속하기</button>" +
      '<div class="au-or">또는 이메일로</div>' +
      '<div class="au-tabs"><button type="button" data-t="up" class="' + (tab === "up" ? "on" : "") + '">처음이에요</button><button type="button" data-t="in" class="' + (tab === "in" ? "on" : "") + '">이미 회원이에요</button></div>' +
      (tab === "up" ? '<input class="inp" data-f="nm" placeholder="이름" autocomplete="name">' : "") +
      '<input class="inp" data-f="em" type="email" placeholder="이메일" autocomplete="email">' +
      '<input class="inp" data-f="pw" type="password" placeholder="비밀번호 (6자 이상)" autocomplete="' + (tab === "up" ? "new-password" : "current-password") + '">' +
      '<div class="au-out"></div>' +
      '<button type="button" class="btn btn-pri btn-block" data-a="go">' + (tab === "up" ? "가입하기" : "로그인") + "</button>" +
      (tab === "in" ? '<button type="button" class="btn-link" data-a="forgot">비밀번호를 잊으셨나요?</button>' : "");
    var fb = HC.fb, Au = fb.Au, auth = fb.auth;
    function q(s) { return box.querySelector(s); }
    function msg(t, ok) { q(".au-out").innerHTML = t ? '<div class="au-msg ' + (ok ? "au-ok" : "au-err") + '">' + esc(t) + "</div>" : ""; }
    box.querySelectorAll("[data-t]").forEach(function (b) { b.onclick = function () { HC.renderLogin(box, b.dataset.t, intro); }; });
    q('[data-a="google"]').onclick = function () {
      var p = new Au.GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" });
      Au.signInWithPopup(auth, p).catch(function (e) {
        if (/popup-blocked|operation-not-supported/.test(e.code || "")) return Au.signInWithRedirect(auth, p);
        msg(errText(e));
      });
    };
    function go() {
      var em = (q('[data-f="em"]').value || "").trim(), pw = q('[data-f="pw"]').value || "";
      if (tab === "up") {
        var nm = (q('[data-f="nm"]').value || "").trim();
        Au.createUserWithEmailAndPassword(auth, em, pw).then(function (c) {
          return Promise.all([nm ? Au.updateProfile(c.user, { displayName: nm }) : null, Au.sendEmailVerification(c.user)]);
        }).catch(function (e) { msg(errText(e)); });
      } else {
        Au.signInWithEmailAndPassword(auth, em, pw).catch(function (e) { msg(errText(e)); });
      }
    }
    q('[data-a="go"]').onclick = go;
    q('[data-f="pw"]').onkeydown = function (e) { if (e.key === "Enter") go(); };
    var fg = q('[data-a="forgot"]');
    if (fg) fg.onclick = function () {
      var em = (q('[data-f="em"]').value || "").trim();
      if (!em) return msg("먼저 이메일을 입력해 주세요.");
      Au.sendPasswordResetEmail(auth, em).then(function () { msg("비밀번호 재설정 메일을 보냈어요. 메일함을 확인하세요.", true); }, function (e) { msg(errText(e)); });
    };
  };

  /* 이메일 인증 화면 */
  HC.renderVerify = function (box, onDone) {
    var u = HC.currentUser(), Au = HC.fb.Au;
    box.innerHTML = '<p class="au-intro"><b>' + esc(u.email) + "</b>(으)로 인증 메일을 보냈어요. 메일의 링크를 누른 뒤 아래 버튼을 눌러 주세요.</p>" +
      '<div class="au-out"></div><button type="button" class="btn btn-pri btn-block" data-a="done">인증을 마쳤어요</button>' +
      '<button type="button" class="btn btn-ghost btn-block" data-a="resend">인증 메일 다시 보내기</button>' +
      '<button type="button" class="btn-link" data-a="out">다른 계정으로 로그인</button>';
    function msg(t, ok) { box.querySelector(".au-out").innerHTML = '<div class="au-msg ' + (ok ? "au-ok" : "au-err") + '">' + esc(t) + "</div>"; }
    box.querySelector('[data-a="done"]').onclick = function () {
      u.reload().then(function () { return u.getIdToken(true); }).then(function () {
        if (HC.fb.auth.currentUser.emailVerified) onDone && onDone(); else msg("아직 인증이 확인되지 않아요. 스팸함도 확인해 주세요.");
      });
    };
    box.querySelector('[data-a="resend"]').onclick = function () { Au.sendEmailVerification(u).then(function () { msg("인증 메일을 다시 보냈어요.", true); }, function () { msg("잠시 후 다시 보내 주세요."); }); };
    box.querySelector('[data-a="out"]').onclick = function () { HC.signOut(); };
  };
})();
