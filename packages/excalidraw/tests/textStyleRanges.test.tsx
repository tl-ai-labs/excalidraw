import { fireEvent } from "@testing-library/react";

import {
  COLOR_PALETTE,
  FONT_FAMILY,
  cloneJSON,
  getFontString,
} from "@excalidraw/common";
import {
  newTextElement,
  syncInvalidIndices,
  wrapText,
} from "@excalidraw/element";

import type {
  ExcalidrawTextElement,
  NonDeletedExcalidrawElement,
  Ordered,
} from "@excalidraw/element/types";

import {
  actionChangeBackgroundColor,
  actionChangeFontFamily,
  actionChangeFontSize,
  actionChangeStrokeColor,
} from "../actions/actionProperties";
import { getDefaultAppState } from "../appState";
import {
  reconcileElements,
  type RemoteExcalidrawElement,
} from "../data/reconcile";
import { restoreElements } from "../data/restore";
import { Excalidraw } from "../index";
import { exportScene } from "../scene/export";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
import { getTextEditor, updateTextEditor } from "./queries/dom";
import { act, render } from "./test-utils";

import type { AppState } from "../types";

const { h } = window;

describe("text style ranges", () => {
  describe("editor colour and highlight controls", () => {
    beforeEach(async () => {
      await render(<Excalidraw handleKeyboardGlobally={true} />);
      API.setElements([]);
    });

    it("applies text colour and highlight to a selected range while editing", async () => {
      const textElement = API.createElement({
        type: "text",
        text: "Bid request timeout 120ms",
        strokeColor: "#1e1e1e",
      });
      API.setElements([textElement]);
      API.setSelectedElements([textElement]);

      Keyboard.keyPress("Enter");
      const editor = await getTextEditor({ waitForEditor: true });
      expect(editor.value).toBe("Bid request timeout 120ms");

      // Select "120ms" (offsets 20..25)
      editor.setSelectionRange(20, 25);

      // Apply red text color to selection
      act(() => {
        h.app.actionManager.executeAction(actionChangeStrokeColor, "ui", {
          color: "#e03131",
        });
      });

      let updated = h.elements[0] as ExcalidrawTextElement;
      expect(updated.strokeColor).toBe("#1e1e1e");
      expect(updated.styleRanges).toEqual([
        { start: 20, end: 25, color: "#e03131" },
      ]);

      // Backdrop preview renders styled spans
      const backdrop = document.querySelector(".excalidraw-wysiwyg-backdrop");
      expect(backdrop).not.toBeNull();
      const spans = backdrop!.querySelectorAll("span");
      expect(Array.from(spans).map((s) => s.textContent)).toEqual([
        "Bid request timeout ",
        "120ms",
      ]);

      // Apply yellow highlight to the same selection
      act(() => {
        h.app.actionManager.executeAction(actionChangeBackgroundColor, "ui", {
          color: "#fff3bf",
        });
      });

      updated = h.elements[0] as ExcalidrawTextElement;
      expect(updated.styleRanges).toEqual([
        {
          start: 20,
          end: 25,
          color: "#e03131",
          backgroundColor: "#fff3bf",
        },
      ]);

      // Clear highlight with transparent while keeping red text color
      act(() => {
        h.app.actionManager.executeAction(actionChangeBackgroundColor, "ui", {
          color: COLOR_PALETTE.transparent,
        });
      });

      updated = h.elements[0] as ExcalidrawTextElement;
      expect(updated.styleRanges).toEqual([
        { start: 20, end: 25, color: "#e03131" },
      ]);

      Keyboard.exitTextEditor(editor);
      updated = h.elements[0] as ExcalidrawTextElement;
      expect(updated.styleRanges).toEqual([
        { start: 20, end: 25, color: "#e03131" },
      ]);
    });

    it("keeps styleRanges aligned across text edits and font changes", async () => {
      const textElement = API.createElement({
        type: "text",
        text: "Bid request timeout 120ms",
        strokeColor: "#1e1e1e",
        styleRanges: [{ start: 20, end: 25, color: "#e03131" }],
      });
      API.setElements([textElement]);
      API.setSelectedElements([textElement]);

      Keyboard.keyPress("Enter");
      const editor = await getTextEditor({ waitForEditor: true });

      // Insert prefix "API " before the styled word
      editor.setSelectionRange(0, 0);
      updateTextEditor(editor, "API Bid request timeout 120ms");
      let updated = h.elements[0] as ExcalidrawTextElement;
      expect(updated.styleRanges).toEqual([
        { start: 24, end: 29, color: "#e03131" },
      ]);
      expect(updated.originalText.slice(24, 29)).toBe("120ms");

      // Delete "request "
      updateTextEditor(editor, "API Bid timeout 120ms");
      updated = h.elements[0] as ExcalidrawTextElement;
      expect(updated.styleRanges).toEqual([
        { start: 16, end: 21, color: "#e03131" },
      ]);
      expect(updated.originalText.slice(16, 21)).toBe("120ms");

      // Change font size and font family while editing
      act(() => {
        h.app.actionManager.executeAction(actionChangeFontSize, "ui", 28);
        h.app.actionManager.executeAction(actionChangeFontFamily, "ui", {
          currentItemFontFamily: FONT_FAMILY.Helvetica,
          currentHoveredFontFamily: null,
        });
      });

      updated = h.elements[0] as ExcalidrawTextElement;
      expect(updated.fontSize).toBe(28);
      expect(updated.fontFamily).toBe(FONT_FAMILY.Helvetica);
      expect(updated.styleRanges).toEqual([
        { start: 16, end: 21, color: "#e03131" },
      ]);

      Keyboard.exitTextEditor(editor);
    });

    it("preserves styleRanges on bound text inside a container", async () => {
      const rect = API.createElement({
        type: "rectangle",
        id: "rect-1",
        width: 140,
        height: 100,
        boundElements: [{ type: "text", id: "bound-text-1" }],
      });
      const boundText = API.createElement({
        type: "text",
        id: "bound-text-1",
        containerId: "rect-1",
        text: "Bid request\ntimeout 120ms",
        originalText: "Bid request timeout 120ms",
        strokeColor: "#1e1e1e",
      });
      API.setElements([rect, boundText]);
      API.setSelectedElements([rect]);

      Keyboard.keyPress("Enter");
      const editor = await getTextEditor({ waitForEditor: true });
      expect(editor.value).toBe("Bid request timeout 120ms");

      // Select "120ms" and highlight yellow
      editor.setSelectionRange(20, 25);
      act(() => {
        h.app.actionManager.executeAction(actionChangeBackgroundColor, "ui", {
          color: "#fff3bf",
        });
      });
      fireEvent.blur(editor);

      const updatedText = h.elements.find(
        (el) => el.id === "bound-text-1",
      ) as ExcalidrawTextElement;
      expect(updatedText.styleRanges).toEqual([
        { start: 20, end: 25, backgroundColor: "#fff3bf" },
      ]);
      expect(updatedText.containerId).toBe("rect-1");
    });
  });

  describe("SVG export", () => {
    it("exports styled text runs as tspans with per-run fill and highlight rects", async () => {
      const textElement = newTextElement({
        x: 0,
        y: 0,
        text: "Bid request timeout 120ms",
        strokeColor: "#1e1e1e",
        styleRanges: [
          {
            start: 20,
            end: 25,
            color: "#e03131",
            backgroundColor: "#fff3bf",
          },
        ],
      });

      const svg = await exportScene({
        type: "svg",
        data: {
          elements: [textElement as NonDeletedExcalidrawElement],
          appState: { viewBackgroundColor: "#ffffff" },
          files: {},
        },
        config: { canvasBackgroundColor: false },
      });

      const tspans = Array.from(svg.querySelectorAll("text tspan"));
      expect(tspans.length).toBe(2);
      expect(tspans[0].textContent).toBe("Bid request timeout ");
      expect(tspans[0].getAttribute("fill")).toBe("#1e1e1e");
      expect(tspans[1].textContent).toBe("120ms");
      expect(tspans[1].getAttribute("fill")).toBe("#e03131");

      // Highlight rect sits in the same <g> before <text>
      const rects = Array.from(svg.querySelectorAll("g rect"));
      expect(rects.length).toBe(1);
      expect(rects[0].getAttribute("fill")).toBe("#fff3bf");
      expect(Number(rects[0].getAttribute("width"))).toBeGreaterThan(0);
      expect(Number(rects[0].getAttribute("height"))).toBeGreaterThan(0);
    });

    it("exports wrapped multi-line styled ranges across lines with aligned tspans", async () => {
      const originalText = "Bid request timeout 120ms";
      const font = getFontString({ fontSize: 20, fontFamily: 1 });
      const wrappedText = wrapText(originalText, font, 120);
      const textElement = newTextElement({
        x: 0,
        y: 0,
        text: wrappedText,
        originalText,
        autoResize: false,
        strokeColor: "#1e1e1e",
        styleRanges: [
          { start: 4, end: 19, color: "#1971c2" }, // "request timeout" across lines 0 & 1
          { start: 20, end: 25, color: "#e03131" }, // "120ms" on line 2
        ],
      });

      const svg = await exportScene({
        type: "svg",
        data: {
          elements: [textElement as NonDeletedExcalidrawElement],
          appState: { viewBackgroundColor: "#ffffff" },
          files: {},
        },
        config: { canvasBackgroundColor: false },
      });

      const textNodes = Array.from(svg.querySelectorAll("text"));
      expect(textNodes.length).toBe(3);

      const line0Tspans = Array.from(textNodes[0].querySelectorAll("tspan"));
      expect(
        line0Tspans.map((t) => [t.textContent, t.getAttribute("fill")]),
      ).toEqual([
        ["Bid ", "#1e1e1e"],
        ["request", "#1971c2"],
      ]);

      const line1Tspans = Array.from(textNodes[1].querySelectorAll("tspan"));
      expect(
        line1Tspans.map((t) => [t.textContent, t.getAttribute("fill")]),
      ).toEqual([["timeout", "#1971c2"]]);

      const line2Tspans = Array.from(textNodes[2].querySelectorAll("tspan"));
      expect(
        line2Tspans.map((t) => [t.textContent, t.getAttribute("fill")]),
      ).toEqual([["120ms", "#e03131"]]);
    });

    it("does not emit tspans for unstyled legacy text elements", async () => {
      const textElement = newTextElement({
        x: 0,
        y: 0,
        text: "Plain text",
        strokeColor: "#1e1e1e",
      });

      const svg = await exportScene({
        type: "svg",
        data: {
          elements: [textElement as NonDeletedExcalidrawElement],
          appState: { viewBackgroundColor: "#ffffff" },
          files: {},
        },
        config: { canvasBackgroundColor: false },
      });

      expect(svg.querySelectorAll("text").length).toBe(1);
      expect(svg.querySelectorAll("text tspan").length).toBe(0);
      expect(svg.querySelector("text")?.textContent).toBe("Plain text");
    });
  });

  describe("restore of legacy and styled text elements", () => {
    it("restores legacy text elements with no styleRanges cleanly", () => {
      const legacyText = {
        type: "text" as const,
        id: "legacy-1",
        x: 0,
        y: 0,
        width: 100,
        height: 25,
        text: "Legacy label",
        fontSize: 20,
        fontFamily: FONT_FAMILY.Excalifont,
      };
      const [restored] = restoreElements([legacyText as any], null);
      expect(restored.type).toBe("text");
      expect((restored as ExcalidrawTextElement).styleRanges).toBeUndefined();
      expect("styleRanges" in restored).toBe(false);
    });

    it("restores and clamps valid styleRanges while dropping malformed entries", () => {
      const styledText = {
        type: "text" as const,
        id: "styled-1",
        x: 0,
        y: 0,
        width: 250,
        height: 25,
        text: "Bid request timeout 120ms",
        originalText: "Bid request timeout 120ms",
        fontSize: 20,
        fontFamily: FONT_FAMILY.Excalifont,
        styleRanges: [
          { start: 20, end: 99, color: "#e03131" },
          { start: 10, end: 5, color: "#1971c2" }, // invalid
          { start: 0, end: 3, backgroundColor: "#fff3bf" },
        ],
      };
      const [restored] = restoreElements([styledText as any], null);
      expect((restored as ExcalidrawTextElement).styleRanges).toEqual([
        { start: 0, end: 3, backgroundColor: "#fff3bf" },
        { start: 20, end: 25, color: "#e03131" },
      ]);
    });
  });

  describe("collaboration reconciliation", () => {
    it("convergently merges concurrent non-overlapping styleRanges from two peers", () => {
      const baseText = syncInvalidIndices([
        API.createElement({
          type: "text",
          id: "collab-text-1",
          text: "Bid request timeout 120ms",
          originalText: "Bid request timeout 120ms",
        }),
      ])[0] as Ordered<ExcalidrawTextElement>;

      const peerA: Ordered<ExcalidrawTextElement> = {
        ...baseText,
        version: 3,
        versionNonce: 10,
        styleRanges: [{ start: 20, end: 25, color: "#e03131" }],
      };
      const peerB: Ordered<ExcalidrawTextElement> = {
        ...baseText,
        version: 3,
        versionNonce: 20,
        styleRanges: [{ start: 0, end: 3, backgroundColor: "#fff3bf" }],
      };

      const appState = getDefaultAppState() as AppState;

      const reconciledOnA = reconcileElements(
        cloneJSON([peerA]),
        cloneJSON([peerB]) as unknown as RemoteExcalidrawElement[],
        appState,
      );
      const reconciledOnB = reconcileElements(
        cloneJSON([peerB]),
        cloneJSON([peerA]) as unknown as RemoteExcalidrawElement[],
        appState,
      );

      const expectedRanges = [
        { start: 0, end: 3, backgroundColor: "#fff3bf" },
        { start: 20, end: 25, color: "#e03131" },
      ];

      expect((reconciledOnA[0] as ExcalidrawTextElement).styleRanges).toEqual(
        expectedRanges,
      );
      expect((reconciledOnB[0] as ExcalidrawTextElement).styleRanges).toEqual(
        expectedRanges,
      );
    });

    it("shifts and preserves styleRanges across concurrent text and style edits", () => {
      const baseText = syncInvalidIndices([
        API.createElement({
          type: "text",
          id: "collab-text-2",
          text: "Bid request timeout 120ms",
          originalText: "Bid request timeout 120ms",
        }),
      ])[0] as Ordered<ExcalidrawTextElement>;

      // Peer A edits text (inserts "API " prefix) — wins tiebreaker (lower nonce)
      const peerA: Ordered<ExcalidrawTextElement> = {
        ...baseText,
        version: 3,
        versionNonce: 10,
        text: "API Bid request timeout 120ms",
        originalText: "API Bid request timeout 120ms",
      };
      // Peer B concurrently highlights "120ms"
      const peerB: Ordered<ExcalidrawTextElement> = {
        ...baseText,
        version: 3,
        versionNonce: 20,
        styleRanges: [{ start: 20, end: 25, color: "#e03131" }],
      };

      const appState = getDefaultAppState() as AppState;

      const reconciledOnA = reconcileElements(
        cloneJSON([peerA]),
        cloneJSON([peerB]) as unknown as RemoteExcalidrawElement[],
        appState,
      );
      const reconciledOnB = reconcileElements(
        cloneJSON([peerB]),
        cloneJSON([peerA]) as unknown as RemoteExcalidrawElement[],
        appState,
      );

      const resultA = reconciledOnA[0] as ExcalidrawTextElement;
      const resultB = reconciledOnB[0] as ExcalidrawTextElement;
      expect(resultA.originalText).toBe("API Bid request timeout 120ms");
      expect(resultA.styleRanges).toEqual([
        { start: 24, end: 29, color: "#e03131" },
      ]);
      expect(resultA.originalText.slice(24, 29)).toBe("120ms");
      expect(resultB.styleRanges).toEqual(resultA.styleRanges);
    });
  });
});
