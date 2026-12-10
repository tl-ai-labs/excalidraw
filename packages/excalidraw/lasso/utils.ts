import { simplify } from "points-on-curve";

import {
  polygonFromPoints,
  lineSegment,
  polygonIncludesPointNonZero,
} from "@excalidraw/math";

import { type Bounds } from "@excalidraw/common";

import {
  computeBoundTextPosition,
  doBoundsIntersect,
  getBoundTextElement,
  getElementBounds,
  intersectElementWithLineSegment,
  isArrowElement,
  isBoundToContainer,
} from "@excalidraw/element";

import type {
  ElementsSegmentsMap,
  GlobalPoint,
  LineSegment,
  Polygon,
} from "@excalidraw/math/types";
import type { ElementsMap, ExcalidrawElement } from "@excalidraw/element/types";

import type { BoxSelectionMode } from "../types";

export const getLassoSelectedElementIds = (input: {
  lassoPath: GlobalPoint[];
  elements: readonly ExcalidrawElement[];
  elementsMap: ElementsMap;
  elementsSegments: ElementsSegmentsMap;
  intersectedElements: Set<ExcalidrawElement["id"]>;
  enclosedElements: Set<ExcalidrawElement["id"]>;
  simplifyDistance?: number;
  boxSelectionMode?: BoxSelectionMode;
}): {
  selectedElementIds: string[];
} => {
  const {
    lassoPath,
    elements,
    elementsMap,
    elementsSegments,
    intersectedElements,
    enclosedElements,
    simplifyDistance,
    boxSelectionMode = "contain",
  } = input;
  // as the path might not enclose a shape anymore, clear before checking
  enclosedElements.clear();
  intersectedElements.clear();

  // simplify the path to reduce the number of points
  let path: GlobalPoint[] = lassoPath;
  if (simplifyDistance) {
    path = simplify(lassoPath, simplifyDistance) as GlobalPoint[];
  }

  if (path.length < 2 || (boxSelectionMode === "contain" && path.length < 3)) {
    return {
      selectedElementIds: [],
    };
  }

  const selectableElements = elements.filter(
    (el) =>
      !el.locked && (boxSelectionMode === "overlap" || !isBoundToContainer(el)),
  );
  const lassoPolygon = polygonFromPoints(path);
  const lassoSegments = getLassoSegments(path);
  const lassoBounds = lassoPath.reduce(
    (acc, item) => {
      return [
        Math.min(acc[0], item[0]),
        Math.min(acc[1], item[1]),
        Math.max(acc[2], item[0]),
        Math.max(acc[3], item[1]),
      ];
    },
    [Infinity, Infinity, -Infinity, -Infinity],
  ) as Bounds;

  for (const element of selectableElements) {
    // First check if the lasso segment intersects the element's axis-aligned
    // bounding box as it is much faster than checking intersection against
    // the element's shape
    const elementBounds = getElementBounds(element, elementsMap);

    if (
      doBoundsIntersect(lassoBounds, elementBounds) &&
      !intersectedElements.has(element.id) &&
      !enclosedElements.has(element.id)
    ) {
      if (boxSelectionMode === "contain") {
        if (
          fullEnclosureTest(
            lassoPolygon,
            lassoSegments,
            element,
            elementsMap,
            elementsSegments,
          )
        ) {
          enclosedElements.add(element.id);
        }
      } else {
        const enclosed = partialEnclosureTest(
          lassoPolygon,
          element,
          elementsSegments,
        );
        if (enclosed) {
          enclosedElements.add(element.id);
        } else {
          const intersects = intersectionTest(
            lassoSegments,
            element,
            elementsMap,
          );
          if (intersects) {
            intersectedElements.add(element.id);
          }
        }
      }
    }
  }

  if (boxSelectionMode === "contain" && enclosedElements.size > 0) {
    const enclosedGroupIds = new Set<string>();
    for (const id of enclosedElements) {
      const groupId = elementsMap.get(id)?.groupIds.at(-1);
      if (groupId) {
        enclosedGroupIds.add(groupId);
      }
    }

    if (enclosedGroupIds.size > 0) {
      const incompleteGroupIds = new Set<string>();
      for (const element of elementsMap.values()) {
        if (
          element.isDeleted ||
          element.locked ||
          isBoundToContainer(element)
        ) {
          continue;
        }
        const groupId = element.groupIds.at(-1);
        if (
          groupId &&
          enclosedGroupIds.has(groupId) &&
          !enclosedElements.has(element.id)
        ) {
          incompleteGroupIds.add(groupId);
        }
      }

      if (incompleteGroupIds.size > 0) {
        for (const id of [...enclosedElements]) {
          const groupId = elementsMap.get(id)?.groupIds.at(-1);
          if (groupId && incompleteGroupIds.has(groupId)) {
            enclosedElements.delete(id);
          }
        }
      }
    }
  }

  const results = [...intersectedElements, ...enclosedElements];

  return {
    selectedElementIds: results,
  };
};

const getLassoSegments = (
  lassoPath: GlobalPoint[],
): LineSegment<GlobalPoint>[] =>
  lassoPath
    .slice(1)
    .map((point: GlobalPoint, index) => lineSegment(lassoPath[index], point))
    .concat([lineSegment(lassoPath[lassoPath.length - 1], lassoPath[0])]);

const areAllSegmentsInsidePolygon = (
  segments: LineSegment<GlobalPoint>[] | undefined,
  lassoPolygon: Polygon<GlobalPoint>,
): boolean => {
  if (!segments || segments.length === 0) {
    return false;
  }

  return segments.every((segment) =>
    segment.every((point) => polygonIncludesPointNonZero(point, lassoPolygon)),
  );
};

const fullEnclosureTest = (
  lassoPolygon: Polygon<GlobalPoint>,
  lassoSegments: LineSegment<GlobalPoint>[],
  element: ExcalidrawElement,
  elementsMap: ElementsMap,
  elementsSegments: ElementsSegmentsMap,
): boolean => {
  const segments = elementsSegments.get(element.id);
  if (!areAllSegmentsInsidePolygon(segments, lassoPolygon)) {
    return false;
  }

  if (isArrowElement(element)) {
    const boundTextElement = getBoundTextElement(element, elementsMap);
    if (boundTextElement) {
      const boundTextSegments = elementsSegments.get(boundTextElement.id);
      if (
        boundTextSegments &&
        !areAllSegmentsInsidePolygon(boundTextSegments, lassoPolygon)
      ) {
        return false;
      }
    }
  }

  // All segment endpoints being inside is not sufficient for non-convex
  // lassos (e.g. a C-shaped lasso whose indentation crosses an edge of the
  // element while still containing all its vertices). Ensure no lasso edge
  // intersects the element's geometry.
  return !intersectionTest(lassoSegments, element, elementsMap);
};

const partialEnclosureTest = (
  lassoPolygon: Polygon<GlobalPoint>,
  element: ExcalidrawElement,
  elementsSegments: ElementsSegmentsMap,
): boolean => {
  const segments = elementsSegments.get(element.id);
  if (!segments) {
    return false;
  }

  return segments.some((segment) => {
    return segment.some((point) =>
      polygonIncludesPointNonZero(point, lassoPolygon),
    );
  });
};

const intersectionTest = (
  lassoSegments: LineSegment<GlobalPoint>[],
  element: ExcalidrawElement,
  elementsMap: ElementsMap,
): boolean => {
  const boundTextElement = getBoundTextElement(element, elementsMap);

  return lassoSegments.some(
    (lassoSegment) =>
      intersectElementWithLineSegment(
        element,
        elementsMap,
        lassoSegment,
        0,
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
          0,
          true,
        ).length > 0),
  );
};
