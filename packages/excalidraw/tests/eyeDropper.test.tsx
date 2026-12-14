import React from "react";
import tinycolor from "tinycolor2";

import { applyDarkModeFilter, THEME } from "@excalidraw/common";

import { Excalidraw } from "../index";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
import {
  fireEvent,
  GlobalTestState,
  render,
  togglePopover,
  waitFor,
} from "./test-utils";

describe("eye dropper", () => {
  const mockCanvasPixel = (pixel: string) => {
    const ctx = window.h.app.canvas.getContext("2d")!;
    const sample = ctx.createImageData(1, 1);
    const { r, g, b } = tinycolor(pixel).toRgb();
    sample.data.set([r, g, b, 255]);
    vi.spyOn(ctx, "getImageData").mockReturnValue(sample);
  };

  it("shows the unfiltered hex for a dark pixel outside the scene palette", async () => {
    await render(<Excalidraw theme={THEME.DARK} />);
    const target = API.createElement({ type: "rectangle" });
    API.setElements([target]);
    API.setSelectedElements([target]);
    mockCanvasPixel(applyDarkModeFilter("#1971c2"));

    togglePopover("Background");
    fireEvent.click(document.querySelector(".excalidraw-eye-dropper-trigger")!);
    const backdrop = document.querySelector(
      ".excalidraw-eye-dropper-backdrop",
    )!;
    fireEvent.pointerDown(backdrop);
    fireEvent.pointerUp(backdrop);

    expect(window.h.elements[0].backgroundColor).toBe("#1971c2");
    expect(
      document.querySelector<HTMLInputElement>(".color-picker-input")?.value,
    ).toBe("1971c2");
  });

  it.each([
    [THEME.DARK, "#1e1e1e", "backgroundColor"],
    [THEME.DARK, "#ff0000", "strokeColor"],
    [THEME.LIGHT, "#123456", "backgroundColor"],
  ] as const)(
    "picks %s theme color %s for %s",
    async (theme, color, property) => {
      await render(<Excalidraw theme={theme} handleKeyboardGlobally={true} />);
      const source = API.createElement({
        type: "rectangle",
        backgroundColor: color,
        fillStyle: "solid",
      });
      const target = API.createElement({ type: "rectangle", x: 200 });
      API.setElements([source, target]);
      API.setSelectedElements([target]);

      const pixel = applyDarkModeFilter(color, theme === THEME.DARK);
      mockCanvasPixel(pixel);

      Keyboard.keyPress("i");
      const backdrop = GlobalTestState.renderResult.container.querySelector(
        ".excalidraw-eye-dropper-backdrop",
      )!;
      const event = {
        clientX: 10,
        clientY: 10,
        altKey: property === "strokeColor",
      };
      fireEvent.pointerDown(backdrop, event);
      fireEvent.pointerMove(window, event);
      expect(window.h.elements[1][property]).toBe(color);
      fireEvent.pointerUp(backdrop, event);
      expect(window.h.elements[1][property]).toBe(color);
    },
  );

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
});
