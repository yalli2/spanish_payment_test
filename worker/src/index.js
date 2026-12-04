/**
 * 후안샘의 기초 스페인어 문법 — 토스페이먼츠 결제 승인 + 수강권 자동 부여 서버 (Cloudflare Worker)
 *
 * 흐름: 사이트 → POST /api/orders        주문 생성 (금액은 여기 PLANS로 고정, Firestore pending_orders에 기록)
 *       → 토스 결제위젯으로 결제 → success.html?paymentKey&orderId&amount
 *       → 사이트 → POST /api/confirm      토스에 결제 승인 요청(금액 검증) → users/{email}에 수강권 기록
 *       가상계좌: 입금 대기로 저장 → 토스 웹훅(POST /api/toss-webhook) 도착 시 결제 상태를 토스에 다시 조회해 확인 후 발급
 *
 * 설정 (Cloudflare 대시보드 > Worker > Settings > Variables and Secrets)
 *   TOSS_SECRET_KEY  (Secret) 토스페이먼츠 결제위젯 연동 키의 시크릿 키 (test_gsk_... / live_gsk_...)
 *   GCP_SA_JSON      (Secret) Firebase 서비스 계정 키 JSON 파일 내용 전체
 *   ALLOWED_ORIGINS  (Text)   https://yalli2.github.io,https://(나중에 산 도메인)
 */

/* ▼ 실제 결제 금액 (사이트 assets/config.js 표시값과 맞춰 주세요) */
const PLANS = {
  m3:  { name: "3개월 수강권",  price: 19900, days: 90 },
  m12: { name: "12개월 수강권", price: 39000, days: 365 }
};
const SITE_ID = "dainedu_spanish_basic_grammar";
const COURSE = "기초 스페인어 문법";
const TOSS = "https://api.tosspayments.com";
const BANKS = { "39": "경남은행", "34": "광주은행", "04": "KB국민은행", "03": "IBK기업은행", "11": "NH농협은행", "31": "대구은행", "32": "부산은행", "45": "새마을금고", "07": "수협은행", "88": "신한은행", "48": "신협", "20": "우리은행", "71": "우체국", "37": "전북은행", "35": "제주은행", "90": "카카오뱅크", "89": "케이뱅크", "92": "토스뱅크", "81": "하나은행", "27": "씨티은행", "23": "SC제일은행" };

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    const cors = corsHeaders(origin, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    try {
      if (req.method === "GET" && url.pathname === "/api/plans")
        return json({ currency: "KRW", plans: Object.entries(PLANS).map(([id, p]) => ({ id, ...p })) }, 200, cors);
      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/api/health"))
        return json({ ok: true, service: COURSE, mode: String(env.TOSS_SECRET_KEY || "").startsWith("live_") ? "live" : "test" }, 200, cors);
      // 토스 웹훅은 서버→서버 호출이라 Origin 검사 없이 받되, 내용은 토스에 다시 조회해서 확인
      if (req.method === "POST" && url.pathname === "/api/toss-webhook") return json(await webhook(env, await req.json().catch(() => ({}))), 200, {});

      if (!cors["Access-Control-Allow-Origin"]) return json({ error: "FORBIDDEN_ORIGIN" }, 403, cors);
      if (req.method === "POST" && url.pathname === "/api/orders") return json(await createOrder(env, await req.json().catch(() => ({}))), 200, cors);
      if (req.method === "POST" && url.pathname === "/api/confirm") return json(await confirm(env, await req.json().catch(() => ({}))), 200, cors);
      return json({ error: "NOT_FOUND" }, 404, cors);
    } catch (e) {
      console.error("ERR", e.code || "", e.message, e.detail ? JSON.stringify(e.detail).slice(0, 800) : "");
      return json({ error: e.code || "SERVER_ERROR", message: e.publicMessage || undefined }, e.status || 500, cors);
    }
  }
};

function json(obj, status, headers) { return new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...headers } }); }
function corsHeaders(origin, env) {
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
  const test = !String(env.TOSS_SECRET_KEY || "").startsWith("live_");
  const ok = allowed.includes(origin) || (test && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
  return ok ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Vary": "Origin" } : { "Vary": "Origin" };
}
function fail(code, status, publicMessage, detail) { const e = new Error(code); e.code = code; e.status = status; e.publicMessage = publicMessage; e.detail = detail; return e; }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function todayKST(off = 0) { return new Date(Date.now() + 9 * 3600e3 + off * 86400e3).toISOString().slice(0, 10); }
function addDays(ymd, days) { const d = new Date(ymd + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }

/* ------------------------------ 토스페이먼츠 ------------------------------ */
async function toss(env, method, path, body, idem) {
  const h = { Authorization: "Basic " + btoa(env.TOSS_SECRET_KEY + ":"), "Content-Type": "application/json" };
  if (idem) h["Idempotency-Key"] = idem;
  const r = await fetch(TOSS + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j };
}

async function createOrder(env, { plan, email, name }) {
  const p = PLANS[plan];
  email = String(email || "").trim().toLowerCase();
  if (!p) throw fail("BAD_PLAN", 400, "수강권 종류가 올바르지 않아요.");
  if (!EMAIL_RE.test(email) || email.length > 100) throw fail("BAD_EMAIL", 400, "이메일을 확인해 주세요.");
  const rand = crypto.getRandomValues(new Uint8Array(9)); 
  const orderId = "SB" + todayKST().replace(/-/g, "") + "-" + Array.from(rand, b => b.toString(36).padStart(2, "0")).join("").slice(0, 14);
  const orderName = (COURSE + " " + p.name).slice(0, 100);
  await fsCreate(env, "pending_orders/" + orderId, { orderId, plan, email, name: String(name || "").slice(0, 60), amount: p.price, days: p.days, status: "pending", site: SITE_ID });
  return { orderId, orderName, amount: p.price };
}

async function confirm(env, { paymentKey, orderId, amount }) {
  if (!paymentKey || !/^[A-Za-z0-9_-]{6,64}$/.test(orderId || "")) throw fail("BAD_REQUEST", 400, "결제 정보가 올바르지 않아요.");
  const done = await fsGet(env, "orders/" + orderId);
  if (done) return { ok: true, email: done.email, plan: done.plan, expiresAt: done.expiresAt, already: true };
  const pend = await fsGet(env, "pending_orders/" + orderId);
  if (!pend) throw fail("ORDER_NOT_FOUND", 404, "주문을 찾을 수 없어요.");
  const p = PLANS[pend.plan];
  if (!p || Number(amount) !== Number(pend.amount) || Number(pend.amount) !== p.price) throw fail("AMOUNT_MISMATCH", 400, "결제 금액이 주문과 달라요. 결제가 승인되지 않았습니다.");

  let r = await toss(env, "POST", "/v1/payments/confirm", { paymentKey, orderId, amount: Number(amount) }, "confirm-" + orderId);
  if (!r.ok && r.j && r.j.code === "ALREADY_PROCESSED_PAYMENT") r = await toss(env, "GET", "/v1/payments/" + encodeURIComponent(paymentKey));
  if (!r.ok) throw fail("TOSS_" + ((r.j && r.j.code) || "CONFIRM"), 400, (r.j && r.j.message) || "결제 승인에 실패했어요.", r.j);
  return settle(env, r.j, pend);
}

/* 결제 객체(Payment)를 보고 발급 또는 입금 대기 처리 */
async function settle(env, pay, pend) {
  const p = PLANS[pend.plan];
  if (pay.orderId !== pend.orderId || Number(pay.totalAmount) !== p.price) throw fail("AMOUNT_MISMATCH", 400, "결제 정보가 주문과 달라요.", { pay: pay.totalAmount });
  if (pay.status === "WAITING_FOR_DEPOSIT") {
    await fsPatch(env, "pending_orders/" + pend.orderId, { status: "waiting", paymentKey: pay.paymentKey });
    const va = pay.virtualAccount || {};
    return { ok: false, pending: true, virtualAccount: { bank: BANKS[va.bankCode] || va.bankCode || va.bank || "", accountNumber: va.accountNumber, customerName: va.customerName, dueDate: va.dueDate } };
  }
  if (pay.status !== "DONE") throw fail("NOT_DONE", 402, "결제가 완료되지 않았어요.", { status: pay.status });
  const expiresAt = await grantAccess(env, { email: pend.email, name: pend.name, plan: pend.plan, p, orderId: pend.orderId, pay });
  await fsPatch(env, "pending_orders/" + pend.orderId, { status: "done" }).catch(() => {});
  return { ok: true, email: pend.email, plan: pend.plan, expiresAt };
}

/* 가상계좌 입금 등 상태 변경 웹훅: 본문은 믿지 않고 토스 API로 다시 조회 */
async function webhook(env, body) {
  const orderId = (body && (body.orderId || (body.data && body.data.orderId))) || "";
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(orderId)) return { ignored: true };
  if (await fsGet(env, "orders/" + orderId)) return { ok: true, already: true };
  const pend = await fsGet(env, "pending_orders/" + orderId);
  if (!pend) return { ignored: true };
  const r = await toss(env, "GET", "/v1/payments/orders/" + encodeURIComponent(orderId));
  if (!r.ok || r.j.status !== "DONE") return { ok: true, status: r.j && r.j.status };
  await settle(env, r.j, pend);
  return { ok: true, granted: true };
}

/* ---------------------------- Firestore ---------------------------- */
let gTok = null, SA = null;
function sa(env) { if (!SA) SA = JSON.parse(env.GCP_SA_JSON); return SA; }
function b64url(buf) {
  const s = typeof buf === "string" ? btoa(unescape(encodeURIComponent(buf))) : btoa(String.fromCharCode(...new Uint8Array(buf)));
  return s.replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}
async function googleToken(env) {
  if (gTok && gTok.exp > Date.now() + 60e3) return gTok.v;
  const { client_email, private_key } = sa(env);
  const now = Math.floor(Date.now() / 1000);
  const unsigned = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." + b64url(JSON.stringify({
    iss: client_email, scope: "https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600
  }));
  const pem = private_key.replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=" + unsigned + "." + b64url(sig)
  });
  const j = await r.json();
  if (!r.ok) throw fail("GOOGLE_AUTH", 500, "Error interno (autenticación).", j);
  gTok = { v: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return gTok.v;
}
function docsRoot(env) { return `projects/${sa(env).project_id}/databases/(default)/documents`; }
function enc(path) { return path.split("/").map(encodeURIComponent).join("/"); }

function toV(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toV) } };
  if (typeof v === "object") return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toV(x)])) } };
  return { stringValue: String(v) };
}
function fromV(v) {
  if (!v) return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromV);
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromV(x)]));
  return undefined;
}
async function fsGet(env, path) {
  const r = await fetch(`https://firestore.googleapis.com/v1/${docsRoot(env)}/${enc(path)}`, { headers: { Authorization: "Bearer " + (await googleToken(env)) } });
  if (r.status === 404) return null;
  const j = await r.json();
  if (!r.ok) throw fail("FIRESTORE_READ", 500, "Error interno (lectura).", j);
  return Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, fromV(v)]));
}
async function fsCommit(env, writes) {
  const r = await fetch(`https://firestore.googleapis.com/v1/${docsRoot(env).replace(/\/documents$/, "")}/documents:commit`, {
    method: "POST", headers: { Authorization: "Bearer " + (await googleToken(env)), "Content-Type": "application/json" }, body: JSON.stringify({ writes })
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j };
}

/* 회원 문서 (site_main_control 관리 콘솔과 같은 구조)
   users/{email} = { email, name, groups[], sites[], status, expiresAt('YYYY-MM-DD' 또는 ''), createdAt, ... }
   - expiresAt은 회원 전체에 적용되므로, 이미 기한 없이 다른 사이트를 쓰던 회원은 기한을 새로 걸지 않습니다. */
async function grantAccess(env, { email, name, plan, p, orderId, pay }) {
  const root = docsRoot(env);
  const u = await fsGet(env, "users/" + email);
  const today = todayKST();
  let expiresAt;
  const unlimited = u && !u.expiresAt && (u.allSites || (u.sites || []).length || (u.groups || []).length || (u.orgs || []).length);
  if (unlimited) expiresAt = "";
  else expiresAt = addDays(u && u.expiresAt && u.expiresAt >= today ? u.expiresAt : today, p.days);
  const userFields = { email, expiresAt, buyer: { source: "spanish_basic", plan, lastOrder: orderId, paidAt: new Date().toISOString(), method: pay.method || "" } };
  if (!u) Object.assign(userFields, { name: name || "", groups: [], status: "active" });
  else if (!u.name && name) userFields.name = name;
  const writes = [
    { update: { name: `${root}/orders/${orderId}`, fields: toFields({ orderId, email, plan, days: p.days, amount: Number(pay.totalAmount), currency: "KRW",
        paymentKey: pay.paymentKey, method: pay.method || "", approvedAt: pay.approvedAt || "", receiptUrl: (pay.receipt && pay.receipt.url) || "", expiresAt, site: SITE_ID,
        env: String(env.TOSS_SECRET_KEY || "").startsWith("live_") ? "live" : "test" }) },
      currentDocument: { exists: false }, updateTransforms: [{ fieldPath: "ts", setToServerValue: "REQUEST_TIME" }] },
    { update: { name: `${root}/users/${email}`, fields: toFields(userFields) }, updateMask: { fieldPaths: Object.keys(userFields) },
      updateTransforms: [{ fieldPath: "sites", appendMissingElements: { values: [toV(SITE_ID)] } }, ...(u ? [] : [{ fieldPath: "createdAt", setToServerValue: "REQUEST_TIME" }])] }
  ];
  const c = await fsCommit(env, writes);
  if (!c.ok) {
    const prev = await fsGet(env, "orders/" + orderId);
    if (prev) return prev.expiresAt;
    throw fail("FIRESTORE_WRITE", 500, "결제는 완료됐지만 수강권 발급 중 문제가 생겼어요. 주문번호와 함께 메일 주시면 바로 처리해 드릴게요.", c.j);
  }
  return expiresAt;
}
function toFields(o) { return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toV(v)])); }
async function fsCreate(env, path, obj) {
  const i = path.lastIndexOf("/");
  const r = await fetch(`https://firestore.googleapis.com/v1/${docsRoot(env)}/${enc(path.slice(0, i))}?documentId=${encodeURIComponent(path.slice(i + 1))}`, {
    method: "POST", headers: { Authorization: "Bearer " + (await googleToken(env)), "Content-Type": "application/json" }, body: JSON.stringify({ fields: toFields({ ...obj, createdAt: new Date().toISOString() }) })
  });
  if (!r.ok) throw fail("FIRESTORE_CREATE", 500, "주문을 만들지 못했어요. 잠시 후 다시 시도해 주세요.", await r.json().catch(() => ({})));
}
async function fsPatch(env, path, obj) {
  const mask = Object.keys(obj).map(k => "updateMask.fieldPaths=" + encodeURIComponent(k)).join("&");
  const r = await fetch(`https://firestore.googleapis.com/v1/${docsRoot(env)}/${enc(path)}?${mask}&currentDocument.exists=true`, {
    method: "PATCH", headers: { Authorization: "Bearer " + (await googleToken(env)), "Content-Type": "application/json" }, body: JSON.stringify({ fields: toFields(obj) })
  });
  if (!r.ok) throw fail("FIRESTORE_PATCH", 500, "주문 상태를 저장하지 못했어요.", await r.json().catch(() => ({})));
}
