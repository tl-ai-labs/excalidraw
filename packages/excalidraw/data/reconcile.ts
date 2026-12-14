import throttle from "lodash.throttle";

import { arrayToMap, isDevEnv, isTestEnv } from "@excalidraw/common";

import {
  hashString,
  normalizeTextStyles,
  remapTextStyles,
  orderByFractionalIndex,
  syncInvalidIndices,
  validateFractionalIndices,
} from "@excalidraw/element";

import type { OrderedExcalidrawElement } from "@excalidraw/element/types";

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

// Text content and geometry stay together. A parallel formatting operation
// can be projected onto that content without replacing the active editor.
const reconcileTextStyles = (
  winner: OrderedExcalidrawElement,
  other: OrderedExcalidrawElement,
  editing: boolean,
): OrderedExcalidrawElement => {
  if (
    winner.type !== "text" ||
    other.type !== "text" ||
    winner.isDeleted ||
    other.isDeleted ||
    (!winner.textStyles?.length && !other.textStyles?.length) ||
    (winner.version === other.version &&
      winner.versionNonce === other.versionNonce)
  ) {
    return winner;
  }
  const changedStyle = winner.textStyles?.some(
    (r) => r.version === winner.version,
  );
  const otherChangedStyle = other.textStyles?.some(
    (r) => r.version === other.version,
  );
  // If only one side styled and the other typed, prefer the typed label even
  // when the element nonce would have picked the formatting-only change.
  if (
    !editing &&
    changedStyle &&
    !otherChangedStyle &&
    winner.version === other.version &&
    winner.originalText !== other.originalText
  ) {
    return reconcileTextStyles(other, winner, false);
  }
  if (
    !other.textStyles?.length ||
    // A newer unstyled copy of the same text may be an undo. Do not
    // resurrect a stale selection on the next full-scene sync.
    (other.version < winner.version &&
      (!otherChangedStyle ||
        (winner.originalText === other.originalText &&
          !winner.textStyles?.length)))
  ) {
    return winner;
  }
  // Older snapshots also contain ranges inherited from the common
  // ancestor. Replaying those can move an already shifted range twice.
  const styles =
    other.version < winner.version
      ? other.textStyles.filter(
          (r) =>
            r.version === other.version &&
            !winner.textStyles?.some(
              (w) =>
                w.kind === r.kind &&
                w.version === r.version &&
                w.value === r.value,
            ),
        )
      : other.textStyles;
  if (!styles.length) {
    return winner;
  }
  const incoming =
    winner.originalText === other.originalText
      ? styles
      : remapTextStyles(styles, other.originalText, winner.originalText);
  const textStyles = normalizeTextStyles(
    [...(winner.textStyles ?? []), ...incoming],
    winner.originalText.length,
  );
  if (JSON.stringify(textStyles) === JSON.stringify(winner.textStyles ?? [])) {
    return winner;
  }
  return {
    ...winner,
    textStyles,
    version: Math.max(winner.version, other.version) + 1,
    versionNonce: hashString(JSON.stringify([winner.versionNonce, textStyles])),
    updated: Math.max(winner.updated, other.updated),
  };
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

      reconciledElements.push(
        localElement
          ? reconcileTextStyles(
              discardRemoteElement ? localElement : remoteElement,
              discardRemoteElement ? remoteElement : localElement,
              localAppState.editingTextElement?.id === localElement.id,
            )
          : remoteElement,
      );
      added.add(remoteElement.id);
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
