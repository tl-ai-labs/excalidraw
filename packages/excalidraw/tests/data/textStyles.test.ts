import { syncInvalidIndices } from "@excalidraw/element";

import type { OrderedExcalidrawElement } from "@excalidraw/element/types";

import { serializeAsJSON } from "../../data/json";
import { reconcileElements } from "../../data/reconcile";
import { restoreElements } from "../../data/restore";
import { textFixture } from "../fixtures/elementFixture";

import type { RemoteExcalidrawElement } from "../../data/reconcile";
import type { AppState } from "../../types";

const red = {
  kind: "color",
  start: 0,
  end: 8,
  value: "#ff0000",
  version: 2,
} as const;
const [indexed] = syncInvalidIndices([{ ...textFixture }]);
const base = { ...indexed, version: 2 };
if (base.type !== "text") {
  throw new Error("Expected text");
}
const styled = { ...base, versionNonce: 1, textStyles: [red] };

it("restores legacy text and round trips styled text", () => {
  expect(restoreElements([base], null)[0]).not.toHaveProperty("textStyles");
  expect(
    restoreElements(
      JSON.parse(serializeAsJSON([styled], {}, {}, "local")).elements,
      null,
    )[0],
  ).toMatchObject({ textStyles: [red] });
});

it("converges on concurrent typing and formatting in either order", () => {
  const typed = {
    ...base,
    versionNonce: 2,
    text: "new original text",
    originalText: "new original text",
  };
  const merge = (
    left: OrderedExcalidrawElement,
    right: OrderedExcalidrawElement,
  ) =>
    reconcileElements(
      [left],
      [right as RemoteExcalidrawElement],
      {} as AppState,
    )[0];
  const merged = merge(typed, styled);
  expect(merged).toMatchObject({
    originalText: typed.originalText,
    textStyles: [{ ...red, start: 4, end: 12 }],
  });
  expect(merge(styled, typed)).toEqual(merged);
  expect(merge(merged, styled)).toEqual(merged);
});

it("does not reapply a stale formatting operation after undo", () => {
  const undone = { ...base, version: 3, versionNonce: 3 };
  const [merged] = reconcileElements(
    [undone],
    [styled as unknown as RemoteExcalidrawElement],
    {} as AppState,
  );
  expect(merged).toBe(undone);
});

it("merges independent styles even while editing", () => {
  const highlighted = {
    ...base,
    versionNonce: 2,
    textStyles: [{ ...red, kind: "highlight", value: "#ffff00" }],
  } as const;
  const [merged] = reconcileElements(
    [styled],
    [highlighted as unknown as RemoteExcalidrawElement],
    { editingTextElement: styled } as unknown as AppState,
  );
  expect(merged).toMatchObject({
    textStyles: [red, ...highlighted.textStyles],
  });
});
