#!/usr/bin/env python3
"""Synthetic tests for the offline rendering study. Requires NumPy, SciPy, Pillow."""
import importlib.util
import unittest
from pathlib import Path
import numpy as np

spec = importlib.util.spec_from_file_location("render", Path(__file__).with_name("identity-render-sequence-study.py"))
render = importlib.util.module_from_spec(spec)
spec.loader.exec_module(render)


color_spec = importlib.util.spec_from_file_location("color", Path(__file__).with_name("identity-render-color-space-ablation.py"))
color = importlib.util.module_from_spec(color_spec)
color_spec.loader.exec_module(color)


class RenderStudyTests(unittest.TestCase):
    def test_candidates_preserve_unicode_and_bound_search(self):
        candidates = render.hypotheses([{"text": "AΑ"}, {"text": "AA"}], {"A": ["Α"]}, 4)
        self.assertEqual(candidates[:2], ["AΑ", "AA"])
        self.assertLessEqual(len(candidates), 4)

    def test_native_metrics_and_missing_characters(self):
        ref = dict(text="A", font="Ultimus-Test", width=2, height=2, mask=[1, 0, 1, 1],
                   metrics=[2, 2, 0, 2, 3, 1])
        renderer = render.NativeRenderer([dict(references=[ref])])
        mask, spans, missing = renderer.render("A?", "Ultimus-Test")
        self.assertTrue(mask.any())
        self.assertEqual(len(spans), 2)
        self.assertEqual(missing, 1)

    def test_alignment_and_error_slots(self):
        mask = np.array([[0, 1, 1, 0], [1, 1, 0, 0]], dtype=bool)
        self.assertAlmostEqual(render.elastic_alignment(mask, mask), 0)
        self.assertLess(render.elastic_alignment(mask, ~mask), 0)
        self.assertEqual(render.distance("AΑ", "AA"), 1)
        self.assertEqual(len(render.error_positions("AΑ", "AA")), 1)

    def test_space_alignment_and_source_palette(self):
        self.assertEqual(color.space_counts("AB CD", "AB CD"), (1, 0, 0))
        self.assertEqual(color.space_counts("ABCD", "AB CD"), (0, 0, 1))
        pixels = np.array([[255, 0, 0], [0, 0, 255]], dtype=np.uint8)
        self.assertEqual(color.palette_error(pixels, 2), 0)
        self.assertGreater(color.palette_error(pixels, 1), 0)

    def test_shear_does_not_modify_source(self):
        mask = np.array([[1, 0], [1, 1]], dtype=bool)
        copy = mask.copy()
        tilted, spans = render.shear_render(mask, [(0, 2)], 0.22)
        self.assertTrue(np.array_equal(mask, copy))
        self.assertGreaterEqual(tilted.shape[1], mask.shape[1])
        self.assertEqual(len(spans), 1)


if __name__ == "__main__":
    unittest.main()
