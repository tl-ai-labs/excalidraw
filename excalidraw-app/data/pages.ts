import { toBrandedType } from "@excalidraw/common";
import { hashElementsVersion } from "@excalidraw/element";

import {
  restorePageState,
  restoreElements,
  bumpElementVersions,
} from "@excalidraw/excalidraw/data/restore";
import { reconcileElements } from "@excalidraw/excalidraw/data/reconcile";

import type { RemoteExcalidrawElement } from "@excalidraw/excalidraw/data/reconcile";
import type { OrderedExcalidrawElement } from "@excalidraw/element/types";
import type { DrawingPage } from "@excalidraw/element/pages";
import type { AppState } from "@excalidraw/excalidraw/types";

type PageState = Pick<AppState, "pages" | "activePageId" | "deletedPageIds">;
export type SharedScene = {
  elements: readonly OrderedExcalidrawElement[];
  appState?: PageState;
};

export const sharedScene = (
  elements: SharedScene["elements"],
  state: PageState,
  filter: (elements: SharedScene["elements"]) => SharedScene["elements"],
): SharedScene => ({
  elements: filter(elements),
  appState: {
    activePageId: state.activePageId,
    deletedPageIds: state.deletedPageIds,
    pages: state.pages.map((page) => ({
      ...page,
      viewport: undefined,
      elements: filter(page.elements),
    })),
  },
});

// Independent of which page the viewer has open.
export const documentVersion = (
  elements: SharedScene["elements"],
  state: PageState,
) =>
  JSON.stringify([
    state.deletedPageIds,
    state.pages.map((page) => [
      page.id,
      page.version,
      page.nonce,
      hashElementsVersion(
        page.id === state.activePageId ? elements : page.elements,
      ),
    ]),
  ]);

export const restoreSharedScene = (scene: SharedScene) => {
  const { pages, activePageId, deletedPageIds } = restorePageState(
    scene.appState,
    true,
  );
  return {
    elements: restoreElements(scene.elements, null),
    appState: { pages, activePageId, deletedPageIds },
  };
};

// Page edits use a version and deterministic nonce tie-break, independently
// of element edits. Retain deletions to prevent stale peers resurrecting tabs.
export const mergePages = (
  elements: SharedScene["elements"],
  state: AppState,
  remote: SharedScene,
) => {
  const incoming = restoreSharedScene(remote);
  const deleted = new Set([
    ...state.deletedPageIds,
    ...incoming.appState.deletedPageIds,
  ]);
  const pages = new Map<string, DrawingPage>(
    state.pages.map((page) => [
      page.id,
      page.id === state.activePageId ? { ...page, elements } : page,
    ]),
  );
  for (const other of incoming.appState.pages) {
    const local = pages.get(other.id);
    const metadata =
      local &&
      (local.version > other.version ||
        (local.version === other.version && local.nonce <= other.nonce))
        ? local
        : other;
    const existing = local?.elements ?? [];
    const received =
      other.id === incoming.appState.activePageId
        ? incoming.elements
        : other.elements;
    const merged = received.length
      ? bumpElementVersions(
          reconcileElements(
            existing,
            toBrandedType<readonly RemoteExcalidrawElement[]>(received),
            state,
          ),
          existing,
        )
      : existing;
    pages.set(other.id, {
      ...metadata,
      viewport: local?.viewport,
      elements: merged,
    });
  }
  const ordered = [...pages.values()].sort(
    (a, b) => a.position - b.position || (a.id < b.id ? -1 : 1),
  );
  // Concurrent deletes of different last pages must leave a common survivor.
  if (ordered.every((page) => deleted.has(page.id))) {
    deleted.delete(ordered[0].id);
  }
  const remaining = ordered.filter((page) => !deleted.has(page.id));
  const active =
    remaining.find((page) => page.id === state.activePageId) ?? remaining[0];
  return {
    elements: active.elements,
    appState: {
      activePageId: active.id,
      deletedPageIds: [...deleted].sort(),
      pages: remaining.map((page) =>
        page === active ? { ...page, elements: [], viewport: undefined } : page,
      ),
    },
  };
};
