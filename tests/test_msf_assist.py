import copy
import json
from pathlib import Path
import tempfile
import unittest

from scripts.msf_capabilities_parser.parser import parse_sources
from scripts.msf_capabilities_normalizer.normalizer import (
    _assist_stat_direction, normalize_mechanics,
)
from scripts.msf_capabilities_explorer_builder.builder import (
    _assist_text_alignment, _group_associated_assist_operations, _mechanic_facet_spec,
)


class AssistTests(unittest.TestCase):
    def test_progressions_do_not_turn_zero_or_mixed_values_into_modifiers(self):
        for value, expected in (([0, 0], "zero"), ([0, -50, -100], "decrease"),
                                ([0, 25], "increase"), ([20, -20], "unresolved"),
                                (["100"], "unresolved"), (True, "unresolved")):
            self.assertEqual(_assist_stat_direction(value), expected)

    def test_source_actions_and_stats_remain_traceable(self):
        fixtures = Path(__file__).parent / "fixtures/msf_capabilities"
        source = json.loads((fixtures / "characters.json").read_text())
        actor = source["Data"]["Zeta"]
        condition = {"relationship": "enemy", "count": {"if": "less", "than": 1},
                     "count_filter": {"relationship": "ally", "target": {"procs": ["AccuracyDown"]}}}
        actor["dynamic_stats"] = [
            {"stat": stat, "delta": [0, -50, -100], "apply_if": copy.deepcopy(condition)}
            for stat in ("assist_attack_pct", "assist_nonattack_pct")
        ] + [{"stat": "assist_attack_pct", "delta": [0, 0]}]
        actor["basic"]["actions"] += [
            {"action": "heal", "heal_pct": 5, "assist": {}},
            {"action": "heal", "heal_pct": 5, "counter": True,
             "assist": {"active": [{"assist_call_pct": [0, 50, 100],
                                     "filter": {"character": ["Ally"]}}], "limit": 1,
                        "passive_assist": "nonattack"}},
            {"action": "heal", "heal_pct": 5, "assist": {"passive_assist": "none"}},
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "characters.json"
            path.write_text(json.dumps(source))
            parsed = parse_sources(path, fixtures / "procs.json")
            snapshot = copy.deepcopy(parsed)
            normalized = normalize_mechanics(parsed)
        self.assertEqual(parsed, snapshot)
        ops = [op for op in normalized["operations"] if op.get("mechanicFamily") == "assist"]
        self.assertEqual(len(ops), 4)
        stats = [op for op in ops if op["assist"]["type"] == "decrease"]
        self.assertEqual({op["assist"]["context"] for op in stats}, {"attack", "nonattack"})
        for op in stats:
            self.assertEqual(op["metrics"]["delta"]["values"], [0, -50, -100])
            self.assertEqual(op["conditions"][0]["raw"], condition)
            self.assertIn("/dynamic_stats/", op["source"]["valuePointer"])
        call = next(op for op in ops if op["kind"] == "assist_call")
        self.assertEqual(call["metrics"]["chancePct"]["values"], [0, 50, 100])
        self.assertFalse(call["target"]["present"])
        self.assertEqual(call["assist"]["eligibilityFilter"], {"character": ["Ally"]})
        marker = next(op for op in ops if op["kind"] == "assist_eligibility")
        self.assertEqual(marker["assist"]["type"], "eligibility")

    def test_text_alignment_is_unique_and_never_creates_operations(self):
        raw = {"assist": {"type": "decrease"}, "source": {"actionPointer": "/Data/X/dynamic_stats/0"}}
        passive = {"id": "p", "officialText": "Sans Aveuglement, réduit les chances d’appui des ennemis.",
                   "officialTextSource": {"pointer": "/p"}}
        self.assertEqual(_assist_text_alignment(raw, [passive])["level"], "aligned_medium")
        self.assertIsNone(_assist_text_alignment(raw, [passive, dict(passive, id="q")]))
        self.assertIsNone(_assist_text_alignment(raw, [{"id": "p", "officialText": "Attaque."}]))

    def test_grouping_requires_identical_conditions_and_keeps_operations(self):
        def operation(context, value):
            return {"id": context, "assist": {"type": "decrease", "context": context,
                    "sourceEntry": {"stat": context, "delta": [value], "apply_if": {"mode": "AVA"}}},
                    "source": {"actionPointer": "/Data/X/dynamic_stats/" + context},
                    "abilityAssociation": {"text": "Même texte"}}
        a, b = operation("attack", -100), operation("nonattack", -100)
        grouped = _group_associated_assist_operations([a, b])
        self.assertEqual(len(grouped), 1)
        self.assertEqual(len(grouped[0]["operations"]), 2)
        b["assist"]["sourceEntry"]["delta"] = [-50]
        self.assertEqual(len(_group_associated_assist_operations([a, b])), 2)
        self.assertEqual(_mechanic_facet_spec("action-assist", a)["id"], "assist_decrease")


if __name__ == "__main__":
    unittest.main()
