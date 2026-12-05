export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (
      request.method === "OPTIONS" &&
      WAR_ADMIN_CORS_PATHS.has(url.pathname)
    ) {
      return addWarParseDraftCorsHeaders(request, new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type"
        }
      }));
    }

    if (request.method === "GET" && url.pathname === "/war-upload") {
      return new Response(getUploadPage(), {
        headers: {
          "content-type": "text/html; charset=utf-8"
        }
      });
    }

    if (request.method === "POST" && url.pathname === "/api/war/parse-gemini") {
      let response;

      try {
        response = await handleWarParseGemini(request, env);
      } catch (error) {
        response = Response.json(
          {
            ok: false,
            error: error instanceof Error ? error.message : "Erreur inconnue"
          },
          {
            status: 500
          }
        );
      }

      return addWarParseCorsHeaders(request, response);
    }

    if (
      request.method === "POST" &&
      url.pathname === "/api/war/parse-gemini-draft"
    ) {
      let response;

      try {
        response = await handleWarParseGemini(request, env, {
          publish: false,
          detectAlliance: true
        });
      } catch (error) {
        response = Response.json(
          {
            ok: false,
            published: false,
            error: error instanceof Error ? error.message : "Erreur inconnue"
          },
          {
            status: 500
          }
        );
      }

      response = await addDraftPublishedFlag(response);
      return addWarParseDraftCorsHeaders(request, response);
    }

    if (
      request.method === "POST" &&
      url.pathname === "/api/war/write-analyses-stream"
    ) {
      const requestId = crypto.randomUUID();
      const startedAt = Date.now();

      console.log("WAR_ANALYSIS_REQUEST_START", {
        request_id: requestId,
        timestamp: new Date(startedAt).toISOString(),
        content_length: request.headers.get("Content-Length"),
        origin: request.headers.get("Origin"),
        user_agent: String(request.headers.get("User-Agent") || "").slice(0, 160),
        ai_binding_present: Boolean(env.AI),
        streamed: true
      });

      return createWarAnalysisStreamResponse(request, env, ctx, {
        requestId,
        startedAt
      });
    }

    if (
      request.method === "POST" &&
      url.pathname === "/api/war/write-analyses"
    ) {
      let response;
      const requestId = crypto.randomUUID();
      const startedAt = Date.now();

      console.log("WAR_ANALYSIS_REQUEST_START", {
        request_id: requestId,
        timestamp: new Date(startedAt).toISOString(),
        content_length: request.headers.get("Content-Length"),
        origin: request.headers.get("Origin"),
        user_agent: String(request.headers.get("User-Agent") || "").slice(0, 160),
        ai_binding_present: Boolean(env.AI)
      });

      try {
        response = await handleWarWriteAnalyses(request, env, {
          requestId,
          startedAt
        });
      } catch (error) {
        console.error("WAR_ANALYSIS_ROUTE_ERROR", safeAnalysisError(requestId, error));
        response = Response.json(
          {
            ok: false,
            error: error instanceof Error ? error.message : "Erreur inconnue"
          },
          {
            status: 500
          }
        );
      }

      console.log("WAR_ANALYSIS_RESPONSE", {
        request_id: requestId,
        status: response.status,
        code: traceBusinessCode(response.status),
        duration_ms: Date.now() - startedAt
      });

      return addWarParseDraftCorsHeaders(request, response);
    }

    if (
      request.method === "POST" &&
      url.pathname === "/api/war/publish-report"
    ) {
      let response;

      try {
        response = await handleWarPublishReport(request, env);
      } catch (error) {
        response = Response.json(
          {
            ok: false,
            published: false,
            error: error instanceof Error ? error.message : "Erreur inconnue"
          },
          {
            status: 500
          }
        );
      }

      return addWarParseDraftCorsHeaders(request, response);
    }

    return new Response("Worker OK. Ouvre /war-upload pour tester Gemini.", {
      headers: {
        "content-type": "text/plain; charset=utf-8"
      }
    });
  }
};

const WAR_ADMIN_ORIGIN = "https://keryas777.github.io";
const WAR_ADMIN_CORS_PATHS = new Set([
  "/api/war/parse-gemini-draft",
  "/api/war/write-analyses",
  "/api/war/write-analyses-stream",
  "/api/war/publish-report"
]);

const WAR_INDEX_PATH = "docs/data/war/index.json";

const WAR_ALLIANCE_ORDER = Object.freeze([
  "zeus",
  "athena",
  "kronos",
  "dionysos",
  "poseidon",
  "hades"
]);

const ANALYSIS_REQUEST_MAX_BYTES = 512 * 1024;
const ANALYSIS_MAX_PLAYERS = 24;
const ANALYSIS_NAME_MAX_LENGTH = 80;
const ANALYSIS_MAX_LENGTH = 700;
const ANALYSIS_MAX_SENTENCES = 3;
const WAR_ANALYSIS_TIMEOUT_MS = 180 * 1000;
const WAR_ANALYSIS_STREAM_HEARTBEAT_MS = 5000;
export const WAR_ANALYSIS_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
export const WAR_ANALYSIS_FALLBACK_MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";
export const GROQ_ANALYSES_RESPONSE_FORMAT = {
  type: "json_schema",
  json_schema: {
    name: "war_analyses",
    strict: true,
    schema: {
      type: "object",
      properties: {
        analyses: {
          type: "array",
          items: {
            type: "object",
            properties: {
              rank: { type: "integer" },
              name: { type: "string" },
              analysis: { type: "string" }
            },
            required: ["rank", "name", "analysis"],
            additionalProperties: false
          }
        }
      },
      required: ["analyses"],
      additionalProperties: false
    }
  }
};
export const WORKERS_AI_ANALYSES_RESPONSE_FORMAT = {
  type: "json_schema",
  json_schema: {
    name: GROQ_ANALYSES_RESPONSE_FORMAT.json_schema.name,
    schema: GROQ_ANALYSES_RESPONSE_FORMAT.json_schema.schema
  }
};

function buildWorkersAiAnalysesResponseFormat(playerCount) {
  const format = WORKERS_AI_ANALYSES_RESPONSE_FORMAT;
  const schema = format.json_schema.schema;
  return {
    ...format,
    json_schema: {
      ...format.json_schema,
      schema: {
        ...schema,
        properties: {
          ...schema.properties,
          analyses: {
            ...schema.properties.analyses,
            minItems: playerCount,
            maxItems: playerCount
          }
        }
      }
    }
  };
}

function safeAnalysisError(requestId, error, includeStack = false) {
  const metadata = {
    request_id: requestId,
    name: error?.name,
    message: error instanceof Error ? error.message : String(error || "Erreur inconnue"),
    code: error?.code,
    cause_code: error?.cause?.code,
    nested_error_code: error?.error?.code
  };

  if (includeStack && typeof error?.stack === "string") {
    metadata.stack = error.stack.slice(0, 1200);
  }

  return metadata;
}

function traceBusinessCode(status) {
  if (status === 503) return "WORKERS_AI_TEMPORARY";
  if (status === 429) return "WORKERS_AI_DAILY_LIMIT";
  if (status >= 500) return "WORKERS_AI_ERROR";
  return null;
}

function isPlainObject(value) {
  return Boolean(
    value &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function hasExactKeys(value, expectedKeys) {
  if (!isPlainObject(value)) {
    return false;
  }

  const actual = Object.keys(value).sort();
  const expected = [...expectedKeys].sort();

  return (
    actual.length === expected.length &&
    actual.every(function (key, index) {
      return key === expected[index];
    })
  );
}

function isValidIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parts = value.split("-").map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];

  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function countSentences(text, playerName) {
  let countableText = String(text || "");

  if (playerName) {
    countableText = countableText.split(playerName).join("PSEUDO");
  }

  const matches = countableText.match(/[.!?]+(?=\s|$)/g);
  return matches ? matches.length : 0;
}

const GLOBAL_TONE_LEVELS = {
  withdrawn: 0,
  mixed: 1,
  solid: 2,
  good: 3,
  very_good: 4,
  excellent: 5,
  exceptional: 6
};

const GLOBAL_TONE_PATTERNS = [
  ["exceptional", /\b(?:exceptionnel(?:le)?|remarquable)\b/iu],
  ["excellent", /\bexcellent(?:e)?\b/iu],
  ["very_good", /\b(?:très bon(?:ne)?|très positif(?:ive)?|convaincant(?:e)?)\b/iu],
  ["good", /\bbon(?:ne)?\b/iu],
  ["solid", /\bsolide\b/iu],
  ["mixed", /\bmitigé(?:e)?\b/iu],
  ["withdrawn", /\b(?:en retrait|insuffisant(?:e)?)\b/iu]
];

const GLOBAL_TONE_WORDS = String.raw`(?:exceptionnel(?:le)?|remarquable|excellent(?:e)?|très bon(?:ne)?|très positif(?:ive)?|convaincant(?:e)?|bon(?:ne)?|solide|mitigé(?:e)?|en retrait|insuffisant(?:e)?)`;
const ANALYSIS_SUB_ASPECTS = String.raw`(?:efficacité|impact|activité|attaque|offensif|offensive|dégâts|défense|défensif|défensive|déviations|contribution défensive|volume offensif)`;

function withoutSubAspectTones(sentence) {
  const toneBeforeAspect = new RegExp(
    String.raw`(?<!\p{L})${GLOBAL_TONE_WORDS}\s+${ANALYSIS_SUB_ASPECTS}(?!\p{L})`,
    "giu"
  );
  const aspectBeforeTone = new RegExp(
    String.raw`(?<!\p{L})${ANALYSIS_SUB_ASPECTS}(?:\s+\p{L}+){0,5}\s+${GLOBAL_TONE_WORDS}(?!\p{L})`,
    "giu"
  );

  return sentence.replace(toneBeforeAspect, " ").replace(aspectBeforeTone, " ");
}

export function getGlobalToneCeiling(scoreTotal) {
  if (scoreTotal >= 90) return "exceptional";
  if (scoreTotal >= 80) return "excellent";
  if (scoreTotal >= 70) return "very_good";
  if (scoreTotal >= 60) return "good";
  if (scoreTotal >= 50) return "solid";
  if (scoreTotal >= 40) return "mixed";
  return "withdrawn";
}

export function exceedsGlobalToneCeiling(analysis, scoreTotal) {
  const sentences = analysis.match(/.*?(?:[.!?]+(?=\s|$)|$)/gu) || [];
  const ceilingLevel = GLOBAL_TONE_LEVELS[getGlobalToneCeiling(scoreTotal)];
  const validationLevel = ceilingLevel + (
    scoreTotal >= 38 && scoreTotal < 90 && scoreTotal % 10 >= 8 ? 1 : 0
  );

  return sentences.some(function (sentence) {
    const isGlobalJudgment =
      /\b(?:performance|prestation|guerre|bilan global)\b/iu.test(sentence) ||
      /\bglobalement\b/iu.test(sentence) ||
      /\b(?:il|elle)\s+(?:a\s+été|était|a\s+(?:réalisé|signé|livré)|signe|livre)\b/iu.test(sentence);

    if (!isGlobalJudgment) return false;

    const globalToneText = withoutSubAspectTones(sentence);
    return GLOBAL_TONE_PATTERNS.some(function ([tone, pattern]) {
      return pattern.test(globalToneText) && GLOBAL_TONE_LEVELS[tone] > validationLevel;
    });
  });
}

export function mentionsDeterministicScore(analysis) {
  return /\bscore(?:_|\s+)total\b|\b(?:son|un)\s+score\b|\bscore\s+(?:de\s+\d+(?:[.,]\d+)?|est\b|(?:élevé|faible|solide|bon|excellent)\b)|\b(?:sa|une)\s+note\b|\bnote\s+(?:de\s+\d+(?:[.,]\d+)?|est\b)/iu.test(analysis);
}

export function getGlobalPerformanceSentence(scoreTotal, name) {
  let qualification = "en retrait";

  if (scoreTotal >= 90) qualification = "exceptionnelle";
  else if (scoreTotal >= 80) qualification = "excellente";
  else if (scoreTotal >= 70) qualification = "très bonne";
  else if (scoreTotal >= 60) qualification = "bonne";
  else if (scoreTotal >= 50) qualification = "solide";
  else if (scoreTotal >= 40) qualification = "mitigée";

  return `${name} a réalisé une ${
    qualification === "excellente" || qualification === "très bonne" || qualification === "bonne"
      ? qualification + " performance"
      : "performance " + qualification
  }.`;
}

function getGeminiRetryAfterSeconds(geminiData) {
  const details = Array.isArray(geminiData?.error?.details)
    ? geminiData.error.details
    : [];

  for (const detail of details) {
    const retryDelay = String(detail?.retryDelay || "");
    const seconds = Number.parseFloat(retryDelay.replace(/s$/i, ""));

    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.ceil(seconds);
    }
  }

  const message = String(geminiData?.error?.message || "");
  const match = message.match(/retry in\s+([0-9]+(?:\.[0-9]+)?)s/i);

  if (!match) {
    return null;
  }

  const seconds = Number.parseFloat(match[1]);
  return Number.isFinite(seconds) && seconds > 0
    ? Math.ceil(seconds)
    : null;
}

async function readAnalysisRequestJson(request) {
  const contentType = String(request.headers.get("Content-Type") || "")
    .toLowerCase();

  if (!contentType.includes("application/json")) {
    throw new Error("Content-Type invalide. application/json attendu.");
  }

  const contentLength = Number(request.headers.get("Content-Length"));

  if (
    Number.isFinite(contentLength) &&
    contentLength > ANALYSIS_REQUEST_MAX_BYTES
  ) {
    throw new Error("Requête d’analyse trop volumineuse.");
  }

  const rawBody = await request.text();
  const byteLength = new TextEncoder().encode(rawBody).length;

  if (byteLength <= 0) {
    throw new Error("Corps de requête vide.");
  }

  if (byteLength > ANALYSIS_REQUEST_MAX_BYTES) {
    throw new Error("Requête d’analyse trop volumineuse.");
  }

  try {
    return JSON.parse(rawBody);
  } catch (error) {
    throw new Error("JSON de requête invalide.");
  }
}

function validateAnalysisRequest(body) {
  if (!hasExactKeys(body, ["alliance", "date", "report"])) {
    throw new Error("Contrat de requête invalide.");
  }

  const normalizedAlliance = normalizeAlliance(body.alliance);

  if (!normalizedAlliance) {
    throw new Error("Alliance invalide.");
  }

  if (!isValidIsoDate(body.date)) {
    throw new Error("Date invalide.");
  }

  if (!hasExactKeys(body.report, ["summary", "ranking", "players"])) {
    throw new Error("Rapport classé invalide.");
  }

  if (!isPlainObject(body.report.summary)) {
    throw new Error("Résumé du rapport invalide.");
  }

  if (
    !Array.isArray(body.report.players) ||
    !Array.isArray(body.report.ranking)
  ) {
    throw new Error("Rapport classé invalide.");
  }

  const players = body.report.players;
  const ranking = body.report.ranking;

  if (
    players.length < 1 ||
    players.length > ANALYSIS_MAX_PLAYERS
  ) {
    throw new Error("Nombre de joueurs invalide.");
  }

  if (players.length !== ranking.length) {
    throw new Error("Classement incohérent.");
  }

  if (
    !Number.isInteger(body.report.summary.player_count) ||
    body.report.summary.player_count !== players.length
  ) {
    throw new Error("Nombre de joueurs incohérent dans le résumé.");
  }

  const seenNames = new Set();
  const seenOriginalRanks = new Set();

  for (let index = 0; index < players.length; index += 1) {
    const expectedRank = index + 1;
    const player = players[index];
    const rankingEntry = ranking[index];

    if (!isPlainObject(player)) {
      throw new Error("Joueur classé invalide.");
    }

    if (!hasExactKeys(rankingEntry, ["rank", "name", "score"])) {
      throw new Error("Entrée de classement invalide.");
    }

    if (!Number.isInteger(player.rank) || player.rank !== expectedRank) {
      throw new Error("Ordre des joueurs classés invalide.");
    }

    if (
      !Number.isInteger(player.original_rank) ||
      player.original_rank < 1 ||
      player.original_rank > ANALYSIS_MAX_PLAYERS
    ) {
      throw new Error("Rang source invalide.");
    }

    if (seenOriginalRanks.has(player.original_rank)) {
      throw new Error("Rang source en doublon.");
    }

    seenOriginalRanks.add(player.original_rank);

    if (typeof player.name !== "string") {
      throw new Error("Nom de joueur invalide.");
    }

    const playerName = player.name.trim();

    if (
      !playerName ||
      playerName !== player.name ||
      playerName.length > ANALYSIS_NAME_MAX_LENGTH
    ) {
      throw new Error("Nom de joueur invalide.");
    }

    if (seenNames.has(playerName)) {
      throw new Error("Nom de joueur en doublon.");
    }

    seenNames.add(playerName);

    if (
      typeof player.score_total !== "number" ||
      !Number.isFinite(player.score_total)
    ) {
      throw new Error("Score total invalide.");
    }

    if (
      rankingEntry.rank !== expectedRank ||
      rankingEntry.name !== playerName ||
      rankingEntry.score !== player.score_total
    ) {
      throw new Error(
        "Le classement ne correspond pas aux joueurs triés."
      );
    }
  }

  return {
    alliance: normalizedAlliance,
    date: body.date,
    report: body.report
  };
}

function validateSingleAnalysisEntry(entry, player) {
  if (!hasExactKeys(entry, ["rank", "name", "analysis"])) {
    return null;
  }

  if (!player || entry.rank !== player.rank || entry.name !== player.name) {
    return null;
  }

  if (typeof entry.analysis !== "string") {
    return null;
  }

  const analysis = entry.analysis.replace(/\s+/g, " ").trim();

  if (!analysis) {
    return null;
  }

  if (
    mentionsDeterministicScore(analysis) ||
    exceedsGlobalToneCeiling(analysis, player.score_total)
  ) {
    return null;
  }

  if (
    analysis.length > ANALYSIS_MAX_LENGTH
  ) {
    return null;
  }

  const sentenceCount = countSentences(analysis, player.name);

  if (sentenceCount < 1 || sentenceCount > ANALYSIS_MAX_SENTENCES) {
    return null;
  }

  return {
    rank: entry.rank,
    name: entry.name,
    analysis: analysis
  };
}

function validateAnalysisResponse(parsed, players) {
  if (
    !hasExactKeys(parsed, ["analyses"]) ||
    !Array.isArray(parsed.analyses)
  ) {
    throw new Error("Réponse IA hors contrat.");
  }

  const expected = new Map(
    players.map(function (player) {
      return [player.rank, player];
    })
  );
  const rankCounts = new Map();
  const nameCounts = new Map();
  const validatedAnalyses = [];

  for (const entry of parsed.analyses) {
    if (!isPlainObject(entry)) continue;
    rankCounts.set(entry.rank, (rankCounts.get(entry.rank) || 0) + 1);
    nameCounts.set(entry.name, (nameCounts.get(entry.name) || 0) + 1);
  }

  for (const entry of parsed.analyses) {
    if (
      !isPlainObject(entry) ||
      rankCounts.get(entry.rank) !== 1 ||
      nameCounts.get(entry.name) !== 1
    ) {
      continue;
    }

    const validated = validateSingleAnalysisEntry(entry, expected.get(entry.rank));
    if (validated) validatedAnalyses.push(validated);
  }

  validatedAnalyses.sort(function (left, right) {
    return left.rank - right.rank;
  });

  return {
    analyses: validatedAnalyses
  };
}

export function buildAnalysisPrompt(body, isCompletion) {
  const toneCeilings = body.report.players.map(function (player) {
    return {
      rank: player.rank,
      name: player.name,
      score_total: player.score_total,
      global_tone_ceiling: getGlobalToneCeiling(player.score_total).toUpperCase()
    };
  });

  return [
    "Tu rédiges uniquement les analyses individuelles d’une guerre Marvel Strike Force terminée.",

    "Le rapport fourni est définitif. Tu ne dois recalculer, corriger, modifier ou retourner aucun score, rang, classement, résumé ou autre valeur numérique.",

    "Pour chaque joueur, rédige directement l’analyse finale complète en français, en 1 à 3 phrases naturelles, concises et spécifiques à cette guerre.",

    "Chaque commentaire doit porter sur les attaques, les dégâts, l’efficacité, l’impact, l’activité, la défense ou les déviations, en mettant en avant au moins un point fort lorsqu’il existe et une limite lorsqu’elle est pertinente.",

    "Utilise uniquement les données présentes dans le rapport. Ne fais aucune projection sur une autre guerre, aucune généralisation sur le joueur et n’invente aucune information.",

    "Ne formule aucun conseil, aucune attente ni recommandation pour une prochaine guerre.",

    "Ne mentionne jamais les prochaines guerres, les futures guerres, la prochaine participation ou une amélioration attendue.",

    "Tu peux utiliser le pseudo lorsqu’il rend la rédaction naturelle, sans le répéter inutilement. Varie naturellement la syntaxe : ne commence pas systématiquement par le pseudo et n’utilise pas systématiquement « signe une guerre ». Alterne les angles entre activité, efficacité, dégâts, défense, impact et déviations, sans suivre un modèle de phrase fixe.",

    "Repères d’interprétation autorisés : un volume ou une moyenne de dégâts élevés peuvent indiquer des cibles ambitieuses ; de faibles dégâts peuvent indiquer des cibles plus modestes ; beaucoup d’attaques avec de gros dégâts mais plusieurs ratés indiquent une activité ambitieuse mais imparfaite ; de nombreuses victoires défensives indiquent une contribution défensive importante ; les déviations indiquent une implication dans la protection de l’alliance.",

    "score_total est une donnée technique interne. Elle sert uniquement à définir la tonalité globale cible. Elle ne doit jamais apparaître ni être évoquée dans le texte destiné au joueur. Ne mentionne ni score, ni note, ni valeur numérique d’évaluation. Décris uniquement les faits de guerre : activité, attaques, efficacité, impact, dégâts, défense et déviations.",

    "Exemples concernant le score — INTERDIT : « Il obtient un score de 71. » ; « Son score est élevé. » ; « Sa note est excellente. » AUTORISÉ : « Son activité offensive a été régulière. » ; « Son efficacité a été excellente. »",

    "global_tone_ceiling est à la fois le plafond maximal et la tonalité globale cible. Lorsque tu portes un jugement GLOBAL sur la guerre, la performance, la prestation, le bilan, le résultat global ou le joueur dans son ensemble, utilise EXACTEMENT le niveau correspondant à global_tone_ceiling : ne choisis ni un niveau supérieur ni un niveau inférieur. Tu peux aussi éviter complètement le jugement global et rester factuel.",

    "Correspondance exacte de la tonalité globale cible : EXCEPTIONAL → « exceptionnelle » ou « remarquable » ; EXCELLENT → « excellente » ; VERY_GOOD → « très bonne » ; GOOD → « bonne » ; SOLID → « solide » ; MIXED → « mitigée » ou « contrastée » ; WITHDRAWN → « en retrait » ou une formulation sobre équivalente indiquant une prestation difficile.",

    "Exemples de cible globale — pour EXCELLENT, « Il réalise une excellente guerre. » est autorisé, tandis que « Il réalise une guerre exceptionnelle. » et « Il réalise une très bonne guerre. » sont interdits. Pour VERY_GOOD, « Il réalise une très bonne guerre. » est autorisé, tandis que « Il réalise une excellente guerre. » et « Il réalise une bonne guerre. » sont interdits.",

    "Distinction global / sous-aspect : un qualificatif supérieur au plafond global reste autorisé UNIQUEMENT s’il qualifie un sous-aspect clairement nommé, par exemple « Son efficacité a été exceptionnelle. » ou « Son impact a été remarquable. », sans transformer ce jugement local en qualification globale de la guerre, de la prestation ou du joueur.",

    "Échelle ordonnée des tonalités globales, de la plus faible à la plus forte : WITHDRAWN, MIXED, SOLID, GOOD, VERY_GOOD, EXCELLENT, EXCEPTIONAL.",

    "Plafonds déterministes par joueur : " + JSON.stringify(toneCeilings),

    "Varie réellement les formulations d’un joueur à l’autre. Ne te contente pas d’énoncer les chiffres, évite le ton journalistique ou grandiloquent et privilégie une lecture analytique.",

    "Retourne uniquement un JSON valide contenant exactement la clé analyses.",

    "Chaque entrée de analyses doit contenir exactement : rank, name et analysis.",

    "Ne retourne aucun tag, score, statistique, résumé, classement ou autre clé.",

    isCompletion
      ? "Tu dois produire exactement une analyse pour chacun des joueurs fournis dans cette requête de complétion, et aucun autre joueur."
      : "Produis une analyse pour chacun des joueurs fournis.",

    "Avant de produire le JSON, vérifie mentalement chaque analyse dans ce même appel : 1. Ai-je mentionné ou évoqué le score ou la note ? Si oui, réécrire. 2. Ai-je formulé un jugement GLOBAL ? Si oui, correspond-il EXACTEMENT à global_tone_ceiling ? Sinon, réécrire. 3. Les qualificatifs plus forts portent-ils uniquement sur des sous-aspects clairement identifiés ? Sinon, réécrire. 4. Ai-je produit entre 1 et 3 phrases ? Sinon, corriger. 5. Ai-je dépassé 700 caractères ? Si oui, raccourcir. 6. rank, name et analysis sont-ils exacts ? Sinon, corriger.",

    JSON.stringify(body)
  ].join("\n\n");
}

function getWorkersAiErrorCode(error) {
  const candidates = [error?.code, error?.cause?.code, error?.error?.code];
  for (const candidate of candidates) {
    const match = String(candidate ?? "").match(/\b(\d{4})\b/);
    if (match) return Number(match[1]);
  }
  const match = String(error?.message || "").match(/\b(3007|3008|3036|3040)\b/);
  return match ? Number(match[1]) : null;
}

function getWorkersAiRetryAfterSeconds(error) {
  for (const value of [error?.retry_after_seconds, error?.retryAfterSeconds, error?.retryAfter]) {
    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds > 0) return Math.ceil(seconds);
  }
  return 60;
}

function workersAiErrorResponse(error) {
  const providerCode = getWorkersAiErrorCode(error);
  const detail = error instanceof Error ? error.message : String(error || "Erreur Workers AI inconnue.");

  if ([3007, 3008, 3040].includes(providerCode)) {
    return Response.json({
      ok: false,
      code: "WORKERS_AI_TEMPORARY",
      error: "Workers AI est temporairement indisponible.",
      provider_code: providerCode,
      retry_after_seconds: getWorkersAiRetryAfterSeconds(error),
      detail
    }, { status: 503 });
  }

  if (providerCode === 3036) {
    return Response.json({
      ok: false,
      code: "WORKERS_AI_DAILY_LIMIT",
      error: "Le quota quotidien Workers AI est atteint.",
      provider_code: providerCode,
      detail
    }, { status: 429 });
  }

  return Response.json({
    ok: false,
    code: "WORKERS_AI_ERROR",
    error: detail
  }, { status: 500 });
}

function normalizeWorkersAiResponse(result) {
  const choiceContent = result?.choices?.[0]?.message?.content;
  const value = typeof choiceContent === "string"
    ? choiceContent
    : (isPlainObject(result) && Object.hasOwn(result, "response")
      ? result.response : result);

  if (isPlainObject(value)) return value;
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("Workers AI n’a retourné aucune réponse structurée exploitable.");
  }

  try {
    return JSON.parse(stripCodeFences(value));
  } catch (_) {
    throw new Error("Workers AI n’a pas renvoyé un JSON parseable.");
  }
}

async function requestWorkersAiAnalyses(prompt, ai, trace) {
  if (!ai || typeof ai.run !== "function") {
    throw new Error("Le binding Workers AI env.AI est absent ou invalide.");
  }

  const models = [WAR_ANALYSIS_MODEL, WAR_ANALYSIS_FALLBACK_MODEL];
  let lastError;
  for (const [index, model] of models.entries()) {
    console.log("WAR_ANALYSIS_AI_START", {
      request_id: trace.requestId,
      model,
      fallback: index > 0,
      player_count: trace.playerCount,
      completion: trace.completion,
      max_tokens: 10000,
      temperature: 0.55
    });
    const aiStartedAt = Date.now();
    let timeoutId;
    try {
      const runPromise = ai.run(model, {
        messages: [{ role: "user", content: prompt }],
        temperature: 0.55,
        max_tokens: 10000,
        response_format: buildWorkersAiAnalysesResponseFormat(trace.playerCount)
      });
      const timeoutPromise = new Promise((_, reject) => {
        timeoutId = setTimeout(() => {
          const error = new Error("Workers AI n’a pas répondu dans le délai maximal.");
          error.code = 3007;
          reject(error);
        }, index === 0 ? 90 * 1000 : WAR_ANALYSIS_TIMEOUT_MS);
      });
      const result = await Promise.race([runPromise, timeoutPromise]);
      const parsed = normalizeWorkersAiResponse(result);
      if (!isPlainObject(parsed) || !Array.isArray(parsed.analyses)) {
        throw new Error("Workers AI a renvoyé une structure d’analyses invalide.");
      }
      if (parsed.analyses.length === 0) {
        throw new Error("Workers AI a renvoyé un tableau d’analyses vide.");
      }
      console.log("WAR_ANALYSIS_AI_SUCCESS", {
        request_id: trace.requestId,
        model,
        duration_ms: Date.now() - aiStartedAt,
        analysis_count: parsed.analyses.length
      });
      return parsed;
    } catch (error) {
      lastError = error;
      console.error("WAR_ANALYSIS_AI_ERROR", {
        ...safeAnalysisError(trace.requestId, error, true),
        model,
        duration_ms: Date.now() - aiStartedAt
      });
    } finally {
      clearTimeout(timeoutId);
    }
  }
  throw lastError;
}

function buildCompletionBody(body, missingPlayers) {
  const missingRanks = new Set(missingPlayers.map(function (player) {
    return player.rank;
  }));

  return {
    alliance: body.alliance,
    date: body.date,
    report: {
      summary: { player_count: missingPlayers.length },
      ranking: body.report.ranking.filter(function (entry) {
        return missingRanks.has(entry.rank);
      }),
      players: missingPlayers
    }
  };
}

async function handleWarWriteAnalyses(request, env, trace) {
  try {

  const requestBody = await readAnalysisRequestJson(request);
  const body = validateAnalysisRequest(requestBody);
  console.log("WAR_ANALYSIS_BODY_VALID", {
    request_id: trace.requestId,
    alliance: body.alliance,
    date: body.date,
    player_count: body.report.players.length,
    approximate_json_size: JSON.stringify(requestBody).length
  });

  const initialResult = await requestWorkersAiAnalyses(
    buildAnalysisPrompt(body, false),
    env.AI,
    { requestId: trace.requestId, playerCount: body.report.players.length, completion: false }
  );

  if (initialResult instanceof Response) return initialResult;

  const initialValidated = validateAnalysisResponse(
    initialResult,
    body.report.players
  ).analyses;
  const validatedByRank = new Map(initialValidated.map(function (analysis) {
    return [analysis.rank, analysis];
  }));
  const missingPlayers = body.report.players.filter(function (player) {
    return !validatedByRank.has(player.rank);
  });
  console.log("WAR_ANALYSIS_NORMALIZED", {
    request_id: trace.requestId,
    analyses_received: Array.isArray(initialResult?.analyses) ? initialResult.analyses.length : null,
    analyses_accepted: initialValidated.length,
    rejected_or_missing_ranks: missingPlayers.map(function (player) { return player.rank; })
  });

  if (missingPlayers.length > 0) {
    console.log("WAR_ANALYSIS_COMPLETION_START", {
      request_id: trace.requestId,
      player_count: missingPlayers.length,
      ranks: missingPlayers.map(function (player) { return player.rank; })
    });
    const completionBody = buildCompletionBody(body, missingPlayers);
    const completionResult = await requestWorkersAiAnalyses(
      buildAnalysisPrompt(completionBody, true),
      env.AI,
      { requestId: trace.requestId, playerCount: missingPlayers.length, completion: true }
    );

    if (completionResult instanceof Response) return completionResult;

    const completed = validateAnalysisResponse(
      completionResult,
      missingPlayers
    ).analyses;
    const rejectedCompletionRanks = missingPlayers.filter(function (player) {
      return !completed.some(function (analysis) { return analysis.rank === player.rank; });
    }).map(function (player) { return player.rank; });
    console.log("WAR_ANALYSIS_NORMALIZED", {
      request_id: trace.requestId,
      analyses_received: Array.isArray(completionResult?.analyses) ? completionResult.analyses.length : null,
      analyses_accepted: completed.length,
      rejected_or_missing_ranks: rejectedCompletionRanks
    });

    for (const analysis of completed) {
      validatedByRank.set(analysis.rank, analysis);
    }
  }

  const stillMissing = body.report.players.filter(function (player) {
    return !validatedByRank.has(player.rank);
  });

  if (stillMissing.length > 0) {
    throw new Error(
      "Analyses Workers AI incomplètes après tentative de complétion : rangs " +
      stillMissing.map(function (player) { return player.rank; }).join(", ") +
      "."
    );
  }

  const analyses = Array.from(validatedByRank.values()).sort(function (left, right) {
    return left.rank - right.rank;
  });

  if (analyses.length !== body.report.players.length) {
    throw new Error("Nombre d’analyses invalide après fusion.");
  }

  return Response.json({ analyses: analyses });
  } catch (error) {
    console.error("WAR_ANALYSIS_ROUTE_ERROR", safeAnalysisError(trace.requestId, error));
    return workersAiErrorResponse(error);
  }
}

function createWarAnalysisStreamResponse(request, env, ctx, trace) {
  const encoder = new TextEncoder();
  let heartbeatId = null;
  let streamOpen = true;

  const stream = new ReadableStream({
    start(controller) {
      const sendFrame = function (frame) {
        if (!streamOpen) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(frame) + "\n"));
        } catch (_) {
          streamOpen = false;
        }
      };

      sendFrame({
        type: "accepted",
        request_id: trace.requestId
      });

      heartbeatId = setInterval(function () {
        sendFrame({
          type: "heartbeat",
          request_id: trace.requestId
        });
      }, WAR_ANALYSIS_STREAM_HEARTBEAT_MS);

      const workPromise = (async function () {
        let response;

        try {
          response = await handleWarWriteAnalyses(request, env, trace);
        } catch (error) {
          console.error("WAR_ANALYSIS_ROUTE_ERROR", safeAnalysisError(trace.requestId, error));
          response = Response.json(
            {
              ok: false,
              error: error instanceof Error ? error.message : "Erreur inconnue"
            },
            {
              status: 500
            }
          );
        }

        let body;
        try {
          body = await response.json();
        } catch (_) {
          body = {
            ok: false,
            error: "Réponse interne d’analyse illisible."
          };
        }

        console.log("WAR_ANALYSIS_RESPONSE", {
          request_id: trace.requestId,
          status: response.status,
          code: traceBusinessCode(response.status),
          duration_ms: Date.now() - trace.startedAt,
          streamed: true
        });

        if (heartbeatId !== null) {
          clearInterval(heartbeatId);
          heartbeatId = null;
        }

        sendFrame({
          type: "result",
          status: response.status,
          body
        });

        if (streamOpen) {
          streamOpen = false;
          try {
            controller.close();
          } catch (_) {
            // Le client a pu fermer le flux ; le résultat IA reste terminé côté Worker.
          }
        }
      })();

      if (ctx && typeof ctx.waitUntil === "function") {
        ctx.waitUntil(workPromise.catch(function () {}));
      }
    },
    cancel() {
      streamOpen = false;
      if (heartbeatId !== null) {
        clearInterval(heartbeatId);
        heartbeatId = null;
      }
    }
  });

  return addWarParseDraftCorsHeaders(request, new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  }));
}

async function handleWarPublishReport(request, env) {
  const requestText = await request.text();

  if (!requestText || requestText.length > ANALYSIS_REQUEST_MAX_BYTES) {
    throw new Error("Rapport final absent ou trop volumineux.");
  }

  let finalReport;
  try {
    finalReport = JSON.parse(requestText);
  } catch (error) {
    throw new Error("Rapport final JSON illisible.");
  }

  if (
    !isPlainObject(finalReport) ||
    !isValidIsoDate(finalReport.date) ||
    typeof finalReport.alliance !== "string" ||
    normalizeAlliance(finalReport.alliance) !== finalReport.alliance ||
    !Array.isArray(finalReport.players) ||
    !isPlainObject(finalReport.report) ||
    !isPlainObject(finalReport.report.summary) ||
    !Array.isArray(finalReport.report.ranking) ||
    !Array.isArray(finalReport.report.players)
  ) {
    throw new Error("Le rapport final ne respecte pas le contrat de publication.");
  }

  const branch = String(env.GITHUB_BRANCH || "").trim();
  if (!branch) throw new Error("La branche GitHub de publication doit être configurée.");

  const exportPath =
    "docs/data/war/" + finalReport.date + "/" + finalReport.alliance + ".json";

  const githubWrite = await upsertFileToGitHub({
    env,
    path: exportPath,
    jsonObject: finalReport,
    message: "chore(war): publish " + finalReport.alliance + " for " + finalReport.date
  });

  const reportCommitSha =
    githubWrite && githubWrite.commit ? githubWrite.commit.sha : null;

  let indexWrite;
  try {
    indexWrite = await updateWarIndexAfterPublication(
      env,
      finalReport.date,
      finalReport.alliance
    );
  } catch (error) {
    return Response.json({
      ok: false,
      published: true,
      indexed: false,
      alliance: finalReport.alliance,
      war_date: finalReport.date,
      path: exportPath,
      branch,
      commit_sha: reportCommitSha,
      index_path: WAR_INDEX_PATH,
      error:
        "Le rapport a été publié, mais index.json n’a pas pu être mis à jour. " +
        (error instanceof Error ? error.message : "Erreur inconnue")
    }, { status: 500 });
  }

  return Response.json({
    ok: true,
    published: true,
    indexed: true,
    alliance: finalReport.alliance,
    war_date: finalReport.date,
    path: exportPath,
    branch,
    commit_sha: reportCommitSha,
    index_path: indexWrite.path,
    index_commit_sha: indexWrite.commit_sha
  });
}

function addWarParseCorsHeaders(request, response) {
  response.headers.set("Vary", "Origin");

  if (request.headers.get("Origin") === WAR_ADMIN_ORIGIN) {
    response.headers.set(
      "Access-Control-Allow-Origin",
      WAR_ADMIN_ORIGIN
    );
  } else {
    response.headers.delete("Access-Control-Allow-Origin");
  }

  return response;
}

function addWarParseDraftCorsHeaders(request, response) {
  response.headers.delete("Access-Control-Allow-Origin");
  response.headers.delete("Vary");

  if (request.headers.get("Origin") === WAR_ADMIN_ORIGIN) {
    response.headers.set(
      "Access-Control-Allow-Origin",
      WAR_ADMIN_ORIGIN
    );
    response.headers.set("Vary", "Origin");
  }

  return response;
}

async function addDraftPublishedFlag(response) {
  const data = await response.json();

  return Response.json(
    {
      ...data,
      published: false
    },
    {
      status: response.status,
      statusText: response.statusText
    }
  );
}

const ALLIANCES = {
  zeus: "Zeus",
  athena: "Athéna",
  kronos: "Kronos",
  dionysos: "Dionysos",
  poseidon: "Poséidon",
  hades: "Hadès"
};

function normalizeAlliance(value) {
  const key = String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "")
    .replace(/[-_]/g, "");

  if (key === "zeus") return "zeus";
  if (key === "athena") return "athena";

  if (
    key === "kronos" ||
    key === "cronos" ||
    key === "chronos" ||
    key === "lospkronos"
  ) {
    return "kronos";
  }

  if (key === "dionysos") return "dionysos";
  if (key === "poseidon") return "poseidon";
  if (key === "hades") return "hades";

  return "";
}

function getAllianceLabel(alliance) {
  return ALLIANCES[alliance] || alliance;
}

function getUploadPage() {
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>MSF War Parse - Gemini</title>
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    body {
      font-family: Arial, sans-serif;
      background: #0f172a;
      color: #e5e7eb;
      margin: 0;
      padding: 24px;
    }

    .wrap {
      max-width: 1100px;
      margin: 0 auto;
    }

    h1 {
      margin-top: 0;
      margin-bottom: 16px;
    }

    p {
      color: #cbd5e1;
    }

    form {
      background: #111827;
      padding: 16px;
      border-radius: 12px;
      border: 1px solid #334155;
      margin-bottom: 20px;
    }

    label {
      display: block;
      margin-bottom: 8px;
      font-weight: bold;
    }

    select,
    input,
    button {
      font-size: 16px;
      padding: 10px;
      margin-bottom: 12px;
      width: 100%;
      box-sizing: border-box;
    }

    button {
      background: #2563eb;
      color: white;
      border: 0;
      border-radius: 8px;
      cursor: pointer;
    }

    button:hover {
      background: #1d4ed8;
    }

    pre {
      background: #020617;
      color: #93c5fd;
      padding: 16px;
      border-radius: 12px;
      overflow: auto;
      white-space: pre-wrap;
      word-break: break-word;
      border: 1px solid #334155;
    }

    .preview-wrap {
      background: #111827;
      padding: 12px;
      border-radius: 12px;
      border: 1px solid #334155;
      margin-bottom: 20px;
    }

    .preview-wrap img {
      width: 100%;
      display: block;
      border-radius: 8px;
      background: #000;
    }

    .note {
      font-size: 14px;
      color: #94a3b8;
      margin-bottom: 16px;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>Upload screenshot war — Gemini</h1>
    <p class="note">
      Cette version n'utilise plus OCR.space. Le screenshot complet est envoyé à Gemini, sans réduction.
    </p>

    <form id="uploadForm">
      <label for="date">Date de guerre</label>
      <input id="date" name="date" type="date" required />

      <label for="alliance">Alliance</label>
      <select id="alliance" name="alliance">
        <option value="zeus">Zeus</option>
        <option value="athena">Athéna</option>
        <option value="kronos">Kronos</option>
        <option value="dionysos">Dionysos</option>
        <option value="poseidon">Poséidon</option>
        <option value="hades">Hadès</option>
      </select>

      <label for="image">Screenshot</label>
      <input id="image" type="file" name="image" accept="image/*" required />

      <button type="submit">Envoyer à Gemini</button>
    </form>

    <div class="preview-wrap">
      <img id="preview" alt="preview" />
    </div>

    <pre id="result">En attente d'un upload...</pre>
  </div>

  <script>
    const form = document.getElementById("uploadForm");
    const result = document.getElementById("result");
    const preview = document.getElementById("preview");
    const imageInput = document.getElementById("image");
    const dateInput = document.getElementById("date");

    dateInput.value = new Date().toISOString().slice(0, 10);

    imageInput.addEventListener("change", function () {
      const file = imageInput.files[0];
      if (!file) return;
      preview.src = URL.createObjectURL(file);
    });

    form.addEventListener("submit", async function (e) {
      e.preventDefault();

      const alliance = document.getElementById("alliance").value;
      const warDate = document.getElementById("date").value;
      const file = imageInput.files[0];

      if (!file) {
        result.textContent = "Aucun fichier sélectionné.";
        return;
      }

      if (!warDate) {
        result.textContent = "Date de guerre manquante.";
        return;
      }

      try {
        const formData = new FormData();
        formData.append("alliance", alliance);
        formData.append("war_date", warDate);
        formData.append("image", file, file.name || "war.jpg");

        result.textContent =
          "Image originale : " + file.size + " octets\\n\\n" +
          "Envoi à Gemini en cours...";

        const res = await fetch("/api/war/parse-gemini", {
          method: "POST",
          body: formData
        });

        const data = await res.json();
        result.textContent = JSON.stringify(data, null, 2);
      } catch (err) {
        result.textContent = "Erreur : " + err.message;
      }
    });
  </script>
</body>
</html>`;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;

  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, chunk);
  }

  return btoa(binary);
}

function stringToBase64Utf8(str) {
  return btoa(unescape(encodeURIComponent(str)));
}

function base64ToStringUtf8(value) {
  try {
    return decodeURIComponent(escape(atob(String(value || ""))));
  } catch (error) {
    throw new Error("Le contenu GitHub ne peut pas être décodé.");
  }
}

function stripCodeFences(text) {
  return String(text || "")
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function getGeminiText(data) {
  if (
    data &&
    data.candidates &&
    data.candidates[0] &&
    data.candidates[0].content &&
    Array.isArray(data.candidates[0].content.parts)
  ) {
    for (const part of data.candidates[0].content.parts) {
      if (typeof part.text === "string") {
        return part.text;
      }
    }
  }

  return "";
}

function buildGeminiPrompt(alliance) {
  const allianceLabel = getAllianceLabel(alliance);

  return [
    "Tu analyses un screenshot Marvel Strike Force d'un tableau de guerre d'alliance.",
    "",
    "Alliance attendue : " + allianceLabel + ".",
    'Valeur technique attendue du champ alliance : "' + alliance + '".',
    "",
    "Retourne UNIQUEMENT un JSON valide, sans markdown, sans explication, sans texte avant ou après.",
    "",
    "Contraintes absolues :",
    "- Retourne uniquement les lignes de joueurs réellement visibles sur cette capture.",
    "- Une capture peut contenir tout ou partie des 24 rangs du classement.",
    "- Pour chaque ligne, row_index doit être le numéro de rang absolu affiché à gauche, compris entre 1 et 24.",
    "- Ne crée aucune ligne invisible et ne renumérote jamais les joueurs à partir de 1.",
    "- Ne saute aucune ligne visible.",
    "- Respecte strictement l'ordre visuel de haut en bas.",
    "- Ne fusionne pas deux lignes.",
    "- Les nombres doivent être des entiers JSON bruts, sans espaces ni séparateurs visuels.",
    "- Si une valeur est illisible, mets null.",
    "",
    "Règles spécifiques IMPORTANTES :",
    "- Supprime systématiquement le tag vert [MOI] s'il apparaît à côté du nom du joueur qui prend le screenshot.",
    "- Les noms doivent être retournés sans [MOI].",
    "- Le champ alliance dans chaque joueur doit toujours valoir " + alliance + ".",
    "- Dans la colonne damage, certains nombres supérieurs à 1 milliard sont parfois tronqués à l'écran : le dernier chiffre n'apparaît pas visuellement.",
    "- Quand un nombre de dégâts > 1 milliard est visiblement tronqué de son dernier chiffre, ajoute un 0 final pour retourner la valeur brute la plus proche possible.",
    "- Évalue chaque ligne de joueur INDÉPENDAMMENT et prends la décision ligne par ligne.",
    "- Le fait qu'une ligne soit tronquée ne doit JAMAIS influencer les autres lignes.",
    "- N'ajoute jamais un 0 par cohérence avec une autre ligne du tableau.",
    "- Si une seule ligne présente une troncature visible, corrige uniquement cette ligne.",
    "- Une valeur visible inférieure à 1 000 000 000 ne doit JAMAIS recevoir un 0 final.",
    "- Si la valeur affichée semble complète, retourne exactement les chiffres visibles, sans multiplication implicite par 10.",
    "- En cas de doute sur la présence d'une troncature, n'ajoute pas de 0.",
    "- Exemples complets sans zéro ajouté : 666 581 432 -> 666581432 ; 652 410 282 -> 652410282 ; 618 698 800 -> 618698800.",
    "- Exemple réellement tronqué : 1 003 207 03 -> 1003207030.",
    "- Exemple complet au-dessus de 1 milliard : 1 380 357 878 -> 1380357878 sans rien ajouter.",
    "",
    "Organise les données EXACTEMENT dans ce format :",
    "{",
    '  "ok": true,',
    '  "alliance": "' + alliance + '",',
    '  "players": [',
    "    {",
    '      "row_index": 10,',
    '      "name": "lolo",',
    '      "alliance": "' + alliance + '",',
    '      "attack_points": 13000,',
    '      "attacks": 14,',
    '      "damage": 1380357878,',
    '      "defense_wins": 2,',
    '      "defense_bonus": 3',
    "    }",
    "  ]",
    "}",
    "",
    "Rappels métier :",
    "- row_index = rang absolu affiché dans le classement, de 1 à 24",
    "- attack_points = points d'attaque",
    "- attacks = attaques",
    "- damage = points de dégâts",
    "- defense_wins = victoires en défense",
    "- defense_bonus = bonus de défense",
    "",
    "Ne retourne QUE ce JSON final."
  ].join("\\n");
}

function buildGeminiAutoDetectPrompt() {
  return [
    "Tu analyses un screenshot Marvel Strike Force d'un tableau de guerre d'alliance.",
    "",
    "Commence par identifier l'alliance visible sur la capture.",
    "Alliances possibles et valeurs techniques normalisées :",
    '- Zeus => "zeus"',
    '- Athéna ou Athena => "athena"',
    '- Kronos, Cronos, Chronos ou LoSP Kronos => "kronos"',
    '- Dionysos => "dionysos"',
    '- Poséidon ou Poseidon => "poseidon"',
    '- Hadès ou Hades => "hades"',
    "",
    "Règles de détection :",
    "- Utilise le nom, le titre ou les éléments d'alliance réellement visibles dans l'image.",
    "- Ne devine pas si l'alliance n'est pas identifiable avec certitude.",
    "- Si elle est certaine, detected_alliance doit contenir uniquement la valeur technique normalisée.",
    "- Si elle est certaine, detected_alliance_label doit contenir exactement le libellé français correspondant.",
    "- Si elle est incertaine, mets detected_alliance et detected_alliance_label à null, et detection_confident à false.",
    "",
    "Retourne UNIQUEMENT un JSON valide, sans markdown, sans explication, sans texte avant ou après.",
    "",
    "Contraintes absolues :",
    "- Retourne uniquement les lignes de joueurs réellement visibles sur cette capture.",
    "- Une capture peut contenir tout ou partie des 24 rangs du classement.",
    "- Pour chaque ligne, row_index doit être le numéro de rang absolu affiché à gauche, compris entre 1 et 24.",
    "- Ne crée aucune ligne invisible et ne renumérote jamais les joueurs à partir de 1.",
    "- Ne saute aucune ligne visible.",
    "- Respecte strictement l'ordre visuel de haut en bas.",
    "- Ne fusionne pas deux lignes.",
    "- Les nombres doivent être des entiers JSON bruts, sans espaces ni séparateurs visuels.",
    "- Si une valeur est illisible, mets null.",
    "",
    "Règles spécifiques IMPORTANTES :",
    "- Supprime systématiquement le tag vert [MOI] s'il apparaît à côté du nom du joueur qui prend le screenshot.",
    "- Les noms doivent être retournés sans [MOI].",
    "- Dans la colonne damage, certains nombres supérieurs à 1 milliard sont parfois tronqués à l'écran : le dernier chiffre n'apparaît pas visuellement.",
    "- Quand un nombre de dégâts > 1 milliard est visiblement tronqué de son dernier chiffre, ajoute un 0 final pour retourner la valeur brute la plus proche possible.",
    "- Évalue chaque ligne de joueur INDÉPENDAMMENT et prends la décision ligne par ligne.",
    "- Le fait qu'une ligne soit tronquée ne doit JAMAIS influencer les autres lignes.",
    "- N'ajoute jamais un 0 par cohérence avec une autre ligne du tableau.",
    "- Si une seule ligne présente une troncature visible, corrige uniquement cette ligne.",
    "- Une valeur visible inférieure à 1 000 000 000 ne doit JAMAIS recevoir un 0 final.",
    "- Si la valeur affichée semble complète, retourne exactement les chiffres visibles, sans multiplication implicite par 10.",
    "- En cas de doute sur la présence d'une troncature, n'ajoute pas de 0.",
    "- Exemples complets sans zéro ajouté : 666 581 432 -> 666581432 ; 652 410 282 -> 652410282 ; 618 698 800 -> 618698800.",
    "- Exemple réellement tronqué : 1 003 207 03 -> 1003207030.",
    "- Exemple complet au-dessus de 1 milliard : 1 380 357 878 -> 1380357878 sans rien ajouter.",
    "",
    "Le JSON doit contenir exactement ces informations :",
    '- "ok": true',
    '- "detected_alliance": une valeur technique autorisée ou null',
    '- "detected_alliance_label": le libellé correspondant ou null',
    '- "detection_confident": true ou false',
    '- "players": uniquement les lignes réellement visibles',
    "",
    "Chaque joueur doit suivre ce format :",
    "{",
    '  "row_index": 10,',
    '  "name": "lolo",',
    '  "attack_points": 13000,',
    '  "attacks": 14,',
    '  "damage": 1380357878,',
    '  "defense_wins": 2,',
    '  "defense_bonus": 3',
    "}",
    "",
    "Rappels métier :",
    "- row_index = rang absolu affiché dans le classement, de 1 à 24",
    "- attack_points = points d'attaque",
    "- attacks = attaques",
    "- damage = points de dégâts",
    "- defense_wins = victoires en défense",
    "- defense_bonus = bonus de défense",
    "",
    "Ne retourne QUE ce JSON final."
  ].join("\\n");
}

function toNullableInt(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  if (typeof value === "number" && Number.isInteger(value)) {
    return value;
  }

  if (typeof value === "string") {
    const cleaned = value.replace(/\s/g, "");

    if (/^-?\d+$/.test(cleaned)) {
      return parseInt(cleaned, 10);
    }
  }

  return null;
}

function cleanPlayerName(name) {
  return String(name || "")
    .replace(/\[\s*MOI\s*\]/gi, "")
    .replace(/\(\s*MOI\s*\)/gi, "")
    .replace(/\bMOI\b/gi, "")
    .replace(/\[\s*\]/g, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeDamage(value) {
  return toNullableInt(value);
}

function normalizePlayer(player, index, alliance) {
  const candidateRank = toNullableInt(
    player?.rank ?? player?.row_index
  );
  const rank = Number.isInteger(candidateRank) && candidateRank >= 1 && candidateRank <= 24
    ? candidateRank
    : null;

  return {
    rank: rank,
    row_index: rank,
    name: cleanPlayerName(player?.name ?? null),
    alliance: alliance,
    attack_points: toNullableInt(player?.attack_points),
    attacks: toNullableInt(player?.attacks),
    damage: normalizeDamage(player?.damage),
    defense_wins: toNullableInt(player?.defense_wins),
    defense_bonus: toNullableInt(player?.defense_bonus)
  };
}

function getInvalidReasons(player) {
  const reasons = [];

  if (!Number.isInteger(player.rank) || player.rank < 1 || player.rank > 24) {
    reasons.push("rank");
  }

  if (!player.name) {
    reasons.push("name");
  }

  if (
    player.attack_points !== null &&
    (player.attack_points < 0 || player.attack_points > 15000)
  ) {
    reasons.push("attack_points");
  }

  if (
    player.attacks !== null &&
    (player.attacks < 0 || player.attacks > 14)
  ) {
    reasons.push("attacks");
  }

  if (
    player.damage !== null &&
    (player.damage < 0 || player.damage > 30000000000)
  ) {
    reasons.push("damage");
  }

  if (
    player.defense_wins !== null &&
    (player.defense_wins < 0 || player.defense_wins > 20)
  ) {
    reasons.push("defense_wins");
  }

  if (
    player.defense_bonus !== null &&
    (player.defense_bonus < 0 || player.defense_bonus > 10)
  ) {
    reasons.push("defense_bonus");
  }

  return reasons;
}

function buildFinalWarFile(warDate, alliance, model, players) {
  return {
    date: warDate,
    alliance: alliance,
    captured_at: new Date().toISOString(),
    source: model,
    players: players.map(function (player) {
      return {
        rank: player.rank,
        name: player.name,
        attack_points: player.attack_points,
        attacks: player.attacks,
        damage: player.damage,
        defense_wins: player.defense_wins,
        defense_bonus: player.defense_bonus
      };
    })
  };
}

function getGitHubContentsApiUrl(env, path) {
  const owner = String(env.GITHUB_OWNER || "").trim();
  const repo = String(env.GITHUB_REPO || "").trim();

  if (!owner || !repo) {
    throw new Error("Configuration GitHub incomplète dans le Worker.");
  }

  return (
    "https://api.github.com/repos/" +
    encodeURIComponent(owner) +
    "/" +
    encodeURIComponent(repo) +
    "/contents/" +
    path.split("/").map(encodeURIComponent).join("/")
  );
}

function getGitHubHeaders(env, includeContentType) {
  const token = String(env.GITHUB_TOKEN || "").trim();

  if (!token) {
    throw new Error("Le secret GITHUB_TOKEN est absent dans le Worker.");
  }

  const headers = {
    "Authorization": "Bearer " + token,
    "Accept": "application/vnd.github+json",
    "User-Agent": "msf-war-worker"
  };

  if (includeContentType) {
    headers["Content-Type"] = "application/json";
  }

  return headers;
}

function sortWarAlliances(values) {
  const unique = [];

  for (const value of Array.isArray(values) ? values : []) {
    const alliance = normalizeAlliance(value);
    if (alliance && !unique.includes(alliance)) unique.push(alliance);
  }

  return unique.sort(function (left, right) {
    return WAR_ALLIANCE_ORDER.indexOf(left) - WAR_ALLIANCE_ORDER.indexOf(right);
  });
}

function normalizeWarIndex(index) {
  const normalized = { alliances: [], dates: [] };
  if (!isPlainObject(index)) return normalized;

  normalized.alliances = sortWarAlliances(index.alliances);
  if (!Array.isArray(index.dates)) return normalized;

  const entriesByDate = new Map();
  for (const entry of index.dates) {
    if (!isPlainObject(entry) || !isValidIsoDate(entry.date)) continue;
    const existing = entriesByDate.get(entry.date) || [];
    entriesByDate.set(entry.date, sortWarAlliances([
      ...existing,
      ...(Array.isArray(entry.alliances) ? entry.alliances : [])
    ]));
  }

  normalized.dates = Array.from(entriesByDate.entries())
    .map(function ([date, alliances]) { return { date, alliances }; })
    .sort(function (left, right) { return left.date.localeCompare(right.date); });

  return normalized;
}

function addReportToWarIndex(index, warDate, alliance) {
  const normalized = normalizeWarIndex(index);
  normalized.alliances = sortWarAlliances([...normalized.alliances, alliance]);

  let dateEntry = normalized.dates.find(function (entry) {
    return entry.date === warDate;
  });

  if (!dateEntry) {
    dateEntry = { date: warDate, alliances: [] };
    normalized.dates.push(dateEntry);
  }

  dateEntry.alliances = sortWarAlliances([...dateEntry.alliances, alliance]);
  normalized.dates.sort(function (left, right) {
    return left.date.localeCompare(right.date);
  });

  return normalized;
}

async function readWarIndexFromGitHub(env) {
  const branch = String(env.GITHUB_BRANCH || "").trim();
  if (!branch) throw new Error("La branche GitHub de publication doit être configurée.");

  const response = await fetch(
    getGitHubContentsApiUrl(env, WAR_INDEX_PATH) + "?ref=" + encodeURIComponent(branch),
    { method: "GET", headers: getGitHubHeaders(env, false) }
  );

  if (response.status === 404) {
    return { index: { alliances: [], dates: [] }, sha: null };
  }
  if (!response.ok) {
    throw new Error("Lecture de l’index des guerres impossible : " + await response.text());
  }

  const data = await response.json();
  if (!isPlainObject(data) || typeof data.content !== "string" || typeof data.sha !== "string") {
    throw new Error("Réponse GitHub invalide pour l’index des guerres.");
  }

  let parsed;
  try {
    parsed = JSON.parse(base64ToStringUtf8(data.content.replace(/\s/g, "")));
  } catch (error) {
    throw new Error("Le fichier index.json des guerres est invalide.");
  }

  return { index: normalizeWarIndex(parsed), sha: data.sha };
}

async function writeWarIndexToGitHub(env, index, existingSha, warDate) {
  const branch = String(env.GITHUB_BRANCH || "").trim();
  if (!branch) throw new Error("La branche GitHub de publication doit être configurée.");

  const body = {
    message: "chore(war): update index for " + warDate,
    content: stringToBase64Utf8(JSON.stringify(index, null, 2) + "\n"),
    branch
  };
  if (existingSha) body.sha = existingSha;

  const response = await fetch(getGitHubContentsApiUrl(env, WAR_INDEX_PATH), {
    method: "PUT",
    headers: getGitHubHeaders(env, true),
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    throw new Error("Mise à jour de l’index des guerres impossible : " + await response.text());
  }

  return await response.json();
}

async function updateWarIndexAfterPublication(env, warDate, alliance) {
  const current = await readWarIndexFromGitHub(env);
  const updatedIndex = addReportToWarIndex(current.index, warDate, alliance);
  const githubWrite = await writeWarIndexToGitHub(
    env,
    updatedIndex,
    current.sha,
    warDate
  );

  return {
    path: WAR_INDEX_PATH,
    commit_sha: githubWrite && githubWrite.commit ? githubWrite.commit.sha : null
  };
}

async function upsertFileToGitHub(args) {
  const env = args.env;
  const path = args.path;
  const jsonObject = args.jsonObject;
  const message = args.message;

  const owner = env.GITHUB_OWNER;
  const repo = env.GITHUB_REPO;
  const branch = env.GITHUB_BRANCH || "main";
  const token = env.GITHUB_TOKEN;

  if (!owner || !repo || !token) {
    throw new Error("Secrets GitHub manquants dans le Worker.");
  }

  const apiUrl =
    "https://api.github.com/repos/" +
    owner +
    "/" +
    repo +
    "/contents/" +
    path.split("/").map(encodeURIComponent).join("/");

  let existingSha = null;

  const getRes = await fetch(
    apiUrl + "?ref=" + encodeURIComponent(branch),
    {
      method: "GET",
      headers: {
        "Authorization": "Bearer " + token,
        "Accept": "application/vnd.github+json",
        "User-Agent": "msf-war-worker"
      }
    }
  );

  if (getRes.ok) {
    const existingData = await getRes.json();
    existingSha = existingData.sha || null;
  } else if (getRes.status !== 404) {
    const errText = await getRes.text();
    throw new Error("Lecture GitHub impossible : " + errText);
  }

  const content = JSON.stringify(jsonObject, null, 2) + "\n";
  const base64Content = stringToBase64Utf8(content);

  const body = {
    message: message,
    content: base64Content,
    branch: branch
  };

  if (existingSha) {
    body.sha = existingSha;
  }

  const putRes = await fetch(apiUrl, {
    method: "PUT",
    headers: {
      "Authorization": "Bearer " + token,
      "Accept": "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "msf-war-worker"
    },
    body: JSON.stringify(body)
  });

  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error("Écriture GitHub impossible : " + errText);
  }

  return await putRes.json();
}

async function callGeminiVision(args) {
  const imageBlob = args.imageBlob;
  const alliance = args.alliance;
  const shouldDetectAlliance = args.detectAlliance === true;
  const env = args.env;

  const apiKey = env.GEMINI_API_KEY;
  const model = env.GEMINI_MODEL || "gemini-2.5-flash";

  if (!apiKey) {
    throw new Error(
      "La variable secrète GEMINI_API_KEY est absente dans le Worker."
    );
  }

  const imageBuffer = await imageBlob.arrayBuffer();
  const imageBase64 = arrayBufferToBase64(imageBuffer);

  const prompt = shouldDetectAlliance
    ? buildGeminiAutoDetectPrompt()
    : buildGeminiPrompt(alliance);

  const payload = {
    contents: [
      {
        parts: [
          {
            inline_data: {
              mime_type: imageBlob.type || "image/jpeg",
              data: imageBase64
            }
          },
          {
            text: prompt
          }
        ]
      }
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: "application/json"
    }
  };

  const endpoint =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    model +
    ":generateContent";

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "x-goog-api-key": apiKey,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(
      (data && data.error && data.error.message) || "Erreur Gemini"
    );
  }

  const rawText = getGeminiText(data);
  const cleanedText = stripCodeFences(rawText);

  let parsed;

  try {
    parsed = JSON.parse(cleanedText);
  } catch (error) {
    return {
      ok: false,
      model: model,
      raw_gemini_text: rawText,
      parsed_json_error:
        "Gemini n'a pas renvoyé un JSON parseable."
    };
  }

  const playersInput =
    parsed && Array.isArray(parsed.players)
      ? parsed.players
      : [];

  let resolvedAlliance = alliance;
  let detectionConfident = true;

  if (shouldDetectAlliance) {
    const detectedAlliance =
      normalizeAlliance(parsed?.detected_alliance) ||
      normalizeAlliance(parsed?.detected_alliance_label) ||
      normalizeAlliance(parsed?.alliance);

    detectionConfident =
      Boolean(detectedAlliance) &&
      parsed?.detection_confident !== false;

    resolvedAlliance = detectionConfident
      ? detectedAlliance
      : null;
  }

  const players = playersInput.map(function (player, index) {
    return normalizePlayer(player, index, resolvedAlliance);
  });

  const playersWithValidation = players.map(function (player) {
    const invalidReasons = getInvalidReasons(player);

    return {
      row_index: player.row_index,
      rank: player.rank,
      name: player.name,
      alliance: player.alliance,
      attack_points: player.attack_points,
      attacks: player.attacks,
      damage: player.damage,
      defense_wins: player.defense_wins,
      defense_bonus: player.defense_bonus,
      is_valid: invalidReasons.length === 0,
      invalid_reasons: invalidReasons
    };
  });

  const validRows = playersWithValidation.filter(function (player) {
    return player.is_valid;
  }).length;

  const invalidRows =
    playersWithValidation.length - validRows;

  const result = {
    ok: true,
    model: model,
    alliance: resolvedAlliance,
    counts: {
      players_total: playersWithValidation.length,
      valid_rows: validRows,
      invalid_rows: invalidRows
    },
    players: playersWithValidation,
    raw_gemini_text: rawText
  };

  if (shouldDetectAlliance) {
    result.detected_alliance = resolvedAlliance;
    result.detected_alliance_label = resolvedAlliance
      ? getAllianceLabel(resolvedAlliance)
      : null;
    result.detection_confident = detectionConfident;
  }

  return result;
}

async function handleWarParseGemini(request, env, options) {
  const shouldPublish =
    !options || options.publish !== false;

  const shouldDetectAlliance = Boolean(
    options && options.detectAlliance === true
  );

  const formData = await request.formData();

  const allianceRaw = formData.get("alliance");
  const warDate = formData.get("war_date");
  const imageBlob = formData.get("image");

  let alliance = null;

  if (!shouldDetectAlliance) {
    if (!allianceRaw || typeof allianceRaw !== "string") {
      return Response.json(
        {
          ok: false,
          error: "Alliance manquante"
        },
        {
          status: 400
        }
      );
    }

    alliance = normalizeAlliance(allianceRaw);

    if (!alliance) {
      return Response.json(
        {
          ok: false,
          error:
            "Alliance invalide. Valeurs acceptées : zeus, athena, kronos, dionysos, poseidon, hades"
        },
        {
          status: 400
        }
      );
    }
  }

  if (!warDate || typeof warDate !== "string") {
    return Response.json(
      {
        ok: false,
        error: "Date de guerre manquante"
      },
      {
        status: 400
      }
    );
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(warDate)) {
    return Response.json(
      {
        ok: false,
        error: "Format de date invalide. Attendu : YYYY-MM-DD"
      },
      {
        status: 400
      }
    );
  }

  if (!imageBlob || typeof imageBlob === "string") {
    return Response.json(
      {
        ok: false,
        error: "Image manquante"
      },
      {
        status: 400
      }
    );
  }

  const result = await callGeminiVision({
    imageBlob: imageBlob,
    alliance: alliance,
    detectAlliance: shouldDetectAlliance,
    env: env
  });

  if (!result.ok) {
    return Response.json(result);
  }

  const resolvedAlliance = shouldDetectAlliance
    ? result.detected_alliance
    : alliance;

  const finalPlayers = result.players.map(function (player) {
    return {
      rank: player.rank,
      name: player.name,
      attack_points: player.attack_points,
      attacks: player.attacks,
      damage: player.damage,
      defense_wins: player.defense_wins,
      defense_bonus: player.defense_bonus
    };
  });

  const finalWarFile = buildFinalWarFile(
    warDate,
    resolvedAlliance,
    result.model,
    finalPlayers
  );

  if (!shouldPublish) {
    const draftResponse = {
      ok: true,
      model: result.model,
      alliance: resolvedAlliance,
      alliance_label: resolvedAlliance
        ? getAllianceLabel(resolvedAlliance)
        : null,
      war_date: warDate,
      counts: result.counts,
      players: result.players,
      draft: finalWarFile,
      published: false,
      raw_gemini_text: result.raw_gemini_text
    };

    if (shouldDetectAlliance) {
      draftResponse.detected_alliance =
        result.detected_alliance;

      draftResponse.detected_alliance_label =
        result.detected_alliance_label;

      draftResponse.detection_confident =
        result.detection_confident;

      draftResponse.requires_alliance_confirmation =
        !result.detected_alliance;
    }

    return Response.json(draftResponse);
  }

  const exportPath =
    "docs/data/war/" +
    warDate +
    "/" +
    alliance +
    ".json";

  const githubWrite = await upsertFileToGitHub({
    env: env,
    path: exportPath,
    jsonObject: finalWarFile,
    message:
      "chore(war): update " +
      alliance +
      " for " +
      warDate
  });

  return Response.json({
    ok: true,
    model: result.model,
    alliance: alliance,
    alliance_label: getAllianceLabel(alliance),
    war_date: warDate,
    counts: result.counts,
    players: result.players,
    export_payload: {
      path: exportPath,
      json: finalWarFile
    },
    github: {
      committed: true,
      path: exportPath,
      commit_sha:
        githubWrite && githubWrite.commit
          ? githubWrite.commit.sha
          : null
    },
    raw_gemini_text: result.raw_gemini_text
  });
}
