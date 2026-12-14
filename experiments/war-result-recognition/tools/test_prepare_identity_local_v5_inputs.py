#!/usr/bin/env python3
"""Small protocol/parser checks for private identity input preparation."""
import importlib.util
from pathlib import Path
import unittest

MODULE_PATH = Path(__file__).with_name("prepare_identity_local_v5_inputs.py")
SPEC = importlib.util.spec_from_file_location("prepare_identity_local_v5_inputs", MODULE_PATH)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class CropProtocolTests(unittest.TestCase):
    def test_manifest_protocol_preserves_exact_rectangle(self):
        rect = (710, 258, 1140, 300)
        self.assertEqual(MODULE.crop_bounds(rect, 0, (1536, 710), "manifest"), rect)

    def test_v5_fixed_protocol_exposes_its_fixed_y_geometry(self):
        self.assertEqual(
            MODULE.crop_bounds((710, 258, 1140, 300), 0, (1536, 710), "v5-fixed"),
            (710, 264, 1220, 314),
        )

    def test_horizontal_ablation_changes_only_right_edge(self):
        historical = (710, 258, 1140, 300)
        self.assertEqual(
            MODULE.crop_bounds(historical, 0, (1536, 710), "history-horizontal"),
            (710, 258, 1220, 300),
        )

    def test_vertical_ablation_preserves_manifest_width(self):
        historical = (710, 258, 1140, 300)
        self.assertEqual(
            MODULE.crop_bounds(historical, 0, (1536, 710), "history-vertical"),
            (710, 250, 1140, 308),
        )

    def test_expanded_protocol_contains_manifest_rectangle(self):
        historical = (710, 258, 1140, 300)
        expanded = MODULE.crop_bounds(historical, 0, (1536, 710), "expanded-history")
        self.assertEqual(expanded, (710, 250, 1220, 308))
        self.assertLessEqual(expanded[0], historical[0])
        self.assertLessEqual(expanded[1], historical[1])
        self.assertGreaterEqual(expanded[2], historical[2])
        self.assertGreaterEqual(expanded[3], historical[3])

    def test_vertical_padding_clamps_at_image_edges(self):
        self.assertEqual(
            MODULE.crop_bounds((5, 3, 435, 45), 0, (1536, 710), "history-vertical"),
            (5, 0, 435, 53),
        )

    def test_unknown_protocol_fails_closed(self):
        with self.assertRaises(ValueError):
            MODULE.crop_bounds((0, 0, 430, 42), 0, (1536, 710), "guessed")


class TesseractTsvTests(unittest.TestCase):
    def test_raw_text_keeps_quotes_and_tab_remainder(self):
        tsv = (
            "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n"
            "5\t1\t1\t1\t1\t1\t4\t10\t200\t20\t88.5\t+:\"Green\tSTAR\n"
        )
        rows = MODULE.parse_tsv_word_rows(tsv)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["text"], '+:"Green\tSTAR')
        self.assertEqual(rows[0]["bbox"], {"x0": 4, "y0": 10, "x1": 204, "y1": 30})

    def test_negative_confidence_is_omitted(self):
        tsv = (
            "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n"
            "5\t1\t1\t1\t1\t1\t4\t10\t200\t20\t-1\tignored\n"
        )
        self.assertEqual(MODULE.parse_tsv_word_rows(tsv), [])


if __name__ == "__main__":
    unittest.main()
