"""Conservative, source-backed French summaries for Codex projections.

Unknown expressions remain in the source projection. No text inference is used.
"""
from __future__ import annotations

from .presentation import MODE_LABELS as PRESENTATION_MODE_LABELS, TRAIT_LABELS, EFFECT_PRESENTATIONS, TRIGGER_LABELS

MODE_LABELS = {**PRESENTATION_MODE_LABELS, "GRAND_TOURNAMENT": "Épreuve"}

RELATIONS = {"ally": "allié", "enemy": "ennemi", "self": "personnage", "owner": "personnage"}
EFFECT_NAMES = {key: value["label"] for key, value in EFFECT_PRESENTATIONS.items()}
COMPARISONS = {"less": "inférieur à", "greater": "supérieur à", "equal": "égal à",
               "less_or_equal": "inférieur ou égal à", "greater_or_equal": "supérieur ou égal à"}


def names(values, labels):
    if isinstance(values, str):
        values = [values]
    return [labels[v] for v in values if isinstance(v, str) and v in labels] if isinstance(values, list) else []


def join(parts, separator=", "):
    return separator.join(dict.fromkeys(parts))


def filter_text(expr):
    """Return a description only when the complete filter is understood."""
    if not isinstance(expr, dict) or not expr:
        return None
    if len(expr) == 1 and next(iter(expr)) in ("and", "or"):
        op, items = next(iter(expr.items()))
        if not isinstance(items, list) or not items:
            return None
        parts = [filter_text(item) for item in items]
        if not all(parts):
            return None
        return "(" + (" et " if op == "and" else " ou ").join(parts) + ")" if len(parts) > 1 else parts[0]
    if set(expr) == {"traits"} and isinstance(expr["traits"], dict):
        t = expr["traits"]
        if set(t) == {"has_any"}:
            values = t["has_any"]
            labels = names(values, TRAIT_LABELS)
            if labels and len(labels) == (1 if isinstance(values, str) else len(values)):
                return "trait " + " ou ".join(labels)
    if set(expr) == {"procs"}:
        values = expr["procs"]
        labels = names(values, EFFECT_NAMES)
        if labels and len(labels) == 1 and (isinstance(values, str) or len(values) == 1):
            return "effet " + labels[0]
    return None


def target_text(target):
    if not isinstance(target, dict) or not target:
        return None
    relation = target.get("relation") or target.get("relationship")
    role = RELATIONS.get(relation)
    typ = target.get("type")
    if typ in ("primary", "direct_neighbor"):
        text = "cible principale" if typ == "primary" else "cible adjacente"
        restriction = filter_text(target.get("filter"))
        return text + (" · " + restriction if restriction else
                       " · restriction technique" if target.get("filter") else "")
    selection = {"random": "aléatoire", "random_repeat": "aléatoire avec répétition possible"}.get(typ)
    limit = target.get("limit")
    if isinstance(limit, list):
        limit = limit[0] if limit and all(v == limit[0] for v in limit) else None
    if not role:
        if not selection:
            return None
        text = "cible " + selection
        if isinstance(limit, (int, float)):
            text += f", jusqu’à {limit:g}"
        restriction = filter_text(target.get("filter"))
        return text + (" · " + restriction if restriction else
                       " · restriction technique" if target.get("filter") else "")
    ordered = {
        "by_least_health": "à la vie la plus faible", "by_most_health": "à la vie la plus élevée",
        "by_least_absolute_health": "aux points de vie les plus faibles",
        "by_most_absolute_health": "aux points de vie les plus élevés",
        "by_least_turn_meter": "à la jauge de vitesse la plus faible",
        "by_most_turn_meter": "à la jauge de vitesse la plus élevée",
        "by_least_barrier": "à la Barrière la plus faible",
    }
    if typ in ("by_least_stat", "by_most_stat"):
        stat = {"speed": "vitesse", "resistance": "résistance", "focus": "concentration",
                "attack": "attaque", "defense": "défense"}.get(target.get("by_stat"))
        if stat:
            ordered[typ] = f"avec la {'plus faible' if typ == 'by_least_stat' else 'plus élevée'} {stat}"
    if typ in ordered:
        text = (("un " + role) if role in ("allié", "ennemi") else "le personnage") if limit == 1 else (
            role if role in ("allié", "ennemi") else "personnage")
        text += " " + ordered[typ]
        if isinstance(limit, (int, float)) and limit != 1:
            text += f", jusqu’à {limit:g}"
    elif typ == "all":
        text = "tous les " + role + "s" if role in ("allié", "ennemi") else "tous les personnages concernés"
    elif selection and limit == 1:
        text = ("un " + role if role in ("allié", "ennemi") else role) + " " + selection
    elif selection:
        text = role + " " + selection
        if isinstance(limit, (int, float)):
            text += f", jusqu’à {limit:g}"
    elif role == "personnage":
        text = "personnage concerné"
    else:
        text = "camp " + ("allié" if role == "allié" else "ennemi") + " (sélection non précisée)"
    restriction = filter_text(target.get("filter"))
    if selection and limit == 1 and restriction and restriction.startswith("trait ") and " ou " not in restriction:
        return ("un " + role + " " + restriction[6:].lower() + " " + selection
                if role in ("allié", "ennemi") else text + " · " + restriction)
    suffix = " · " + restriction if restriction else " · restriction technique" if target.get("filter") else ""
    if target.get("primary_selection") == "exclude_from_pool":
        suffix += " · hors cible principale"
    return text + suffix


def condition_text(expr):
    if not isinstance(expr, dict) or not expr:
        return None
    if len(expr) == 1 and next(iter(expr)) in ("and", "or"):
        op, items = next(iter(expr.items()))
        if not isinstance(items, list) or not items:
            return None
        parts = [condition_text(item) for item in items]
        if not all(parts):
            return None
        return "(" + (" et " if op == "and" else " ou ").join(parts) + ")" if len(parts) > 1 else parts[0]
    if set(expr) == {"not"}:
        inner = expr["not"]
        if isinstance(inner, dict) and set(inner) == {"owner"}:
            f = filter_text(inner["owner"])
            if f and f.startswith("effet "):
                return "Le personnage n’est pas affecté par l’effet " + f[6:]
        part = condition_text(inner)
        return "Non (« " + part + " »)" if part else None
    if set(expr) == {"mode"}:
        label = MODE_LABELS.get(str(expr["mode"]).upper())
        return "Mode " + label if label else None
    if set(expr) == {"combat_side"}:
        return {"offense": "En attaque", "defense": "En défense"}.get(expr["combat_side"])
    if set(expr) in ({"owner"}, {"target"}):
        scope = next(iter(expr))
        subject = "Le personnage" if scope == "owner" else "La cible"
        f = filter_text(expr[scope])
        if f and f.startswith("effet "):
            return subject + " a l’effet " + f[6:]
        if f and f.startswith("trait "):
            return subject + " possède le " + f
        if isinstance(expr[scope], dict):
            suffix = "du personnage" if scope == "owner" else "de la cible"
            for key, label in (("health_pct", "Vie " + suffix), ("barrier_pct", "Barrière " + suffix)):
                c = expr[scope].get(key)
                if len(expr[scope]) == 1 and isinstance(c, dict) and c.get("if") in COMPARISONS and isinstance(c.get("than"), (int, float)):
                    return f"{label} {COMPARISONS[c['if']]} {c['than']:g} %"
    if "count" in expr and "count_filter" in expr and set(expr) <= {"count", "count_filter", "relationship"}:
        c, f = expr["count"], expr["count_filter"]
        if not isinstance(c, dict) or not isinstance(f, dict) or c.get("if") not in COMPARISONS or not isinstance(c.get("than"), (int, float)):
            return None
        rel = f.get("relationship")
        target = filter_text(f.get("target"))
        if rel in ("ally", "enemy") and target and set(f) <= {"relationship", "target"}:
            group = "alliés" if rel == "ally" else "ennemis"
            affected = {"ally": "alliés", "enemy": "ennemis"}.get(expr.get("relationship"))
            suffix = f" · pour les {affected}" if affected else ""
            return f"Nombre d’{group} avec {target} {COMPARISONS[c['if']]} {c['than']:g}{suffix}"
    # A conjunction of independently specified fields is explicit in the source.
    if len(expr) > 1:
        parts = [condition_text({key: value}) for key, value in expr.items()]
        if all(parts):
            return " et ".join(parts)
    return None


def trigger_text(execution, tracked=False):
    if not isinstance(execution, dict):
        return None
    trigger = execution.get("trigger")
    scope = execution.get("triggerFor") or {}
    rel = scope.get("relationship") if isinstance(scope, dict) else None
    owner_ok = scope.get("ownerOk", scope.get("owner_ok")) if isinstance(scope, dict) else None
    if trigger in ("on_turn", "On_turn", "on_turn_early", "on_turn_late", "on_death",
                   "on_turn_end", "on_any_turn_end", "on_attacked"):
        def contextual(label):
            return label + {"on_turn_early": " · résolution précoce",
                            "on_turn_late": " · résolution tardive"}.get(trigger, "")
        if rel in ("ally", "enemy"):
            subject = ("d’un allié" if rel == "ally" else "d’un ennemi")
            if owner_ok is True and rel == "ally":
                subject = "d’un allié ou du personnage"
            if trigger in ("on_turn_end", "on_any_turn_end"):
                return "À la fin du tour " + subject
            if trigger == "on_attacked":
                return "Quand " + ("un allié" if rel == "ally" else "un ennemi") + " subit une attaque"
            return contextual(("À la mort " if trigger == "on_death" else "Au tour ") + subject)
        if rel == "self":
            if trigger == "on_attacked":
                return "Quand le personnage subit une attaque"
            if trigger in ("on_turn_end", "on_any_turn_end"):
                return "À la fin du tour du personnage"
            return contextual("À la mort du personnage" if trigger == "on_death" else "Au tour du personnage")
    if trigger == "below_health":
        value = (execution.get("values") or {}).get("execValue", {}).get("maxLevelValue")
        if isinstance(value, (int, float)):
            return ("Au premier passage sous " if tracked else "Sous ") + f"{value:g} % de vie"
    return TRIGGER_LABELS.get(trigger)


def enrich_presentation(presentation, projected, raw_operations, contexts):
    """Attach the same source-backed summaries to ability branches and items."""
    occurrences = presentation.get("occurrences", {})
    for phase in presentation.get("playerPhases", []):
        for branch in phase.get("branches", []):
            refs = branch.get("occurrenceRefs", [])
            context_ids = [occurrences[ref].get("contextId") for ref in refs if ref in occurrences]
            if not context_ids or len(set(context_ids)) != 1:
                continue
            context_id = context_ids[0]
            trigger = next((projected[op].get("trigger")
                            for ref in refs if ref in occurrences
                            for op in occurrences[ref].get("operationIds", [])
                            if op in projected and projected[op].get("trigger")), None)
            if trigger:
                branch["label"] = trigger
        for item in phase.get("playerItems", []):
            ids = item.get("evidence", {}).get("operationIds", [])
            if len(ids) != 1 or ids[0] not in projected:
                continue
            op = projected[ids[0]]
            raw = raw_operations[ids[0]]
            effect = op.get("effect") or {}
            if effect.get("internal"):
                item["internalMarker"] = True
                continue
            context_id = raw.get("contextId")
            item["triggerContext"] = {"id": context_id, "label": op.get("trigger"),
                                      "modes": op.get("modes", [])}
            if op.get("kind") == "effect_apply" and effect.get("label"):
                target = op.get("target") or ""
                if target.startswith("un "):
                    item["text"] = f"Applique {effect['label']} à {target}"
            elif op.get("kind") == "turn_meter_modify":
                meter = op.get("turnMeter") or {}
                amount = (meter.get("baseValuePct"))
                if meter.get("direction") in ("increase", "decrease") and type(amount) in (int, float):
                    verb = "Augmente" if meter["direction"] == "increase" else "Réduit"
                    item["text"] = f"{verb} la jauge de vitesse de {abs(amount):g} %"
                    if meter.get("recipient") == "ally_side":
                        item["text"] += " · camp allié"
            elif op.get("kind") == "effect_duration_modify":
                metrics = raw.get("metrics") or {}
                delta = (metrics.get("delta") or {}).get("maxLevelValue")
                cap = (metrics.get("maxDuration") or {}).get("maxLevelValue")
                add = ((raw.get("flags") or {}).get("addIfMissing") or {}).get("value")
                category = (raw.get("selector") or {}).get("category")
                if effect.get("label") and type(delta) in (int, float):
                    if add and delta > 0:
                        item["text"] = f"Ajoute {delta:g} à la durée de {effect['label']}"
                        if type(cap) in (int, float):
                            item["text"] += f", jusqu’à {cap:g}"
                    elif delta < 0:
                        item["text"] = f"Réduit la durée de {effect['label']} de {abs(delta):g}"
                elif delta is not None and delta < 0 and category in ("buff", "debuff"):
                    category = "bénéfiques" if category == "buff" else "nuisibles"
                    item["text"] = f"Réduit de {abs(delta):g} la durée des effets {category}"
    return presentation
