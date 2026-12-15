/* Mon équilibre calorique : compte (e-mail + mot de passe) et sauvegarde en ligne.
   Le serveur est le relais Cloudflare (relay/src/accounts.js), à l'adresse RELAY_URL de js/config.js.
   - Le mot de passe ne quitte jamais l'appareil : il est transformé ici en une longue clé (PBKDF2)
     et seule cette clé est envoyée.
   - Les données restent aussi sur l'appareil (l'appli marche hors ligne) ; avec un compte, une copie
     part sur le serveur après chaque changement et se retrouve sur les autres appareils.
   S'appuie sur window.App (js/app.js) et window.Welcome (js/welcome.js). */
(function () {
  "use strict";
  var A = window.App, W = window.Welcome;
  if (!A || !W) return;
  var $ = A.$, SKEY = "mon-equilibre.compte";
  var BASE = String((window.APP_CONFIG && window.APP_CONFIG.RELAY_URL) || "").replace(/\/+$/, "");
  var ITER = 310000;

  /* ---------- Session gardée sur l'appareil : { email, token, rev, dirty } ---------- */
  function session() { try { return JSON.parse(localStorage.getItem(SKEY)) || null; } catch (e) { return null; } }
  function setSession(s) { try { if (s) localStorage.setItem(SKEY, JSON.stringify(s)); else localStorage.removeItem(SKEY); } catch (e) {} }
  function patch(o) { var s = session(); if (!s) return; Object.keys(o).forEach(function (k) { s[k] = o[k]; }); setSession(s); }

  /* ---------- Échanges avec le serveur ---------- */
  function api(path, body, keepalive) {
    if (!BASE) return Promise.reject({ error: "offline" });
    return fetch(BASE + "/compte/" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: !!keepalive })
      .then(function (r) { return r.json().catch(function () { return { error: "server" }; }).then(function (j) { if (!r.ok || j.error) throw j; return j; }); },
        function () { throw { error: "offline" }; });
  }
  var MESSAGES = {
    offline: "Connexion impossible pour le moment. Vérifie ta connexion internet et réessaie.",
    bad_credentials: "E-mail ou mot de passe incorrect.",
    email_taken: "Un compte existe déjà avec cet e-mail. Touche « Se connecter ».",
    locked: "Trop d'essais. Réessaie dans 15 minutes.",
    rate_limited: "Trop d'essais à la suite. Attends une minute et réessaie.",
    accounts_off: "Les comptes ne sont pas encore activés sur le serveur.",
    too_large: "La sauvegarde est trop volumineuse."
  };
  function message(e) { return MESSAGES[e && e.error] || "Un souci est survenu. Réessaie dans un instant."; }

  /* Transforme le mot de passe en clé (64 caractères) : c'est elle, pas le mot de passe, qui part au serveur. */
  function deriveKey(email, password) {
    var subtle = window.crypto && window.crypto.subtle, enc = new TextEncoder();
    if (!subtle) return Promise.reject({ error: "nocrypto" });
    return subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]).then(function (k) {
      return subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("mon-equilibre-calorique:" + email), iterations: ITER }, k, 256);
    }).then(function (bits) {
      return Array.prototype.map.call(new Uint8Array(bits), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    });
  }

  /* ---------- Sauvegarde ---------- */
  var timer = null, pushing = false, again = false;
  function validData(text) {
    try { var s = JSON.parse(text); return !!(s && s.profile && s.days); } catch (e) { return false; }
  }
  /* Remplace les données de l'appareil par celles du compte, puis relance l'appli. */
  function adopt(text, rev) {
    try { localStorage.setItem(A.KEY, text); } catch (e) {}
    patch({ rev: rev, dirty: false });
    location.reload();
  }
  function push(keepalive) {
    var s = session();
    if (!s) return Promise.resolve();
    if (pushing) { again = true; return Promise.resolve(); }
    pushing = true; clearTimeout(timer); timer = null;
    return api("ecrire", { token: s.token, data: JSON.stringify(A.getState()) }, keepalive).then(function (r) {
      patch({ rev: r.rev, dirty: again });
    }, function (e) {
      if (e && e.error === "session") expired();
    }).then(function () {
      pushing = false;
      if (again) { again = false; return push(); }
    });
  }
  function changed() {
    if (!session()) return;
    patch({ dirty: true });
    clearTimeout(timer);
    timer = setTimeout(push, 1500);
  }
  function expired() {
    setSession(null); renderArea();
    A.toast("Session terminée : reconnecte-toi dans ton profil");
  }
  /* Au lancement et au retour dans l'appli : y a-t-il du nouveau venant d'un autre appareil ? */
  function check() {
    var s = session();
    if (!s) return;
    if (s.dirty) { push(); return; }
    api("version", { token: s.token }).then(function (r) {
      if (r.rev <= (session() || {}).rev || (session() || {}).dirty) return;
      return api("lire", { token: s.token }).then(function (d) { if (validData(d.data)) adopt(d.data, d.rev); });
    }).catch(function (e) { if (e && e.error === "session") expired(); });
  }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { if (timer) push(true); } else check();
  });

  /* ---------- Écran d'accueil : se connecter ou créer un compte ---------- */
  var busy = false;
  function status(kind, text) { A.statusBox($("wAuthStatus"), kind, text); }
  function readForm(creating) {
    var email = $("wEmail").value.trim().toLowerCase(), pass = $("wPass").value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { status("err", "Écris une adresse e-mail valide."); $("wEmail").focus(); return null; }
    if (pass.length < 8) { status("err", "Le mot de passe doit faire au moins 8 caractères."); $("wPass").focus(); return null; }
    if (creating && !$("wConsent").checked) { status("err", "Coche la case pour créer ton compte."); $("wConsent").focus(); return null; }
    return { email: email, pass: pass };
  }
  function setBusy(b) { busy = b; ["wLogin", "wSignup", "wSkip"].forEach(function (id) { $(id).disabled = b; }); }
  function enter(creating) {
    if (busy) return;
    var f = readForm(creating);
    if (!f) return;
    setBusy(true); status("busy", creating ? "Création du compte…" : "Connexion…");
    deriveKey(f.email, f.pass).then(function (key) {
      return api(creating ? "creer" : "connexion", creating ? { email: f.email, key: key, consent: true } : { email: f.email, key: key });
    }).then(function (r) {
      $("wPass").value = "";
      setSession({ email: r.email, token: r.token, rev: r.rev, dirty: false });
      var local = A.getState();
      if (validData(r.data) && JSON.parse(r.data).profileSaved) { adopt(r.data, r.rev); return; }
      /* Compte neuf (ou encore vide) : ce qui est sur l'appareil devient la sauvegarde du compte. */
      setBusy(false); status("", ""); renderArea();
      if (local.profileSaved) { changed(); A.toast(creating ? "Compte créé" : "Connecté·e"); }
      W.next();
    }).catch(function (e) {
      setBusy(false);
      status("err", e && e.error === "nocrypto" ? "Ce navigateur ne permet pas de créer un compte ici. Ouvre l'appli en https." : message(e));
    });
  }
  $("wAuth").addEventListener("submit", function (e) { e.preventDefault(); enter(false); });
  $("wSignup").onclick = function () { enter(true); };
  $("wSkip").onclick = function () { status("", ""); W.next(); };
  function onWelcome() {
    var s = session();
    $("wAuth").hidden = !!s; $("wStart").hidden = !s;
    status("", ""); setBusy(false);
  }

  /* ---------- Profil : mon compte ---------- */
  function renderArea() {
    var s = session(), el = $("accountArea");
    $("dataWhere").textContent = s
      ? "Sauvegardé sur ton compte."
      : "Tout est enregistré uniquement sur cet appareil.";
    if (!s) {
      el.innerHTML = '<button class="btn" id="accOpen" type="button">Me connecter ou créer un compte</button>' +
        '<p class="small muted" style="margin:0">Pour retrouver tes données sur un autre appareil.</p>';
      $("accOpen").onclick = function () { W.open(); };
      return;
    }
    el.innerHTML = '<p style="margin:0">Connecté·e avec <b>' + A.esc(s.email) + '</b></p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost" id="accOut" type="button">Me déconnecter</button>' +
      '<button class="btn ghost" id="accDel" type="button">Supprimer mon compte</button></div>' +
      '<div id="accConfirm" class="stack" hidden></div>';
    $("accOut").onclick = logout;
    $("accDel").onclick = askDelete;
  }
  /* Vide l'appareil et revient à l'écran d'accueil. */
  function leaveDevice() {
    try { localStorage.removeItem(A.KEY); } catch (e) {}
    setSession(null);
    location.hash = ""; location.reload();
  }
  function logout() {
    var s = session();
    if (!s) return;
    $("accOut").disabled = true;
    /* On envoie d'abord les derniers changements, pour ne rien perdre. */
    var sent = s.dirty || timer ? push() : Promise.resolve();
    sent.then(function () {
      if ((session() || {}).dirty) {
        $("accOut").disabled = false;
        A.toast("Pas de connexion : tes derniers changements ne sont pas encore sauvegardés");
        return;
      }
      api("deconnexion", { token: s.token }).catch(function () {}).then(leaveDevice);
    });
  }
  function askDelete() {
    var box = $("accConfirm");
    box.hidden = false;
    box.innerHTML = '<p class="small" style="margin:0">Ton compte et toutes tes données seront supprimés pour de bon.</p>' +
      '<div class="field"><label for="accPass">Mot de passe</label><input id="accPass" type="password" autocomplete="current-password" maxlength="200"></div>' +
      '<div class="status" id="accStatus" role="status" hidden></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn danger" id="accDelYes" type="button">Supprimer définitivement</button><button class="btn ghost" id="accDelNo" type="button">Annuler</button></div>';
    $("accPass").focus();
    $("accDelNo").onclick = function () { box.hidden = true; box.innerHTML = ""; };
    $("accDelYes").onclick = function () {
      var s = session(), pass = $("accPass").value;
      if (!s || !pass) { A.statusBox($("accStatus"), "err", "Écris ton mot de passe."); return; }
      $("accDelYes").disabled = true; A.statusBox($("accStatus"), "busy", "Suppression…");
      deriveKey(s.email, pass).then(function (key) { return api("supprimer", { token: s.token, key: key }); })
        .then(leaveDevice, function (e) {
          $("accDelYes").disabled = false;
          if (e && e.error === "session") { expired(); return; }
          A.statusBox($("accStatus"), "err", e && e.error === "bad_credentials" ? "Mot de passe incorrect." : message(e));
        });
    };
  }

  window.Account = { changed: changed, onWelcome: onWelcome, session: session };
  renderArea();
  if (!A.getState().profileSaved) W.open(); else check();
})();
