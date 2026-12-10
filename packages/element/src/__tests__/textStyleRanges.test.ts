import { getFontString } from "@excalidraw/common";

import {
  alignWrappedLinesToOriginalText,
  applyTextStyleRange,
  getCommonTextStyleInRange,
  getStyledRunsForLine,
  getStyledTextLines,
  getWrappedStyledTextLines,
  mergeTextStyleRanges,
  normalizeTextStyleRanges,
  restoreTextStyleRanges,
  shiftTextStyleRanges,
  updateTextStyleRangesForTextEdit,
} from "../textStyleRanges";
import { wrapText } from "../textWrapping";

import type { TextStyleRange } from "../types";

describe("textStyleRanges model", () => {
  describe("applyTextStyleRange & normalizeTextStyleRanges", () => {
    it("applies color and highlight to sub-ranges and coalesces adjacent identical ranges", () => {
      const text = "Bid request timeout 120ms";
      let ranges = applyTextStyleRange(
        undefined,
        20,
        25,
        { color: "#e03131" },
        text.length,
      );
      expect(ranges).toEqual([{ start: 20, end: 25, color: "#e03131" }]);

      // Add highlight to the same word — both color and backgroundColor coexist
      ranges = applyTextStyleRange(
        ranges,
        20,
        25,
        { backgroundColor: "#fff3bf" },
        text.length,
      );
      expect(ranges).toEqual([
        { start: 20, end: 25, color: "#e03131", backgroundColor: "#fff3bf" },
      ]);

      // Apply adjacent identical style -> coalesces into single range
      const adjacent = applyTextStyleRange(
        [{ start: 0, end: 3, color: "#e03131" }],
        3,
        11,
        { color: "#e03131" },
        text.length,
      );
      expect(adjacent).toEqual([{ start: 0, end: 11, color: "#e03131" }]);
    });

    it("splits partially overlapping ranges cleanly", () => {
      const text = "0123456789";
      const initial: TextStyleRange[] = [
        { start: 2, end: 8, color: "#e03131" },
      ];

      const next = applyTextStyleRange(
        initial,
        5,
        10,
        { backgroundColor: "#fff3bf" },
        text.length,
      );

      expect(next).toEqual([
        { start: 2, end: 5, color: "#e03131" },
        { start: 5, end: 8, color: "#e03131", backgroundColor: "#fff3bf" },
        { start: 8, end: 10, backgroundColor: "#fff3bf" },
      ]);
    });

    it("clears styles with null or transparent and returns undefined when empty", () => {
      const initial: TextStyleRange[] = [
        { start: 0, end: 5, color: "#e03131", backgroundColor: "#fff3bf" },
      ];
      const noBg = applyTextStyleRange(
        initial,
        0,
        5,
        { backgroundColor: "transparent" },
        10,
      );
      expect(noBg).toEqual([{ start: 0, end: 5, color: "#e03131" }]);

      const cleared = applyTextStyleRange(noBg, 0, 5, { color: null }, 10);
      expect(cleared).toBeUndefined();
    });

    it("sanitizes invalid, out-of-bounds, and unsorted ranges in restoreTextStyleRanges", () => {
      expect(restoreTextStyleRanges(undefined, 10)).toBeUndefined();
      expect(restoreTextStyleRanges(null, 10)).toBeUndefined();
      expect(restoreTextStyleRanges([], 10)).toBeUndefined();

      const restored = restoreTextStyleRanges(
        [
          { start: 5, end: 100, color: "#e03131" },
          { start: -5, end: 3, backgroundColor: "#fff3bf" },
          { start: 4, end: 4, color: "#1971c2" }, // empty
          { start: 8, end: 2, color: "#1971c2" }, // inverted
          { start: 0, end: 5, backgroundColor: "transparent" }, // transparent only
          "invalid",
        ],
        10,
      );
      expect(restored).toEqual([
        { start: 0, end: 3, backgroundColor: "#fff3bf" },
        { start: 5, end: 10, color: "#e03131" },
      ]);
    });
  });

  describe("shiftTextStyleRanges & updateTextStyleRangesForTextEdit", () => {
    it("shifts ranges on insertion before, inside, and after a range", () => {
      const ranges: TextStyleRange[] = [
        { start: 4, end: 9, color: "#e03131" }, // "world" in "foo world bar"
      ];

      // Insert before: "hello " at 0 -> range shifts right by 6
      expect(shiftTextStyleRanges(ranges, 0, 0, 6, 19)).toEqual([
        { start: 10, end: 15, color: "#e03131" },
      ]);

      // Insert strictly inside: at index 6, insert 2 chars -> range expands
      expect(shiftTextStyleRanges(ranges, 6, 0, 2, 15)).toEqual([
        { start: 4, end: 11, color: "#e03131" },
      ]);

      // Insert at right boundary (index 9): range does not expand
      expect(shiftTextStyleRanges(ranges, 9, 0, 3, 16)).toEqual([
        { start: 4, end: 9, color: "#e03131" },
      ]);

      // Insert after (index 10): unchanged
      expect(shiftTextStyleRanges(ranges, 10, 0, 3, 16)).toEqual([
        { start: 4, end: 9, color: "#e03131" },
      ]);
    });

    it("shifts, shrinks, and drops ranges on deletion", () => {
      const ranges: TextStyleRange[] = [{ start: 4, end: 9, color: "#e03131" }];

      // Delete before: [0, 4)
      expect(shiftTextStyleRanges(ranges, 0, 4, 0, 9)).toEqual([
        { start: 0, end: 5, color: "#e03131" },
      ]);

      // Delete inside: [5, 7)
      expect(shiftTextStyleRanges(ranges, 5, 2, 0, 11)).toEqual([
        { start: 4, end: 7, color: "#e03131" },
      ]);

      // Left-overlapping delete: [2, 6) -> trims start of range
      expect(shiftTextStyleRanges(ranges, 2, 4, 0, 9)).toEqual([
        { start: 2, end: 5, color: "#e03131" },
      ]);

      // Right-overlapping delete: [7, 11) -> trims end of range
      expect(shiftTextStyleRanges(ranges, 7, 4, 0, 9)).toEqual([
        { start: 4, end: 7, color: "#e03131" },
      ]);

      // Delete covering entire range: [3, 10) -> dropped
      expect(shiftTextStyleRanges(ranges, 3, 7, 0, 6)).toBeUndefined();
    });

    it("tracks edits automatically via updateTextStyleRangesForTextEdit", () => {
      const prev = "Bid request timeout 120ms";
      const ranges: TextStyleRange[] = [
        { start: 20, end: 25, color: "#e03131" }, // "120ms"
      ];

      // Insert prefix
      const afterInsert = "API Bid request timeout 120ms";
      const shiftedInsert = updateTextStyleRangesForTextEdit(
        ranges,
        prev,
        afterInsert,
      );
      expect(shiftedInsert).toEqual([{ start: 24, end: 29, color: "#e03131" }]);
      expect(afterInsert.slice(24, 29)).toBe("120ms");

      // Delete "request "
      const afterDelete = "API Bid timeout 120ms";
      const shiftedDelete = updateTextStyleRangesForTextEdit(
        shiftedInsert,
        afterInsert,
        afterDelete,
      );
      expect(shiftedDelete).toEqual([{ start: 16, end: 21, color: "#e03131" }]);
      expect(afterDelete.slice(16, 21)).toBe("120ms");

      // Edit inside "120ms" -> "1200ms"
      const afterInner = "API Bid timeout 1200ms";
      const shiftedInner = updateTextStyleRangesForTextEdit(
        shiftedDelete,
        afterDelete,
        afterInner,
        19,
      );
      expect(shiftedInner).toEqual([{ start: 16, end: 22, color: "#e03131" }]);
      expect(afterInner.slice(16, 22)).toBe("1200ms");
    });
  });

  describe("wrapping and line alignment", () => {
    it("keeps ranges aligned across soft-wrapped lines and trimmed spaces", () => {
      const originalText = "Bid request timeout 120ms";
      const font = getFontString({ fontSize: 20, fontFamily: 1 });
      // In test env each char is 10px; maxWidth 120 wraps around 12 chars per line
      const wrapped = wrapText(originalText, font, 120);
      expect(wrapped).toBe("Bid request\ntimeout\n120ms");

      const ranges: TextStyleRange[] = [
        { start: 4, end: 19, backgroundColor: "#fff3bf" }, // "request timeout"
        { start: 20, end: 25, color: "#e03131" }, // "120ms"
      ];

      const fromWrapped = getWrappedStyledTextLines(
        originalText,
        font,
        120,
        ranges,
      );
      const fromAligned = getStyledTextLines(wrapped, originalText, ranges);

      expect(fromAligned).toEqual(fromWrapped);
      expect(fromAligned.map((l) => l.runs)).toEqual([
        [
          { text: "Bid ", start: 0, end: 4 },
          { text: "request", start: 4, end: 11, backgroundColor: "#fff3bf" },
        ],
        [{ text: "timeout", start: 12, end: 19, backgroundColor: "#fff3bf" }],
        [{ text: "120ms", start: 20, end: 25, color: "#e03131" }],
      ]);
    });

    it("aligns mid-word soft wraps and hard newlines with empty lines", () => {
      const originalText = "abcdefghij\n\nklmno";
      const wrapped = "abcde\nfghij\n\nklmno";
      const aligned = alignWrappedLinesToOriginalText(wrapped, originalText);

      expect(aligned).toEqual([
        { text: "abcde", start: 0, end: 5 },
        { text: "fghij", start: 5, end: 10 },
        { text: "", start: 11, end: 11 },
        { text: "klmno", start: 12, end: 17 },
      ]);

      const runsLine1 = getStyledRunsForLine(aligned[1], [
        { start: 3, end: 8, color: "#e03131" },
      ]);
      expect(runsLine1).toEqual([
        { text: "fgh", start: 5, end: 8, color: "#e03131" },
        { text: "ij", start: 8, end: 10 },
      ]);
    });
  });

  describe("mergeTextStyleRanges & getCommonTextStyleInRange", () => {
    it("merges non-overlapping ranges and gives precedence to override on overlap", () => {
      const base: TextStyleRange[] = [
        { start: 0, end: 3, backgroundColor: "#fff3bf" },
        { start: 20, end: 25, color: "#1971c2", backgroundColor: "#fff3bf" },
      ];
      const override: TextStyleRange[] = [
        { start: 20, end: 25, color: "#e03131" },
      ];

      expect(mergeTextStyleRanges(base, override, 25)).toEqual([
        { start: 0, end: 3, backgroundColor: "#fff3bf" },
        { start: 20, end: 25, color: "#e03131", backgroundColor: "#fff3bf" },
      ]);
    });

    it("reports common style or null when mixed across a selection", () => {
      const el = {
        strokeColor: "#1e1e1e",
        originalText: "Bid request timeout 120ms",
        styleRanges: normalizeTextStyleRanges(
          [
            {
              start: 20,
              end: 25,
              color: "#e03131",
              backgroundColor: "#fff3bf",
            },
          ],
          25,
        ),
      };

      expect(getCommonTextStyleInRange(el, 20, 25)).toEqual({
        color: "#e03131",
        backgroundColor: "#fff3bf",
      });
      expect(getCommonTextStyleInRange(el, 0, 3)).toEqual({
        color: "#1e1e1e",
        backgroundColor: "transparent",
      });
      expect(getCommonTextStyleInRange(el, 15, 25)).toEqual({
        color: null,
        backgroundColor: null,
      });
    });
  });
});
