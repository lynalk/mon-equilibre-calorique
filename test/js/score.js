/* Repère nutritionnel maison : une étiquette simple par aliment (« Protéiné », « Très gras », « Trop sucré »…).
   Calculé à partir de ce que l'appli connaît : calories, protéines, glucides, lipides, quantité, nom et famille.
   L'appli ne connaît pas le détail des sucres : « sucré » est déduit du nom et de la famille de l'aliment.
   C'est un repère indicatif, pas un avis médical ni un score officiel. */
(function () {
  function norm(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  var SWEET = /sucre|chocolat|bonbon|confiture|miel|sirop|soda|cola|limonade|glace|sorbet|gateau|biscuit|cookie|caramel|tartiner|nutella|brioche|croissant|pain au (chocolat|lait)|pain aux raisins|viennoiserie|tarte|creme dessert|macaron|muffin|donut|beignet|gaufre|madeleine|brownie|nectar|jus d|compote|crepe|pate de fruit|meringue|nougat|barre|cereales choco|granola|energisante|kombucha|flan|eclair|chou a la creme|tiramisu|mousse au|ice tea|the glace|milkshake|smoothie|churros|pancake|fondant|financier|clafoutis|chantilly|guimauve|loukoum|praline|dragee/;
  var NOT_SWEET = /cracker|chips|sans sucre|zero|0 ?%? ?sucre|non sucre|nature|light|complet|sarrasin|jambon|fromage|oeuf|saumon|legume|salee?\b|galette complete/;
  var GOOD_FAT = /avocat|guacamole|olive|colza|noix|amande|noisette|pistache|cajou|pecan|sesame|graine|chia|lin\b|saumon|sardine|maquereau|hareng|thon|truite|anchois|tahin|puree d'|beurre de cacah/;
  var ALCOHOL = /\bvin\b|biere|champagne|cidre|whisky|vodka|rhum|pastis|cocktail|liqueur|kir|mojito|spritz|gin\b|porto|martini|alcool|^rose$/;
  var MIXED = /croissant|tarte|galette|creme|fromage|quiche|pizza|feuillet|gateau|sandwich|frit|pane|chips/;
  var L = {
    leger: ["Léger", "good", "Peu de calories pour la quantité."],
    prot: ["Protéiné", "good", "Une bonne part des calories vient des protéines."],
    equi: ["Équilibré", "good", "Protéines, glucides et lipides sont bien répartis."],
    bongras: ["Bon gras", "good", "Riche en lipides, mais de bonne qualité. À garder en petite quantité."],
    fruit: ["Sucres naturels", "ok", "Les glucides viennent surtout du fruit lui-même."],
    gluc: ["Riche en glucides", "ok", "Surtout des glucides : de l'énergie, à associer à des protéines."],
    moyen: ["Moyen", "ok", "Ni très léger ni très riche."],
    gras: ["Gras", "warn", "Plus de la moitié des calories vient des lipides."],
    sucre: ["Sucré", "warn", "Aliment sucré : plutôt de temps en temps."],
    calo: ["Très calorique", "warn", "Beaucoup de calories dans une petite quantité."],
    alcool: ["Alcool", "warn", "Des calories qui ne nourrissent pas."],
    tgras: ["Très gras", "bad", "L'essentiel des calories vient des lipides."],
    tsucre: ["Trop sucré", "bad", "Très concentré en sucre."]
  };
  function out(k) { return { key: k, label: L[k][0], tone: L[k][1], why: L[k][2] }; }

  /* x : { kcal, p, c, f, grams (0 si inconnu), name, group } */
  function of(x) {
    var p = +x.p || 0, c = +x.c || 0, f = +x.f || 0, kcal = +x.kcal || 0, g = +x.grams || 0;
    var name = norm(x.name), group = x.group || "";
    var mk = 4 * p + 4 * c + 9 * f;
    var drink = group === "Boissons";
    if (ALCOHOL.test(name) && kcal > 20) return out("alcool");
    if (mk < 1) return kcal > 0 && kcal <= 15 ? out("leger") : null; // rien pour juger (saisie libre sans détail)
    var pe = 4 * p / mk, ce = 4 * c / mk, fe = 9 * f / mk;
    var k = g ? 100 / g : 0, k100 = g ? kcal * k : null, c100 = g ? c * k : null, f100 = g ? f * k : null;
    if (k100 !== null && k100 <= (drink ? 12 : 30)) return out("leger");

    var sweet = (group === "Sucré et snacks" || SWEET.test(name)) && !NOT_SWEET.test(name) && ce >= 0.4 && ce >= fe;
    if (sweet) {
      if (c100 === null) return out(ce >= 0.7 ? "tsucre" : "sucre");
      if (c100 >= (drink ? 8 : 50)) return out("tsucre");
      if (c100 >= (drink ? 4 : 12)) return out("sucre");
    }
    var goodFat = group === "Oléagineux et graines" || (GOOD_FAT.test(name) && !MIXED.test(name));
    var p100 = g ? p * k : null;
    if (fe >= 0.6 && (f100 === null || f100 >= 15)) {
      if (goodFat) return out("bongras");
      return out(fe >= 0.72 || (f100 !== null && f100 >= 30) ? "tgras" : "gras");
    }
    if (pe >= 0.27 && (p100 === null || p100 >= 5)) return out("prot");
    if (group === "Fruits" && (k100 === null || k100 < 120)) return out(k100 !== null && k100 <= 60 ? "leger" : "fruit");
    if (k100 !== null && k100 <= 60 && !drink) return out("leger");
    if (fe >= 0.45 && (f100 === null || f100 >= 10)) return out(goodFat ? "bongras" : "gras");
    if (/frit|pane\b|nugget|rissole/.test(name) && fe >= 0.35) return out("gras");
    if (k100 !== null && k100 >= 400) return out("calo");
    if (ce >= 0.68) return out("gluc");
    if (pe >= 0.15 && fe <= 0.42) return out("equi");
    return out("moyen");
  }
  var ICON = { good: "●", ok: "◐", warn: "▲", bad: "◆" };
  function pill(x) {
    var s = of(x); if (!s) return "";
    return '<span class="score score-' + s.tone + '" title="' + s.why + '"><i aria-hidden="true">' + ICON[s.tone] + "</i>" + s.label + "</span>";
  }
  window.Score = { of: of, pill: pill };
})();
