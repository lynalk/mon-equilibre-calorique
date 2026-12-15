/* Mon équilibre calorique : accueil du premier lancement.
   Tant que le profil n'est pas enregistré, on montre le logo puis deux étapes
   (qui es-tu, quel objectif) avant d'arriver sur le journal.
   S'appuie sur window.App (fin de js/app.js). */
(function () {
  "use strict";
  var A = window.App;
  if (!A) return;
  var $ = A.$, box = $("welcome");
  var STEPS = ["wStepHello", "wStepProfile", "wStepGoal"];

  function show(id) {
    STEPS.forEach(function (s) { $(s).hidden = s !== id; });
    box.scrollTop = 0;
    var h = $(id).querySelector("h1");
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }
  function draft() {
    var p = A.getState().profile;
    return { sex: p.sex, age: $("wAge").value, height: $("wHeight").value, weight: $("wWeight").value.replace(",", "."),
      bodyfat: "", activity: $("wActivity").value, goal: $("wGoal").value };
  }
  function setSex(v) {
    A.getState().profile.sex = v;
    document.querySelectorAll("#wSexSeg button").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.v === v ? "true" : "false"); });
  }
  function showTarget() {
    var r = A.calc(draft());
    $("wTarget").innerHTML = r.ok
      ? "Par jour<b class=\"num\">" + A.fmt(r.target) + " kcal</b>" +
        (r.floored ? "Minimum conseillé sans suivi médical." : "")
      : "";
  }
  function open() {
    var p = A.getState().profile;
    $("wFirstName").value = p.firstName || ""; $("wAge").value = p.age; $("wHeight").value = p.height; $("wWeight").value = p.weight;
    $("wGoal").value = p.goal; $("wActivity").value = p.activity; setSex(p.sex || "f");
    $("wErr1").hidden = true;
    box.hidden = false; document.body.classList.add("welcome-open");
    show("wStepHello");
    if (window.Account) window.Account.onWelcome();
  }
  /* Après la connexion ou « Continuer sans compte » : le profil s'il manque, sinon l'appli. */
  function next() {
    if (A.getState().profileSaved) { close(); A.route(); } else show("wStepProfile");
  }
  function close() { box.hidden = true; document.body.classList.remove("welcome-open"); }

  $("wStart").onclick = next;
  $("wBack1").onclick = function () { show("wStepHello"); };
  $("wBack2").onclick = function () { show("wStepProfile"); };
  document.querySelectorAll("#wSexSeg button").forEach(function (b) { b.onclick = function () { setSex(b.dataset.v); }; });

  $("wStepProfile").addEventListener("submit", function (e) {
    e.preventDefault();
    var r = A.calc(draft()), err = $("wErr1");
    if (!r.ok) { err.hidden = false; err.textContent = "Vérifie " + r.errs.join(", ") + "."; return; }
    err.hidden = true; showTarget(); show("wStepGoal");
  });
  $("wGoal").addEventListener("change", showTarget);
  $("wActivity").addEventListener("change", showTarget);

  $("wStepGoal").addEventListener("submit", function (e) {
    e.preventDefault();
    var d = draft(), s = A.getState();
    if (!A.calc(d).ok) { show("wStepProfile"); return; }
    s.profile.firstName = $("wFirstName").value.trim();
    ["age", "height", "weight", "activity", "goal"].forEach(function (k) { s.profile[k] = d[k]; });
    /* Le poids de départ devient la première pesée de la courbe. */
    var today = A.todayKey();
    if (!Object.keys(s.weights).length) s.weights[today] = Math.round(+d.weight * 10) / 10;
    s.profileSaved = true;
    A.save(); close();
    if (location.hash && location.hash !== "#journal") location.hash = "#journal"; else A.route();
    A.toast(s.profile.firstName ? "Bienvenue " + s.profile.firstName + " !" : "Bienvenue !");
  });

  window.Welcome = { open: open, close: close, next: next };
})();
