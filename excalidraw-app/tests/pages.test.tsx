import React from "react";
import { CaptureUpdateAction, Excalidraw } from "@excalidraw/excalidraw";
import { newPage } from "@excalidraw/element/pages";
import { syncInvalidIndices } from "@excalidraw/element";
import { API } from "@excalidraw/excalidraw/tests/helpers/api";
import { act, render } from "@excalidraw/excalidraw/tests/test-utils";

import { LocalData } from "../data/LocalData";
import { importFromLocalStorage } from "../data/localStorage";
import { mergePages, sharedScene, documentVersion } from "../data/pages";

const { h } = window;

it("merges edits by page, preserves the viewer's page and handles remote deletion", async () => {
  await render(<Excalidraw />);
  const first = newPage("a", "A", 0);
  const second = newPage("b", "B", 1);
  const local = syncInvalidIndices([
    API.createElement({ type: "rectangle", id: "local" }),
  ]);
  const remote = syncInvalidIndices([
    API.createElement({ type: "ellipse", id: "remote" }),
  ]);
  act(() =>
    h.app.updateScene({
      elements: local,
      appState: { activePageId: "a", pages: [first, second] },
      captureUpdate: CaptureUpdateAction.NEVER,
    }),
  );
  const peer = sharedScene(
    remote,
    {
      activePageId: "b",
      pages: [first, { ...second, name: "Renamed", version: 2 }],
      deletedPageIds: [],
    },
    (els) => els,
  );
  const merged = mergePages(local, h.state, peer);
  expect(merged.appState.activePageId).toBe("a");
  expect(merged.elements[0].id).toBe("local");
  expect(merged.appState.pages[1].name).toBe("Renamed");
  expect(merged.appState.pages[1].elements[0].id).toBe("remote");
  expect(documentVersion(merged.elements, merged.appState)).toEqual(
    documentVersion(remote, {
      activePageId: "b",
      pages: [
        { ...first, elements: local },
        { ...second, version: 2 },
      ],
      deletedPageIds: [],
    }),
  );
  act(() =>
    h.app.updateScene({ ...merged, captureUpdate: CaptureUpdateAction.NEVER }),
  );
  LocalData.save(h.elements, h.state, {}, () => {});
  LocalData.flushSave();
  const saved = importFromLocalStorage();
  expect(saved.appState?.activePageId).toBe("a");
  expect(saved.elements[0].id).toBe("local");
  expect(saved.appState?.pages[1].elements[0].id).toBe("remote");
  API.setAppState({ selectedElementIds: { local: true } });
  const deletion = mergePages(local, h.state, {
    elements: [],
    appState: { activePageId: "b", pages: [second], deletedPageIds: ["a"] },
  });
  act(() =>
    h.app.updateScene({
      ...deletion,
      captureUpdate: CaptureUpdateAction.NEVER,
    }),
  );
  expect(h.state.activePageId).toBe("b");
  expect(h.state.selectedElementIds).toEqual({});
  expect(h.elements[0].id).toBe("remote");
  expect(
    mergePages(deletion.elements, h.state, peer).appState.pages,
  ).toHaveLength(1);
});
