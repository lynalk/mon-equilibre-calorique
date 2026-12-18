/* Bonjour + avatar.
   Une fois le profil enregistré, le journal s'ouvre sur « Bonjour <prénom> » et un petit personnage maison,
   attribué automatiquement (son accessoire dépend du prénom). Il réagit à ce qui est noté dans la journée,
   à partir des étiquettes repères de js/score.js : content si c'est protéiné ou équilibré, triste si c'est
   trop sucré, ballonné si c'est trop gras ou au-dessus de l'objectif. Repère ludique, pas un avis médical. */
(function () {
  var A = window.App;
  if (!A || !window.Score) return;
  var $ = A.$;

  var MOODS = {
    faim: ["J'ai faim", ""],
    super: ["En pleine forme", ""],
    content: ["Content", ""],
    neutre: ["Ça va", ""],
    bof: ["Bof…", ""],
    triste: ["Un peu triste", ""],
    ballonne: ["Ballonné", ""]
  };

  /* ---------- Humeur du jour ---------- */
  function scoreOf(e) {
    var f = e.foodId ? A.FOODS.concat(A.getState().myFoods).find(function (x) { return x.id === e.foodId; }) : null;
    return Score.of({ kcal: e.kcal, p: e.p, c: e.c, f: e.f, grams: e.grams, name: e.name, group: f ? f.group : "" });
  }
  function moodOfDay() {
    var list = A.entries(), tot = 0, p = 0, fat = 0, sugar = 0, low = 0, good = 0, prot = 0;
    if (!list.length) return { mood: "faim", why: "" };
    list.forEach(function (e) {
      var k = Math.max(e.kcal || 0, 1), s = scoreOf(e);
      tot += k; p += (e.p || 0) * 4;
      if (!s) return;
      if (s.key === "gras" || s.key === "tgras") fat += k * (s.key === "tgras" ? 1 : 0.7);
      else if (s.key === "sucre" || s.key === "tsucre") sugar += k * (s.key === "tsucre" ? 1 : 0.7);
      else if (s.tone === "warn" || s.tone === "bad") low += k;
      if (s.tone === "good") good += k;
      if (s.key === "prot") prot += k;
    });
    var target = A.dayTarget(A.savedCalc());
    if (target && A.dayTotal() > target * 1.1) return { mood: "ballonne", why: "Au-dessus de l'objectif" };
    var fs = fat / tot, ss = sugar / tot;
    if (fs >= 0.35 && fs >= ss) return { mood: "ballonne", why: "Trop gras" };
    if (ss >= 0.35) return { mood: "triste", why: "Trop sucré" };
    if ((fat + sugar + low) / tot >= 0.3) return { mood: "bof", why: fs > ss ? "Un peu gras" : ss > 0 ? "Un peu sucré" : "Peut mieux faire" };
    if (prot / tot >= 0.4 || p / tot >= 0.25) return { mood: "super", why: "Plein de protéines" };
    if (good / tot >= 0.5) return { mood: "content", why: "Bien mangé" };
    return { mood: "neutre", why: "" };
  }
  /* Réaction à l'aliment qui vient d'être ajouté */
  function moodOfEntry(e) {
    var s = scoreOf(e);
    if (!s) return null;
    if (s.key === "prot") return { mood: "super", why: "Miam, protéiné !" };
    if (s.key === "tgras" || s.key === "gras") return { mood: "ballonne", why: s.label };
    if (s.key === "tsucre" || s.key === "sucre") return { mood: "triste", why: s.label };
    if (s.tone === "good") return { mood: "content", why: "Miam, " + s.label.toLowerCase() + " !" };
    if (s.tone === "warn" || s.tone === "bad") return { mood: "bof", why: s.label };
    return { mood: "neutre", why: s.label };
  }

  /* ---------- Dessin ---------- */
  function variantOf(name) {
    var h = 0, s = String(name || "");
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h % 3;
  }
  var INK = 'stroke="var(--av-ink)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none"';
  function accessory(v) {
    if (v === 0) /* nœud */ return '<g fill="var(--av-acc)"><path d="M60 20 44 11v18z"/><path d="M60 20l16-9v18z"/><circle cx="60" cy="20" r="4.5"/></g>';
    if (v === 1) /* petite feuille */ return '<path d="M60 24c-2-12 6-19 17-18 0 11-7 18-17 18z" fill="#7FB58A"/><path d="M60 24c4-7 9-11 14-14" stroke="#5E9469" stroke-width="2" fill="none" stroke-linecap="round"/>';
    return /* mèche */ '<path d="M52 25c-2-10 4-17 12-17-3 4-2 8 2 11 4-5 10-4 12 0-6 0-9 4-10 8z" fill="var(--av-acc)"/>';
  }
  function eyes(m) {
    var dots = '<circle cx="46" cy="62" r="5" fill="var(--av-ink)"/><circle cx="74" cy="62" r="5" fill="var(--av-ink)"/>' +
      '<circle cx="47.8" cy="60" r="1.8" fill="var(--av-white)"/><circle cx="75.8" cy="60" r="1.8" fill="var(--av-white)"/>';
    if (m === "super" || m === "content") return m === "super"
      ? "<path " + INK + ' d="M40 63q6-8 12 0M68 63q6-8 12 0"/>' : dots;
    if (m === "bof") return dots + '<path d="M39 57h14M67 57h14" stroke="var(--av-body)" stroke-width="7" stroke-linecap="round"/>' +
      "<path " + INK + ' d="M40 56h12M68 56h12"/>';
    if (m === "triste") return dots + "<path " + INK + ' d="M39 54l11-4M81 54l-11-4"/>' +
      '<path d="M80 70c3 5 5 8 5 11a5 5 0 0 1-10 0c0-3 2-6 5-11z" fill="#8CC4E6"/>';
    if (m === "ballonne") return "<path " + INK + ' d="M40 57l10 5-10 5M80 57l-10 5 10 5"/>';
    if (m === "faim") return '<circle cx="46" cy="61" r="5.5" fill="var(--av-ink)"/><circle cx="74" cy="61" r="5.5" fill="var(--av-ink)"/>' +
      '<circle cx="47.5" cy="58.5" r="2" fill="var(--av-white)"/><circle cx="75.5" cy="58.5" r="2" fill="var(--av-white)"/>';
    return dots;
  }
  function mouth(m) {
    if (m === "super") return '<path d="M49 73q11 15 22 0z" fill="var(--av-ink)"/><path d="M54 79q6 5 12 0" fill="var(--av-cheek)"/>';
    if (m === "content") return "<path " + INK + ' d="M51 74q9 9 18 0"/>';
    if (m === "bof") return "<path " + INK + ' d="M52 77q4-3 8 0t8 0"/>';
    if (m === "triste") return "<path " + INK + ' d="M52 80q8-8 16 0"/>';
    if (m === "ballonne") return "<path " + INK + ' d="M53 78q3.5-4 7 0t7 0"/>';
    if (m === "faim") return '<ellipse cx="60" cy="77" rx="4.5" ry="5.5" fill="var(--av-ink)"/>';
    return "<path " + INK + ' d="M53 76q7 4 14 0"/>';
  }
  function extras(m) {
    if (m === "super") return '<g fill="var(--av-acc)"><path d="M14 30l2.5 6.5L23 39l-6.500 2.5L14 48l-2.500-6.500L5 39l6.500-2.500z"/><path d="M104 18l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/></g>' +
      /* bras levés */ "<path " + INK.replace("3.2", "5").replace("var(--av-ink)", "var(--av-shade)") + ' d="M24 70q-12-6-9-20M96 70q12-6 9-20"/>';
    if (m === "content") return '<path d="M104 24l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="var(--av-acc)"/>';
    if (m === "ballonne") return /* mains sur le ventre + joues gonflées */ '<circle cx="40" cy="96" r="6" fill="var(--av-shade)"/><circle cx="80" cy="96" r="6" fill="var(--av-shade)"/>' +
      '<path d="M52 98q8 5 16 0" stroke="var(--av-shade)" stroke-width="3" fill="none" stroke-linecap="round"/>';
    if (m === "faim") return '<g fill="none" stroke="var(--av-shade)" stroke-width="3" stroke-linecap="round"><path d="M50 97q5-4 10 0t10 0"/></g>';
    return "";
  }
  function body(m) {
    if (m === "ballonne") return '<ellipse cx="60" cy="72" rx="52" ry="44" fill="var(--av-body)"/><ellipse cx="60" cy="112" rx="34" ry="4" fill="var(--av-shade)" opacity=".35"/>' +
      '<circle cx="27" cy="74" r="11" fill="var(--av-cheek)" opacity=".55"/><circle cx="93" cy="74" r="11" fill="var(--av-cheek)" opacity=".55"/>';
    var droop = m === "triste" ? ' transform="translate(0 3)"' : "";
    return '<ellipse cx="60" cy="113" rx="28" ry="4" fill="var(--av-shade)" opacity=".35"/>' +
      "<path" + droop + ' d="M60 22c24 0 40 18 40 44 0 28-16 46-40 46S20 94 20 66c0-26 16-44 40-44z" fill="var(--av-body)"/>' +
      '<circle cx="33" cy="74" r="7.500" fill="var(--av-cheek)" opacity=".5"/><circle cx="87" cy="74" r="7.500" fill="var(--av-cheek)" opacity=".5"/>';
  }
  function svg(m, v) {
    return '<svg viewBox="0 0 120 120" aria-hidden="true">' + body(m) + accessory(v) + eyes(m) + mouth(m) + extras(m) + "</svg>";
  }

  /* ---------- Affichage ---------- */
  function hello() {
    var h = new Date().getHours();
    return h < 5 ? "Bonsoir" : h < 12 ? "Bonjour" : h < 18 ? "Hello" : "Bonsoir";
  }
  var shown = "", seen = null, flash = null, flashT = null;
  function show(r) {
    var st = A.getState(), name = (st.profile.firstName || "").trim(), av = $("helloAv");
    $("helloTitle").textContent = hello() + (name ? " " + name : "");
    $("helloMood").textContent = MOODS[r.mood][0];
    $("helloWhy").textContent = r.why || "";
    $("helloWhy").hidden = !r.why;
    var sig = r.mood + "|" + variantOf(name);
    if (sig !== shown) {
      av.className = "av m-" + r.mood + (shown ? " pop" : "");
      av.innerHTML = svg(r.mood, variantOf(name));
      av.setAttribute("aria-label", "Ton avatar : " + MOODS[r.mood][0]);
      shown = sig;
    }
  }
  function render() {
    paint();
    var st = A.getState(), card = $("helloCard");
    card.hidden = !st.profileSaved;
    if (!st.profileSaved) return;
    /* un aliment vient d'être ajouté aujourd'hui : l'avatar réagit d'abord à cet aliment */
    var key = A.day(), ids = A.entries().map(function (e) { return e.id; });
    if (seen && seen.key === key && key === A.todayKey()) {
      var added = A.entries().filter(function (e) { return seen.ids.indexOf(e.id) < 0; });
      if (added.length) {
        /* parmi les ajouts : d'abord ce qui est trop gras ou sucré, sinon le protéiné, sinon le plus calorique */
        var rank = function (e) { var s = scoreOf(e); return (s && (s.tone === "warn" || s.tone === "bad") ? 2e6 : s && s.key === "prot" ? 1e6 : 0) + (e.kcal || 0); };
        var top = added.reduce(function (a, e) { return rank(e) > rank(a) ? e : a; }), fr = moodOfEntry(top);
        if (fr) {
          flash = fr; clearTimeout(flashT);
          flashT = setTimeout(function () { flash = null; if (!$("view-journal").hidden) show(moodOfDay()); }, 3500);
        }
      } else if (ids.length < seen.ids.length) { flash = null; clearTimeout(flashT); }
    } else { flash = null; clearTimeout(flashT); }
    seen = { key: key, ids: ids };
    show(flash || moodOfDay());
  }
  A.hooks.journal.push(render);

  /* Prénom dans le profil */
  var input = $("firstName");
  function fill() { input.value = A.getState().profile.firstName || ""; }
  input.addEventListener("input", function () { A.getState().profile.firstName = input.value.trim().slice(0, 30); A.save(); });
  window.addEventListener("hashchange", fill);
  fill();

  /* Couleurs selon le profil : rose pour une femme, bleu pour un homme */
  function paint() {
    var h = A.getState().profile.sex === "h", root = document.documentElement;
    if (h) root.setAttribute("data-sexe", "h"); else root.removeAttribute("data-sexe");
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", h ? "#F1F5FB" : "#FBF2F5");
  }
  document.querySelectorAll("#sexSeg button").forEach(function (b) { b.addEventListener("click", paint); });
  window.addEventListener("hashchange", paint);
  paint();

  window.Avatar = { paint: paint, moodOfDay: moodOfDay, svg: svg, MOODS: MOODS };
  A.refresh();
})();
