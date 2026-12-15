/* Bilans corporels : balance ou pince à impédancemétrie, pince à plis, bilan en salle…
   Chaque bilan est gardé dans state.bilans. Le plus récent met à jour le profil (poids, masse grasse),
   donc les besoins caloriques (Katch-McArdle dès que la masse grasse est connue).
   Dans l'appli installée, on peut aussi importer le poids et la masse grasse depuis
   Apple Santé (iPhone) ou Health Connect (Android), là où les balances connectées les déposent.
   S'appuie sur window.App, exposé à la fin de app.js. */
(function () {
  "use strict";
  var A = window.App;
  if (!A || !document.getElementById("bilanCard")) return;
  var $ = A.$, fmt = A.fmt, fmt1 = A.fmt1, esc = A.esc;

  var SOURCES = { balance: "Balance à impédancemétrie", "pince-imp": "Pince à impédancemétrie", "pince-plis": "Pince à plis cutanés",
    pro: "Bilan en salle ou en cabinet", autre: "Autre", sante: "Apple Santé", hc: "Health Connect" };
  /* champ, id du champ de saisie, libellé, unité, mini, maxi */
  var FIELDS = [
    ["weight", "bWeight", "le poids", "kg", 30, 300],
    ["fat", "bFat", "la masse grasse", "%", 3, 60],
    ["muscle", "bMuscle", "la masse musculaire", "kg", 10, 120],
    ["lean", "bLean", "la masse maigre", "kg", 20, 200],
    ["water", "bWater", "l'eau", "%", 30, 80],
    ["visc", "bVisc", "la graisse viscérale", "", 1, 59],
    ["bone", "bBone", "la masse osseuse", "kg", 0.5, 8],
    ["bmr", "bBmr", "le métabolisme de base", "kcal", 600, 4000]
  ];
  var METRICS = [
    ["fat", "Masse grasse (%)", "%"], ["fatKg", "Masse grasse (kg)", "kg"], ["lean", "Masse maigre (kg)", "kg"],
    ["muscle", "Masse musculaire (kg)", "kg"], ["water", "Eau (%)", "%"], ["visc", "Graisse viscérale (indice)", ""],
    ["bone", "Masse osseuse (kg)", "kg"], ["bmr", "Métabolisme de base (kcal)", "kcal"], ["weight", "Poids (kg)", "kg"]
  ];
  var metric = "fat", editing = false;

  function st() { var s = A.getState(); if (!s.bilans) s.bilans = []; return s; }
  function sorted() { return st().bilans.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }); }
  function r1(v) { return Math.round(v * 10) / 10; }
  /* Valeur d'un bilan pour une courbe : la masse maigre et la masse grasse en kg se déduisent du poids et du %. */
  function val(b, m) {
    if (m === "lean") return b.lean != null ? b.lean : (b.weight != null && b.fat != null ? r1(b.weight * (1 - b.fat / 100)) : null);
    if (m === "fatKg") return b.weight != null && b.fat != null ? r1(b.weight * b.fat / 100) : null;
    return b[m] != null ? b[m] : null;
  }
  function lastWith(list, m) { for (var i = list.length - 1; i >= 0; i--) if (val(list[i], m) != null) return list[i]; return null; }
  function firstWith(list, m) { for (var i = 0; i < list.length; i++) if (val(list[i], m) != null) return list[i]; return null; }

  /* ---------- Le dernier bilan met à jour le profil ---------- */
  function applyLatest() {
    var s = st(), list = sorted(), p = s.profile;
    var wk = Object.keys(s.weights).sort();
    if (wk.length) p.weight = s.weights[wk[wk.length - 1]];
    var bf = lastWith(list, "fat");
    if (bf) { p.bodyfat = String(bf.fat); p.bodyfatFrom = bf.id; }
    else if (p.bodyfatFrom) { p.bodyfat = ""; delete p.bodyfatFrom; }
  }
  /* Ajoute ou remplace le bilan du jour. Renvoie false si rien n'a changé. */
  function upsert(b) {
    var s = st(), old = s.bilans.filter(function (x) { return x.date === b.date; })[0];
    if (old) {
      var same = FIELDS.every(function (f) { return (old[f[0]] == null ? null : old[f[0]]) === (b[f[0]] == null ? null : b[f[0]]); }) && old.src === b.src;
      if (same) return false;
      b.id = old.id;
      s.bilans[s.bilans.indexOf(old)] = b;
    } else { b.id = "b" + A.newId(); s.bilans.push(b); }
    if (b.weight != null) s.weights[b.date] = b.weight;
    return true;
  }

  /* ---------- Affichage ---------- */
  function delta(a, b, unit) {
    var d = r1(a - b);
    return (d > 0 ? "+" : d < 0 ? "−" : "") + fmt1(Math.abs(d)) + (unit ? " " + unit : "");
  }
  function tile(list, m, label, unit) {
    var l = lastWith(list, m), f = firstWith(list, m), txt = "–", sub = "";
    if (l) {
      txt = fmt1(val(l, m)) + (unit ? " " + unit : "");
      if (f && f !== l) sub = '<span class="bdelta num">' + delta(val(l, m), val(f, m), unit) + " depuis le début</span>";
    }
    return '<div class="stat"><span>' + label + '</span><b class="num">' + txt + "</b>" + sub + "</div>";
  }
  function render() {
    var s = st(), list = sorted();
    $("bStats").innerHTML = tile(list, "fat", "Masse grasse", "%") + tile(list, "lean", "Masse maigre", "kg") +
      (lastWith(list, "muscle") ? tile(list, "muscle", "Muscle", "kg") : tile(list, "fatKg", "Graisse", "kg"));
    // Ce que le dernier bilan change dans le profil
    var note = $("bApplied"), bf = lastWith(list, "fat"), r = A.savedCalc();
    if (bf) {
      var t = "Profil mis à jour avec le bilan du " + A.parseKey(bf.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) + ".";
      if (r.ok && r.usedKM) {
        t += " Métabolisme de base calculé avec ta masse maigre : <b class=\"num\">" + fmt(r.bmr) + " kcal</b>, objectif <b class=\"num\">" + fmt(r.target) + " kcal</b> par jour.";
        var lb = lastWith(list, "bmr");
        if (lb) t += " Ton appareil indique " + fmt(lb.bmr) + " kcal : un petit écart est normal, chaque marque a sa propre formule.";
      } else if (!r.ok) t += " Enregistre ton profil pour voir tes besoins en calories.";
      note.innerHTML = t; note.hidden = false;
    } else note.hidden = true;
    // Courbe
    var avail = METRICS.filter(function (m) { return list.some(function (b) { return val(b, m[0]) != null; }); });
    $("bChartWrap").hidden = !list.length;
    if (list.length) {
      if (!avail.some(function (m) { return m[0] === metric; })) metric = avail[0][0];
      $("bMetric").innerHTML = avail.map(function (m) { return '<option value="' + m[0] + '"' + (m[0] === metric ? " selected" : "") + ">" + m[1] + "</option>"; }).join("");
      var pts = list.filter(function (b) { return val(b, metric) != null; });
      var md = METRICS.filter(function (m) { return m[0] === metric; })[0];
      $("bChart").innerHTML = pts.length >= 2 ? chart(pts, metric, md[1]) : '<p class="empty">Enregistre un deuxième bilan pour voir la courbe.</p>';
    }
    // Historique
    $("bList").innerHTML = list.length ? list.slice().reverse().slice(0, 12).map(function (b) {
      var bits = [];
      if (b.weight != null) bits.push(fmt1(b.weight) + " kg");
      if (b.fat != null) bits.push(fmt1(b.fat) + " % de masse grasse");
      var lean = val(b, "lean"); if (lean != null) bits.push(fmt1(lean) + " kg de masse maigre");
      if (b.muscle != null) bits.push(fmt1(b.muscle) + " kg de muscle");
      if (b.water != null) bits.push(fmt1(b.water) + " % d'eau");
      if (b.visc != null) bits.push("viscérale " + fmt1(b.visc));
      if (b.bone != null) bits.push("os " + fmt1(b.bone) + " kg");
      if (b.bmr != null) bits.push(fmt(b.bmr) + " kcal au repos");
      return '<li><span style="min-width:0"><b>' + esc(A.dateLabel(b.date)) + '</b> <span class="small muted">· ' + esc(SOURCES[b.src] || "Autre") +
        '</span><br><span class="small muted num">' + esc(bits.join(" · ")) + '</span></span><button class="icon-btn" data-bdel="' + esc(b.id) +
        '" aria-label="Supprimer ce bilan"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>';
    }).join("") : '<li class="empty">Aucun bilan pour l\'instant.</li>';
    $("bOpen").hidden = editing; $("bForm").hidden = !editing;
    if (window.BilansNative) window.BilansNative.decorate();
  }
  function chart(pts, m, label) {
    var W = 340, H = 150, L = 34, R = 10, T = 10, B = 22;
    var vals = pts.map(function (b) { return val(b, m); });
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
    var pad = Math.max((mx - mn) * 0.15, m === "bmr" ? 20 : 0.5);
    var lo = Math.floor(mn - pad), hi = Math.ceil(mx + pad);
    var t0 = A.parseKey(pts[0].date).getTime(), t1 = A.parseKey(pts[pts.length - 1].date).getTime();
    var x = function (b) { return L + (t1 === t0 ? 0.5 : (A.parseKey(b.date).getTime() - t0) / (t1 - t0)) * (W - L - R); };
    var y = function (v) { return T + (hi - v) / (hi - lo) * (H - T - B); };
    var step = Math.max(1, Math.ceil((hi - lo) / 4)), grid = "";
    for (var v = lo; v <= hi; v += step) grid += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 6) + '" y="' + (y(v) + 3) + '" text-anchor="end">' + v + "</text>";
    var xy = pts.map(function (b) { return x(b).toFixed(1) + "," + y(val(b, m)).toFixed(1); });
    var dots = pts.map(function (b, i) {
      var last = i === pts.length - 1;
      return '<circle cx="' + x(b).toFixed(1) + '" cy="' + y(val(b, m)).toFixed(1) + '" r="' + (last ? 4 : 2.5) + '" fill="var(--accent)" stroke="var(--surface)" stroke-width="' + (last ? 2 : 1) + '"/>';
    }).join("");
    var fd = function (b) { return A.parseKey(b.date).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }); };
    return '<svg class="chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Courbe : ' + esc(label) + '">' + grid +
      '<polyline points="' + xy.join(" ") + '" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>' + dots +
      '<text x="' + L + '" y="' + (H - 6) + '">' + esc(fd(pts[0])) + '</text><text x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end">' + esc(fd(pts[pts.length - 1])) + "</text></svg>";
  }

  /* ---------- Saisie ---------- */
  function openForm() {
    editing = true;
    $("bDate").value = A.todayKey(); $("bDate").max = A.todayKey();
    FIELDS.forEach(function (f) { $(f[1]).value = ""; });
    var w = st().profile.weight; if (w) $("bWeight").value = w;
    $("bError").hidden = true;
    render(); $("bFat").focus();
  }
  function num(id) { var v = String($(id).value).replace(",", ".").trim(); return v === "" ? null : parseFloat(v); }
  function saveForm() {
    var b = { date: $("bDate").value || A.todayKey(), src: $("bSrc").value }, errs = [];
    if (b.date > A.todayKey()) b.date = A.todayKey();
    FIELDS.forEach(function (f) {
      var v = num(f[1]);
      if (v === null) return;
      if (!(v >= f[4] && v <= f[5])) errs.push(f[2] + " (" + String(f[4]).replace(".", ",") + " à " + f[5] + (f[3] ? " " + f[3] : "") + ")");
      else b[f[0]] = f[0] === "bmr" ? Math.round(v) : r1(v);
    });
    var err = $("bError");
    if (!errs.length && b.weight == null && b.fat == null) errs = null;
    if (errs === null || errs.length) {
      err.textContent = errs === null ? "Indique au moins le poids ou la masse grasse." : "Vérifie " + errs.join(", ") + ".";
      err.hidden = false; return;
    }
    if (b.lean != null && b.weight != null && b.lean >= b.weight) { err.textContent = "La masse maigre doit être plus petite que le poids."; err.hidden = false; return; }
    // Masse grasse déduite de la masse maigre quand l'appareil ne donne que celle-ci
    if (b.fat == null && b.lean != null && b.weight != null) {
      var f = r1((1 - b.lean / b.weight) * 100);
      if (f >= 3 && f <= 60) b.fat = f;
    }
    var before = A.savedCalc();
    upsert(b); applyLatest(); A.save();
    editing = false;
    A.renderProgress();
    var after = A.savedCalc();
    A.toast(after.ok && before.ok && after.target !== before.target ? "Bilan enregistré. Nouvel objectif : " + fmt(after.target) + " kcal" : "Bilan enregistré, profil mis à jour");
  }
  $("bOpen").onclick = openForm;
  $("bCancel").onclick = function () { editing = false; render(); };
  $("bSave").onclick = saveForm;
  $("bMetric").addEventListener("change", function () { metric = this.value; render(); });
  $("bList").addEventListener("click", function (e) {
    var btn = e.target.closest("[data-bdel]");
    if (!btn) return;
    var s = st(), b = s.bilans.filter(function (x) { return x.id === btn.dataset.bdel; })[0];
    if (!b) return;
    s.bilans = s.bilans.filter(function (x) { return x !== b; });
    if (b.weight != null && s.weights[b.date] === b.weight) delete s.weights[b.date];
    applyLatest(); A.save(); A.renderProgress(); A.toast("Bilan supprimé");
  });
  A.hooks.progress.push(render);
  if (!$("view-progres").hidden) render();

  /* ---------- Import depuis Apple Santé / Health Connect (appli installée seulement) ---------- */
  var Cap = window.Capacitor;
  if (!Cap || typeof Cap.isNativePlatform !== "function" || !Cap.isNativePlatform()) return;
  var Health = window.capacitorExports && typeof window.capacitorExports.registerPlugin === "function"
    ? window.capacitorExports.registerPlugin("Health") : null;
  if (!Health) return;
  var ios = Cap.getPlatform() === "ios", NAME = ios ? "Apple Santé" : "Health Connect";
  var DAYS_BACK = ios ? 365 : 30; // Health Connect ne donne que les 30 derniers jours sans autorisation spéciale
  var busy = false;
  function linked() { return !!st().profile.healthBody; }

  async function read(type) {
    var start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - DAYS_BACK);
    var res = await Health.readSamples({ dataType: type, startDate: start.toISOString(), endDate: new Date().toISOString(), limit: 1000, ascending: true });
    var byDay = {};
    (res && res.samples || []).forEach(function (x) {
      var v = Number(x.value), t = Date.parse(x.startDate);
      if (!isFinite(v) || !isFinite(t)) return;
      byDay[A.keyOf(new Date(t))] = v; // tri croissant : la dernière mesure du jour l'emporte
    });
    return byDay;
  }
  async function sync(quiet) {
    if (!linked() || busy) return;
    busy = true;
    try {
      var w = await read("weight"), f = await read("bodyFat"), s = st(), n = 0, changed = false;
      Object.keys(f).sort().forEach(function (k) {
        var fat = f[k] <= 1 ? f[k] * 100 : f[k]; // Apple Santé donne 0,245 pour 24,5 %
        if (!(fat >= 3 && fat <= 60)) return;
        var old = s.bilans.filter(function (x) { return x.date === k; })[0];
        if (old && old.src !== "sante" && old.src !== "hc") return; // un bilan saisi à la main garde la priorité
        var b = { date: k, src: ios ? "sante" : "hc", fat: r1(fat) };
        var kg = w[k] != null ? w[k] : (s.weights[k] != null ? s.weights[k] : null);
        if (kg >= 30 && kg <= 300) b.weight = r1(kg);
        if (upsert(b)) { n++; changed = true; }
      });
      Object.keys(w).forEach(function (k) { // pesées seules : elles rejoignent la courbe de poids
        var kg = r1(w[k]);
        if (kg >= 30 && kg <= 300 && s.weights[k] == null) { s.weights[k] = kg; changed = true; }
      });
      if (changed) { applyLatest(); A.save(); if (!$("view-progres").hidden) A.renderProgress(); else A.refresh(); }
      if (!quiet) A.toast(n ? n + " bilan" + (n > 1 ? "s" : "") + " importé" + (n > 1 ? "s" : "") + " depuis " + NAME : "Aucun nouveau bilan dans " + NAME);
    } catch (e) {
      if (!quiet) A.toast("Bilans illisibles dans " + NAME);
    } finally { busy = false; }
  }
  async function link() {
    try {
      var av = await Health.isAvailable();
      if (!av || !av.available) {
        A.toast(ios ? "Apple Santé n'est pas disponible sur cet appareil" : "Installe « Health Connect » depuis le Play Store, puis réessaie");
        return;
      }
      await Health.requestAuthorization({ read: ["weight", "bodyFat"], write: [] });
      st().profile.healthBody = true; A.save();
      await sync(false);
      render();
    } catch (e) {
      A.toast("Autorisation refusée. Tu peux l'activer dans les réglages de " + NAME + ".");
    }
  }
  window.BilansNative = {
    decorate: function () {
      var btn = $("bHealth"), note = $("bHealthNote");
      btn.hidden = false;
      btn.textContent = linked() ? "Actualiser depuis " + NAME : "Importer depuis " + NAME;
      note.hidden = false;
      note.textContent = linked()
        ? "Poids et masse grasse lus dans " + NAME + ", là où ta balance connectée les enregistre."
        : "Si ta balance connectée envoie ses mesures dans " + NAME + ", l'appli peut y lire ton poids et ta masse grasse.";
    }
  };
  $("bHealth").onclick = function () { if (linked()) sync(false); else link(); };
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") sync(true); });
  render();
  sync(true);
})();
