import clsx from "clsx";
import React, { useEffect, useRef, useState } from "react";

import { KEYS } from "@excalidraw/common";

import { t } from "../i18n";

import { useApp } from "./App";
import { CloseIcon, PlusIcon } from "./icons";

import "./PageTabs.scss";

import type { UIAppState } from "../types";

export const PageTabs = ({
  appState,
  className,
}: {
  appState: UIAppState;
  className?: string;
}) => {
  const app = useApp();
  const { pages, activePageId, viewModeEnabled } = appState;

  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingPageId && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingPageId]);

  // Cancel editing if the edited page was removed
  useEffect(() => {
    if (editingPageId && !pages.some((p) => p.id === editingPageId)) {
      setEditingPageId(null);
    }
  }, [editingPageId, pages]);

  const startRename = (pageId: string, currentName: string) => {
    if (viewModeEnabled) {
      return;
    }
    setEditingPageId(pageId);
    setEditingName(currentName);
  };

  const commitRename = () => {
    if (editingPageId) {
      const trimmed = editingName.trim();
      if (trimmed) {
        app.renamePage(editingPageId, trimmed);
      }
      setEditingPageId(null);
    }
  };

  const cancelRename = () => {
    setEditingPageId(null);
  };

  const handleTabKeyDown = (
    event: React.KeyboardEvent<HTMLDivElement>,
    pageId: string,
    pageName: string,
    index: number,
  ) => {
    if (editingPageId === pageId) {
      return;
    }

    if (event.key === "F2" && !viewModeEnabled) {
      event.preventDefault();
      event.stopPropagation();
      startRename(pageId, pageName);
      return;
    }

    if (event.altKey && !viewModeEnabled) {
      if (event.key === KEYS.ARROW_LEFT && index > 0) {
        event.preventDefault();
        event.stopPropagation();
        app.reorderPages(index, index - 1);
      } else if (event.key === KEYS.ARROW_RIGHT && index < pages.length - 1) {
        event.preventDefault();
        event.stopPropagation();
        app.reorderPages(index, index + 1);
      }
    }
  };

  return (
    <div
      className={clsx("page-tabs", className)}
      data-testid="page-tabs"
      data-viewport-ui="bottom"
    >
      <div
        className="page-tabs__list"
        role="tablist"
        aria-label={t("pages.tablist")}
      >
        {pages.map((page, index) => {
          const isActive = page.id === activePageId;
          const isEditing = editingPageId === page.id;

          return (
            <div
              key={page.id}
              role="tab"
              tabIndex={isActive ? 0 : -1}
              aria-selected={isActive}
              data-testid={`page-tab-${page.id}`}
              className={clsx("page-tabs__tab", {
                "page-tabs__tab--active": isActive,
                "page-tabs__tab--dragging": draggedIndex === index,
                "page-tabs__tab--drag-over":
                  dragOverIndex === index && draggedIndex !== index,
              })}
              draggable={!viewModeEnabled && !isEditing}
              onClick={() => {
                if (!isEditing) {
                  app.switchPage(page.id);
                }
              }}
              onDoubleClick={(event) => {
                event.stopPropagation();
                startRename(page.id, page.name);
              }}
              onKeyDown={(event) =>
                handleTabKeyDown(event, page.id, page.name, index)
              }
              onDragStart={(event) => {
                if (viewModeEnabled || isEditing) {
                  event.preventDefault();
                  return;
                }
                setDraggedIndex(index);
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", String(index));
              }}
              onDragOver={(event) => {
                if (viewModeEnabled) {
                  return;
                }
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                if (dragOverIndex !== index) {
                  setDragOverIndex(index);
                }
              }}
              onDragLeave={() => {
                if (dragOverIndex === index) {
                  setDragOverIndex(null);
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                const fromIndex =
                  draggedIndex !== null
                    ? draggedIndex
                    : Number.parseInt(
                        event.dataTransfer.getData("text/plain"),
                        10,
                      );
                if (Number.isInteger(fromIndex) && fromIndex !== index) {
                  app.reorderPages(fromIndex, index);
                }
                setDraggedIndex(null);
                setDragOverIndex(null);
              }}
              onDragEnd={() => {
                setDraggedIndex(null);
                setDragOverIndex(null);
              }}
            >
              {isEditing ? (
                <input
                  ref={inputRef}
                  type="text"
                  className="page-tabs__rename-input"
                  data-testid="page-rename-input"
                  aria-label={t("pages.renamePage")}
                  value={editingName}
                  onChange={(event) => setEditingName(event.target.value)}
                  onBlur={commitRename}
                  onClick={(event) => event.stopPropagation()}
                  onKeyDown={(event) => {
                    event.stopPropagation();
                    if (event.key === KEYS.ENTER) {
                      event.preventDefault();
                      commitRename();
                    } else if (event.key === KEYS.ESCAPE) {
                      event.preventDefault();
                      cancelRename();
                    }
                  }}
                />
              ) : (
                <span className="page-tabs__label" title={page.name}>
                  {page.name}
                </span>
              )}
              {!viewModeEnabled && pages.length > 1 && !isEditing && (
                <button
                  type="button"
                  className="page-tabs__delete"
                  data-testid={`delete-page-${page.id}`}
                  aria-label={t("pages.deletePage")}
                  title={t("pages.deletePage")}
                  onClick={(event) => {
                    event.stopPropagation();
                    app.deletePage(page.id);
                  }}
                >
                  {CloseIcon}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {!viewModeEnabled && (
        <button
          type="button"
          className="page-tabs__add"
          data-testid="add-page-button"
          aria-label={t("pages.addPage")}
          title={t("pages.addPage")}
          onClick={() => app.addPage()}
        >
          {PlusIcon}
        </button>
      )}
    </div>
  );
};
