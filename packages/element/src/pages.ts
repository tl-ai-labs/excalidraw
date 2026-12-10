import type { ExcalidrawElement, ExcalidrawPage } from "./types";

export const DEFAULT_PAGE_ID = "page-1";
export const DEFAULT_PAGE_NAME = "Page 1";

export const createDefaultPage = (
  overrides?: Partial<ExcalidrawPage>,
): ExcalidrawPage => ({
  id: DEFAULT_PAGE_ID,
  name: DEFAULT_PAGE_NAME,
  ...overrides,
});

export const getElementPageId = (
  element: Pick<ExcalidrawElement, "pageId">,
  defaultPageId: string = DEFAULT_PAGE_ID,
): string => element.pageId ?? defaultPageId;

export const isElementOnPage = (
  element: Pick<ExcalidrawElement, "pageId">,
  pageId: string,
  defaultPageId: string = DEFAULT_PAGE_ID,
): boolean => getElementPageId(element, defaultPageId) === pageId;

export const filterElementsByPage = <
  T extends Pick<ExcalidrawElement, "pageId">,
>(
  elements: readonly T[],
  pageId: string,
  defaultPageId: string = DEFAULT_PAGE_ID,
): T[] =>
  elements.filter((element) => isElementOnPage(element, pageId, defaultPageId));

export const stampElementPageId = <T extends ExcalidrawElement>(
  element: T,
  activePageId: string,
  defaultPageId: string = DEFAULT_PAGE_ID,
): T => {
  if (activePageId === defaultPageId) {
    if (element.pageId == null || element.pageId === defaultPageId) {
      return element;
    }
    const { pageId: _removed, ...rest } = element;
    return rest as T;
  }

  if (element.pageId === activePageId) {
    return element;
  }

  return {
    ...element,
    pageId: activePageId,
  };
};
