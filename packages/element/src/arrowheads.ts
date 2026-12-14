import type { Arrowhead, AnyArrowhead } from "./types";

export const DEFAULT_ARROWHEAD_SIZE = 1;

export const normalizeArrowheadSize = (size?: number) =>
  typeof size === "number" && Number.isFinite(size) && size > 0
    ? Math.min(size, 2)
    : DEFAULT_ARROWHEAD_SIZE;

// Keep legacy files sparse. A size on a line opts it into rendering heads,
// which were previously ignored even when present in the file.
export const getArrowheadSizeProps = (size?: number) =>
  size === undefined ? {} : { arrowheadSize: normalizeArrowheadSize(size) };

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
