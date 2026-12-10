import React from "react";
import tinycolor from "tinycolor2";

import { applyDarkModeFilter, COLOR_PALETTE, THEME } from "@excalidraw/common";
import { CaptureUpdateAction } from "@excalidraw/element";

import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
import { act, fireEvent, GlobalTestState, render, waitFor } from "./test-utils";

const { h } = window;

const mockCanvasPixel = (hexColor: string) => {
  const { r, g, b } = tinycolor(hexColor).toRgb();
  const ctx = h.app.canvas!.getContext("2d")!;
  return vi.spyOn(ctx, "getImageData").mockReturnValue({
    data: new Uint8ClampedArray([r, g, b, 255]),
    width: 1,
    height: 1,
    colorSpace: "srgb",
  } as ImageData);
};

describe("eye dropper", () => {
  beforeAll(() => {
    (global as any).ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  it("keeps the color preview within the editor container", async () => {
    await render(<Excalidraw autoFocus={true} handleKeyboardGlobally={true} />);

    Keyboard.keyPress("i");

    const preview = await waitFor(() => {
      const element =
        GlobalTestState.renderResult.container.querySelector<HTMLDivElement>(
          ".excalidraw-eye-dropper-preview",
        );
      expect(element).not.toBeNull();
      return element!;
    });

    const eyeDropperContainer =
      GlobalTestState.renderResult.container.querySelector<HTMLDivElement>(
        ".excalidraw-eye-dropper-backdrop",
      )!;

    eyeDropperContainer.getBoundingClientRect = () => ({
      left: 100,
      top: 50,
      right: 500,
      bottom: 350,
      width: 400,
      height: 300,
      x: 100,
      y: 50,
      toJSON: () => {},
    });
    Object.defineProperties(preview, {
      offsetWidth: { configurable: true, value: 48 },
      offsetHeight: { configurable: true, value: 48 },
    });

    // This position fits within the viewport, but not within the editor.
    fireEvent.pointerMove(window, { clientX: 480, clientY: 330 });

    expect(preview.style.left).toBe("312px");
    expect(preview.style.top).toBe("212px");
  });

  it("saves the real element color instead of the dark-mode transformed pixel in dark theme", async () => {
    await render(
      <Excalidraw
        autoFocus={true}
        handleKeyboardGlobally={true}
        theme={THEME.DARK}
      />,
    );

    const target = API.createElement({
      type: "rectangle",
      x: 10,
      y: 10,
      width: 100,
      height: 100,
      strokeColor: COLOR_PALETTE.red[4],
      backgroundColor: COLOR_PALETTE.blue[1],
    });
    act(() => {
      h.app.updateScene({
        elements: [target],
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      API.setAppState({ selectedElementIds: { [target.id]: true } });
    });

    // Canvas renders near-black (#1e1e1e) through applyDarkModeFilter -> #d3d3d3
    const sourceColor = COLOR_PALETTE.black;
    const screenColor = applyDarkModeFilter(sourceColor);
    const spy = mockCanvasPixel(screenColor);

    try {
      Keyboard.keyPress("i");

      const backdrop = await waitFor(() => {
        const element =
          GlobalTestState.renderResult.container.querySelector<HTMLDivElement>(
            ".excalidraw-eye-dropper-backdrop",
          );
        expect(element).not.toBeNull();
        return element!;
      });

      fireEvent.pointerMove(window, { clientX: 50, clientY: 50 });
      fireEvent.pointerDown(backdrop, { clientX: 50, clientY: 50 });
      fireEvent.pointerUp(backdrop, { clientX: 50, clientY: 50 });

      expect(h.elements[0].backgroundColor).toBe(sourceColor);
    } finally {
      spy.mockRestore();
    }
  });

  it("picks the real stroke color via Shift+S in dark theme", async () => {
    await render(
      <Excalidraw
        autoFocus={true}
        handleKeyboardGlobally={true}
        theme={THEME.DARK}
      />,
    );

    const target = API.createElement({
      type: "rectangle",
      x: 10,
      y: 10,
      width: 100,
      height: 100,
      strokeColor: COLOR_PALETTE.red[4],
    });
    act(() => {
      h.app.updateScene({
        elements: [target],
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      API.setAppState({ selectedElementIds: { [target.id]: true } });
    });

    const sourceColor = COLOR_PALETTE.black;
    const screenColor = applyDarkModeFilter(sourceColor);
    const spy = mockCanvasPixel(screenColor);

    try {
      Keyboard.withModifierKeys({ shift: true }, () => {
        Keyboard.keyPress("S");
      });

      const backdrop = await waitFor(() => {
        const element =
          GlobalTestState.renderResult.container.querySelector<HTMLDivElement>(
            ".excalidraw-eye-dropper-backdrop",
          );
        expect(element).not.toBeNull();
        return element!;
      });

      fireEvent.pointerMove(window, { clientX: 50, clientY: 50 });
      fireEvent.pointerDown(backdrop, { clientX: 50, clientY: 50 });
      fireEvent.pointerUp(backdrop, { clientX: 50, clientY: 50 });

      expect(h.elements[0].strokeColor).toBe(sourceColor);
    } finally {
      spy.mockRestore();
    }
  });

  it("picks the real background color and updates color picker hex value in dark theme", async () => {
    await render(
      <Excalidraw
        autoFocus={true}
        handleKeyboardGlobally={true}
        theme={THEME.DARK}
      />,
    );

    const target = API.createElement({
      type: "rectangle",
      x: 10,
      y: 10,
      width: 100,
      height: 100,
      backgroundColor: COLOR_PALETTE.red[1],
    });
    act(() => {
      h.app.updateScene({
        elements: [target],
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      API.setAppState({ selectedElementIds: { [target.id]: true } });
    });

    // Open background color picker popover
    const bgPickerTrigger =
      GlobalTestState.renderResult.container.querySelector<HTMLButtonElement>(
        '[data-testid="color-picker-background"]',
      ) ||
      GlobalTestState.renderResult.container.querySelector<HTMLButtonElement>(
        '.color-picker__button[aria-label="Background"]',
      ) ||
      GlobalTestState.renderResult.container.querySelector<HTMLButtonElement>(
        '[aria-label="Background"]',
      );
    expect(bgPickerTrigger).not.toBeNull();
    fireEvent.click(bgPickerTrigger!);

    const eyeDropperTrigger = await waitFor(() => {
      const trigger =
        GlobalTestState.renderResult.container.querySelector<HTMLDivElement>(
          ".excalidraw-eye-dropper-trigger",
        );
      expect(trigger).not.toBeNull();
      return trigger!;
    });

    const sourceColor = COLOR_PALETTE.black;
    const screenColor = applyDarkModeFilter(sourceColor);
    const spy = mockCanvasPixel(screenColor);

    try {
      fireEvent.click(eyeDropperTrigger);

      const backdrop = await waitFor(() => {
        const element =
          GlobalTestState.renderResult.container.querySelector<HTMLDivElement>(
            ".excalidraw-eye-dropper-backdrop",
          );
        expect(element).not.toBeNull();
        return element!;
      });

      fireEvent.pointerMove(window, { clientX: 50, clientY: 50 });
      fireEvent.pointerDown(backdrop, { clientX: 50, clientY: 50 });
      fireEvent.pointerUp(backdrop, { clientX: 50, clientY: 50 });

      expect(h.elements[0].backgroundColor).toBe(sourceColor);

      const hexInput =
        GlobalTestState.renderResult.container.querySelector<HTMLInputElement>(
          ".color-picker-input",
        );
      expect(hexInput).not.toBeNull();
      expect(hexInput!.value).toBe(sourceColor.replace(/^#/, ""));
    } finally {
      spy.mockRestore();
    }
  });

  it("preserves raw canvas pixel color in light theme", async () => {
    await render(
      <Excalidraw
        autoFocus={true}
        handleKeyboardGlobally={true}
        theme={THEME.LIGHT}
      />,
    );

    const target = API.createElement({
      type: "rectangle",
      x: 10,
      y: 10,
      width: 100,
      height: 100,
      strokeColor: COLOR_PALETTE.red[4],
    });
    act(() => {
      h.app.updateScene({
        elements: [target],
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      API.setAppState({ selectedElementIds: { [target.id]: true } });
    });

    const sourceColor = COLOR_PALETTE.black;
    const spy = mockCanvasPixel(sourceColor);

    try {
      Keyboard.keyPress("i");

      const backdrop = await waitFor(() => {
        const element =
          GlobalTestState.renderResult.container.querySelector<HTMLDivElement>(
            ".excalidraw-eye-dropper-backdrop",
          );
        expect(element).not.toBeNull();
        return element!;
      });

      fireEvent.pointerMove(window, { clientX: 50, clientY: 50 });
      fireEvent.pointerDown(backdrop, { clientX: 50, clientY: 50 });
      fireEvent.pointerUp(backdrop, { clientX: 50, clientY: 50 });

      expect(h.elements[0].backgroundColor).toBe(sourceColor);
    } finally {
      spy.mockRestore();
    }
  });

  it("round-trips a chromatic color in dark theme so the target renders the same on-screen color", async () => {
    await render(
      <Excalidraw
        autoFocus={true}
        handleKeyboardGlobally={true}
        theme={THEME.DARK}
      />,
    );

    const target = API.createElement({
      type: "rectangle",
      x: 10,
      y: 10,
      width: 100,
      height: 100,
      backgroundColor: COLOR_PALETTE.red[1],
    });
    act(() => {
      h.app.updateScene({
        elements: [target],
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      API.setAppState({ selectedElementIds: { [target.id]: true } });
    });

    const sourceColor = COLOR_PALETTE.blue[4];
    const screenColor = applyDarkModeFilter(sourceColor);
    const spy = mockCanvasPixel(screenColor);

    try {
      Keyboard.keyPress("i");

      const backdrop = await waitFor(() => {
        const element =
          GlobalTestState.renderResult.container.querySelector<HTMLDivElement>(
            ".excalidraw-eye-dropper-backdrop",
          );
        expect(element).not.toBeNull();
        return element!;
      });

      fireEvent.pointerMove(window, { clientX: 50, clientY: 50 });
      fireEvent.pointerDown(backdrop, { clientX: 50, clientY: 50 });
      fireEvent.pointerUp(backdrop, { clientX: 50, clientY: 50 });

      const picked = h.elements[0].backgroundColor;
      const srcRgb = tinycolor(sourceColor).toRgb();
      const pickedRgb = tinycolor(picked).toRgb();
      expect(Math.abs(srcRgb.r - pickedRgb.r)).toBeLessThanOrEqual(2);
      expect(Math.abs(srcRgb.g - pickedRgb.g)).toBeLessThanOrEqual(2);
      expect(Math.abs(srcRgb.b - pickedRgb.b)).toBeLessThanOrEqual(2);
    } finally {
      spy.mockRestore();
    }
  });
});
