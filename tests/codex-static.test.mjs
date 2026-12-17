import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("les anciens liens source de redistribution et les données techniques restent accessibles", async () => {
  const source = await readFile(new URL("../docs/codex.js", import.meta.url), "utf8");
  assert.match(source, /findOperationInCharacter\(shard, route\.operationId \|\| id, route\)/);
  assert.match(source, /technicalJson\(occurrence\.healthRedistribute\)/);
});

const [html, css, app, core, homeHtml, homeCss, tileSvg] = await Promise.all([
  readFile(new URL("../docs/codex.html", import.meta.url), "utf8"),
  readFile(new URL("../docs/codex.css", import.meta.url), "utf8"),
  readFile(new URL("../docs/codex.js", import.meta.url), "utf8"),
  readFile(new URL("../docs/codex-core.js", import.meta.url), "utf8"),
  readFile(new URL("../docs/home.html", import.meta.url), "utf8"),
  readFile(new URL("../docs/home.css", import.meta.url), "utf8"),
  readFile(new URL("../docs/Codex.svg", import.meta.url), "utf8"),
]);

test("le frontend ne référence jamais operations.json", () => {
  for (const source of [html, css, app, core]) {
    assert.equal(source.includes("operations.json"), false);
  }
});

test("B1 masque count et ordonne les occurrences par actionOrder", () => {
  assert.equal(app.includes("Nombre de cibles sélectionnées"), false);
  assert.equal(app.includes("Quantité structurée"), false);
  assert.match(app, /function sortOccurrencesBySourceOrder/);
  assert.match(app, /left\.actionOrder/);
  assert.match(app, /right\.actionOrder/);
});

test("B2 affiche les phases avant le texte et replie preuves, technique et diagnostics", () => {
  assert.match(app, /function branchPlayerMarkup/);
  assert.match(app, /presentation\.playerPhases/);
  assert.match(app, /presentation\.occurrences/);
  assert.match(app, /function phasePlayerMarkup/);
  assert.match(app, /function presentationPhasesMarkup/);
  assert.match(app, /Mécanique par phases/);
  assert.match(app, /Aide sur les niveaux de preuve/);
  assert.match(app, /Détails techniques/);
  assert.match(app, /Diagnostics avancés/);
  assert.match(app, /Capacité ouverte/);
  assert.match(app, /Ouverte/);
  assert.match(app, /ability\.presentation/);
  assert.match(css, /\.codexPhase\s*\{/);
  assert.match(css, /\.codexPhaseBranch\s*\{/);
  assert.match(css, /\.codexEvidenceDot--aligned_medium/);
  assert.match(css, /\.codexAbilityFlow/);

  const modelStart = app.indexOf("function abilityModel");
  const model = app.slice(modelStart, app.indexOf("function renderFilterControls", modelStart));
  assert.ok(model.indexOf("abilityStripMarkup") < model.indexOf("codexIdentityTop"));
  assert.ok(model.indexOf("codexMechanicalPanel") < model.indexOf("codexOfficialPanel"));
  assert.ok(model.indexOf("codexOfficialPanel") < model.indexOf("presentationProofHelpMarkup"));
  assert.equal(model.includes("codexProofGuide"), false);
});

test("la page autorise le zoom et expose les primitives d’accessibilité", () => {
  assert.match(html, /name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/);
  assert.doesNotMatch(html, /user-scalable=no|maximum-scale=1/);
  assert.match(html, /class="codexSkipLink"/);
  assert.match(html, /role="combobox"/);
  assert.match(html, /aria-controls="codexSearchResults"/);
  assert.match(html, /role="status" aria-live="polite"/);
});

test("les routes utilisent pushState, replaceState et la restauration manuelle", () => {
  assert.match(app, /history\.pushState/);
  assert.match(app, /history\.replaceState/);
  assert.match(app, /history\.scrollRestoration = "manual"/);
  assert.match(app, /window\.addEventListener\("popstate"/);
  assert.doesNotMatch(app, /Date\.now\(\)/);
});

test("les facettes utilisent un select générique seulement à partir de deux choix", () => {
  assert.match(app, /if \(facets\.length < 2\) return ""/);
  assert.match(app, /<select[\s\S]*data-facet-select[\s\S]*aria-label="Facette de/);
  assert.match(app, /candidate\.shortLabel \|\| candidate\.label/);
  assert.match(app, /<optgroup label=/);
  assert.doesNotMatch(app, /class="codexFacetBar"/);
  assert.match(css, /\.codexFacetSelector select[\s\S]*width: 100%[\s\S]*max-width: 100%/);
  assert.match(css, /\.codexFacetSelector select:focus-visible/);
});

test("le changement de facette conserve les filtres et pousse une route partageable", () => {
  assert.match(app, /const facetSelect = event\.target\.closest\("\[data-facet-select\]"\)/);
  assert.match(app, /operation: facetSelect\.value/);
  assert.match(app, /filters: \{ \.\.\.state\.route\.filters \}/);
  assert.match(app, /\}, "push"\)/);
});

test("les facettes techniques conservent leur rendu sans capacité artificielle", () => {
  assert.match(app, /Statistiques et contexte/);
  assert.match(app, /const isTechnical = !record\.abilityId/);
});

test("une ancienne opération inconnue retombe sur une facette existante", () => {
  assert.match(app, /find\(\(candidate\) => candidate\.id === route\.operation\)[\s\S]*\|\| mechanic\.facets\?\.\[0\]/);
  assert.match(app, /\{ label: facet\.label \}/);
});

test("le partage implémente Web Share, presse-papiers et fallback", () => {
  assert.match(app, /navigator\.share/);
  assert.match(app, /navigator\.clipboard/);
  assert.match(app, /document\.execCommand\?\.\("copy"\)/);
  assert.match(app, /Lien copié/);
});

test("les messages d’état demandés sont présents", () => {
  const messages = [
    "Chargement du Codex…",
    "Aucun résultat pour",
    "Impossible de charger les données du Codex.",
    "Cette fiche n’est pas disponible dans la génération actuelle.",
    "Texte officiel indisponible pour cette capacité.",
    "Aucune mécanique vérifiée n’est disponible pour cette capacité.",
    "Cette fiche représente une invocation, une variante ou une entité de combat.",
    "Ta session a expiré. Reconnecte-toi pour revenir à cette fiche.",
    "Ce lien ne correspond plus à une fiche du Codex.",
    "Les images officielles sont indisponibles. Les données restent consultables.",
  ];
  for (const message of messages) assert.ok(app.includes(message), message);
  assert.ok(html.includes("Des données MSF plus récentes sont disponibles."));
});

test("le CSS couvre les seuils mobile, tablette, desktop et le mouvement réduit", () => {
  assert.match(css, /@media \(min-width: 375px\)/);
  assert.match(css, /@media \(min-width: 620px\)/);
  assert.match(css, /@media \(min-width: 900px\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /min-height: 44px/);
});

test("Épreuve cosmique occupe la deuxième tuile et ouvre son hub", () => {
  const links = [...homeHtml.matchAll(/<a href="([^"]+)" class="homeTile[^\"]*">/g)]
    .map((match) => match[1]);
  assert.deepEqual(links, [
    "./war-choose.html", "./cosmic.html", "./battleworld.html", "./joueurs.html",
    "./recommandations.html", "./alliance-history.html", "./codex.html",
    "./historique-personnages.html", "./evenements.html",
  ]);
  assert.equal(new Set(links).size, links.length);
  // La deuxième case renvoie au hub Épreuve cosmique et garde les autres liens.
  assert.match(
    homeHtml,
    /<span class="srOnly">Guerre<\/span>\s*<\/a>\s*<a href="\.\/cosmic\.html" class="homeTile homeTile--cosmic">[\s\S]*?src="\.\/EpreuveCosmique\.webp"[\s\S]*?<span class="srOnly">Épreuve cosmique<\/span>\s*<\/a>/
  );
  assert.doesNotMatch(homeHtml, /homeTileSlot--battleworld/);
  assert.match(homeCss, /\.homeTile--cosmic\s*\{/);
  assert.match(homeHtml, /<span class="srOnly">Codex capacités<\/span>/);
  assert.match(homeCss, /homeTile--codex::before[\s\S]*content:"📖"/);
  assert.match(tileSvg, /Livre ouvert abstrait, loupe et nœuds de capacités/);
});
