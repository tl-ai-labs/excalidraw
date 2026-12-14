import type { OrderedExcalidrawElement, ExcalidrawElement } from "./types";

/** The mounted page lives in Scene. Only inactive pages keep elements here. */
export type DrawingPage = {
  id: string;
  name: string;
  position: number;
  version: number;
  nonce: string;
  elements: readonly OrderedExcalidrawElement[];
  viewport?: { scrollX: number; scrollY: number; zoom: number };
};

export const newPage = (
  id: string,
  name: string,
  position: number,
): DrawingPage => ({
  id,
  name,
  position,
  version: 1,
  nonce: id,
  elements: [],
});

export const getDocumentElements = (
  elements: readonly ExcalidrawElement[],
  pages?: readonly DrawingPage[],
) =>
  pages && pages.length > 1
    ? [...elements, ...pages.flatMap((page) => page.elements)]
    : elements;
