import unittest
from scripts.msf_capabilities_explorer_builder.semantic import (
    condition_text, target_text, trigger_text,
)


class SemanticTests(unittest.TestCase):
    def test_catalogue_guard_rejects_changed_mechanical_values(self):
        from scripts.qualify_msf_catalogue import assert_mechanical_operations_preserved
        before = {"op": {"id": "op", "kind": "heal_restore", "effect": None, "mechanicIds": ["action-heal"],
                         "metrics": [{"key": "healAmount", "value": 25}]}}
        after = {"op": {"id": "op", "kind": "heal_restore", "effect": None, "mechanicIds": ["action-heal"],
                        "metrics": [{"key": "healAmount", "value": 50}]}}
        with self.assertRaises(AssertionError):
            assert_mechanical_operations_preserved(before, after)

    def test_scoped_absence_and_logic(self):
        expr = {"count": {"if": "less", "than": 1},
                "count_filter": {"relationship": "ally", "target": {"procs": ["AccuracyDown"]}},
                "relationship": "enemy"}
        self.assertIn("Aveuglement", condition_text(expr))
        self.assertIn("pour les ennemis", condition_text(expr))
        self.assertEqual(condition_text({"not": {"owner": {"procs": ["AccuracyDown"]}}}),
                         "Le personnage n’est pas affecté par l’effet Aveuglement")
        self.assertEqual(condition_text({"or": [{"mode": "AVA"}, {"mode": "GRAND_TOURNAMENT"}]}),
                         "(Mode Guerre ou Mode Épreuve)")
        self.assertIsNone(condition_text({"or": [{"mode": "AVA"}, {"unknown": 1}]}))

    def test_target_selection(self):
        self.assertEqual(target_text({"relation": "ally", "type": "random", "limit": 1,
                         "filter": {"and": [{"traits": {"has_any": ["Cosmic"]}}]}}),
                         "un allié cosmique aléatoire")
        self.assertIn("sélection non précisée", target_text({"relation": "ally"}))
        self.assertIn("tous les ennemis", target_text({"relation": "enemy", "type": "all"}))
        self.assertIn("jauge de vitesse la plus faible", target_text(
            {"relation": "ally", "type": "by_least_turn_meter", "limit": 1}))
        self.assertEqual(condition_text({"target": {"procs": ["AccuracyDown"]}}),
                         "La cible a l’effet Aveuglement")
        self.assertIsNone(condition_text({"target": {"procs": ["Stun", "UnknownEffect"]}}))

    def test_negated_context_is_not_a_positive_filter(self):
        from scripts.msf_capabilities_explorer_builder.builder import _condition_modes
        self.assertEqual(_condition_modes([{"expression": {"not": {"mode": "AVA"}}}]), [])

    def test_trigger_scope_and_threshold(self):
        self.assertEqual(trigger_text({"trigger": "on_turn", "triggerFor": {"relationship": "enemy"}}),
                         "Au tour d’un ennemi")
        self.assertEqual(trigger_text({"trigger": "on_death", "triggerFor": {"relationship": "ally", "owner_ok": False}}),
                         "À la mort d’un allié")
        for value in (25, 75):
            execution = {"trigger": "below_health", "values": {"execValue": {"maxLevelValue": value}}}
            self.assertEqual(trigger_text(execution, True), f"Au premier passage sous {value} % de vie")
            self.assertNotIn("premier", trigger_text(execution, False))


if __name__ == "__main__":
    unittest.main()
