/* Recettes, conseil du coach, série de jours, activités sportives, habitudes et bilan par l'IA.
   S'appuie sur window.App (fin de js/app.js) et sur window.RECIPES (js/recipes.js). */
(function () {
  "use strict";
  var A = window.App;
  if (!A) return;
  var $ = A.$, fmt = A.fmt, fmt1 = A.fmt1, esc = A.esc;
  var X_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  function st() { return A.getState(); }
  function openDlg(d) { if (d.showModal) d.showModal(); else d.setAttribute("open", ""); }
  function closeDlg(d) { if (d.close) d.close(); else d.removeAttribute("open"); }
  function totals(k) {
    return A.entries(k).reduce(function (a, e) { return { k: a.k + e.kcal, p: a.p + e.p, c: a.c + e.c, f: a.f + e.f }; }, { k: 0, p: 0, c: 0, f: 0 });
  }

  /* ---------- Série de jours notés ---------- */
  function logged(k) { return A.entries(k).length > 0; }
  function streak() {
    var k = A.todayKey(), n = 0;
    if (!logged(k)) k = A.shift(k, -1); // la journée en cours ne casse pas la série
    while (logged(k)) { n++; k = A.shift(k, -1); }
    return n;
  }
  function bestStreak() {
    var keys = Object.keys(st().days).filter(logged).sort(), best = 0, run = 0, prev = null;
    keys.forEach(function (k) {
      run = prev && A.shift(prev, 1) === k ? run + 1 : 1;
      if (run > best) best = run;
      prev = k;
    });
    return best;
  }

  /* ---------- Conseil du coach (calculé sur l'appareil, gratuit) ---------- */
  function coachTip() {
    var r = A.savedCalc();
    if (!r.ok) return null;
    var t = totals(), target = A.dayTarget(r), h = new Date().getHours();
    var rest = target - t.k, water = A.waterOf(), steps = A.stepsOf();
    var n = A.entries().length;
    if (!n) {
      if (h < 11) return { text: "Bonjour ! Note ton petit-déjeuner dès maintenant : une photo ou une phrase dictée suffit." };
      if (h < 16) return { text: "Rien de noté pour l'instant. Ajoute ton déjeuner en photo, c'est le plus rapide.", recipes: true };
      return { text: "La journée n'est pas encore notée. Même un repas noté ce soir t'aide à garder le fil." };
    }
    if (rest < -0.1 * target) return { text: "Tu es au-dessus de ton objectif aujourd'hui. Ce n'est qu'une journée : pas besoin de compenser demain, reprends simplement ton rythme habituel." };
    if (h >= 14 && water < r.waterGoal * 0.4) return { text: "Pense à boire : tu en es à " + fmt1(water / 1000) + " L sur " + fmt1(r.waterGoal / 1000) + " L. Un grand verre maintenant, un autre au goûter." };
    if (h >= 15 && t.p < r.prot * 0.5) return { text: "Il te manque environ " + fmt(r.prot - t.p) + " g de protéines. Pense aux œufs, au skyr, au poisson, au poulet ou aux lentilles pour ce soir.", recipes: true };
    if (h >= 17 && rest >= 250) return { text: "Il te reste " + fmt(rest) + " kcal pour ce soir. Vise une assiette avec des légumes, une protéine et un féculent.", recipes: true };
    if (h >= 17 && steps && steps < (+st().profile.stepGoal || 8000) * 0.5) return { text: "Tu as fait " + fmt(steps) + " pas. Dix minutes de marche après le dîner aident aussi la digestion." };
    if (rest >= 0 && rest < 250 && h >= 17) return { text: "Tu es dans ton objectif aujourd'hui, bravo. Garde cette régularité, c'est elle qui compte." };
    if (t.f > r.fat * 1.2 && t.c < r.carb * 0.6) return { text: "Aujourd'hui, les lipides prennent beaucoup de place. Au prochain repas, mise plutôt sur des légumes et un féculent complet." };
    return { text: "C'est bien parti. Continue à noter chaque repas, même approximativement : la régularité compte plus que la précision." };
  }
  function renderCoach() {
    var card = $("coachCard"), tip = A.day() === A.todayKey() ? coachTip() : null;
    card.hidden = !tip;
    if (!tip) return;
    $("coachTip").textContent = tip.text;
    $("coachIdea").hidden = !tip.recipes;
    var s = streak(), pill = $("streakPill");
    pill.hidden = s < 2;
    pill.textContent = s + " jours d'affilée";
  }
  $("coachIdea").onclick = function () { $("recFit").checked = true; location.hash = "#recettes"; };

  /* ---------- Activités sportives ---------- */
  /* MET : dépense d'une activité en multiples du repos. On compte MET − 1 pour ne pas recompter le métabolisme de base. */
  var ACTS = [
    ["Pilates Reformer", 3.5], ["Pilates au sol", 3], ["Électrostimulation (EMS)", 4.5], ["Marche rapide", 4.3], ["Course à pied", 9.8],
    ["Vélo", 7], ["Vélo d'appartement", 6.8], ["Natation", 6], ["Musculation", 4.5], ["HIIT, cardio intense", 8], ["Fitness, cours collectif", 6],
    ["Yoga", 2.8], ["Danse", 5], ["Randonnée", 6], ["Tennis, padel", 7], ["Sport collectif", 7], ["Ski", 6], ["Ménage, jardinage", 3.3], ["Autre activité modérée", 4]
  ];
  $("actType").innerHTML = ACTS.map(function (a, i) { return '<option value="' + i + '">' + esc(a[0]) + "</option>"; }).join("");
  function actEstimate() {
    var a = ACTS[+$("actType").value || 0], min = Math.max(0, Math.min(600, parseFloat($("actMin").value) || 0));
    var w = +st().profile.weight || 65;
    return { name: a[0], min: Math.round(min), kcal: Math.round((a[1] - 1) * w * min / 60) };
  }
  function updateAct() {
    var e = actEstimate();
    $("actKcal").textContent = "≈ " + fmt(e.kcal) + " kcal";
    $("actNote").textContent = st().profile.weight ? "en plus du repos" : "pour 65 kg, complète ton profil";
    $("actSave").disabled = !(e.min > 0);
  }
  $("actType").addEventListener("change", updateAct);
  $("actMin").addEventListener("input", updateAct);
  $("actAdd").onclick = function () { updateAct(); openDlg($("actDialog")); };
  $("actClose").onclick = function () { closeDlg($("actDialog")); };
  $("actDialog").addEventListener("click", function (e) { if (e.target === this) closeDlg(this); });
  $("actSave").onclick = function () {
    var e = actEstimate(); if (!(e.min > 0)) return;
    var s = st(), d = A.day();
    s.acts[d] = (s.acts[d] || []).concat([{ id: A.newId(), name: e.name, min: e.min, kcal: e.kcal }]);
    A.save(); closeDlg($("actDialog")); A.renderJournal(); A.toast(e.name + " ajouté");
  };
  $("actsList").addEventListener("click", function (e) {
    var b = e.target.closest("[data-actdel]"); if (!b) return;
    var s = st(), d = A.day();
    /* Une séance venue du téléphone qu'on supprime ne doit pas revenir à la lecture suivante. */
    (s.acts[d] || []).forEach(function (x) {
      if (x.id === b.dataset.actdel && x.hid) s.profile.healthSkip = (s.profile.healthSkip || []).concat([x.hid]).slice(-200);
    });
    s.acts[d] = (s.acts[d] || []).filter(function (x) { return x.id !== b.dataset.actdel; });
    if (!s.acts[d].length) delete s.acts[d];
    A.save(); A.renderJournal();
  });
  function renderActs() {
    var list = A.actsOf();
    var measured = A.measuredOf();
    $("actsTotal").textContent = measured ? fmt(A.movedKcal()) + " kcal actives" : list.length ? "≈ " + fmt(A.actsKcal()) + " kcal dépensées" : "";
    $("actsList").innerHTML = list.length ? list.map(function (x) {
      return '<li class="item"><div style="min-width:0"><div class="name">' + esc(x.name) + '</div><div class="meta num">' + fmt(x.min) + " min" + (x.hid ? " · " + esc(x.src || "auto") : "") + '</div></div><span class="kcal num">' +
        fmt(x.kcal) + '</span><button class="icon-btn" data-actdel="' + x.id + '" aria-label="Supprimer ' + esc(x.name) + '">' + X_ICON + "</button></li>";
    }).join("") : '<li class="empty">Aucune séance notée ce jour-là.</li>';
  }

  /* ---------- Recettes ---------- */
  var byName = {};
  A.FOODS.forEach(function (f) { byName[f.name] = f; });
  var RECIPES = (window.RECIPES || []).map(function (r) {
    var t = { kcal: 0, p: 0, c: 0, f: 0, g: 0 };
    r.ing.forEach(function (i) {
      var f = byName[i[0]]; if (!f) return;
      var k = i[1] / 100;
      t.kcal += f.kcal * k; t.p += f.p * k; t.c += f.c * k; t.f += f.f * k; t.g += i[1];
    });
    var n = r.servings || 1;
    return Object.assign({}, r, { kcal: Math.round(t.kcal / n), p: t.p / n, c: t.c / n, f: t.f / n, grams: Math.round(t.g / n) });
  });
  var FILTERS = [["all", "Toutes"], ["pdj", "Petit-déjeuner"], ["dej", "Déjeuner"], ["din", "Dîner"], ["col", "Collation"], ["veg", "Végétarien"], ["prot", "Riche en protéines"], ["fav", "★ Favoris"]];
  var recFilter = "all";
  function isFavRec(id) { return st().favRecipes.indexOf(id) > -1; }
  function remaining() {
    var r = A.savedCalc();
    return r.ok ? A.dayTarget(r, A.todayKey()) - A.dayTotal(A.todayKey()) : null;
  }
  function renderRecipes() {
    $("recFilters").innerHTML = FILTERS.map(function (f) {
      return '<button type="button" data-f="' + f[0] + '" aria-pressed="' + (f[0] === recFilter) + '">' + f[1] + "</button>";
    }).join("");
    var rest = remaining(), fit = $("recFit").checked && rest !== null;
    $("recFit").disabled = rest === null;
    $("recIntro").textContent = rest === null ? "Des idées simples, avec les calories d'une portion."
      : rest > 0 ? "Il te reste " + fmt(rest) + " kcal aujourd'hui. Les calories sont données pour une portion."
      : "Ton objectif du jour est atteint. Voici des idées pour les prochains repas.";
    var list = RECIPES.filter(function (r) {
      if (recFilter === "veg" && !r.veg) return false;
      if (recFilter === "fav" && !isFavRec(r.id)) return false;
      if (recFilter === "prot" && r.p < 25) return false;
      if (["pdj", "dej", "din", "col"].indexOf(recFilter) > -1 && r.meals.indexOf(recFilter) < 0) return false;
      if (fit && r.kcal > rest) return false;
      return true;
    });
    $("recList").innerHTML = list.length ? list.map(function (r) {
      if ((st().recAdj || {})[r.id]) { var t = recTotals(r, savedG(r)); r = Object.assign({}, r, { kcal: Math.round(t.kcal), p: t.p, c: t.c, f: t.f }); }
      return '<button type="button" class="recipe" data-rec="' + r.id + '">' + (isFavRec(r.id) ? '<span class="rfav" aria-label="Favori">★</span>' : "") +
        '<span class="rname">' + esc(r.name) + '</span><span class="rmeta num"><span class="rk">' + fmt(r.kcal) + " kcal</span> · " + r.time + " min" + (r.veg ? " · végétarien" : "") +
        '</span><span class="rmeta num">P ' + fmt(r.p) + " g · G " + fmt(r.c) + " g · L " + fmt(r.f) + " g</span></button>";
    }).join("") : '<p class="empty" style="grid-column:1/-1">Aucune recette ne correspond. Enlève un filtre pour en voir plus.</p>';
  }
  $("recFilters").addEventListener("click", function (e) {
    var b = e.target.closest("[data-f]"); if (!b) return;
    recFilter = b.dataset.f; renderRecipes();
  });
  $("recFit").addEventListener("change", renderRecipes);

  var currentRec = null, recG = [];
  function mealNow() { var h = new Date().getHours(); return h < 11 ? "pdj" : h < 15 ? "dej" : h < 18 ? "col" : "din"; }
  /* Grammes d'une portion, ingrédient par ingrédient : ceux de la recette, ou ceux que la personne a réglés. */
  function baseG(r) { var n = r.servings || 1; return r.ing.map(function (i) { return Math.round(i[1] / n); }); }
  function savedG(r) {
    var a = (st().recAdj || {})[r.id], b = baseG(r);
    return Array.isArray(a) && a.length === b.length ? a.map(function (v, k) { return isFinite(v) && v >= 0 ? +v : b[k]; }) : b;
  }
  function isAdj(r) { var b = baseG(r); return recG.some(function (g, k) { return g !== b[k]; }); }
  function recTotals(r, g) {
    var t = { kcal: 0, p: 0, c: 0, f: 0, g: 0 };
    r.ing.forEach(function (i, k) {
      var f = byName[i[0]]; if (!f) return;
      var q = g[k] / 100;
      t.kcal += f.kcal * q; t.p += f.p * q; t.c += f.c * q; t.f += f.f * q; t.g += g[k];
    });
    return t;
  }
  function paintRec() {
    var r = currentRec, t = recTotals(r, recG);
    $("recK").textContent = fmt(t.kcal); $("recP").textContent = fmt(t.p) + " g";
    $("recC").textContent = fmt(t.c) + " g"; $("recF").textContent = fmt(t.f) + " g";
    $("recReset").hidden = !isAdj(r);
  }
  function openRecipe(r) {
    currentRec = r; recG = savedG(r);
    $("recTitle").textContent = r.name;
    var def = r.meals.indexOf(mealNow()) > -1 ? mealNow() : r.meals[0];
    $("recBody").innerHTML =
      '<p class="small muted" style="margin:0">' + r.time + " min" + (r.veg ? " · végétarien" : "") + "</p>" +
      '<div class="rec-macros">' +
        '<div class="stat"><span>Calories</span><b class="num" id="recK"></b></div>' +
        '<div class="stat"><span>Protéines</span><b class="num" id="recP"></b></div>' +
        '<div class="stat"><span>Glucides</span><b class="num" id="recC"></b></div>' +
        '<div class="stat"><span>Lipides</span><b class="num" id="recF"></b></div></div>' +
      '<div><div class="rec-ing-head"><div class="hab-title">Pour 1 portion</div><button class="mini" id="recReset" type="button" hidden>Remettre</button></div><ul class="rec-ing">' +
        r.ing.map(function (i, k) {
          return '<li><label for="recG' + k + '">' + esc(i[0]) + '</label><span class="rec-g"><button type="button" data-step="-1" data-k="' + k + '" aria-label="Moins de ' + esc(i[0]) + '">−</button>' +
            '<input id="recG' + k + '" data-k="' + k + '" type="number" inputmode="decimal" min="0" max="2000" step="5" value="' + recG[k] + '"><span class="muted">g</span>' +
            '<button type="button" data-step="1" data-k="' + k + '" aria-label="Plus de ' + esc(i[0]) + '">+</button></span></li>';
        }).join("") +
        (r.extras ? '<li><span class="muted">Et aussi : ' + esc(r.extras) + "</span><span></span></li>" : "") + "</ul></div>" +
      '<div><div class="hab-title">Préparation</div><ol class="rec-list">' + r.steps.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ol></div>" +
      '<div class="grid2"><div class="field"><label for="recMeal">Repas</label><select id="recMeal">' +
        A.MEALS.map(function (m) { return '<option value="' + m.id + '"' + (m.id === def ? " selected" : "") + ">" + m.label + "</option>"; }).join("") + "</select></div>" +
        '<div class="field"><label for="recQty">Portions</label><input id="recQty" type="number" inputmode="decimal" min="0.25" max="10" step="0.25" value="1"></div></div>' +
      '<button class="btn" id="recAdd" type="button">Ajouter au journal du jour</button>' +
      '<button class="btn ghost" id="recFav" type="button">' + (isFavRec(r.id) ? "★ Retirer des favoris" : "☆ Mettre en favori") + "</button>";
    paintRec();
    openDlg($("recDialog"));
  }
  function keepAdj() {
    var r = currentRec, s = st();
    if (isAdj(r)) s.recAdj[r.id] = recG.slice(); else delete s.recAdj[r.id];
    A.save(); paintRec();
  }
  $("recBody").addEventListener("input", function (e) {
    var i = e.target.closest("input[data-k]"); if (!i || !currentRec) return;
    var v = parseFloat(String(i.value).replace(",", "."));
    recG[+i.dataset.k] = isFinite(v) ? Math.max(0, Math.min(2000, Math.round(v))) : 0;
    keepAdj();
  });
  $("recList").addEventListener("click", function (e) {
    var b = e.target.closest("[data-rec]"); if (!b) return;
    var r = RECIPES.find(function (x) { return x.id === b.dataset.rec; });
    if (r) openRecipe(r);
  });
  $("recClose").onclick = function () { closeDlg($("recDialog")); };
  $("recDialog").addEventListener("click", function (e) { if (e.target === this) closeDlg(this); });
  $("recBody").addEventListener("click", function (e) {
    var r = currentRec; if (!r) return;
    if (e.target.closest("#recFav")) {
      var s = st(), i = s.favRecipes.indexOf(r.id);
      if (i > -1) s.favRecipes.splice(i, 1); else s.favRecipes.unshift(r.id);
      A.save(); $("recFav").textContent = isFavRec(r.id) ? "★ Retirer des favoris" : "☆ Mettre en favori";
      renderRecipes(); return;
    }
    var sb = e.target.closest("[data-step]");
    if (sb) {
      var k = +sb.dataset.k, stp = recG[k] < 20 || (recG[k] === 20 && sb.dataset.step < 0) ? 1 : recG[k] < 100 || (recG[k] === 100 && sb.dataset.step < 0) ? 5 : 10;
      recG[k] = Math.max(0, Math.min(2000, recG[k] + stp * sb.dataset.step));
      $("recG" + k).value = recG[k]; keepAdj(); return;
    }
    if (e.target.closest("#recReset")) {
      recG = baseG(r); recG.forEach(function (g, k) { $("recG" + k).value = g; });
      keepAdj(); return;
    }
    if (e.target.closest("#recAdd")) {
      var t = recTotals(r, recG), adj = isAdj(r);
      var q = Math.max(0.25, Math.min(10, parseFloat(String($("recQty").value).replace(",", ".")) || 1));
      // La recette s'ajoute à la date affichée dans le journal
      A.pushEntries([{ id: A.newId(), meal: $("recMeal").value, name: r.name + (adj ? " (à ma façon)" : "") + (q !== 1 ? " (" + fmt1(q) + " portions)" : ""), grams: Math.round(t.g * q),
        kcal: Math.round(t.kcal * q), p: +(t.p * q).toFixed(1), c: +(t.c * q).toFixed(1), f: +(t.f * q).toFixed(1), source: "recette" }]);
      closeDlg($("recDialog")); A.toast("Recette ajoutée au journal"); renderRecipes();
    }
  });

  /* ---------- Habitudes (7 ou 30 jours) ---------- */
  var habDays = 7;
  document.querySelectorAll("#habSeg button").forEach(function (b) {
    b.onclick = function () {
      habDays = +b.dataset.v;
      document.querySelectorAll("#habSeg button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
      renderHabits();
    };
  });
  function period(n) { var out = []; for (var i = n - 1; i >= 0; i--) out.push(A.shift(A.todayKey(), -i)); return out; }
  function renderHabits() {
    var s = st(), r = A.savedCalc(), days = period(habDays), on = days.filter(logged);
    var sum = { k: 0, p: 0, c: 0, f: 0 }, inTarget = 0, byMeal = {}, counts = {};
    on.forEach(function (k) {
      var t = totals(k);
      sum.k += t.k; sum.p += t.p; sum.c += t.c; sum.f += t.f;
      if (r.ok && t.k <= A.dayTarget(r, k)) inTarget++;
      A.entries(k).forEach(function (e) {
        var slot = A.MEALS.some(function (m) { return m.id === e.meal; }) ? e.meal : A.DAY_SLOT.id;
        byMeal[slot] = (byMeal[slot] || 0) + e.kcal;
        counts[e.name] = (counts[e.name] || 0) + 1;
      });
    });
    var n = on.length || 1;
    var waterDays = days.filter(function (k) { return s.water[k] > 0; }), stepDays = days.filter(function (k) { return s.steps[k] > 0; });
    var avgW = waterDays.length ? waterDays.reduce(function (a, k) { return a + s.water[k]; }, 0) / waterDays.length : 0;
    var avgS = stepDays.length ? stepDays.reduce(function (a, k) { return a + s.steps[k]; }, 0) / stepDays.length : 0;
    var sessions = days.reduce(function (a, k) { return a + (s.acts[k] || []).length; }, 0);
    var cell = function (l, v) { return '<div class="stat"><span>' + l + '</span><b class="num">' + v + "</b></div>"; };
    $("habStats").innerHTML =
      cell("Jours notés", on.length + " / " + habDays) +
      cell("Moyenne par jour", on.length ? fmt(sum.k / n) + " kcal" : "–") +
      cell("Dans l'objectif", r.ok && on.length ? inTarget + " j sur " + on.length : "–") +
      cell("Eau par jour", avgW ? fmt1(avgW / 1000) + " L" : "–") +
      cell("Pas par jour", avgS ? fmt(avgS) : "–") +
      cell("Séances de sport", String(sessions));
    if (!on.length) {
      $("habMacros").innerHTML = '<p class="empty">Note quelques repas pour voir tes habitudes ici.</p>';
      $("habMeals").innerHTML = ""; $("habTop").innerHTML = "";
    } else {
      var kp = sum.p * 4, kc = sum.c * 4, kf = sum.f * 9, tot = kp + kc + kf || 1;
      var pc = function (v) { return Math.round(v / tot * 100); };
      $("habMacros").innerHTML = '<div class="hab-title">D\'où viennent mes calories</div>' +
        '<div class="split" role="img" aria-label="Répartition protéines, glucides, lipides"><span style="width:' + pc(kp) + '%;background:var(--prot)"></span><span style="width:' + pc(kc) + '%;background:var(--gluc)"></span><span style="width:' + pc(kf) + '%;background:var(--lip)"></span></div>' +
        '<div class="legend" style="margin-top:8px"><span><i style="background:var(--prot)"></i>Protéines ' + pc(kp) + " % · " + fmt(sum.p / n) + ' g/j</span><span><i style="background:var(--gluc)"></i>Glucides ' + pc(kc) + " % · " + fmt(sum.c / n) +
        ' g/j</span><span><i style="background:var(--lip)"></i>Lipides ' + pc(kf) + " % · " + fmt(sum.f / n) + " g/j</span></div>";
      $("habMeals").innerHTML = '<div class="hab-title">Mes repas</div>' + A.MEALS.concat(byMeal[A.DAY_SLOT.id] ? [A.DAY_SLOT] : []).map(function (m) {
        var v = byMeal[m.id] || 0, w = sum.k ? v / sum.k * 100 : 0;
        return '<div class="hab-row"><span>' + m.label + '</span><div class="bar"><span style="width:' + w.toFixed(0) + '%"></span></div><span class="num muted">' + fmt(v / n) + " kcal</span></div>";
      }).join("");
      var top = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).slice(0, 5);
      $("habTop").innerHTML = '<div class="hab-title">Ce que je mange le plus souvent</div><ul class="wlist">' + top.map(function (name) {
        return "<li><span>" + esc(name) + '</span><span class="num muted">' + counts[name] + " fois</span></li>";
      }).join("") + "</ul>";
    }
    var best = Math.max(bestStreak(), streak());
    $("habBadges").innerHTML = '<div class="hab-title" style="flex-basis:100%">Ma régularité · série en cours : ' + streak() + " jour" + (streak() > 1 ? "s" : "") + "</div>" +
      [3, 7, 14, 30, 60].map(function (m) { return '<span class="pill ' + (best >= m ? "ok" : "off") + '">' + (best >= m ? "✓ " : "") + m + " jours d'affilée</span>"; }).join("");
  }

  /* ---------- Bilan de la semaine par l'IA ---------- */
  var coachCtl = null;
  function coachSummary() {
    var s = st(), r = A.savedCalc(), p = s.profile, days = period(7);
    var wk = Object.keys(s.weights).sort(), last = wk.length ? s.weights[wk[wk.length - 1]] : null;
    var old = wk.filter(function (k) { return k <= A.shift(A.todayKey(), -7); });
    return {
      profil: { sexe: p.sex === "h" ? "homme" : "femme", age: +p.age || null,
        objectif: +p.goal < 0 ? "perdre du poids" : +p.goal > 0 ? "prendre du poids" : "maintenir son poids",
        objectif_kcal: r.ok ? r.target : null, proteines_cible_g: r.ok ? r.prot : null, eau_cible_ml: r.ok ? r.waterGoal : null, pas_cible: +p.stepGoal || 8000 },
      poids: { actuel_kg: last, evolution_7j_kg: last != null && old.length ? +(last - s.weights[old[old.length - 1]]).toFixed(1) : null },
      jours: days.map(function (k) {
        var t = totals(k);
        return { date: k, note: logged(k), kcal: Math.round(t.k), proteines_g: Math.round(t.p), glucides_g: Math.round(t.c), lipides_g: Math.round(t.f),
          eau_ml: s.water[k] || 0, pas: s.steps[k] || 0, sport: (s.acts[k] || []).map(function (x) { return x.name + " " + x.min + " min"; }) };
      })
    };
  }
  function renderCoachOut() {
    var c = st().coach, box = $("coachOut");
    box.hidden = !c;
    $("coachRun").textContent = c ? "Refaire mon bilan" : "Demander mon bilan de la semaine";
    if (!c) return;
    var ul = function (a) { return "<ul>" + a.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>"; };
    box.className = "stack coach-out";
    box.innerHTML = '<p class="small muted">Bilan du ' + esc(A.parseKey(c.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })) + "</p><p>" + esc(c.summary) + "</p>" +
      (c.strengths.length ? "<div><h3>Tes points forts</h3>" + ul(c.strengths) + "</div>" : "") +
      (c.tips.length ? "<div><h3>Pour la semaine qui vient</h3>" + ul(c.tips) + "</div>" : "") +
      '<p class="hint" style="margin:0">Conseils généraux donnés par une IA : ils ne remplacent pas l\'avis d\'un professionnel de santé.</p>';
  }
  $("coachRun").onclick = async function () {
    var btn = this, box = $("coachStatus");
    if (!A.savedCalc().ok) { A.statusBox(box, "err", "Enregistre d'abord ton profil pour que le coach connaisse ton objectif."); return; }
    if (period(7).filter(logged).length < 2) { A.statusBox(box, "err", "Note au moins deux jours de repas cette semaine, puis reviens demander ton bilan."); return; }
    if (!(await window.AI.available())) { A.statusBox(box, "err", window.AI.errorText({ code: "unavailable" })); return; }
    if (coachCtl) coachCtl.abort();
    var ctl = coachCtl = new AbortController();
    btn.disabled = true;
    A.statusBox(box, "busy", "Le coach lit ta semaine… (10 à 40 secondes)");
    try {
      var out = await window.AI.coach(coachSummary(), ctl.signal);
      if (ctl !== coachCtl) return;
      if (!out.summary) throw { code: "invalid_json" };
      st().coach = { date: A.todayKey(), summary: out.summary, strengths: out.strengths, tips: out.tips };
      A.save(); A.statusBox(box, "", ""); renderCoachOut();
    } catch (e) {
      if (ctl !== coachCtl) return;
      var msg = window.AI.errorText(e);
      if (msg) A.statusBox(box, "err", msg);
    } finally {
      if (ctl === coachCtl) { coachCtl = null; btn.disabled = false; }
    }
  };

  A.hooks.journal.push(renderCoach, renderActs);
  A.hooks.progress.push(renderHabits, renderCoachOut);
  A.hooks.recipes.push(renderRecipes);
  /* Premier affichage : app.js a déjà dessiné la vue avant que ce fichier soit chargé. */
  if (!$("view-journal").hidden) { renderCoach(); renderActs(); }
  else if (!$("view-progres").hidden) { renderHabits(); renderCoachOut(); }
  else if (!$("view-recettes").hidden) renderRecipes();
})();
