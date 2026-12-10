import throttle from "lodash.throttle";

import { arrayToMap, isDevEnv, isTestEnv } from "@excalidraw/common";

import {
  isTextElement,
  mergeTextStyleRanges,
  orderByFractionalIndex,
  restoreTextStyleRanges,
  syncInvalidIndices,
  updateTextStyleRangesForTextEdit,
  validateFractionalIndices,
} from "@excalidraw/element";

import type {
  ExcalidrawTextElement,
  OrderedExcalidrawElement,
  TextStyleRange,
} from "@excalidraw/element/types";

import type { MakeBrand } from "@excalidraw/common/utility-types";

import type { AppState } from "../types";

export type ReconciledExcalidrawElement = OrderedExcalidrawElement &
  MakeBrand<"ReconciledElement">;

export type RemoteExcalidrawElement = OrderedExcalidrawElement &
  MakeBrand<"RemoteExcalidrawElement">;

export const shouldDiscardRemoteElement = (
  localAppState: AppState,
  local: OrderedExcalidrawElement | undefined,
  remote: RemoteExcalidrawElement,
): boolean => {
  if (
    local &&
    // local element is being edited
    (local.id === localAppState.editingTextElement?.id ||
      local.id === localAppState.resizingElement?.id ||
      local.id === localAppState.newElement?.id ||
      // local element is newer
      local.version > remote.version ||
      // resolve conflicting edits deterministically by taking the one with
      // the lowest versionNonce
      (local.version === remote.version &&
        local.versionNonce <= remote.versionNonce))
  ) {
    return true;
  }
  return false;
};

const validateIndicesThrottled = throttle(
  (
    orderedElements: readonly OrderedExcalidrawElement[],
    localElements: readonly OrderedExcalidrawElement[],
    remoteElements: readonly RemoteExcalidrawElement[],
  ) => {
    if (isDevEnv() || isTestEnv() || window?.DEBUG_FRACTIONAL_INDICES) {
      // create new instances due to the mutation
      const elements = syncInvalidIndices(
        orderedElements.map((x) => ({ ...x })),
      );

      validateFractionalIndices(elements, {
        // throw in dev & test only, to remain functional on `DEBUG_FRACTIONAL_INDICES`
        shouldThrow: isTestEnv() || isDevEnv(),
        includeBoundTextValidation: true,
        reconciliationContext: {
          localElements,
          remoteElements,
        },
      });
    }
  },
  1000 * 60,
  { leading: true, trailing: false },
);

const areStyleRangesEqual = (
  a: readonly TextStyleRange[] | null | undefined,
  b: readonly TextStyleRange[] | null | undefined,
): boolean => {
  const normA = a && a.length > 0 ? a : undefined;
  const normB = b && b.length > 0 ? b : undefined;
  if (normA === normB) {
    return true;
  }
  if (!normA || !normB || normA.length !== normB.length) {
    return false;
  }
  for (let i = 0; i < normA.length; i++) {
    if (
      normA[i].start !== normB[i].start ||
      normA[i].end !== normB[i].end ||
      normA[i].color !== normB[i].color ||
      normA[i].backgroundColor !== normB[i].backgroundColor
    ) {
      return false;
    }
  }
  return true;
};

const reconcileTextStyleRanges = (
  localElement: OrderedExcalidrawElement | undefined,
  remoteElement: RemoteExcalidrawElement,
  discardRemoteElement: boolean,
  localAppState: AppState,
): OrderedExcalidrawElement => {
  const winner =
    localElement && discardRemoteElement ? localElement : remoteElement;

  if (!isTextElement(winner) || winner.isDeleted) {
    return winner;
  }

  const originalTextLength = (winner.originalText ?? winner.text ?? "").length;
  const sanitizedWinnerRanges = restoreTextStyleRanges(
    winner.styleRanges,
    originalTextLength,
  );

  // Merge non-conflicting styled ranges on true concurrent edits (same version,
  // different versionNonce) while keeping reconciliation deterministic and
  // convergent across peers.
  if (
    localElement &&
    isTextElement(localElement) &&
    !localElement.isDeleted &&
    isTextElement(remoteElement) &&
    !remoteElement.isDeleted &&
    localElement.id !== localAppState.editingTextElement?.id &&
    localElement.version === remoteElement.version &&
    localElement.versionNonce !== remoteElement.versionNonce
  ) {
    const loser: ExcalidrawTextElement = discardRemoteElement
      ? remoteElement
      : localElement;
    const loserText = loser.originalText ?? loser.text ?? "";
    const winnerText = winner.originalText ?? winner.text ?? "";
    const sanitizedLoserRanges = restoreTextStyleRanges(
      loser.styleRanges,
      loserText.length,
    );

    if (sanitizedLoserRanges?.length) {
      const alignedLoserRanges =
        winnerText === loserText
          ? sanitizedLoserRanges
          : updateTextStyleRangesForTextEdit(
              sanitizedLoserRanges,
              loserText,
              winnerText,
            );
      const mergedRanges = mergeTextStyleRanges(
        alignedLoserRanges,
        sanitizedWinnerRanges,
        winnerText.length,
      );
      if (!areStyleRangesEqual(winner.styleRanges, mergedRanges)) {
        const next = { ...winner };
        if (mergedRanges) {
          (next as { styleRanges?: readonly TextStyleRange[] }).styleRanges =
            mergedRanges;
        } else {
          delete (next as { styleRanges?: readonly TextStyleRange[] })
            .styleRanges;
        }
        return next;
      }
    }
  }

  if (!areStyleRangesEqual(winner.styleRanges, sanitizedWinnerRanges)) {
    const next = { ...winner };
    if (sanitizedWinnerRanges) {
      (next as { styleRanges?: readonly TextStyleRange[] }).styleRanges =
        sanitizedWinnerRanges;
    } else {
      delete (next as { styleRanges?: readonly TextStyleRange[] }).styleRanges;
    }
    return next;
  }

  return winner;
};

export const reconcileElements = (
  localElements: readonly OrderedExcalidrawElement[],
  remoteElements: readonly RemoteExcalidrawElement[],
  localAppState: AppState,
): ReconciledExcalidrawElement[] => {
  const localElementsMap = arrayToMap(localElements);
  const reconciledElements: OrderedExcalidrawElement[] = [];
  const added = new Set<string>();

  // process remote elements
  for (const remoteElement of remoteElements) {
    if (!added.has(remoteElement.id)) {
      const localElement = localElementsMap.get(remoteElement.id);
      const discardRemoteElement = shouldDiscardRemoteElement(
        localAppState,
        localElement,
        remoteElement,
      );

      const resolved = reconcileTextStyleRanges(
        localElement,
        remoteElement,
        discardRemoteElement,
        localAppState,
      );
      reconciledElements.push(resolved);
      added.add(resolved.id);
    }
  }

  // process remaining local elements
  for (const localElement of localElements) {
    if (!added.has(localElement.id)) {
      reconciledElements.push(localElement);
      added.add(localElement.id);
    }
  }

  const orderedElements = orderByFractionalIndex(reconciledElements);

  validateIndicesThrottled(orderedElements, localElements, remoteElements);

  // de-duplicate indices
  syncInvalidIndices(orderedElements);

  return orderedElements as ReconciledExcalidrawElement[];
};
