import { fireEvent } from "@testing-library/react";

import { KEYS } from "@excalidraw/common";

import type { ExcalidrawArrowElement } from "@excalidraw/element/types";

import { Excalidraw } from "../index";

import { Keyboard, Pointer, UI } from "./helpers/ui";
import { render } from "./test-utils";

const { h } = window;
const mouse = new Pointer("mouse");

describe("arrowhead size", () => {
  it("changes selected arrow's arrowheadSize via properties panel, applies to new arrows, and supports undo/redo", async () => {
    const { getByTestId } = await render(
      <Excalidraw handleKeyboardGlobally={true} />,
    );

    UI.clickTool("arrow");
    mouse.downAt(0, 0);
    mouse.moveTo(100, 0);
    mouse.upAt(100, 0);

    const firstArrow = h.elements[0] as ExcalidrawArrowElement;
    expect(firstArrow.type).toBe("arrow");
    expect("arrowheadSize" in firstArrow).toBe(false);

    const smallOption = getByTestId("arrowheadSize-small");
    fireEvent.click(smallOption);

    expect((h.elements[0] as ExcalidrawArrowElement).arrowheadSize).toBe(
      "small",
    );
    expect(h.state.currentItemArrowheadSize).toBe("small");

    // Undo reverts back to default size
    Keyboard.withModifierKeys({ ctrl: true }, () => {
      Keyboard.keyPress(KEYS.Z);
    });
    expect(
      (h.elements[0] as ExcalidrawArrowElement).arrowheadSize,
    ).toBeUndefined();

    // Redo restores small size
    Keyboard.withModifierKeys({ ctrl: true, shift: true }, () => {
      Keyboard.keyPress(KEYS.Z);
    });
    expect((h.elements[0] as ExcalidrawArrowElement).arrowheadSize).toBe(
      "small",
    );

    // Drawing a new arrow inherits currentItemArrowheadSize
    UI.clickTool("arrow");
    mouse.downAt(0, 50);
    mouse.moveTo(100, 50);
    mouse.upAt(100, 50);

    const secondArrow = h.elements[1] as ExcalidrawArrowElement;
    expect(secondArrow.type).toBe("arrow");
    expect(secondArrow.arrowheadSize).toBe("small");
  });
});
