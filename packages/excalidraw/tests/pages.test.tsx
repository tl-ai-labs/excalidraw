import React from "react";

import { CLASSES, KEYS } from "@excalidraw/common";
import {
  DEFAULT_PAGE_ID,
  DEFAULT_PAGE_NAME,
  newElement,
} from "@excalidraw/element";

import {
  Excalidraw,
  exportScene,
  loadFromBlob,
  serializeAsJSON,
} from "../index";
import { prepareElementsForExport } from "../data";

import { API } from "./helpers/api";
import { Keyboard, Pointer, UI } from "./helpers/ui";
import {
  act,
  assertSelectedElements,
  fireEvent,
  render,
  waitFor,
} from "./test-utils";

import type { NormalizedZoomValue } from "../types";

const { h } = window;
const mouse = new Pointer("mouse");

describe("pages", () => {
  beforeEach(async () => {
    await render(<Excalidraw handleKeyboardGlobally />);
  });

  it("creates, switches, renames, reorders, and deletes pages via the tab bar", () => {
    const { container } = h.app.excalidrawContainerValue;
    expect(h.state.pages).toHaveLength(1);
    expect(h.state.pages[0].name).toBe(DEFAULT_PAGE_NAME);
    expect(h.state.activePageId).toBe(DEFAULT_PAGE_ID);

    // Cannot delete the last remaining page
    expect(
      container?.querySelector(
        `[data-testid="delete-page-${DEFAULT_PAGE_ID}"]`,
      ),
    ).toBeNull();

    // Add a second page via the "+" button
    const addBtn = container!.querySelector<HTMLButtonElement>(
      `[data-testid="add-page-button"]`,
    )!;
    expect(addBtn).not.toBeNull();
    fireEvent.click(addBtn);

    expect(h.state.pages).toHaveLength(2);
    const page1 = h.state.pages[0];
    const page2 = h.state.pages[1];
    expect(page2.name).toBe("Page 2");
    expect(h.state.activePageId).toBe(page2.id);

    // Rename Page 1 to "SDK flow" via double-click + Enter
    const page1Tab = container!.querySelector<HTMLElement>(
      `[data-testid="page-tab-${page1.id}"]`,
    )!;
    fireEvent.doubleClick(page1Tab);
    const renameInput1 = container!.querySelector<HTMLInputElement>(
      `[data-testid="page-rename-input"]`,
    )!;
    expect(renameInput1).not.toBeNull();
    fireEvent.change(renameInput1, { target: { value: "SDK flow" } });
    fireEvent.keyDown(renameInput1, { key: KEYS.ENTER });
    expect(h.state.pages[0].name).toBe("SDK flow");

    // Rename Page 2 to "Data pipeline"
    const page2Tab = container!.querySelector<HTMLElement>(
      `[data-testid="page-tab-${page2.id}"]`,
    )!;
    fireEvent.doubleClick(page2Tab);
    const renameInput2 = container!.querySelector<HTMLInputElement>(
      `[data-testid="page-rename-input"]`,
    )!;
    fireEvent.change(renameInput2, { target: { value: "Data pipeline" } });
    fireEvent.keyDown(renameInput2, { key: KEYS.ENTER });
    expect(h.state.pages[1].name).toBe("Data pipeline");

    // Switch back to Page 1 by clicking its tab
    fireEvent.click(page1Tab);
    expect(h.state.activePageId).toBe(page1.id);

    // Reorder: move Page 2 before Page 1
    act(() => {
      h.app.reorderPages(1, 0);
    });
    expect(h.state.pages.map((p) => p.name)).toEqual([
      "Data pipeline",
      "SDK flow",
    ]);
    // Active page id stays on "SDK flow"
    expect(h.state.activePageId).toBe(page1.id);

    // Delete "SDK flow" via its delete button
    const deleteBtn = container!.querySelector<HTMLButtonElement>(
      `[data-testid="delete-page-${page1.id}"]`,
    )!;
    expect(deleteBtn).not.toBeNull();
    fireEvent.click(deleteBtn);

    expect(h.state.pages).toHaveLength(1);
    expect(h.state.pages[0].id).toBe(page2.id);
    expect(h.state.activePageId).toBe(page2.id);

    // Cannot delete the final remaining page even via API
    act(() => {
      h.app.deletePage(page2.id);
    });
    expect(h.state.pages).toHaveLength(1);
  });

  it("renders and selects only the active page's elements", () => {
    const page1Id = h.state.activePageId;

    // Draw a rectangle on Page 1 at (100, 100) -> (200, 200)
    UI.clickTool("rectangle");
    mouse.downAt(100, 100);
    mouse.moveTo(200, 200);
    mouse.upAt(200, 200);

    expect(h.app.getSceneElements()).toHaveLength(1);
    const page1Rect = h.app.getSceneElements()[0];

    // Create Page 2 and switch to it
    let page2Id = "";
    act(() => {
      page2Id = h.app.addPage("Page 2").id;
    });
    expect(h.state.activePageId).toBe(page2Id);

    // Page 2 starts empty; Page 1's rect is not in active scene elements
    expect(h.app.getSceneElements()).toHaveLength(0);
    expect(h.app.getAllSceneElements()).toHaveLength(1);

    // Clicking where Page 1's rect sits does NOT select it on Page 2
    UI.clickTool("selection");
    mouse.clickAt(150, 150);
    assertSelectedElements();

    // Draw an ellipse on Page 2 at (300, 300) -> (400, 400)
    UI.clickTool("ellipse");
    mouse.downAt(300, 300);
    mouse.moveTo(400, 400);
    mouse.upAt(400, 400);

    expect(h.app.getSceneElements()).toHaveLength(1);
    const page2Ellipse = h.app.getSceneElements()[0];
    expect(page2Ellipse.id).not.toBe(page1Rect.id);
    expect(page2Ellipse.pageId).toBe(page2Id);

    // Ctrl+A on Page 2 selects ONLY Page 2's ellipse
    Keyboard.withModifierKeys({ ctrl: true }, () => {
      Keyboard.keyPress(KEYS.A);
    });
    assertSelectedElements(page2Ellipse.id);

    // Switch back to Page 1 -> only Page 1's rect is visible and selectable
    act(() => {
      h.app.switchPage(page1Id);
    });
    expect(h.app.getSceneElements().map((el) => el.id)).toEqual([page1Rect.id]);

    Keyboard.withModifierKeys({ ctrl: true }, () => {
      Keyboard.keyPress(KEYS.A);
    });
    assertSelectedElements(page1Rect.id);
  });

  it("preserves each page's own viewport (scrollX, scrollY, zoom)", () => {
    const page1Id = h.state.activePageId;

    API.setAppState({
      scrollX: 120,
      scrollY: -80,
      zoom: { value: 1.5 as NormalizedZoomValue },
    });

    let page2Id = "";
    act(() => {
      page2Id = h.app.addPage("Page 2").id;
    });

    // New page starts at default viewport
    expect(h.state.scrollX).toBe(0);
    expect(h.state.scrollY).toBe(0);
    expect(h.state.zoom.value).toBe(1);

    API.setAppState({
      scrollX: -300,
      scrollY: 250,
      zoom: { value: 2 as NormalizedZoomValue },
    });

    // Switch back to Page 1 -> restores Page 1's viewport
    act(() => {
      h.app.switchPage(page1Id);
    });
    expect(h.state.scrollX).toBe(120);
    expect(h.state.scrollY).toBe(-80);
    expect(h.state.zoom.value).toBe(1.5);

    // Switch to Page 2 -> restores Page 2's viewport
    act(() => {
      h.app.switchPage(page2Id);
    });
    expect(h.state.scrollX).toBe(-300);
    expect(h.state.scrollY).toBe(250);
    expect(h.state.zoom.value).toBe(2);
  });

  it("scopes undo and redo to the active page", () => {
    const page1Id = h.state.activePageId;

    // Draw a rectangle on Page 1
    UI.clickTool("rectangle");
    mouse.downAt(50, 50);
    mouse.moveTo(150, 150);
    mouse.upAt(150, 150);
    expect(h.app.getSceneElements()).toHaveLength(1);
    const page1RectId = h.app.getSceneElements()[0].id;

    // Create Page 2 and draw an ellipse
    act(() => {
      h.app.addPage("Page 2");
    });
    UI.clickTool("ellipse");
    mouse.downAt(200, 200);
    mouse.moveTo(300, 300);
    mouse.upAt(300, 300);
    expect(h.app.getSceneElements()).toHaveLength(1);

    // Undo on Page 2 removes the ellipse
    Keyboard.withModifierKeys({ ctrl: true }, () => {
      Keyboard.keyPress(KEYS.Z);
    });
    expect(h.app.getSceneElements()).toHaveLength(0);

    // A second Undo on Page 2 stays on Page 2 and does NOT touch Page 1
    const page2Id = h.state.activePageId;
    Keyboard.withModifierKeys({ ctrl: true }, () => {
      Keyboard.keyPress(KEYS.Z);
    });
    expect(h.state.activePageId).toBe(page2Id);

    // Switch back to Page 1 -> Page 1's rectangle is still intact
    act(() => {
      h.app.switchPage(page1Id);
    });
    expect(h.app.getSceneElements().map((el) => el.id)).toEqual([page1RectId]);

    // Undo on Page 1 removes Page 1's rectangle
    Keyboard.withModifierKeys({ ctrl: true }, () => {
      Keyboard.keyPress(KEYS.Z);
    });
    expect(h.app.getSceneElements()).toHaveLength(0);

    // Redo on Page 1 restores Page 1's rectangle
    Keyboard.withModifierKeys({ ctrl: true, shift: true }, () => {
      Keyboard.keyPress(KEYS.Z);
    });
    expect(h.app.getSceneElements().map((el) => el.id)).toEqual([page1RectId]);
  });

  it("exports only the active page's elements while saving all pages to JSON", async () => {
    const page1Id = h.state.activePageId;

    // Draw a rectangle on Page 1
    UI.clickTool("rectangle");
    mouse.downAt(10, 10);
    mouse.moveTo(110, 110);
    mouse.upAt(110, 110);
    const page1Rect = h.app.getSceneElements()[0];

    // Add Page 2 and draw an ellipse
    let page2Id = "";
    act(() => {
      page2Id = h.app.addPage("Data pipeline").id;
    });
    UI.clickTool("ellipse");
    mouse.downAt(20, 20);
    mouse.moveTo(120, 120);
    mouse.upAt(120, 120);
    const page2Ellipse = h.app.getSceneElements()[0];

    const allElements = h.app.getSceneElementsIncludingDeleted();
    expect(allElements).toHaveLength(2);

    // prepareElementsForExport on Page 2 contains only Page 2's ellipse
    const { exportedElements } = prepareElementsForExport(
      allElements,
      h.state,
      false,
    );
    expect(exportedElements.map((el) => el.id)).toEqual([page2Ellipse.id]);

    // exportScene SVG with embedScene embeds only Page 2's ellipse
    const svg = await exportScene({
      type: "svg",
      data: {
        elements: h.app.getAllSceneElements(),
        appState: h.state,
        files: {},
      },
      config: { embedScene: true },
    });
    const svgText = svg.outerHTML;
    expect(svgText).toContain("<svg");
    const loadedFromSvg = await loadFromBlob(
      new Blob([svgText], { type: "image/svg+xml" }),
      null,
      null,
    );
    expect(loadedFromSvg.elements.map((el) => el.id)).toEqual([
      page2Ellipse.id,
    ]);

    // serializeAsJSON saves ALL pages and ALL elements in one file
    const json = serializeAsJSON(allElements, h.state, {}, "local");
    const restored = await loadFromBlob(
      new Blob([json], { type: "application/json" }),
      null,
      null,
    );
    expect(restored.elements.map((el) => el.id).sort()).toEqual(
      [page1Rect.id, page2Ellipse.id].sort(),
    );
    expect(restored.appState.pages.map((p) => p.id)).toEqual([
      page1Id,
      page2Id,
    ]);
    expect(restored.appState.activePageId).toBe(page2Id);
  });

  it("restores a legacy file (no pages metadata, no pageId) onto one default page", async () => {
    // First create multiple pages in the current editor to ensure legacy load doesn't inherit them
    act(() => {
      h.app.addPage("Extra page");
    });
    expect(h.state.pages).toHaveLength(2);

    const legacyRect = newElement({
      type: "rectangle",
      x: 50,
      y: 60,
      width: 120,
      height: 80,
    });
    const legacyFile = JSON.stringify({
      type: "excalidraw",
      version: 2,
      source: "https://excalidraw.com",
      elements: [legacyRect],
      appState: {
        viewBackgroundColor: "#ffffff",
      },
    });

    const restored = await loadFromBlob(
      new Blob([legacyFile], { type: "application/json" }),
      h.state,
      null,
    );

    expect(restored.appState.pages).toHaveLength(1);
    expect(restored.appState.pages[0].id).toBe(DEFAULT_PAGE_ID);
    expect(restored.appState.pages[0].name).toBe(DEFAULT_PAGE_NAME);
    expect(restored.appState.activePageId).toBe(DEFAULT_PAGE_ID);
    expect(restored.elements).toHaveLength(1);
    expect(restored.elements[0].id).toBe(legacyRect.id);

    // Loading into the editor puts the legacy element on the single default page
    act(() => {
      h.app.updateScene({
        elements: restored.elements,
        appState: restored.appState,
      });
    });
    expect(h.state.pages).toHaveLength(1);
    expect(h.app.getSceneElements().map((el) => el.id)).toEqual([
      legacyRect.id,
    ]);
  });

  it("searches across pages and switches to the match's page", async () => {
    const page1Id = h.state.activePageId;
    const textOnPage1 = API.createElement({
      type: "text",
      text: "Alpha node",
      x: 0,
      y: 0,
    });

    let page2Id = "";
    act(() => {
      page2Id = h.app.addPage("Data pipeline").id;
    });
    const textOnPage2 = API.createElement({
      type: "text",
      text: "Beta pipeline",
      x: 100,
      y: 100,
      pageId: page2Id,
    });

    act(() => {
      h.app.updateScene({
        elements: [textOnPage1, textOnPage2],
      });
      h.app.switchPage(page1Id);
    });
    expect(h.state.activePageId).toBe(page1Id);

    // Mock scrollIntoView for jsdom
    window.HTMLElement.prototype.scrollIntoView = jest.fn();

    // Open search with Cmd/Ctrl+F while on Page 1
    Keyboard.withModifierKeys({ ctrl: true }, () => {
      Keyboard.keyPress(KEYS.F);
    });

    const searchInput =
      h.app.excalidrawContainerValue.container?.querySelector<HTMLInputElement>(
        `.${CLASSES.SEARCH_MENU_INPUT_WRAPPER} input`,
      )!;
    expect(searchInput).not.toBeNull();

    fireEvent.change(searchInput, { target: { value: "Beta" } });

    await waitFor(() => {
      const resultItem =
        h.app.excalidrawContainerValue.container?.querySelector(
          ".layer-ui__result-item",
        );
      expect(resultItem).not.toBeNull();
      expect(resultItem?.textContent).toContain("Data pipeline");
    });

    // Clicking the match switches to Page 2
    const resultItem =
      h.app.excalidrawContainerValue.container!.querySelector<HTMLElement>(
        ".layer-ui__result-item",
      )!;
    fireEvent.click(resultItem);

    await waitFor(() => {
      expect(h.state.activePageId).toBe(page2Id);
    });
  });

  it("stamps active pageId when inserting library/pasted elements", () => {
    let page2Id = "";
    act(() => {
      page2Id = h.app.addPage("Page 2").id;
    });

    const libRect = API.createElement({
      type: "rectangle",
      x: 0,
      y: 0,
      width: 100,
      height: 100,
    });

    act(() => {
      h.app.addElementsFromPasteOrLibrary({
        elements: [libRect],
        position: "center",
        files: null,
      });
    });

    expect(h.app.getSceneElements()).toHaveLength(1);
    expect(h.app.getSceneElements()[0].pageId).toBe(page2Id);
  });
});
