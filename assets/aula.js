/* 후안샘의 기초 스페인어 문법 — 내 강의실: 수강권 확인 → 31강 영상 + 장별 연습문제 연결 */
(function () {
  "use strict";
  var C = window.SB_CONFIG, HC = window.HC, esc = HC.esc, LS = window.SB_LESSONS;
  var $ = function (s) { return document.querySelector(s); };
  var gate = $("#gate"), aula = $("#aula"), shown = false;
  function label(l) { return l.n === 0 ? "서론" : l.n + "장"; }
  function card(html) { aula.hidden = true; gate.hidden = false; gate.innerHTML = '<div class="card">' + html + "</div>"; return gate.querySelector(".card"); }
  function me(u, until) {
    $("#me").innerHTML = u ? '<span class="mail">' + esc(u.email) + (until ? " · " + esc(until) + "까지" : "") + '</span><button type="button" id="out">로그아웃</button>' : "";
    var o = $("#out"); if (o) o.onclick = function () { HC.signOut().then(function () { location.reload(); }); };
  }
  var REASON = {
    nobuy: ["🔒", "아직 수강권이 없는 계정이에요", "이미 결제하셨다면, 결제할 때 로그인한 계정(Google 또는 이메일)으로 들어왔는지 확인해 주세요."],
    expired: ["⏰", "수강 기간이 끝났어요", "다시 신청하면 바로 이어서 들을 수 있어요."],
    suspended: ["🚫", "이용이 정지된 계정이에요", "아래 메일로 문의해 주세요."]
  };

  HC.initAuth().then(function () {
    HC.onUser(function (u) {
      if (u === undefined) return;
      if (!u) { me(null); var c = card('<h2 style="font-size:26px;margin-bottom:6px">내 강의실 로그인</h2>'); var b = document.createElement("div"); c.appendChild(b); HC.renderLogin(b, "in", "수강신청할 때 사용한 계정으로 로그인해 주세요."); return; }
      if (!u.emailVerified) { me(u); var v = card('<h2 style="font-size:26px;margin-bottom:6px">이메일 인증이 필요해요</h2>'); var vb = document.createElement("div"); v.appendChild(vb); HC.renderVerify(vb, function () { location.reload(); }); return; }
      card('<div class="spin"></div><p class="center" style="color:var(--ink2)">강의실을 여는 중…</p>');
      HC.checkAccess(u).then(function (r) {
        me(u, r.expiresAt);
        if (r.ok) return open();
        var t = REASON[r.reason] || REASON.nobuy;
        card('<div class="center"><div style="font-size:44px">' + t[0] + '</div><h2 style="font-size:26px;margin:8px 0">' + t[1] + '</h2><p style="color:var(--ink2)">' + t[2] +
          '</p><div style="background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px;font-size:14px;word-break:break-all;margin:12px 0">현재 계정: <b>' + esc(u.email) + "</b></div>" +
          (r.reason === "suspended" ? "" : '<a class="btn btn-pri btn-block" href="../?buy=1">' + (r.reason === "expired" ? "수강 연장하기" : "수강신청하기") + "</a>") +
          '<button class="btn btn-ghost btn-block" id="sw">다른 계정으로 로그인</button><p style="font-size:13px;color:var(--mute);margin-top:14px">문의 <a href="mailto:' + esc(C.seller.email) + '">' + esc(C.seller.email) + "</a></p></div>");
        $("#sw").onclick = function () { HC.signOut(); };
      });
    });
  }).catch(function () {
    card('<div class="center"><div style="font-size:44px">📡</div><h2 style="font-size:24px">연결에 문제가 있어요</h2><p style="color:var(--ink2)">인터넷 연결을 확인해 주세요.</p><button class="btn btn-pri" onclick="location.reload()">다시 시도</button></div>');
  });

  var KEY, st, vid = $("#vid"), curN = 0, saveT = 0;
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
  function study(p) { return C.studyBase + p; }

  function open() {
    if (shown) return; shown = true;
    gate.hidden = true; aula.hidden = false;
    KEY = "sb:prog:" + HC.emailOf(HC.currentUser());
    try { st = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { st = {}; }
    st.done = st.done || []; st.pos = st.pos || {};
    $("#t-hub").href = study("index.html"); $("#t-verbs").href = study("ch30.html"); $("#t-time").href = study("ch03.html");
    var q = parseInt(new URLSearchParams(location.search).get("l"), 10);
    play(q >= 0 && q < LS.length ? q : (st.last || 0), false);
  }

  function renderList() {
    var html = "";
    window.SB_PARTS.forEach(function (p, pi) {
      html += "<h4>" + esc(p[0]) + "</h4>";
      LS.filter(function (l) { return l.part === pi; }).forEach(function (l) {
        var d = st.done.indexOf(l.n) >= 0;
        html += '<button class="li' + (l.n === curN ? " on" : "") + '" data-n="' + l.n + '"><span class="n">' + label(l) + "</span><span>" + esc(l.title) + '<span class="k">' + esc(l.es) + '</span></span><span class="ck">' + (d ? "✓" : "") + "</span></button>";
      });
    });
    $("#list").innerHTML = html;
    Array.prototype.forEach.call(document.querySelectorAll(".li"), function (b) { b.onclick = function () { play(+b.dataset.n, true); }; });
    var p = Math.round(st.done.length / LS.length * 100);
    $("#pbar").style.width = p + "%";
    $("#ptext").textContent = LS.length + "강 중 " + st.done.length + "강 완료 · " + p + "%";
    $("#mark").textContent = st.done.indexOf(curN) >= 0 ? "✓ 수강 완료" : "✓ 수강 완료로 표시";
  }
  function markDone(n) { if (st.done.indexOf(n) < 0) { st.done.push(n); save(); renderList(); } }

  function play(n, autoplay) {
    curN = n; st.last = n; save();
    var l = LS[n];
    $("#vidmsg").classList.remove("show");
    vid.src = C.videoBase + l.video;
    var pos = st.pos[n];
    vid.onloadedmetadata = function () { if (pos && pos < vid.duration - 10) vid.currentTime = pos; };
    if (autoplay) vid.play().catch(function () {});
    $("#lnum").textContent = label(l) + " · 전체 " + LS.length + "강 중 " + (n + 1) + "번째 · " + Math.round(l.dur / 60) + "분";
    $("#ltitle").textContent = l.icon + " " + l.title;
    $("#lko").textContent = l.es;
    $("#lsub").textContent = window.SB_PARTS[l.part][0] + " — " + window.SB_PARTS[l.part][1];
    $("#practice").href = study("ch" + l.id + ".html");
    $("#prev").disabled = n <= 0; $("#next").disabled = n >= LS.length - 1;
    history.replaceState(null, "", "?l=" + n);
    renderList();
    if (autoplay) window.scrollTo({ top: 0, behavior: "smooth" });
  }
  vid.addEventListener("error", function () { if (vid.getAttribute("src")) $("#vidmsg").classList.add("show"); });
  vid.addEventListener("timeupdate", function () {
    if (!vid.duration) return;
    if (Date.now() - saveT > 4000) { saveT = Date.now(); st.pos[curN] = Math.floor(vid.currentTime); save(); }
    if (vid.currentTime / vid.duration > 0.9) markDone(curN);
  });
  vid.addEventListener("ended", function () { markDone(curN); st.pos[curN] = 0; save(); });
  $("#mark").onclick = function () { var i = st.done.indexOf(curN); if (i >= 0) st.done.splice(i, 1); else st.done.push(curN); save(); renderList(); };
  $("#prev").onclick = function () { if (curN > 0) play(curN - 1, true); };
  $("#next").onclick = function () { if (curN < LS.length - 1) play(curN + 1, true); };
})();
