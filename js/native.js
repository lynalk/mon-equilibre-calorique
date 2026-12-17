/* Appli installée sur iPhone ou Android (Capacitor). Dans un navigateur, ce fichier ne fait rien.
   - masque l'onglet Photo IA tant qu'aucune IA n'est branchée dans l'appli ;
   - lit les pas, les séances de sport et les calories actives dans Apple Santé (iPhone, et donc Apple Watch)
     ou Health Connect (Android, et donc les montres qui y déposent leurs données).
   S'appuie sur window.App, exposé à la fin de app.js. */
(function () {
  "use strict";
  var Cap = window.Capacitor;
  if (!Cap || typeof Cap.isNativePlatform !== "function" || !Cap.isNativePlatform()) return;

  var App = window.App;
  if (!App) return;
  function $(id) { return document.getElementById(id); }
  var platform = Cap.getPlatform();
  document.documentElement.classList.add("native", "native-" + platform);

  /* ---------- Photo IA ---------- */
  AI.available().then(function (ok) {
    if (ok) return;
    document.querySelectorAll('#modeTabs button[data-v="photo"], #modeTabs button[data-v="voice"]').forEach(function (b) { b.hidden = true; });
    $("modeTabs").classList.add("tabs3");
  });

  /* ---------- Pas, sport et calories actives depuis la santé du téléphone ---------- */
  var Health = window.capacitorExports && typeof window.capacitorExports.registerPlugin === "function"
    ? window.capacitorExports.registerPlugin("Health") : null;
  if (!Health) return;

  var SOURCE = platform === "ios" ? "Apple Santé" : "Health Connect";
  var DAYS_BACK = 7;
  var syncing = false;

  /* healthSteps : pas reliés (ancienne version). healthMove : sport et calories actives reliés aussi. */
  function prof() { return App.getState().profile || {}; }
  function linked() { return !!prof().healthSteps; }
  function linkedMove() { return !!prof().healthMove; }

  /* Nom affiché et MET (multiples du repos) d'une séance, selon son type. Le MET ne sert que si la séance n'a pas de calories. */
  var TYPES = {
    pilates: ["Pilates", 3.5], yoga: ["Yoga", 2.8], barre: ["Barre", 3.5], flexibility: ["Étirements", 2.3], stretching: ["Étirements", 2.3],
    walking: ["Marche", 3.8], hiking: ["Randonnée", 6], running: ["Course à pied", 9.8], runningTreadmill: ["Course sur tapis", 9],
    cycling: ["Vélo", 7], bikingStationary: ["Vélo d'appartement", 6.8], swimming: ["Natation", 6], swimmingPool: ["Natation", 6], swimmingOpenWater: ["Natation", 6],
    strengthTraining: ["Musculation", 4.5], traditionalStrengthTraining: ["Musculation", 4.5], functionalStrengthTraining: ["Renforcement", 4], weightlifting: ["Musculation", 4.5],
    coreTraining: ["Gainage", 3.8], highIntensityIntervalTraining: ["HIIT", 8], crossTraining: ["Cross training", 7], mixedCardio: ["Cardio", 6],
    elliptical: ["Elliptique", 5], rowing: ["Rameur", 6], rowingMachine: ["Rameur", 6], stairClimbing: ["Escaliers", 7], stairs: ["Escaliers", 7],
    dance: ["Danse", 5], dancing: ["Danse", 5], cardioDance: ["Danse", 6], socialDance: ["Danse", 4.5], tennis: ["Tennis", 7], pickleball: ["Padel", 6],
    soccer: ["Football", 7], basketball: ["Basket", 6.5], boxing: ["Boxe", 8], kickboxing: ["Boxe", 8], martialArts: ["Arts martiaux", 7],
    skiing: ["Ski", 6], downhillSkiing: ["Ski", 6], snowboarding: ["Snowboard", 5.5], climbing: ["Escalade", 6], jumpRope: ["Corde à sauter", 10],
    exerciseClass: ["Cours collectif", 6], bootCamp: ["Bootcamp", 7], calisthenics: ["Renforcement", 4], golf: ["Golf", 4.3]
  };

  /* Le bouton « Relier » ne sert que de secours, quand la demande automatique a été refusée ou a échoué. */
  function decorate() {
    var btn = $("stepsHealth");
    if (btn) {
      btn.textContent = linked() ? "Relier mon sport" : "Relier " + SOURCE;
      btn.hidden = (linked() && linkedMove()) || !prof().healthAsked;
    }
    var lbl = $("stepsKcal");
    if (lbl && linked() && !App.stepsOf()) lbl.textContent = "En attente des pas";
    else if (lbl && App.measuredOf()) lbl.textContent = ""; // les calories du jour sont celles mesurées, affichées avec les activités
    var note = $("stepsSource");
    if (linked()) {
      if (!note) {
        note = document.createElement("div");
        note.id = "stepsSource";
        note.className = "small muted health-note";
        lbl.parentNode.insertBefore(note, lbl.nextSibling);
      }
      note.textContent = "Auto · " + SOURCE;
    } else if (note) note.remove();
  }

  App.afterJournal = decorate;

  function windowStart() { var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (DAYS_BACK - 1)); return d; }
  function daily(type) {
    return Health.queryAggregated({ dataType: type, startDate: windowStart().toISOString(), endDate: new Date().toISOString(), bucket: "day", aggregation: "sum" })
      .then(function (res) {
        return (res && res.samples || []).map(function (s) {
          var mid = new Date((Date.parse(s.startDate) + Date.parse(s.endDate)) / 2);
          return { k: App.keyOf(mid), v: Math.round(Number(s.value) || 0) };
        });
      });
  }
  /* Première modification : on quitte les données d'exemple une seule fois. */
  var touched = false;
  function touch() { if (!touched) { App.leaveExampleKeepToday(); touched = true; } return App.getState(); }

  async function syncDaily(type, field) {
    (await daily(type)).forEach(function (d) {
      if (d.v > 0 && App.getState()[field][d.k] !== d.v) touch()[field][d.k] = d.v;
    });
  }

  /* Séances de sport des 7 derniers jours : ajoutées au journal, une seule fois chacune (x.hid). */
  async function syncWorkouts() {
    var res = await Health.queryWorkouts({ startDate: windowStart().toISOString(), endDate: new Date().toISOString(), limit: 100, ascending: true });
    var list = res && res.workouts || [];
    for (var i = 0; i < list.length; i++) {
      var w = list[i], t0 = Date.parse(w.startDate), t1 = Date.parse(w.endDate);
      if (!(t0 > 0)) continue;
      var min = Math.round((Number(w.duration) || (t1 - t0) / 1000 || 0) / 60);
      if (min < 3 || min > 900) continue;
      var hid = w.platformId || (w.workoutType + "@" + w.startDate);
      var st = App.getState();
      if ((st.profile.healthSkip || []).indexOf(hid) >= 0) continue;
      var k = App.keyOf(new Date(t0)), type = TYPES[w.workoutType] || ["Séance de sport", 4];
      var kcal = Math.round(Number(w.totalEnergyBurned) || 0);
      if (!(kcal > 0)) kcal = Math.round((type[1] - 1) * (+st.profile.weight || 65) * min / 60);
      var old = (st.acts[k] || []).filter(function (x) { return x.hid === hid; })[0];
      if (old) {
        if (old.kcal !== kcal || old.min !== min) { touch(); old.kcal = kcal; old.min = min; }
        continue;
      }
      /* Pas faits pendant la séance : déjà comptés avec les pas du jour, à ne pas compter deux fois. */
      var over = 0;
      try {
        var sr = await Health.queryAggregated({ dataType: "steps", startDate: w.startDate, endDate: w.endDate, bucket: "hour", aggregation: "sum" });
        var n = (sr && sr.samples || []).reduce(function (a, s) { return a + (Number(s.value) || 0); }, 0);
        over = Math.min(kcal, Math.round(App.stepsKcal(n)));
      } catch (e) { /* pas de détail : on garde la séance entière */ }
      st = touch();
      st.acts[k] = (st.acts[k] || []).concat([{ id: App.newId(), hid: hid, src: w.sourceName || SOURCE, name: type[0], min: min, kcal: kcal, over: over }]);
    }
  }

  /* Lit les 7 derniers jours. Chaque lecture est indépendante : un refus sur l'une n'empêche pas les autres. */
  async function sync(quiet) {
    if (!linked() || syncing) return;
    syncing = true; touched = false;
    var failed = false;
    try { await syncDaily("steps", "steps"); } catch (e) { failed = true; }
    if (linkedMove()) {
      try { await syncDaily("calories", "moves"); } catch (e) { /* pas de calories actives : estimation par les pas */ }
      try { await syncWorkouts(); } catch (e) { /* pas d'accès aux séances */ }
    }
    if (touched) App.save();
    App.refresh();
    if (failed && !quiet) App.toast("Pas illisibles dans " + SOURCE);
    syncing = false;
  }

  /* auto = demande faite seule au premier lancement : pas de message si ça ne marche pas, le bouton de secours apparaît. */
  var linking = false;
  async function link(auto) {
    if (linking) return;
    linking = true;
    try {
      var av = await Health.isAvailable();
      if (!av || !av.available) {
        if (!auto) App.toast(platform === "android"
          ? "Installe « Health Connect » depuis le Play Store, puis réessaie"
          : "Apple Santé n'est pas disponible sur cet appareil");
        return;
      }
      await Health.requestAuthorization({ read: ["steps", "calories", "workouts"], write: [] });
      var p = App.getState().profile;
      p.healthSteps = true; p.healthMove = true;
      if (!auto) App.toast("Pas et sport reliés");
      await sync(auto);
    } catch (e) {
      if (!auto) App.toast("Autorisation refusée. Tu peux l'activer dans les réglages de " + SOURCE + ".");
    } finally {
      linking = false;
      App.getState().profile.healthAsked = true;
      App.save();
      decorate();
    }
  }

  document.addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest("#stepsHealth")) link(false);
  });
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") sync(true);
  });

  App.refresh();
  decorate();
  /* Dès le premier lancement (ou après une mise à jour qui ajoute le sport) : la demande d'accès part seule, une fois. */
  if (!linkedMove() && !prof().healthAsked) link(true);
  else sync(true);
})();
