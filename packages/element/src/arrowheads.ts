import { ARROWHEAD_SIZES, DEFAULT_ARROWHEAD_SIZE } from "@excalidraw/common";

import type { Arrowhead, AnyArrowhead, ArrowheadSize } from "./types";

export const isArrowheadSize = (value: unknown): value is ArrowheadSize =>
  typeof value === "string" && value in ARROWHEAD_SIZES;

export const normalizeArrowheadSize = (
  size: unknown,
): ArrowheadSize | undefined => (isArrowheadSize(size) ? size : undefined);

export const getArrowheadSizeScale = (
  arrowheadSize?: ArrowheadSize | null,
): number =>
  isArrowheadSize(arrowheadSize)
    ? ARROWHEAD_SIZES[arrowheadSize]
    : ARROWHEAD_SIZES[DEFAULT_ARROWHEAD_SIZE];

export const normalizeArrowhead = (
  arrowhead: AnyArrowhead | null | undefined,
): Arrowhead | null => {
  switch (arrowhead) {
    case undefined:
    case null:
      return null;
    case "dot":
      return "circle";
    case "crowfoot_one":
      return "cardinality_one";
    case "crowfoot_many":
      return "cardinality_many";
    case "crowfoot_one_or_many":
      return "cardinality_one_or_many";
    default:
      return arrowhead;
  }
};

export const getArrowheadForPicker = (
  arrowhead: AnyArrowhead | null | undefined,
): Arrowhead | null => {
  const normalizedArrowhead = normalizeArrowhead(arrowhead);
  if (normalizedArrowhead === null) {
    return null;
  }

  return normalizedArrowhead;
};
