import { getFontString } from "@excalidraw/common";

import { newTextElement } from "../src/newElement";
import { elementWithCanvasCache } from "../src/renderElement";
import { mutateElement, newElementWith } from "../src/mutateElement";
import {
  getTextRuns,
  layoutTextRuns,
  normalizeTextStyles,
  remapTextStyles,
} from "../src/textStyles";
import { wrapText } from "../src/textWrapping";

const red = {
  kind: "color",
  value: "#ff0000",
  start: 2,
  end: 5,
  version: 2,
} as const;

describe("text styles", () => {
  it("moves across insertions and clips or removes deleted ranges", () => {
    const before = "a cat";
    expect(remapTextStyles([red], before, "a big cat")).toEqual([
      { ...red, start: 6, end: 9 },
    ]);
    expect(remapTextStyles([red], before, "a coat")).toEqual([
      { ...red, end: 6 },
    ]);
    expect(remapTextStyles([red], before, "a t")).toEqual([
      { ...red, start: 2, end: 3 },
    ]);
    expect(remapTextStyles([red], before, "a ")).toEqual([]);
    expect(remapTextStyles([red], before, "a bird")).toEqual([
      { ...red, end: 6 },
    ]);
  });
  it("invalidates the cached bitmap when styling without resizing", () => {
    const label = newTextElement({ x: 0, y: 0, text: "a cat" });
    const invalidate = vi.spyOn(elementWithCanvasCache, "delete");
    try {
      mutateElement(label, new Map(), { textStyles: [red] });
      expect(invalidate).toHaveBeenCalledWith(label);
    } finally {
      invalidate.mockRestore();
    }
  });

  it("uses the cursor for ambiguous repeated characters", () => {
    expect(
      remapTextStyles([red], "aaaaa", "aaaaaa", {
        oldRange: { index: 1, length: 0 },
        newRange: { index: 2, length: 0 },
      }),
    ).toEqual([{ ...red, start: 3, end: 6 }]);
  });
  it("overlays independent colors, including a partial clear", () => {
    const styles = normalizeTextStyles(
      [
        red,
        { ...red, kind: "highlight", value: "#ffff00", start: 0 },
        { ...red, start: 3, end: 4, value: null, version: 3 },
      ],
      5,
    );
    expect(getTextRuns("a cat", styles)).toEqual([
      { text: "a ", highlight: "#ffff00" },
      { text: "c", color: red.value, highlight: "#ffff00" },
      { text: "a", highlight: "#ffff00" },
      { text: "t", color: red.value, highlight: "#ffff00" },
    ]);
  });
  it("keeps offsets across trimmed spaces, soft wraps, hard breaks and font changes", () => {
    const originalText = "Hello   World\nWorld";
    const label = newTextElement({
      x: 0,
      y: 0,
      text: originalText,
      containerId: "box",
      textStyles: [{ ...red, start: 8, end: 13 }],
    });
    for (const width of [30, 80, 200]) {
      const resized = newElementWith(label, {
        fontSize: 32,
        width,
        text: wrapText(
          originalText,
          getFontString({ ...label, fontSize: 32 }),
          width,
        ),
      });
      expect(
        layoutTextRuns(resized)
          .flat()
          .filter((run) => run.color)
          .map((run) => run.text)
          .join(""),
      ).toBe("World");
    }
  });
});
