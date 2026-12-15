/* Comptes de « Mon équilibre calorique ».
   Chaque compte a son propre casier chez Cloudflare (Durable Object « Account ») qui contient :
   l'e-mail, l'empreinte du mot de passe, les appareils connectés et la sauvegarde des données de l'appli.
   Le mot de passe lui-même n'arrive jamais ici : l'appli le transforme sur le téléphone en une longue clé
   (PBKDF2, voir js/account.js) et le relais ne garde qu'une empreinte salée de cette clé. */
import { DurableObject } from "cloudflare:workers";

const MAX_DATA = 1_500_000;          // taille maximale de la sauvegarde (caractères)
const MAX_SESSIONS = 10;             // appareils connectés en même temps
const SESSION_DAYS = 180;
const MAX_FAILS = 5;                 // mots de passe faux avant blocage
const LOCK_MS = 15 * 60 * 1000;      // durée du blocage

const enc = new TextEncoder();
function hex(buf) { return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join(""); }
function randomHex(n) { return hex(crypto.getRandomValues(new Uint8Array(n))); }
async function sha256(text) { return hex(await crypto.subtle.digest("SHA-256", enc.encode(text))); }
/* Comparaison sans fuite de temps */
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export class Account extends DurableObject {
  async #checkKey(user, key) {
    const st = this.ctx.storage;
    const fails = (await st.get("fails")) || { n: 0, until: 0 };
    if (fails.until > Date.now()) return "locked";
    if (same(await sha256(user.salt + ":" + key), user.hash)) {
      if (fails.n) await st.delete("fails");
      return "ok";
    }
    fails.n++;
    if (fails.n >= MAX_FAILS) { fails.n = 0; fails.until = Date.now() + LOCK_MS; }
    await st.put("fails", fails);
    return "bad";
  }
  async #newSession() {
    const st = this.ctx.storage, now = Date.now();
    const secret = randomHex(32);
    let sessions = (await st.get("sessions")) || {};
    sessions[await sha256(secret)] = now;
    const keep = Object.entries(sessions)
      .filter(([, t]) => now - t < SESSION_DAYS * 86400000)
      .sort((a, b) => b[1] - a[1]).slice(0, MAX_SESSIONS);
    await st.put("sessions", Object.fromEntries(keep));
    return secret;
  }
  async #hasSession(secret) {
    const sessions = (await this.ctx.storage.get("sessions")) || {};
    const t = sessions[await sha256(secret)];
    return !!t && Date.now() - t < SESSION_DAYS * 86400000;
  }
  async #saved() {
    const st = this.ctx.storage;
    return { rev: (await st.get("rev")) || 0, data: (await st.get("data")) || "" };
  }

  async signup(email, key) {
    const st = this.ctx.storage;
    if (await st.get("user")) return { error: "email_taken" };
    const salt = randomHex(16);
    await st.put("user", { email, salt, hash: await sha256(salt + ":" + key), created: Date.now(), consentAt: Date.now() });
    return { secret: await this.#newSession(), rev: 0, data: "" };
  }
  async login(key) {
    const user = await this.ctx.storage.get("user");
    if (!user) return { error: "bad_credentials" };
    const r = await this.#checkKey(user, key);
    if (r !== "ok") return { error: r === "locked" ? "locked" : "bad_credentials" };
    return { secret: await this.#newSession(), ...(await this.#saved()) };
  }
  async read(secret) {
    if (!(await this.#hasSession(secret))) return { error: "session" };
    const user = await this.ctx.storage.get("user");
    return { email: user.email, ...(await this.#saved()) };
  }
  /* headOnly : ne renvoie que le numéro de version, pour vérifier à peu de frais s'il y a du nouveau. */
  async head(secret) {
    if (!(await this.#hasSession(secret))) return { error: "session" };
    return { rev: (await this.ctx.storage.get("rev")) || 0 };
  }
  async write(secret, data) {
    if (!(await this.#hasSession(secret))) return { error: "session" };
    const st = this.ctx.storage;
    const rev = ((await st.get("rev")) || 0) + 1;
    await st.put({ data, rev });
    return { rev };
  }
  async logout(secret) {
    const st = this.ctx.storage;
    const sessions = (await st.get("sessions")) || {};
    delete sessions[await sha256(secret)];
    await st.put("sessions", sessions);
    return { ok: true };
  }
  async changeKey(secret, key, newKey) {
    if (!(await this.#hasSession(secret))) return { error: "session" };
    const st = this.ctx.storage, user = await st.get("user");
    const r = await this.#checkKey(user, key);
    if (r !== "ok") return { error: r === "locked" ? "locked" : "bad_credentials" };
    user.salt = randomHex(16); user.hash = await sha256(user.salt + ":" + newKey);
    /* Les autres appareils sont déconnectés ; celui-ci garde sa session. */
    await st.put({ user, sessions: { [await sha256(secret)]: Date.now() } });
    return { ok: true };
  }
  /* Suppression définitive : le casier est vidé, rien n'est conservé. */
  async remove(secret, key) {
    if (!(await this.#hasSession(secret))) return { error: "session" };
    const user = await this.ctx.storage.get("user");
    const r = await this.#checkKey(user, key);
    if (r !== "ok") return { error: r === "locked" ? "locked" : "bad_credentials" };
    await this.ctx.storage.deleteAll();
    return { ok: true };
  }
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const KEY = /^[0-9a-f]{64}$/;         // clé dérivée du mot de passe par l'appli
const TOKEN = /^([0-9a-f]{64})\.([0-9a-f]{64})$/;
const STATUS = { email_taken: 409, bad_credentials: 401, locked: 429, session: 401 };

/* Traite une demande /compte/… ; reply(status, body) fabrique la réponse avec les bons en-têtes. */
export async function handleAccount(path, request, env, reply) {
  if (!env.ACCOUNTS) return reply(503, { error: "accounts_off" });
  let body;
  try {
    const raw = await request.text();
    if (raw.length > MAX_DATA + 2000) return reply(413, { error: "too_large" });
    body = JSON.parse(raw);
  } catch { return reply(400, { error: "bad_request" }); }
  if (!body || typeof body !== "object") return reply(400, { error: "bad_request" });
  const done = (r) => reply(r.error ? STATUS[r.error] || 400 : 200, r);
  const ip = request.headers.get("CF-Connecting-IP") || "inconnue";

  if (path === "/compte/creer" || path === "/compte/connexion") {
    if (env.PHOTO_LIMIT) {
      const { success } = await env.PHOTO_LIMIT.limit({ key: "compte:" + ip });
      if (!success) return reply(429, { error: "rate_limited" });
    }
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const key = typeof body.key === "string" ? body.key : "";
    if (!EMAIL.test(email) || email.length > 254 || !KEY.test(key)) return reply(400, { error: "bad_request" });
    const id = env.ACCOUNTS.idFromName(email);
    const acc = env.ACCOUNTS.get(id);
    let r;
    if (path === "/compte/creer") {
      if (body.consent !== true) return reply(400, { error: "consent" });
      r = await acc.signup(email, key);
    } else r = await acc.login(key);
    if (r.error) return done(r);
    return reply(200, { token: id.toString() + "." + r.secret, email, rev: r.rev, data: r.data });
  }

  const m = TOKEN.exec(typeof body.token === "string" ? body.token : "");
  if (!m) return reply(401, { error: "session" });
  let acc;
  try { acc = env.ACCOUNTS.get(env.ACCOUNTS.idFromString(m[1])); } catch { return reply(401, { error: "session" }); }
  const secret = m[2];
  const keyOk = (k) => typeof k === "string" && KEY.test(k);

  switch (path) {
    case "/compte/lire": return done(await acc.read(secret));
    case "/compte/version": return done(await acc.head(secret));
    case "/compte/ecrire":
      if (typeof body.data !== "string" || body.data.length > MAX_DATA) return reply(413, { error: "too_large" });
      return done(await acc.write(secret, body.data));
    case "/compte/deconnexion": return done(await acc.logout(secret));
    case "/compte/mot-de-passe":
      if (!keyOk(body.key) || !keyOk(body.newKey)) return reply(400, { error: "bad_request" });
      return done(await acc.changeKey(secret, body.key, body.newKey));
    case "/compte/supprimer":
      if (!keyOk(body.key)) return reply(400, { error: "bad_request" });
      return done(await acc.remove(secret, body.key));
    default: return reply(404, { error: "not_found" });
  }
}
