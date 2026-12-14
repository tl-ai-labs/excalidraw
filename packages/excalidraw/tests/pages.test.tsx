import React from "react";
import { fireEvent, screen } from "@testing-library/react";
import { CaptureUpdateAction } from "@excalidraw/element";

import { actionSelectAll } from "../actions";
import { decodeSvgBase64Payload, exportScene } from "../scene/export";
import { loadFromBlob } from "../data/blob";
import { Excalidraw } from "../index";
import { serializeAsJSON } from "../data/json";
import { restoreAppState } from "../data/restore";
import { createUndoAction } from "../actions/actionHistory";

import { API } from "./helpers/api";
import { render, act } from "./test-utils";

const { h } = window;
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const tab = (name: string) =>
  fireEvent.click(screen.getByRole("tab", { name }));
const add = (id: string) =>
  act(() =>
    h.app.updateScene({
      elements: [
        API.createElement({
          type: "rectangle",
          id,
          x: 10,
          y: 10,
          width: 50,
          height: 50,
        }),
      ],
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    }),
  );

it("mounts only the active page and keeps its viewport and undo stack", async () => {
  await render(<Excalidraw />);
  add("first");
  API.setAppState({
    width: 800,
    height: 600,
    scrollX: 45,
    selectedElementIds: { first: true },
  });
  click("New page");
  expect(h.elements).toHaveLength(0);
  expect(h.state.selectedElementIds).toEqual({});
  expect(h.state.scrollX).toBe(0);
  expect(h.history.isUndoStackEmpty).toBe(true);
  add("second");
  tab("Page 1");
  expect(h.state.scrollX).toBe(45);
  expect(h.app.scene.getElement("second")).toBeFalsy();
  expect(h.app.visibleElements.map((el) => el.id)).toEqual(["first"]);
  API.executeAction(createUndoAction(h.history));
  expect(h.app.scene.getNonDeletedElements()).toHaveLength(0);
  tab("Page 2");
  expect(h.elements.map((el) => el.id)).toEqual(["second"]);
  API.executeAction(createUndoAction(h.history));
  expect(h.app.scene.getNonDeletedElements()).toHaveLength(0);
});

it("renames, reorders, saves and deletes pages", async () => {
  await render(<Excalidraw />);
  add("first");
  click("New page");
  click("Rename page");
  const input = screen.getByLabelText("Page name");
  fireEvent.change(input, { target: { value: "SDK flow" } });
  fireEvent.keyDown(input, { key: "Enter" });
  click("Move page left");
  expect(screen.getAllByRole("tab")[0].textContent).toBe("SDK flow");
  add("second");
  API.executeAction(actionSelectAll);
  expect(h.state.selectedElementIds).toEqual({ second: true });
  const svg = await exportScene({
    type: "svg",
    data: {
      elements: h.app.scene.getNonDeletedElements(),
      appState: h.state,
      files: {},
    },
    config: { embedScene: true },
  });
  const embedded = JSON.parse(decodeSvgBase64Payload({ svg: svg.outerHTML }));
  expect(embedded.elements).toHaveLength(1);
  expect(embedded.elements[0].id).toBe("second");
  expect(embedded.appState.pages).toBeUndefined();
  API.setAppState({ scrollY: 87 });
  const data = JSON.parse(serializeAsJSON(h.elements, h.state, {}, "local"));
  expect(data.elements.map((el: { id: string }) => el.id)).toEqual(["second"]);
  const restored = restoreAppState(data.appState, null);
  expect(restored.scrollY).toBe(87);
  expect(restored.pages[1].elements[0].id).toBe("first");
  const legacy = await loadFromBlob(
    new Blob([JSON.stringify({ type: "excalidraw", elements: data.elements })]),
    h.state,
    null,
  );
  expect(legacy.appState.pages).toHaveLength(1);
  expect(legacy.appState.activePageId).toBe(legacy.appState.pages[0].id);
  expect(legacy.elements[0].id).toBe("second");
  click("Delete page");
  click("Delete page?");
  expect(h.elements[0].id).toBe("first");
  expect(h.state.pages).toHaveLength(1);
});
