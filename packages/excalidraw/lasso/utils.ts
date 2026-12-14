import { simplify } from "points-on-curve";

import {
  type LineSegment,
  PRECISION,
  pointOnLineSegment,
  lineSegment,
  polygonIncludesPointNonZero,
} from "@excalidraw/math";

import {
  computeBoundTextPosition,
  doBoundsIntersect,
  getBoundsFromPoints,
  isBoundToContainer,
  getBoundTextElement,
  getElementBounds,
  intersectElementWithLineSegment,
} from "@excalidraw/element";

import type { ElementsSegmentsMap, GlobalPoint } from "@excalidraw/math/types";
import type { ElementsMap, ExcalidrawElement } from "@excalidraw/element/types";

import type { BoxSelectionMode } from "../types";

export const getLassoSelectedElementIds = (input: {
  lassoPath: GlobalPoint[];
  boxSelectionMode: BoxSelectionMode;
  elements: readonly ExcalidrawElement[];
  elementsMap: ElementsMap;
  elementsSegments: ElementsSegmentsMap;
  intersectedElements: Set<ExcalidrawElement["id"]>;
  enclosedElements: Set<ExcalidrawElement["id"]>;
  simplifyDistance?: number;
}): {
  selectedElementIds: string[];
} => {
  const {
    lassoPath,
    boxSelectionMode,
    elements,
    elementsMap,
    elementsSegments,
    intersectedElements,
    enclosedElements,
    simplifyDistance,
  } = input;
  // simplify the path to reduce the number of points
  let path: GlobalPoint[] = lassoPath;
  if (simplifyDistance) {
    path = simplify(lassoPath, simplifyDistance) as GlobalPoint[];
  }
  const wrap = boxSelectionMode === "contain";
  enclosedElements.clear();
  intersectedElements.clear();
  if (path.length < (wrap ? 3 : 2)) {
    return { selectedElementIds: [] };
  }

  const lassoSegments = path.map((point, i) =>
    lineSegment(point, path[(i + 1) % path.length]),
  );
  const inside = (point: GlobalPoint) =>
    polygonIncludesPointNonZero(point, path);
  // doBoundsIntersect excludes touching edges.
  const lassoBounds = getBoundsFromPoints(path, PRECISION);

  for (const element of elements) {
    if (element.locked || (wrap && isBoundToContainer(element))) {
      continue;
    }

    if (
      !doBoundsIntersect(lassoBounds, getElementBounds(element, elementsMap))
    ) {
      continue;
    }

    const segments = elementsSegments.get(element.id);
    if (wrap) {
      // A concave lasso can cross an edge even when both endpoints are inside.
      if (
        segments?.length &&
        segments.every((segment) => segment.every(inside)) &&
        !intersectionTest(lassoSegments, element, elementsMap)
      ) {
        enclosedElements.add(element.id);
      }
    } else if (segments?.some((segment) => segment.some(inside))) {
      enclosedElements.add(element.id);
    } else if (
      // Include tangencies even when the segment only touches the shape’s bounds.
      intersectionTest(lassoSegments, element, elementsMap, PRECISION) ||
      // Collinear edges can touch without an intersection point.
      segments?.some((segment) =>
        lassoSegments.some(
          (edge) =>
            pointOnLineSegment(edge[0], segment) ||
            pointOnLineSegment(segment[0], edge) ||
            pointOnLineSegment(segment[1], edge),
        ),
      )
    ) {
      intersectedElements.add(element.id);
    }
  }

  const results = [...intersectedElements, ...enclosedElements];

  return {
    selectedElementIds: results,
  };
};

const intersectionTest = (
  lassoSegments: LineSegment<GlobalPoint>[],
  element: ExcalidrawElement,
  elementsMap: ElementsMap,
  offset = 0,
): boolean => {
  const boundTextElement = getBoundTextElement(element, elementsMap);

  return lassoSegments.some(
    (lassoSegment) =>
      intersectElementWithLineSegment(
        element,
        elementsMap,
        lassoSegment,
        offset,
        true,
      ).length > 0 ||
      (!!boundTextElement &&
        intersectElementWithLineSegment(
          {
            ...boundTextElement,
            ...computeBoundTextPosition(element, boundTextElement, elementsMap),
          },
          elementsMap,
          lassoSegment,
          offset,
          true,
        ).length > 0),
  );
};
