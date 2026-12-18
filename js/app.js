(function () {
"use strict";
var KEY = "mon-equilibre.v1";
var MEALS = [
  { id: "pdj", label: "Petit-déjeuner" },
  { id: "dej", label: "Déjeuner" },
  { id: "col", label: "Collation" },
  { id: "din", label: "Dîner" }
];
/* Aliments notés « dans la journée », sans repas précis (oubli, grignotage…) */
var DAY_SLOT = { id: "jour", label: "Dans la journée" };
var FOODS = window.FOODS;

/* ---------- Dates ---------- */
function keyOf(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function parseKey(k) { var p = k.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); }
function todayKey() { return keyOf(new Date()); }
function shift(k, n) { var d = parseKey(k); d.setDate(d.getDate() + n); return keyOf(d); }

/* ---------- État ---------- */
var uid = 0;
function newId() { uid++; return Date.now().toString(36) + uid.toString(36); }
function entryFrom(f, g, meal) {
  var r = g / 100;
  return { id: newId(), meal: meal, foodId: f.id, name: f.name, grams: g,
    kcal: Math.round(f.kcal * r), p: +(f.p * r).toFixed(1), c: +(f.c * r).toFixed(1), f: +(f.f * r).toFixed(1) };
}
/* Premier lancement : tout est à zéro tant que le profil n'est pas enregistré. */
function freshState() {
  return { profileSaved: false,
    profile: { sex: "f", age: "", height: "", weight: "", bodyfat: "", activity: "1.375", goal: "0", stepGoal: 8000, addSteps: false },
    days: {}, myFoods: [], weights: {}, steps: {}, water: {}, favs: [], meals: [], acts: {}, favRecipes: [], bilans: [], moves: {} };
}
function load() {
  try {
    var raw = localStorage.getItem(KEY);
    if (raw) {
      var s = JSON.parse(raw);
      if (s && s.profile && s.days) {
        s.myFoods = s.myFoods || []; s.weights = s.weights || {}; s.steps = s.steps || {}; s.water = s.water || {};
        s.favs = s.favs || []; s.meals = s.meals || []; s.acts = s.acts || {}; s.favRecipes = s.favRecipes || []; s.bilans = s.bilans || []; s.moves = s.moves || {};
        if (!s.profile.stepGoal) s.profile.stepGoal = 8000;
        if (s.example) return freshState(); // anciennes données d'exemple : on repart de zéro
        if (s.profileSaved === undefined) s.profileSaved = calc(s.profile).ok;
        return s;
      }
    }
  } catch (e) {}
  return freshState();
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
var state = load();
var day = todayKey();

function allFoods() { return state.myFoods.concat(FOODS); }
function findFood(id) { return allFoods().find(function (f) { return f.id === id; }); }
/* Étiquette repère (js/score.js) d'une ligne du journal */
function scorePill(e) {
  if (!window.Score) return "";
  var f = e.foodId ? findFood(e.foodId) : null;
  return Score.pill({ kcal: e.kcal, p: e.p, c: e.c, f: e.f, grams: e.grams, name: e.name, group: f ? f.group : "" });
}

/* ---------- Calculs ---------- */
function calc(p) {
  var age = +p.age, h = +p.height, w = +p.weight, bf = p.bodyfat === "" || p.bodyfat == null ? null : +p.bodyfat;
  var act = +p.activity, adj = +p.goal, errs = [];
  if (!(age >= 15 && age <= 100)) errs.push("l'âge (15 à 100 ans)");
  if (!(h >= 120 && h <= 230)) errs.push("la taille (120 à 230 cm)");
  if (!(w >= 30 && w <= 300)) errs.push("le poids (30 à 300 kg)");
  if (bf !== null && !(bf >= 3 && bf <= 60)) errs.push("la masse grasse (3 à 60 %)");
  if (errs.length) return { ok: false, errs: errs };
  var msj = 10 * w + 6.25 * h - 5 * age + (p.sex === "h" ? 5 : -161);
  var lbm = null, km = null;
  if (bf !== null) { lbm = w * (1 - bf / 100); km = 370 + 21.6 * lbm; }
  var bmr = km !== null ? km : msj;
  /* Métabolisme mesuré par le dernier bilan corporel : retenu s'il reste proche du calcul (à 25 % près). */
  var mb = +p.bmrMeasured, usedMeasured = mb >= 600 && mb <= 4000 && Math.abs(mb - bmr) <= bmr * 0.25;
  if (usedMeasured) bmr = mb;
  var tdee = bmr * act;
  var floor = p.sex === "h" ? 1500 : 1200;
  var target = Math.round((tdee + adj) / 10) * 10, floored = false;
  if (target < floor) { target = floor; floored = true; }
  var prot = Math.round(lbm ? Math.max(lbm * 2.2, w * 1.4) : w * (adj < 0 ? 1.8 : 1.6));
  var fat = Math.round(target * 0.30 / 9);
  var carb = Math.max(0, Math.round((target - prot * 4 - fat * 9) / 4));
  return { ok: true, msj: msj, km: km, lbm: lbm, bmr: bmr, tdee: tdee, target: target, floored: floored, floor: floor, adj: adj,
    prot: prot, fat: fat, carb: carb, usedKM: km !== null, usedMeasured: usedMeasured, waterGoal: Math.round(w * 35 / 50) * 50 };
}
/* Dépense nette de la marche : longueur de pas ≈ 41,5 % de la taille, environ 0,5 kcal par kg et par km. */
function stepsKcal(steps) {
  var h = +state.profile.height || 165, w = +state.profile.weight || 65;
  return steps * (h * 0.415 / 100000) * w * 0.5;
}
function stepsOf(k) { return state.steps[k || day] || 0; }
function waterOf(k) { return state.water[k || day] || 0; }
/* Objectif du jour : objectif du profil, plus les pas si l'option est cochée. */
function actsOf(k) { return state.acts[k || day] || []; }
/* Calories actives mesurées par le téléphone ou la montre ce jour-là (Apple Santé, Health Connect), 0 si rien. */
function measuredOf(k) { return state.moves[k || day] || 0; }
/* Activités à compter en plus. Une séance venue du téléphone (x.hid) est déjà dans la mesure du jour quand il y en a une ;
   sinon on retire la part de ses pas (x.over), déjà comptée avec les pas. */
function actsKcal(k) {
  var m = measuredOf(k);
  return actsOf(k).reduce(function (a, x) { return a + (x.hid ? (m ? 0 : Math.max(0, (x.kcal || 0) - (x.over || 0))) : (x.kcal || 0)); }, 0);
}
/* Calories bougées du jour : la mesure du téléphone ou de la montre si elle existe, sinon l'estimation par les pas. */
function movedKcal(k) { return (measuredOf(k) || stepsKcal(stepsOf(k))) + actsKcal(k); }
/* Ajoutées à l'objectif quand l'option du profil est cochée. */
function moveKcal(k) { return state.profile.addSteps ? movedKcal(k) : 0; }
/* Dépense du jour. Sans mesure : dépense du profil (coefficient d'activité), plus les pas et activités si l'option est cochée.
   Avec une mesure du téléphone ou de la montre : métabolisme de base × 1,2 (repos, digestion) + calories bougées,
   à la place du coefficient du profil, pour ne pas compter l'activité deux fois. La journée en cours n'est pas finie :
   on n'y descend pas sous la dépense du profil. */
function daySpend(r, k) {
  if (!measuredOf(k)) return r.tdee + moveKcal(k);
  var real = r.bmr * 1.2 + movedKcal(k);
  return (k || day) === todayKey() ? Math.max(r.tdee, real) : real;
}
/* Objectif du jour : celui du profil, relevé par ce qui a été bougé si l'option est cochée. Jamais abaissé. */
function dayTarget(r, k) {
  if (!r.ok) return 0;
  if (!state.profile.addSteps) return r.target;
  var extra = measuredOf(k) ? Math.max(0, daySpend(r, k) - r.tdee) : moveKcal(k);
  return r.target + Math.round(extra / 10) * 10;
}

/* ---------- Utilitaires ---------- */
var $ = function (id) { return document.getElementById(id); };
var fmt = function (n) { return Math.round(n).toLocaleString("fr-FR"); };
var fmt1 = function (n) { return (Math.round(n * 10) / 10).toLocaleString("fr-FR"); };
function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
var toastT;
function toast(msg, ms) { var t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("show"); }, ms || 2000); }
function entries(k) { return state.days[k || day] || []; }
function dayTotal(k) { return entries(k).reduce(function (a, e) { return a + e.kcal; }, 0); }
function statusBox(el, kind, text) {
  el.hidden = !text;
  el.className = "status" + (kind === "err" ? " err" : "");
  el.innerHTML = (kind === "busy" ? '<span class="spin" aria-hidden="true"></span>' : "") + "<span></span>";
  el.lastChild.textContent = text || "";
}
function leaveExample() {}
/* Calculs seulement une fois le profil enregistré */
function savedCalc() { return state.profileSaved ? calc(state.profile) : { ok: false, errs: [] }; }

/* ---------- Journal ---------- */
function dateLabel(k) {
  var t = todayKey();
  if (k === t) return "Aujourd'hui";
  if (k === shift(t, -1)) return "Hier";
  var s = parseKey(k).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function renderJournal() {
  $("dateLabel").textContent = dateLabel(day);
  $("nextDay").disabled = day >= todayKey();
  $("setupBanner").hidden = !!state.profileSaved;
  var r = savedCalc(), list = entries();
  var tot = list.reduce(function (a, e) { return { k: a.k + e.kcal, p: a.p + e.p, c: a.c + e.c, f: a.f + e.f }; }, { k: 0, p: 0, c: 0, f: 0 });
  var target = dayTarget(r);
  $("eaten").textContent = fmt(tot.k);
  $("ofTarget").textContent = target ? "/ " + fmt(target) + " kcal" : "kcal";
  var C = 326.7, pct = target ? Math.min(tot.k / target, 1) : 0;
  $("ringVal").style.strokeDashoffset = String(C * (1 - pct));
  var over = target && tot.k > target;
  $("ring").classList.toggle("over", !!over);
  var rem = $("remain");
  if (!target) { rem.textContent = "Profil à compléter"; rem.classList.remove("over"); $("remainLabel").textContent = "Objectif"; }
  else if (over) { rem.textContent = "+" + fmt(tot.k - target) + " kcal"; rem.classList.add("over"); $("remainLabel").textContent = "Au-dessus de l'objectif"; }
  else { rem.textContent = fmt(target - tot.k) + " kcal"; rem.classList.remove("over"); $("remainLabel").textContent = day === todayKey() ? "Reste aujourd'hui" : "Restait ce jour-là"; }
  var mac = [["Protéines", tot.p, r.ok ? r.prot : 0, "--prot"], ["Glucides", tot.c, r.ok ? r.carb : 0, "--gluc"], ["Lipides", tot.f, r.ok ? r.fat : 0, "--lip"]];
  $("macros").innerHTML = mac.map(function (m) {
    var w = m[2] ? Math.min(100, m[1] / m[2] * 100) : 0;
    return '<div class="macro"><span>' + m[0] + '</span><div class="bar"><span style="width:' + w + '%;background:var(' + m[3] + ')"></span></div><span class="num muted">' + fmt(m[1]) + (m[2] ? " / " + fmt(m[2]) : "") + ' g</span></div>';
  }).join("");
  // Bilan : métabolisme de base, dépense estimée, écart du jour
  var bal = $("balance");
  if (r.ok) {
    var spend = daySpend(r);
    var diff = Math.round(tot.k - spend);
    bal.hidden = false;
    bal.innerHTML = '<div><span>Métabolisme de base</span><b class="num">' + fmt(r.bmr) + '</b></div>' +
      '<div><span>' + (measuredOf() ? "Dépense mesurée" : "Dépense estimée") + '</span><b class="num">' + fmt(spend) + '</b></div>' +
      '<div><span>' + (diff <= 0 ? "Déficit du jour" : "Surplus du jour") + '</span><b class="num ' + (diff <= 0 ? "neg" : "pos") + '">' + (diff > 0 ? "+" : "−") + fmt(Math.abs(diff)) + '</b></div>';
  } else bal.hidden = true;
  // Pas
  var st = stepsOf(), goal = +state.profile.stepGoal || 8000;
  $("stepsVal").textContent = fmt(st);
  $("stepsGoalLbl").textContent = "/ " + fmt(goal);
  $("stepsBar").style.width = Math.min(100, st / goal * 100) + "%";
  $("stepsKcal").textContent = st ? "≈ " + fmt(stepsKcal(st)) + " kcal dépensées" : "Note tes pas du jour";
  // Eau
  var wa = waterOf(), wg = r.ok ? r.waterGoal : 2000;
  $("waterVal").textContent = (wa / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " L";
  $("waterGoalLbl").textContent = "/ " + (wg / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " L";
  var nG = Math.max(1, Math.round(wg / 250)), full = Math.round(wa / 250), gl = "";
  for (var gi = 0; gi < Math.max(nG, full); gi++) gl += '<i class="' + (gi < full ? "full" : "") + '"></i>';
  $("glasses").innerHTML = gl;

  var prev = entries(shift(day, -1));
  var known = MEALS.map(function (m) { return m.id; });
  $("meals").innerHTML = MEALS.concat([DAY_SLOT]).map(function (m) {
    var free = m.id === DAY_SLOT.id;
    /* un aliment sans repas (ou avec un repas inconnu) se range « dans la journée » */
    var items = list.filter(function (e) { return free ? known.indexOf(e.meal) < 0 : e.meal === m.id; });
    var sum = items.reduce(function (a, e) { return a + e.kcal; }, 0);
    var lis = items.map(function (e) {
      return '<li class="item"><div class="item-main" data-edit="' + e.id + '" role="button" tabindex="0"><div class="name">' + esc(e.name) + '</div><div class="meta num">' +
        (e.n ? "× " + nTxt(e.n) + " · " : "") + (e.grams ? fmt(e.grams) + " g · " : "") + "P " + fmt1(e.p) + " · G " + fmt1(e.c) + " · L " + fmt1(e.f) +
        "</div>" + scorePill(e) + '</div><span class="kcal num">' + fmt(e.kcal) + '</span><button class="icon-btn" data-del="' + e.id + '" aria-label="Supprimer ' + esc(e.name) +
        '"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>';
    }).join("");
    var prevCount = free ? 0 : prev.filter(function (e) { return e.meal === m.id; }).length;
    if (free) return '<div class="card" id="dayCard"><div class="meal-head"><h2>' + m.label + '</h2><span class="muted num small">' + fmt(sum) + ' kcal</span></div>' +
      (items.length ? '<ul class="items">' + lis + "</ul>" : '<div class="empty">Photo et scan arrivent ici.</div>') +
      '<button class="add-btn" data-add="' + m.id + '">+ Ajouter sans repas précis</button></div>';
    var copy = !items.length && prevCount ? '<button class="copy-btn" data-copy="' + m.id + '">Reprendre le ' + m.label.toLowerCase() + " de la veille (" + prevCount + " aliment" + (prevCount > 1 ? "s" : "") + ")</button>" : "";
    return '<div class="card"><div class="meal-head"><h2>' + m.label + '</h2><span class="muted num small">' + fmt(sum) + ' kcal</span></div>' +
      (items.length ? '<ul class="items">' + lis + "</ul>" : '<div class="empty">Rien de noté pour l\'instant.</div>') +
      '<button class="add-btn" data-add="' + m.id + '">+ Ajouter</button>' + copy +
      (items.length >= 2 ? '<button class="copy-btn" data-savemeal="' + m.id + '">Garder ce repas dans mes favoris</button>' : "") + "</div>";
  }).join("");
  runHooks("journal");
  if (window.App && typeof window.App.afterJournal === "function") window.App.afterJournal();
}
var hooks = { journal: [], progress: [], recipes: [] };
function runHooks(n) { hooks[n].forEach(function (fn) { try { fn(); } catch (e) { if (window.console) console.error(e); } }); }
$("prevDay").onclick = function () { day = shift(day, -1); renderJournal(); };
$("nextDay").onclick = function () { if (day < todayKey()) { day = shift(day, 1); renderJournal(); } };
$("goProfile").onclick = function () { location.hash = "#profil"; };
$("meals").addEventListener("click", function (e) {
  var del = e.target.closest("[data-del]");
  if (del) {
    var id = del.dataset.del;
    state.days[day] = entries().filter(function (x) { return x.id !== id; });
    if (!state.days[day].length) delete state.days[day];
    save(); renderJournal(); toast("Supprimé"); return;
  }
  var cp = e.target.closest("[data-copy]");
  if (cp) {
    var meal = cp.dataset.copy;
    var src = entries(shift(day, -1)).filter(function (x) { return x.meal === meal; });
    leaveExample();
    state.days[day] = (state.days[day] || []).concat(src.map(function (x) { return Object.assign({}, x, { id: newId() }); }));
    save(); renderJournal(); toast("Repas repris de la veille"); return;
  }
  var sm = e.target.closest("[data-savemeal]");
  if (sm) {
    var its = entries().filter(function (x) { return x.meal === sm.dataset.savemeal; });
    var label = its.slice(0, 2).map(function (x) { return x.name; }).join(", ") + (its.length > 2 ? "…" : "");
    state.meals.unshift({ id: "r" + newId(), name: label, items: its.map(function (x) { var c = Object.assign({}, x); delete c.id; delete c.meal; return c; }) });
    state.meals = state.meals.slice(0, 30);
    save(); toast("Repas gardé. Retrouve-le dans « Ajouter »"); return;
  }
  var add = e.target.closest("[data-add]");
  if (add) { openSheet(add.dataset.add); return; }
  var ed = e.target.closest("[data-edit]");
  if (ed) openEdit(ed.dataset.edit);
});
$("meals").addEventListener("keydown", function (e) {
  var ed = e.target.closest("[data-edit]");
  if (ed && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openEdit(ed.dataset.edit); }
});

/* Une ligne du journal : la ranger dans un repas d'un appui, ou corriger sa quantité */
var edDlg = $("editDialog"), edEntry = null;
function openEdit(id) {
  edEntry = entries().find(function (x) { return x.id === id; });
  if (!edEntry) return;
  var known = MEALS.some(function (m) { return m.id === edEntry.meal; });
  $("edTitle").textContent = edEntry.name;
  $("edMeals").innerHTML = MEALS.concat([{ id: DAY_SLOT.id, label: "Journée" }]).map(function (m) {
    var on = m.id === edEntry.meal || (!known && m.id === DAY_SLOT.id);
    return '<button type="button" class="chip" data-m="' + m.id + '" aria-pressed="' + on + '">' + m.label + "</button>";
  }).join("");
  $("edGrams").value = edEntry.grams || ""; $("edGrams").closest(".field").hidden = !edEntry.grams;
  $("edKcal").value = edEntry.kcal;
  edN = edEntry.n > 0 ? edEntry.n : 1; edU = null; showEdN();
  if (edDlg.showModal) edDlg.showModal(); else edDlg.setAttribute("open", "");
}
function closeEdit() { edEntry = null; if (edDlg.close) edDlg.close(); else edDlg.removeAttribute("open"); }
$("edClose").onclick = closeEdit;
edDlg.addEventListener("click", function (e) { if (e.target === edDlg) closeEdit(); });
$("edMeals").addEventListener("click", function (e) {
  var b = e.target.closest("[data-m]"); if (!b || !edEntry) return;
  edEntry.meal = b.dataset.m; save(); closeEdit(); renderJournal(); toast("Rangé");
});
$("edGrams").addEventListener("input", function () {
  /* les calories suivent la quantité */
  var g = parseFloat(this.value) || 0;
  if (edEntry && edEntry.grams) $("edKcal").value = Math.round(edEntry.kcal * g / edEntry.grams);
});
/* Quantité : − / + compte les unités (2 madeleines), les grammes et les calories suivent */
var edN = 1, edU = null;
function nTxt(n) { return n === 0.5 ? "½" : String(n).replace(".", ","); }
function showEdN() { $("edN").textContent = "× " + nTxt(edN); $("edMinus").disabled = edN <= 0.5; }
function stepEdN(d) {
  if (!edEntry) return;
  var n = d > 0 ? (edN < 1 ? 1 : edN + 1) : (edN <= 1 ? 0.5 : edN - 1);
  if (n > 99 || n === edN) return;
  /* on repart de la valeur d'une unité, sauf si les champs ont été retouchés à la main */
  var g = parseFloat($("edGrams").value) || 0, k = parseFloat($("edKcal").value) || 0;
  if (!edU || Math.round(edU.g * edN) !== g || Math.round(edU.k * edN) !== k) edU = { g: g / edN, k: k / edN };
  if (!$("edGrams").closest(".field").hidden) $("edGrams").value = Math.round(edU.g * n);
  $("edKcal").value = Math.round(edU.k * n);
  edN = n; showEdN();
}
$("edMinus").onclick = function () { stepEdN(-1); };
$("edPlus").onclick = function () { stepEdN(1); };
$("edSave").onclick = function () {
  if (!edEntry) return;
  var k = Math.max(0, Math.round(parseFloat($("edKcal").value) || 0)), g = Math.max(0, Math.round(parseFloat($("edGrams").value) || 0));
  var r = edEntry.kcal ? k / edEntry.kcal : (edEntry.grams && g ? g / edEntry.grams : 1);
  edEntry.p = +(edEntry.p * r).toFixed(1); edEntry.c = +(edEntry.c * r).toFixed(1); edEntry.f = +(edEntry.f * r).toFixed(1);
  edEntry.kcal = k; if (edEntry.grams) edEntry.grams = g || edEntry.grams;
  if (edN === 1) delete edEntry.n; else edEntry.n = edN;
  save(); closeEdit(); renderJournal(); toast("Modifié");
};

/* Photo du repas en un geste : on prend la photo, l'IA compte, tout s'ajoute « dans la journée » */
var quickBusy = false;
AI.available().then(function (ok) { $("photoFab").hidden = !ok; });
$("quickPhoto").addEventListener("change", async function () {
  var file = this.files[0]; this.value = "";
  if (!file || quickBusy) return;
  var fab = $("photoFab"), k = day;
  quickBusy = true; fab.classList.add("busy"); this.disabled = true; $("photoFabTxt").textContent = "Analyse…";
  try {
    var r = await AI.analyzeDish(file, "");
    var list = r.items.filter(function (it) { return it.kcal > 0; }).map(function (it) {
      return { id: newId(), meal: DAY_SLOT.id, name: (it.name || "Aliment").trim(), grams: Math.round(it.grams) || 0, kcal: Math.round(it.kcal),
        p: +(+it.p || 0).toFixed(1), c: +(+it.c || 0).toFixed(1), f: +(+it.f || 0).toFixed(1), source: "photo" };
    });
    if (!list.length) { toast("Aucun aliment reconnu", 4000); return; }
    state.days[k] = (state.days[k] || []).concat(list); save();
    if (!$("view-journal").hidden) { renderJournal(); var dc = $("dayCard"); if (dc && k === day) dc.scrollIntoView({ behavior: "smooth", block: "center" }); }
    toast(list.length + (list.length > 1 ? " aliments · " : " aliment · ") + fmt(list.reduce(function (a, x) { return a + x.kcal; }, 0)) + " kcal", 3500);
  } catch (e) {
    var msg = AI.errorText(e);
    if (msg) toast(msg, 5000);
  } finally {
    quickBusy = false; fab.classList.remove("busy"); this.disabled = false; $("photoFabTxt").textContent = "Photo";
  }
});

/* Pas et eau */
function bindStepBtns() {
  document.querySelectorAll("[data-steps]").forEach(function (b) {
    b.onclick = function () {
      leaveExampleKeepToday();
      state.steps[day] = Math.max(0, stepsOf() + Number(b.dataset.steps)); save(); renderJournal();
    };
  });
  $("stepsEdit").onclick = stepsEditHandler;
}
var stepBtnsHtml = document.querySelector("[data-steps]").parentNode.innerHTML;
function stepsEditHandler() {
  var box = this.closest(".tracker-btns");
  box.innerHTML = '<input id="stepsInput" type="number" inputmode="numeric" min="0" max="100000" value="' + stepsOf() +
    '" style="width:96px;border:1px solid var(--line);border-radius:10px;padding:5px 8px;background:var(--surface)" aria-label="Nombre de pas"><button class="mini" id="stepsOk">OK</button>';
  var inp = $("stepsInput"); inp.focus(); inp.select();
  var done = function () {
    var v = Math.max(0, Math.min(100000, parseInt(inp.value, 10) || 0));
    leaveExampleKeepToday(); state.steps[day] = v; save();
    box.innerHTML = stepBtnsHtml; bindStepBtns(); renderJournal(); toast("Pas enregistrés");
  };
  $("stepsOk").onclick = done;
  inp.onkeydown = function (e) { if (e.key === "Enter") done(); };
}
bindStepBtns();
document.querySelectorAll("[data-water]").forEach(function (b) {
  b.onclick = function () {
    leaveExampleKeepToday();
    state.water[day] = Math.max(0, waterOf() + Number(b.dataset.water)); save(); renderJournal();
  };
});
/* Quitter l'exemple sans perdre ce que la personne vient de noter */
function leaveExampleKeepToday() {}

/* ---------- Progrès ---------- */
function weightKeys() { return Object.keys(state.weights).sort(); }
function renderProgress() {
  if (!$("wDate").value) $("wDate").value = todayKey();
  $("wDate").max = todayKey();
  var keys = weightKeys(), r = savedCalc();
  // Statistiques
  var last = keys.length ? state.weights[keys[keys.length - 1]] : null;
  var first = keys.length ? state.weights[keys[0]] : null;
  var weekAgo = shift(todayKey(), -7), past = keys.filter(function (k) { return k <= weekAgo; });
  var ref = past.length ? state.weights[past[past.length - 1]] : null;
  var sign = function (v) { return (v > 0 ? "+" : v < 0 ? "−" : "") + fmt1(Math.abs(v)) + " kg"; };
  $("wStats").innerHTML =
    '<div class="stat"><span>Actuel</span><b class="num">' + (last != null ? fmt1(last) + " kg" : "–") + "</b></div>" +
    '<div class="stat"><span>Sur 7 jours</span><b class="num">' + (last != null && ref != null ? sign(last - ref) : "–") + "</b></div>" +
    '<div class="stat"><span>Depuis le début</span><b class="num">' + (keys.length > 1 ? sign(last - first) : "–") + "</b></div>";
  $("wChart").innerHTML = keys.length >= 2 ? weightChart(keys) : '<p class="empty">Note au moins deux pesées pour voir la courbe.</p>';
  $("wList").innerHTML = keys.slice().reverse().slice(0, 10).map(function (k) {
    return '<li><span>' + esc(dateLabel(k)) + '</span><span style="display:flex;align-items:center;gap:6px"><b class="num">' + fmt1(state.weights[k]) +
      ' kg</b><button class="icon-btn" data-wdel="' + k + '" aria-label="Supprimer la pesée"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></span></li>';
  }).join("");
  // Semaine
  var days7 = []; for (var i = 6; i >= 0; i--) days7.push(shift(todayKey(), -i));
  var totals = days7.map(dayTotal);
  var logged = totals.filter(function (v) { return v > 0; });
  var avg = logged.length ? logged.reduce(function (a, b) { return a + b; }, 0) / logged.length : 0;
  $("weekSummary").textContent = logged.length
    ? "Moyenne " + fmt(avg) + " kcal sur " + logged.length + " jour" + (logged.length > 1 ? "s" : "") + " noté" + (logged.length > 1 ? "s" : "") + (r.ok ? ", pour un objectif de " + fmt(r.target) + " kcal." : ".")
    : "Aucun repas noté cette semaine.";
  $("weekChart").innerHTML = weekChart(days7, totals, r.ok ? r.target : 0);
  runHooks("progress");
}
function weightChart(keys) {
  var W = 340, H = 150, L = 34, R = 10, T = 10, B = 22;
  var t0 = parseKey(keys[0]).getTime(), t1 = parseKey(keys[keys.length - 1]).getTime();
  var vals = keys.map(function (k) { return state.weights[k]; });
  var lo = Math.floor(Math.min.apply(null, vals) - 0.5), hi = Math.ceil(Math.max.apply(null, vals) + 0.5);
  var x = function (k) { return L + (t1 === t0 ? 0.5 : (parseKey(k).getTime() - t0) / (t1 - t0)) * (W - L - R); };
  var y = function (v) { return T + (hi - v) / (hi - lo) * (H - T - B); };
  var step = Math.max(1, Math.ceil((hi - lo) / 4));
  var grid = "";
  for (var v = lo; v <= hi; v += step) grid += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 6) + '" y="' + (y(v) + 3) + '" text-anchor="end">' + v + "</text>";
  var pts = keys.map(function (k) { return x(k).toFixed(1) + "," + y(state.weights[k]).toFixed(1); });
  var area = "M" + x(keys[0]) + "," + (H - B) + " L" + pts.join(" L") + " L" + x(keys[keys.length - 1]) + "," + (H - B) + "Z";
  var lastK = keys[keys.length - 1];
  var fmtD = function (k) { return parseKey(k).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }); };
  return '<svg class="chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Courbe de poids">' + grid +
    '<path d="' + area + '" fill="var(--accent-soft)" stroke="none"/>' +
    '<polyline points="' + pts.join(" ") + '" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>' +
    '<circle cx="' + x(lastK) + '" cy="' + y(state.weights[lastK]) + '" r="4" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/>' +
    '<text x="' + L + '" y="' + (H - 6) + '">' + esc(fmtD(keys[0])) + '</text><text x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end">' + esc(fmtD(lastK)) + "</text></svg>";
}
function weekChart(days7, totals, target) {
  var W = 340, H = 150, L = 8, R = 8, T = 16, B = 22;
  var max = Math.max(target * 1.25, Math.max.apply(null, totals), 500);
  var bw = (W - L - R) / 7;
  var y = function (v) { return T + (1 - v / max) * (H - T - B); };
  var bars = days7.map(function (k, i) {
    var v = totals[i], bx = L + i * bw + bw * 0.18, w = bw * 0.64;
    var col = target && v > target ? "var(--warm)" : "var(--accent)";
    var lbl = parseKey(k).toLocaleDateString("fr-FR", { weekday: "narrow" }).toUpperCase();
    return (v ? '<rect x="' + bx.toFixed(1) + '" y="' + y(v).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + (H - B - y(v)).toFixed(1) + '" rx="4" fill="' + col + '"/>' +
      '<text x="' + (bx + w / 2).toFixed(1) + '" y="' + (y(v) - 4).toFixed(1) + '" text-anchor="middle">' + fmt(v) + "</text>" : "") +
      '<text x="' + (bx + w / 2).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + lbl + "</text>";
  }).join("");
  var tl = target ? '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(target) + '" y2="' + y(target) + '" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="4 4"/>' : "";
  return '<svg class="chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Calories des 7 derniers jours"><line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + (H - B) + '" y2="' + (H - B) + '"/>' + bars + tl + "</svg>";
}
$("wAdd").onclick = function () {
  var k = $("wDate").value || todayKey(), kg = parseFloat(String($("wKg").value).replace(",", "."));
  if (!(kg >= 30 && kg <= 300)) { toast("Indique un poids entre 30 et 300 kg"); $("wKg").focus(); return; }
  if (k > todayKey()) k = todayKey();
  leaveExample();
  state.weights[k] = Math.round(kg * 10) / 10;
  var keys = weightKeys();
  if (k === keys[keys.length - 1]) state.profile.weight = state.weights[k];
  save(); $("wKg").value = ""; renderProgress(); toast("Pesée notée");
};
$("wList").addEventListener("click", function (e) {
  var b = e.target.closest("[data-wdel]");
  if (!b) return;
  delete state.weights[b.dataset.wdel]; save(); renderProgress();
});

/* ---------- Profil ---------- */
function fillProfileForm() {
  var p = state.profile;
  document.querySelectorAll("#sexSeg button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === p.sex)); });
  $("age").value = p.age; $("height").value = p.height; $("weight").value = p.weight; $("bodyfat").value = p.bodyfat;
  $("activity").value = p.activity; $("goal").value = p.goal;
  $("stepGoal").value = p.stepGoal || 8000; $("addSteps").checked = !!p.addSteps;
}
function renderResults() {
  var r = calc(state.profile), err = $("profileError");
  if (!r.ok) {
    var pr = state.profile, empty = pr.age === "" && pr.height === "" && pr.weight === "";
    err.hidden = false; err.textContent = empty ? "Remplis ton âge, ta taille et ton poids, puis enregistre ton profil." : "Vérifie " + r.errs.join(", ") + ".";
    $("rTarget").textContent = "–"; $("rRows").innerHTML = ""; $("rNote").hidden = true; $("rFormula").textContent = "";
  } else {
    err.hidden = true;
    $("rTarget").innerHTML = fmt(r.target) + ' <span style="font-size:1rem;color:var(--muted)">kcal / jour</span>';
    var rows = [["Métabolisme de base (Mifflin-St Jeor)", fmt(r.msj) + " kcal"]];
    if (r.usedKM) { rows.push(["Masse maigre", fmt1(r.lbm) + " kg"]); rows.push(["Métabolisme de base (Katch-McArdle)", fmt(r.km) + " kcal"]); }
    if (r.usedMeasured) rows.push(["Métabolisme de base (ton bilan)", fmt(r.bmr) + " kcal"]);
    rows.push(["Dépense totale estimée", fmt(r.tdee) + " kcal"]);
    rows.push([r.adj < 0 ? "Déficit calorique visé" : r.adj > 0 ? "Surplus calorique visé" : "Équilibre visé",
      r.adj ? (r.adj > 0 ? "+" : "−") + fmt(Math.abs(r.adj)) + " kcal/j · ≈ " + fmt1(Math.abs(r.adj) * 7 / 7700) + " kg/sem." : "0 kcal"]);
    rows.push(["Eau conseillée (35 ml/kg)", fmt1(r.waterGoal / 1000) + " L"]);
    rows.push(["Protéines", fmt(r.prot) + " g"], ["Glucides", fmt(r.carb) + " g"], ["Lipides (30 % des calories)", fmt(r.fat) + " g"]);
    $("rRows").innerHTML = rows.map(function (x) { return '<div class="row"><span>' + x[0] + '</span><b class="num">' + x[1] + "</b></div>"; }).join("");
    var note = $("rNote");
    if (r.floored) { note.hidden = false; note.textContent = "L'objectif calculé passait sous " + fmt(r.floor) + " kcal. Il est ramené à ce plancher, car descendre plus bas sans suivi médical n'est pas recommandé."; }
    else note.hidden = true;
    $("rFormula").innerHTML = r.usedMeasured
      ? "Calcul retenu : le <b>métabolisme de base de ton dernier bilan corporel</b>, puis × le coefficient d'activité."
      : r.usedKM
      ? "Calcul retenu : <b>Katch-McArdle</b>, plus précis quand la masse grasse est connue. <code>370 + 21,6 × masse maigre</code>, puis × le coefficient d'activité."
      : "Calcul retenu : <b>Mifflin-St Jeor</b>. <code>10 × poids + 6,25 × taille − 5 × âge " + (state.profile.sex === "h" ? "+ 5" : "− 161") + "</code>, puis × le coefficient d'activité. Renseigne ta masse grasse pour passer en Katch-McArdle.";
  }
  $("myFoodsList").innerHTML = state.myFoods.length ? state.myFoods.map(function (f) {
    return '<li><span style="min-width:0"><b>' + esc(f.name) + '</b><br><span class="small muted num">' + fmt(f.kcal) + " kcal / 100 g" + (f.barcode ? " · " + esc(f.barcode) : "") +
      '</span></span><button class="icon-btn" data-mfdel="' + f.id + '" aria-label="Supprimer ' + esc(f.name) + '"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>';
  }).join("") : '<li class="empty">Aucun pour l\'instant. Scanne un code-barres pour en ajouter.</li>';
  $("myMealsList").innerHTML = state.meals.length ? state.meals.map(function (m) {
    return '<li><span style="min-width:0"><b>' + esc(m.name) + '</b><br><span class="small muted num">' + m.items.length + " aliments · " + fmt(mealKcal(m)) +
      ' kcal</span></span><button class="icon-btn" data-mealdel="' + m.id + '" aria-label="Supprimer ' + esc(m.name) + '"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>';
  }).join("") : '<li class="empty">Aucun pour l\'instant. Dans le journal, touche « Garder ce repas dans mes favoris ».</li>';
}
function mealKcal(m) { return m.items.reduce(function (a, x) { return a + x.kcal; }, 0); }
$("myMealsList").addEventListener("click", function (e) {
  var b = e.target.closest("[data-mealdel]");
  if (!b) return;
  state.meals = state.meals.filter(function (m) { return m.id !== b.dataset.mealdel; }); save(); renderResults();
});
document.querySelectorAll("#sexSeg button").forEach(function (b) { b.onclick = function () { state.profile.sex = b.dataset.v; onProfile(); fillProfileForm(); }; });
["age", "height", "weight", "bodyfat", "activity", "goal"].forEach(function (id) {
  $(id).addEventListener("input", function () { state.profile[id] = $(id).value; onProfile(); });
});
$("stepGoal").addEventListener("input", function () { var v = parseInt(this.value, 10); if (v >= 1000) { state.profile.stepGoal = v; save(); } });
$("addSteps").addEventListener("change", function () { state.profile.addSteps = this.checked; onProfile(); });
function onProfile() { save(); renderResults(); }
$("saveProfile").onclick = function () {
  var r = calc(state.profile);
  if (!r.ok) { renderResults(); $("profileError").scrollIntoView({ block: "center" }); toast("Complète ton profil avant d'enregistrer"); return; }
  var first = !state.profileSaved;
  state.profileSaved = true;
  save(); updateSaveBtn(); toast("Profil enregistré");
  if (first) location.hash = "#journal";
};
function updateSaveBtn() { $("saveProfile").textContent = state.profileSaved ? "Enregistrer les modifications" : "Enregistrer mon profil"; }
$("myFoodsList").addEventListener("click", function (e) {
  var b = e.target.closest("[data-mfdel]");
  if (!b) return;
  state.myFoods = state.myFoods.filter(function (f) { return f.id !== b.dataset.mfdel; }); save(); renderResults();
});
function wipeHandler() {
  $("wipeArea").innerHTML = '<p class="small" style="margin:0 0 10px">Le profil, l\'historique des repas, les pesées, les bilans corporels, tes aliments, tes favoris et tes activités seront supprimés de cet appareil.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn danger" id="wipeYes">Oui, tout effacer</button><button class="btn ghost" id="wipeNo">Annuler</button></div>';
  $("wipeYes").onclick = function () {
    try { localStorage.removeItem(KEY); } catch (e) {}
    state = freshState();
    save(); resetWipe(); fillProfileForm(); renderResults(); toast("Données effacées");
  };
  $("wipeNo").onclick = resetWipe;
}
function resetWipe() { $("wipeArea").innerHTML = '<button class="btn ghost" id="wipeBtn">Effacer toutes mes données</button>'; $("wipeBtn").onclick = wipeHandler; }
$("wipeBtn").onclick = wipeHandler;

/* ---------- Vues ---------- */
var VIEWS = ["journal", "recettes", "progres", "profil"];
function route() {
  var v = location.hash.slice(1);
  if (VIEWS.indexOf(v) < 0) v = "journal";
  VIEWS.forEach(function (n) {
    $("view-" + n).hidden = n !== v;
    if (n === v) $("tab-" + n).setAttribute("aria-current", "page"); else $("tab-" + n).removeAttribute("aria-current");
  });
  $("datenav").style.visibility = v === "journal" ? "visible" : "hidden";
  if (v === "journal") renderJournal();
  else if (v === "progres") renderProgress();
  else if (v === "recettes") runHooks("recipes");
  else { fillProfileForm(); renderResults(); updateSaveBtn(); }
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

/* ---------- Feuille d'ajout ---------- */
var dlg = $("addDialog");
$("mealSel").innerHTML = MEALS.map(function (m) { return '<option value="' + m.id + '">' + m.label + "</option>"; }).join("") +
  '<option value="' + DAY_SLOT.id + '">Sans repas précis (dans la journée)</option>';
var picked = null, mode = "search", aiCtl = null;

function setMode(m) {
  mode = m;
  document.querySelectorAll("#modeTabs button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === m)); });
  ["search", "barcode", "photo", "voice", "manual"].forEach(function (n) { $("mode-" + n).hidden = n !== m; });
  $("qtyStep").hidden = true; $("phResult").hidden = true;
  stopDictation();
  if (aiCtl) { aiCtl.abort(); aiCtl = null; }
  if (m === "barcode") { resetBarcode(); startScan(); } else stopScan();
  if (m === "photo") resetPhoto();
  if (m === "voice") resetVoice();
}
document.querySelectorAll("#modeTabs button").forEach(function (b) { b.onclick = function () { setMode(b.dataset.v); }; });

/* Chercher */
function norm(s) { return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
function recentFoods() {
  var seen = {}, out = [];
  var keys = Object.keys(state.days).sort().reverse();
  for (var i = 0; i < keys.length; i++) {
    var list = state.days[keys[i]].slice().reverse();
    for (var j = 0; j < list.length; j++) {
      var f = list[j].foodId ? findFood(list[j].foodId) : allFoods().find(function (x) { return x.name === list[j].name; });
      if (f && !seen[f.id]) { seen[f.id] = 1; out.push(f); if (out.length >= 5) return out; }
    }
  }
  return out;
}
function isFav(f) { return !!f && state.favs.indexOf(f.id) > -1; }
function favFoods() { return state.favs.map(findFood).filter(Boolean); }
function mealBtn(m) { return '<li><button type="button" data-meal="' + m.id + '"><span class="fname">' + esc(m.name) + '</span><span class="fk num">' + m.items.length + " aliments · " + fmt(mealKcal(m)) + " kcal</span></button></li>"; }
function foodBtn(f) { return '<li><button type="button" data-food="' + f.id + '"><span class="fname">' + esc(f.name) + '</span><span class="fk num">' + fmt(f.kcal) + " kcal / 100 g</span></button></li>"; }
function renderFoods() {
  var q = norm($("foodSearch").value.trim()), html = "";
  if (!q) {
    var rec = recentFoods(), favs = favFoods();
    if (favs.length) html += '<li class="group">★ Mes favoris</li>' + favs.map(foodBtn).join("");
    if (state.meals.length) html += '<li class="group">Mes repas</li>' + state.meals.map(mealBtn).join("");
    if (rec.length) html += '<li class="group">Récents</li>' + rec.map(foodBtn).join("");
    if (state.myFoods.length) html += '<li class="group">Mes aliments</li>' + state.myFoods.map(foodBtn).join("");
    var g = "";
    FOODS.forEach(function (f) { if (f.group !== g) { g = f.group; html += '<li class="group">' + esc(g) + "</li>"; } html += foodBtn(f); });
  } else {
    /* chaque mot cherché doit apparaître dans le nom, le groupe ou les mots-clés (« galette bretonne », « crepe sucre ») */
    var words = q.replace(/[^a-z0-9 %-]+/g, " ").split(/\s+/).filter(function (w) { return w.length > 1 || /\d/.test(w); });
    var res = allFoods().filter(function (f) {
      var hay = norm(f.name + " " + (f.group || "") + " " + (f.keys || "")).replace(/[^a-z0-9 %-]+/g, " ");
      return words.length ? words.every(function (w) { return hay.indexOf(w) > -1 || (w.length > 3 && w.slice(-1) === "s" && hay.indexOf(w.slice(0, -1)) > -1); }) : hay.indexOf(q) > -1;
    });
    html = res.length ? res.map(foodBtn).join("") : '<li class="group" style="text-transform:none;letter-spacing:0;font-weight:500;padding:12px">Aucun aliment trouvé. Essaie le code-barres, la photo ou la saisie libre.</li>';
  }
  $("foodList").innerHTML = html;
}
var offTimer = null, offCtl = null, offBlocked = false, offResults = [];
function offSearch() {
  var q = $("foodSearch").value.trim();
  clearTimeout(offTimer);
  if (offCtl) { offCtl.abort(); offCtl = null; }
  if (q.length < 3) { $("offBlock").hidden = true; return; }
  $("offBlock").hidden = false; $("offList").hidden = true;
  if (offBlocked) { statusBox($("offStatus"), "", "Produits du commerce injoignables pour l'instant (connexion ?). Tu peux scanner le code-barres."); return; }
  statusBox($("offStatus"), "busy", "Recherche dans les produits du commerce…");
  offTimer = setTimeout(async function () {
    var ctl = offCtl = new AbortController();
    var res = await Barcode.search(q, ctl.signal);
    if (ctl !== offCtl) return;
    offCtl = null;
    if (res.status === "offline") {
      statusBox($("offStatus"), "", "Produits du commerce injoignables pour l'instant (connexion ?). Tu peux scanner le code-barres.");
      return;
    }
    if (res.status !== "ok") return;
    offResults = res.products.map(function (p, i) { return Object.assign({ id: "o" + i + "-" + (p.barcode || i), group: "Produits du commerce", fromOff: true, portions: p.serving ? [["1 portion", p.serving]] : [] }, p); });
    if (!offResults.length) { statusBox($("offStatus"), "", "Aucun produit du commerce trouvé pour « " + q + " »."); return; }
    statusBox($("offStatus"), "", "");
    $("offList").innerHTML = offResults.map(foodBtn).join("");
    $("offList").hidden = false;
  }, 600);
}
$("foodSearch").addEventListener("input", function () { renderFoods(); offSearch(); });
$("offList").addEventListener("click", function (e) {
  var b = e.target.closest("[data-food]"); if (!b) return;
  var f = offResults.find(function (x) { return x.id === b.dataset.food; });
  if (f) pick(f);
});
$("foodList").addEventListener("click", function (e) {
  var mb = e.target.closest("[data-meal]");
  if (mb) {
    var m = state.meals.find(function (x) { return x.id === mb.dataset.meal; });
    if (!m) return;
    var meal = $("mealSel").value;
    pushEntries(m.items.map(function (x) { return Object.assign({}, x, { id: newId(), meal: meal }); }));
    closeSheet(); renderJournal(); toast("Repas ajouté"); return;
  }
  var b = e.target.closest("[data-food]"); if (b) pick(findFood(b.dataset.food));
});
function updateFavBtn() {
  var on = isFav(picked);
  $("favBtn").setAttribute("aria-pressed", String(on));
  $("favBtn").textContent = on ? "★ Favori" : "☆ Favori";
}
$("favBtn").onclick = function () {
  if (!picked) return;
  if (picked.fromOff) {
    // Un produit du commerce mis en favori est d'abord gardé dans « Mes aliments »
    var keep = Object.assign({}, picked); delete keep.fromOff; keep.id = "m" + newId();
    state.myFoods = state.myFoods.filter(function (x) { return !(keep.barcode && x.barcode === keep.barcode); });
    state.myFoods.unshift(keep); picked = keep;
  }
  var i = state.favs.indexOf(picked.id);
  if (i > -1) state.favs.splice(i, 1); else state.favs.unshift(picked.id);
  save(); updateFavBtn(); toast(i > -1 ? "Retiré des favoris" : "Ajouté aux favoris");
};

/* Quantité : en grammes ou en portions (1 pomme, 1 tranche…) */
function unitsOf(f) {
  var u = [["grammes (ou ml)", 1]];
  (f.portions || []).forEach(function (p) { u.push([p[0] + " (" + fmt(p[1]) + " g)", p[1]]); });
  if (f.serving && !(f.portions || []).length) u.push(["portion (" + fmt(f.serving) + " g)", f.serving]);
  return u;
}
function pick(f) {
  picked = f;
  ["search", "barcode"].forEach(function (n) { $("mode-" + n).hidden = true; });
  $("qtyStep").hidden = false;
  $("pickedName").textContent = f.name;
  var units = unitsOf(f);
  $("unit").innerHTML = units.map(function (u, i) { return '<option value="' + i + '">' + esc(u[0]) + "</option>"; }).join("");
  if (units.length > 1) { $("unit").value = "1"; $("amount").value = 1; }
  else { $("unit").value = "0"; $("amount").value = 100; }
  updateFavBtn();
  updatePreview();
}
function currentGrams() {
  if (!picked) return 0;
  var u = unitsOf(picked)[+$("unit").value || 0];
  var a = parseFloat(String($("amount").value).replace(",", ".")) || 0;
  return a * u[1];
}
$("unit").addEventListener("change", function () {
  // On garde la même quantité en grammes en changeant d'unité
  var units = unitsOf(picked), idx = +this.value;
  $("amount").value = idx === 0 ? Math.round(prevGrams || 100) : 1;
  updatePreview();
});
var prevGrams = 0;
$("amount").addEventListener("input", updatePreview);
function updatePreview() {
  var g = currentGrams();
  prevGrams = g;
  if (!picked) return;
  var r = g / 100;
  $("gramsHint").textContent = +$("unit").value ? "Soit " + fmt(g) + " g" : "";
  $("pvKcal").textContent = fmt(picked.kcal * r) + " kcal";
  $("pvMacros").textContent = "P " + fmt1(picked.p * r) + " g · G " + fmt1(picked.c * r) + " g · L " + fmt1(picked.f * r) + " g";
  $("pvScore").innerHTML = window.Score && g > 0 ? Score.pill({ kcal: picked.kcal * r, p: picked.p * r, c: picked.c * r, f: picked.f * r, grams: g, name: picked.name, group: picked.group }) : "";
  $("addFood").disabled = !(g > 0 && g <= 5000);
}
$("changeFood").onclick = function () { picked = null; setMode(mode); if (mode === "search") $("foodSearch").focus(); };
function pushEntries(list) {
  leaveExample();
  state.days[day] = (state.days[day] || []).concat(list);
  save();
}
$("addFood").onclick = function () {
  var g = Math.round(currentGrams()); if (!picked || !(g > 0)) return;
  if (picked.fromOff) {
    // Un produit du commerce choisi est gardé dans « Mes aliments » pour le retrouver ensuite
    var keep = Object.assign({}, picked); delete keep.fromOff;
    state.myFoods = state.myFoods.filter(function (x) { return !(keep.barcode && x.barcode === keep.barcode); });
    state.myFoods.unshift(keep); picked = keep;
  }
  pushEntries([entryFrom(picked, g, $("mealSel").value)]);
  closeSheet(); renderJournal(); toast(picked.name + " ajouté");
};

/* Code-barres : la caméra reste ouverte, chaque produit vu rejoint la liste, un seul bouton ajoute tout */
var currentCode = "", checking = null, basket = [], scanCam = null, scanRun = 0, scanSeen = {}, scanPending = {}, sheetRun = 0, okT;
function unitGrams(f) { return (f.portions && f.portions[0] && f.portions[0][1]) || f.serving || 100; }
function basketKcal() { return basket.reduce(function (a, it) { return a + Math.round(it.food.kcal * it.grams / 100) * it.n; }, 0); }
function basketCount() { return basket.reduce(function (a, it) { return a + it.n; }, 0); }
function renderBasket() {
  $("basket").hidden = !basket.length; $("basketAdd").hidden = !basket.length;
  $("basket").innerHTML = basket.map(function (it, i) {
    return '<li><button type="button" class="bname" data-check="' + i + '" aria-label="Vérifier ' + esc(it.food.name) + '"><b>' + esc(it.food.name) + '</b><span class="small muted num">' + fmt(it.grams) + " g</span></button>" +
      '<span class="bstep"><button type="button" data-b="-" data-i="' + i + '" aria-label="Un de moins">−</button><b class="num">' + it.n +
      '</b><button type="button" data-b="+" data-i="' + i + '" aria-label="Un de plus">+</button></span>' +
      '<span class="bk num">' + fmt(Math.round(it.food.kcal * it.grams / 100) * it.n) + "</span></li>";
  }).join("");
  var n = basketCount();
  $("scanCount").hidden = !n; $("scanCount").textContent = n;
  $("scanHint").textContent = n ? "Scanne le suivant, ou ajoute" : "Passe tes produits un par un";
  $("basketAdd").textContent = "Ajouter " + n + (n > 1 ? " produits · " : " produit · ") + fmt(basketKcal()) + " kcal";
}
function addToBasket(f) {
  var it = basket.find(function (x) { return x.food.id === f.id; });
  if (it) it.n++; else basket.unshift({ food: f, n: 1, grams: unitGrams(f) });
  renderBasket();
  var ok = $("scanOk"); ok.textContent = "✓ " + f.name; ok.classList.add("show");
  clearTimeout(okT); okT = setTimeout(function () { ok.classList.remove("show"); }, 1400);
  if (navigator.vibrate) { try { navigator.vibrate(40); } catch (e) {} }
}
$("basket").addEventListener("click", function (e) {
  /* vérification facultative : un appui sur le nom ouvre la fiche du produit */
  var ck = e.target.closest("[data-check]");
  if (ck && basket[+ck.dataset.check]) {
    checking = basket[+ck.dataset.check];
    var cf = checking.food;
    currentCode = cf.barcode || ""; $("labelStep").hidden = true; statusBox($("bcStatus"), "", "");
    showProductForm({ name: cf.name, kcal: cf.kcal, p: cf.p, c: cf.c, f: cf.f, serving: checking.grams }, "");
    $("productForm").scrollIntoView({ block: "nearest" });
    return;
  }
  var b = e.target.closest("[data-b]"); if (!b) return;
  var it = basket[+b.dataset.i]; if (!it) return;
  it.n += b.dataset.b === "+" ? 1 : -1;
  if (it.n < 1) basket.splice(+b.dataset.i, 1);
  renderBasket();
});
$("basketAdd").onclick = function () {
  if (!basket.length) return;
  var meal = $("mealSel").value, list = [], n = basketCount();
  basket.slice().reverse().forEach(function (it) { for (var i = 0; i < it.n; i++) list.push(entryFrom(it.food, it.grams, meal)); });
  pushEntries(list); basket = [];
  closeSheet(); renderJournal(); toast(n > 1 ? n + " produits ajoutés" : list[0].name + " ajouté");
};
function scanFallback() { $("scanLive").hidden = true; $("scanMore").open = true; }
function stopScan() { scanRun++; if (scanCam) { scanCam.stop(); scanCam = null; } }
async function startScan() {
  stopScan();
  var my = scanRun;
  if (!Barcode.liveAvailable()) { scanFallback(); return; }
  $("scanLive").hidden = false; $("scanMore").open = false;
  try {
    var cam = await Barcode.live($("scanVideo"), onScanCode);
    if (my !== scanRun) { cam.stop(); return; }
    scanCam = cam;
  } catch (e) { if (my === scanRun) scanFallback(); }
}
function onScanCode(code) {
  /* un même produit resté devant la caméra ne compte qu'une fois */
  var now = Date.now(), seen = scanSeen[code];
  scanSeen[code] = now;
  if (seen && now - seen < 2000) return;
  if (!$("productForm").hidden) return;
  lookupCode(code);
}
function resetBarcode() {
  currentCode = ""; checking = null; $("bcCode").value = "";
  statusBox($("bcStatus"), "", "");
  $("labelStep").hidden = true; $("productForm").hidden = true;
  renderBasket();
}
async function handleBarcodeFile(file) {
  if (!file) return;
  statusBox($("bcStatus"), "busy", "Lecture…");
  var code = null;
  try { code = await Barcode.decodeFile(file); } catch (e) { code = null; }
  if (!code) { statusBox($("bcStatus"), "err", "Code illisible. Rapproche-toi ou tape les chiffres."); return; }
  lookupCode(code);
}
$("bcCamera").addEventListener("change", function () { handleBarcodeFile(this.files[0]); this.value = ""; });
$("bcGallery").addEventListener("change", function () { handleBarcodeFile(this.files[0]); this.value = ""; });
$("bcLookup").onclick = function () { lookupCode($("bcCode").value.replace(/\s/g, "")); $("bcCode").value = ""; };
$("bcCode").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); $("bcLookup").click(); } });
async function lookupCode(code) {
  if (!Barcode.isValid(code)) { statusBox($("bcStatus"), "err", "Un code-barres compte 8 à 14 chiffres."); return; }
  var mine = state.myFoods.find(function (f) { return f.barcode === code; });
  if (mine) { $("labelStep").hidden = true; statusBox($("bcStatus"), "", ""); addToBasket(mine); return; }
  if (scanPending[code]) return;
  scanPending[code] = 1;
  var run = sheetRun;
  statusBox($("bcStatus"), "busy", "Recherche…");
  var res = await Barcode.lookup(code);
  delete scanPending[code];
  if (run !== sheetRun || mode !== "barcode") return;
  var busy = Object.keys(scanPending).length > 0;
  if (res.status === "found") {
    /* produit trouvé : gardé dans « Mes aliments » et ajouté à la liste, sans fiche à valider */
    var p = res.product, one = p.serving || p.unit || null;
    var f = { id: "m" + newId(), group: "Mes aliments", name: p.name, kcal: p.kcal, p: p.p, c: p.c, f: p.f, barcode: code,
      serving: one, portions: one ? [[p.serving ? "1 portion" : "1 unité", one]] : [] };
    state.myFoods = state.myFoods.filter(function (x) { return x.barcode !== code; });
    state.myFoods.unshift(f); save();
    $("labelStep").hidden = true;
    if (!busy) statusBox($("bcStatus"), "", "");
    addToBasket(f);
    return;
  }
  if (!$("productForm").hidden) return;
  currentCode = code;
  statusBox($("bcStatus"), "err", res.status === "unknown" ? "Produit inconnu · " + code : "Pas de connexion · " + code);
  $("labelStep").hidden = false;
  AI.available().then(function (ok) { $("lbCamera").closest("label").hidden = !ok; });
}
function showProductForm(p, source) {
  $("productForm").hidden = false;
  $("pfName").value = p.name || ""; $("pfKcal").value = p.kcal ? fmt1(p.kcal).replace(",", ".") : "";
  $("pfP").value = p.p != null ? String(Math.round(p.p * 10) / 10) : ""; $("pfC").value = p.c != null ? String(Math.round(p.c * 10) / 10) : "";
  $("pfF").value = p.f != null ? String(Math.round(p.f * 10) / 10) : ""; $("pfServing").value = p.serving || "";
  $("pfSource").textContent = source;
  $("pfName").focus();
}
$("lbManualBtn").onclick = function () { checking = null; $("labelStep").hidden = true; statusBox($("bcStatus"), "", ""); showProductForm({}, ""); };
$("lbManualBtn").onkeydown = function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.click(); } };
$("lbCamera").addEventListener("change", async function () {
  var file = this.files[0]; this.value = "";
  if (!file) return;
  if (aiCtl) aiCtl.abort();
  var ctl = aiCtl = new AbortController();
  statusBox($("bcStatus"), "busy", "Lecture de l'étiquette…");
  try {
    var r = await AI.readLabel(file, ctl.signal);
    if (ctl !== aiCtl) return;
    if (!r.readable) { statusBox($("bcStatus"), "err", "Étiquette illisible. Reprends la photo bien à plat, ou saisis les valeurs toi-même."); return; }
    statusBox($("bcStatus"), "", "");
    $("labelStep").hidden = true;
    checking = null;
    showProductForm(r, "Valeurs lues par l'IA, à vérifier.");
  } catch (e) {
    if (ctl !== aiCtl) return;
    var msg = AI.errorText(e);
    if (msg) statusBox($("bcStatus"), "err", msg);
  } finally { if (ctl === aiCtl) aiCtl = null; }
});
$("pfSave").onclick = function () {
  var name = $("pfName").value.trim(), kcal = parseFloat($("pfKcal").value);
  if (!name) { $("pfName").focus(); toast("Donne un nom au produit"); return; }
  if (!(kcal >= 0) || $("pfKcal").value === "") { $("pfKcal").focus(); toast("Indique les calories pour 100 g"); return; }
  var serving = parseFloat($("pfServing").value);
  var f = { id: "m" + newId(), group: "Mes aliments", name: name, kcal: kcal,
    p: parseFloat($("pfP").value) || 0, c: parseFloat($("pfC").value) || 0, f: parseFloat($("pfF").value) || 0,
    barcode: currentCode || null, serving: serving > 0 ? serving : null, portions: serving > 0 ? [["1 portion", serving]] : [] };
  state.myFoods = state.myFoods.filter(function (x) { return !(f.barcode && x.barcode === f.barcode); });
  state.myFoods.unshift(f); save();
  $("productForm").hidden = true;
  if (checking && basket.indexOf(checking) > -1) {
    /* fiche corrigée : la ligne de la liste garde sa quantité */
    var oldId = checking.food.id;
    state.myFoods = state.myFoods.filter(function (x) { return x.id !== oldId; }); save();
    checking.food = f; checking.grams = unitGrams(f); checking = null; renderBasket();
  } else { checking = null; addToBasket(f); }
};

/* Photo IA */
var photoFile = null, aiItems = [];
function resetPhoto() {
  photoFile = null; aiItems = [];
  $("phThumb").hidden = true; $("phThumb").removeAttribute("src");
  $("phHintField").hidden = true; $("phAnalyze").hidden = true; $("phResult").hidden = true; $("phHint").value = "";
  statusBox($("phStatus"), "", "");
  AI.available().then(function (ok) {
    $("photoCapture").hidden = !ok;
    if (!ok) statusBox($("phStatus"), "err", AI.errorText({ code: "unavailable" }));
  });
}
function setPhoto(file) {
  if (!file) return;
  photoFile = file; aiItems = [];
  var t = $("phThumb");
  if (t.src) URL.revokeObjectURL(t.src);
  t.src = URL.createObjectURL(file); t.hidden = false;
  $("phHintField").hidden = false; $("phAnalyze").hidden = false; $("phAnalyze").disabled = false; $("phAnalyze").textContent = "Analyser la photo";
  $("phResult").hidden = true; statusBox($("phStatus"), "", "");
}
$("phCamera").addEventListener("change", function () { setPhoto(this.files[0]); this.value = ""; });
$("phGallery").addEventListener("change", function () { setPhoto(this.files[0]); this.value = ""; });
$("phAnalyze").onclick = async function () {
  if (!photoFile) return;
  if (aiCtl) aiCtl.abort();
  var ctl = aiCtl = new AbortController();
  var btn = this;
  btn.disabled = true; $("phResult").hidden = true;
  statusBox($("phStatus"), "busy", "L'IA analyse ton assiette… (10 à 60 secondes)");
  try {
    var r = await AI.analyzeDish(photoFile, $("phHint").value.trim(), ctl.signal);
    if (ctl !== aiCtl) return;
    if (!r.items.length) { statusBox($("phStatus"), "err", "Aucun aliment reconnu sur cette photo. Essaie une photo plus nette, prise du dessus."); return; }
    statusBox($("phStatus"), "", "");
    showAiResult(r, "photo");
    btn.textContent = "Relancer l'analyse";
    var left = AI.photosLeft();
    if (left === 0) toast("C'était ta dernière photo IA d'aujourd'hui");
    else if (left === 1) toast("Il te reste 1 photo IA aujourd'hui");
  } catch (e) {
    if (ctl !== aiCtl) return;
    var msg = AI.errorText(e);
    if (msg) statusBox($("phStatus"), "err", msg);
  } finally {
    if (ctl === aiCtl) { aiCtl = null; btn.disabled = false; }
  }
};
var aiSource = "photo";
function showAiResult(r, source) {
  aiSource = source;
  aiItems = r.items.map(function (it) {
    var g = it.grams || 100;
    return { name: it.name, grams: it.grams, base: { g: g, kcal: it.kcal, p: it.p, c: it.c, f: it.f }, kcal: Math.round(it.kcal), p: it.p, c: it.c, f: it.f };
  });
  var pill = $("phConfidence");
  pill.textContent = "Fiabilité " + r.confidence;
  pill.className = "pill " + (r.confidence === "bonne" ? "ok" : r.confidence === "faible" ? "warn" : "");
  $("phNote").textContent = r.note || "";
  renderAiRows();
  $("phResult").hidden = false;
}
function renderAiRows() {
  $("phRows").innerHTML = aiItems.map(function (it, i) {
    return '<div class="ai-row" data-i="' + i + '">' +
      '<div class="field"><label for="ai-n' + i + '">Aliment</label><input id="ai-n' + i + '" data-k="name" value="' + esc(it.name) + '"></div>' +
      '<div class="field"><label for="ai-g' + i + '">Grammes</label><input id="ai-g' + i + '" data-k="grams" type="number" inputmode="decimal" min="0" value="' + Math.round(it.grams) + '"></div>' +
      '<div class="field"><label for="ai-k' + i + '">kcal</label><input id="ai-k' + i + '" data-k="kcal" type="number" inputmode="numeric" min="0" value="' + Math.round(it.kcal) + '"></div>' +
      '<button class="icon-btn" data-rm="' + i + '" aria-label="Retirer ' + esc(it.name) + '"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
      '<div class="macro-line num" id="ai-m' + i + '"></div></div>';
  }).join("");
  aiItems.forEach(function (_, i) { updateAiMacro(i); });
  updateAiTotal();
}
function updateAiMacro(i) { var it = aiItems[i]; $("ai-m" + i).textContent = "P " + fmt1(it.p) + " g · G " + fmt1(it.c) + " g · L " + fmt1(it.f) + " g"; }
function updateAiTotal() {
  var t = aiItems.reduce(function (a, it) { return a + (it.kcal || 0); }, 0);
  $("phTotal").textContent = fmt(t) + " kcal";
  $("phAddAll").disabled = !aiItems.length;
}
$("phRows").addEventListener("input", function (e) {
  var row = e.target.closest("[data-i]"); if (!row) return;
  var i = +row.dataset.i, it = aiItems[i], k = e.target.dataset.k;
  if (k === "name") { it.name = e.target.value; return; }
  var v = Math.max(0, parseFloat(e.target.value) || 0);
  if (k === "grams") {
    // Les calories et macros suivent la quantité, à partir de l'estimation de l'IA
    it.grams = v;
    var r = it.base.g ? v / it.base.g : 0;
    it.kcal = Math.round(it.base.kcal * r); it.p = it.base.p * r; it.c = it.base.c * r; it.f = it.base.f * r;
    $("ai-k" + i).value = it.kcal;
  } else if (k === "kcal") {
    var ratio = it.kcal ? v / it.kcal : 0;
    it.kcal = v;
    if (ratio) { it.p *= ratio; it.c *= ratio; it.f *= ratio; }
  }
  updateAiMacro(i); updateAiTotal();
});
$("phRows").addEventListener("click", function (e) {
  var b = e.target.closest("[data-rm]"); if (!b) return;
  aiItems.splice(+b.dataset.rm, 1); renderAiRows();
});
$("phAddAll").onclick = function () {
  var meal = $("mealSel").value;
  var list = aiItems.filter(function (it) { return it.kcal > 0; }).map(function (it) {
    return { id: newId(), meal: meal, name: (it.name || "Aliment").trim(), grams: Math.round(it.grams) || 0, kcal: Math.round(it.kcal),
      p: +it.p.toFixed(1), c: +it.c.toFixed(1), f: +it.f.toFixed(1), source: aiSource };
  });
  if (!list.length) return;
  pushEntries(list);
  closeSheet(); renderJournal(); toast(list.length + " aliment" + (list.length > 1 ? "s" : "") + " ajouté" + (list.length > 1 ? "s" : ""));
};

/* Dicter ou décrire un repas */
var SR = window.SpeechRecognition || window.webkitSpeechRecognition, recog = null;
function stopDictation() {
  if (recog) { try { recog.stop(); } catch (e) {} recog = null; }
  var b = $("vcMic"); if (b) { b.setAttribute("aria-pressed", "false"); b.textContent = "Dicter"; }
}
function resetVoice() {
  aiItems = [];
  $("vcText").value = ""; statusBox($("vcStatus"), "", "");
  $("vcMic").hidden = !SR;
  $("vcHint").textContent = SR ? "Touche « Dicter » et parle, ou écris ton repas."
    : "Écris ton repas, ou touche le micro de ton clavier pour le dicter.";
  AI.available().then(function (ok) {
    $("vcAnalyze").hidden = !ok; $("vcText").disabled = !ok;
    if (!ok) { $("vcMic").hidden = true; statusBox($("vcStatus"), "err", AI.errorText({ code: "unavailable" })); }
  });
}
$("vcMic").onclick = function () {
  if (recog) { stopDictation(); return; }
  var btn = this, base = $("vcText").value.trim();
  try {
    recog = new SR();
    recog.lang = "fr-FR"; recog.interimResults = true; recog.continuous = true;
    recog.onresult = function (ev) {
      var t = "";
      for (var i = 0; i < ev.results.length; i++) t += ev.results[i][0].transcript;
      $("vcText").value = (base ? base + " " : "") + t.trim();
    };
    recog.onerror = function (ev) {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") statusBox($("vcStatus"), "err", "Le micro n'est pas autorisé. Écris ton repas, ou utilise le micro de ton clavier.");
      stopDictation();
    };
    recog.onend = function () { if (recog) stopDictation(); };
    recog.start();
    btn.setAttribute("aria-pressed", "true"); btn.textContent = "Arrêter";
    statusBox($("vcStatus"), "", "");
  } catch (e) { stopDictation(); }
};
$("vcAnalyze").onclick = async function () {
  var text = $("vcText").value.trim();
  if (text.length < 3) { $("vcText").focus(); toast("Décris d'abord ton repas"); return; }
  stopDictation();
  if (aiCtl) aiCtl.abort();
  var ctl = aiCtl = new AbortController(), btn = this;
  btn.disabled = true; $("phResult").hidden = true;
  statusBox($("vcStatus"), "busy", "L'IA lit ton repas… (5 à 30 secondes)");
  try {
    var r = await AI.describeMeal(text, ctl.signal);
    if (ctl !== aiCtl) return;
    if (!r.items.length) { statusBox($("vcStatus"), "err", "Je n'ai pas reconnu d'aliment. Essaie par exemple : « un bol de riz, du poulet et une pomme »."); return; }
    statusBox($("vcStatus"), "", "");
    showAiResult(r, "voice");
  } catch (e) {
    if (ctl !== aiCtl) return;
    var msg = AI.errorText(e);
    if (msg) statusBox($("vcStatus"), "err", msg);
  } finally {
    if (ctl === aiCtl) { aiCtl = null; btn.disabled = false; }
  }
};

/* Libre */
$("addManual").onclick = function () {
  var name = $("mName").value.trim() || "Aliment";
  var k = +$("mKcal").value;
  if (!(k >= 0) || $("mKcal").value === "") { $("mKcal").focus(); toast("Indique au moins les calories"); return; }
  pushEntries([{ id: newId(), meal: $("mealSel").value, name: name, grams: 0, kcal: Math.round(k), p: +$("mP").value || 0, c: +$("mC").value || 0, f: +$("mF").value || 0 }]);
  closeSheet(); renderJournal(); toast(name + " ajouté");
};

function openSheet(meal, startMode, scanOnly) {
  /* ouvert par le bouton Scanner : écran réduit à la caméra, la liste et le bouton */
  dlg.classList.toggle("scan-only", !!scanOnly);
  $("sheetTitle").textContent = scanOnly ? "Scanner" : "Ajouter au journal";
  $("mealSel").value = meal; picked = null;
  sheetRun++; basket = []; scanSeen = {}; scanPending = {};
  $("foodSearch").value = ""; $("offBlock").hidden = true;
  ["mName", "mKcal", "mP", "mC", "mF"].forEach(function (id) { $(id).value = ""; });
  setMode(typeof startMode === "string" ? startMode : "search"); renderFoods();
  if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
}
function closeSheet() {
  stopDictation(); stopScan(); sheetRun++;
  if (aiCtl) { aiCtl.abort(); aiCtl = null; }
  if (dlg.close) dlg.close(); else dlg.removeAttribute("open");
}
$("closeSheet").onclick = closeSheet;
dlg.addEventListener("click", function (e) { if (e.target === dlg) closeSheet(); });
dlg.addEventListener("close", function () { stopScan(); if (aiCtl) { aiCtl.abort(); aiCtl = null; } });
$("scanFab").onclick = function () { openSheet(DAY_SLOT.id, "barcode", true); };

document.addEventListener("visibilitychange", function () {
  if (!document.hidden && !$("view-journal").hidden) renderJournal();
  /* la caméra s'éteint quand l'appli passe en arrière-plan et reprend au retour */
  if (document.hidden) stopScan(); else if (dlg.open && mode === "barcode") startScan();
});

/* Accès pour js/native.js (appli installée sur iPhone ou Android) */
window.App = {
  getState: function () { return state; },
  save: save, keyOf: keyOf, toast: toast, stepsOf: stepsOf, leaveExampleKeepToday: leaveExampleKeepToday,
  refresh: function () { if (!$("view-journal").hidden) renderJournal(); },
  afterJournal: null,
  /* pour js/plus.js (recettes, coach, activités, habitudes) */
  hooks: hooks, MEALS: MEALS, DAY_SLOT: DAY_SLOT, FOODS: FOODS, $: $, fmt: fmt, fmt1: fmt1, esc: esc, newId: newId, shift: shift, parseKey: parseKey, todayKey: todayKey,
  day: function () { return day; }, entries: entries, dayTotal: dayTotal, savedCalc: savedCalc, dayTarget: dayTarget,
  calc: calc, dateLabel: dateLabel, renderProgress: renderProgress,
  waterOf: waterOf, actsOf: actsOf, actsKcal: actsKcal, measuredOf: measuredOf, movedKcal: movedKcal, stepsKcal: stepsKcal, pushEntries: pushEntries, renderJournal: renderJournal,
  statusBox: statusBox, openSheet: openSheet
};

route();
})();
