import React, { useState, useRef, useEffect } from "react";

import type { DrawingPage } from "@excalidraw/element/pages";

import { t } from "../i18n";

import "./PageTabs.scss";

export const PageTabs = ({
  pages,
  active,
  readOnly,
  onSwitch,
  onCreate,
  onDelete,
  onEdit,
}: {
  pages: readonly DrawingPage[];
  active: string;
  readOnly: boolean;
  onSwitch: (id: string) => void;
  onCreate: () => void;
  onDelete: () => void;
  onEdit: (page: DrawingPage) => void;
}) => {
  const [editing, setEditing] = useState("");
  const [confirming, setConfirming] = useState("");
  const index = pages.findIndex((page) => page.id === active);
  const current = pages[index];
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selected.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [active, index]);
  const move = (direction: number) => {
    const neighbor = pages[index + direction];
    const beyond = pages[index + 2 * direction];
    onEdit({
      ...current,
      position: beyond
        ? (neighbor.position + beyond.position) / 2
        : neighbor.position + direction,
    });
  };
  if (!current) {
    return null;
  }
  return (
    <div
      className="PageTabs"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div role="tablist" aria-label={t("pages.title")}>
        {pages.map((page) =>
          editing === page.id ? (
            <input
              key={page.id}
              aria-label={t("pages.name")}
              defaultValue={page.name}
              autoFocus
              onFocus={(event) => event.target.select()}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Enter") {
                  event.currentTarget.blur();
                }
                if (event.key === "Escape") {
                  setEditing("");
                }
              }}
              onBlur={(event) => {
                const name = event.currentTarget.value.trim();
                if (name && name !== page.name) {
                  onEdit({ ...page, name });
                }
                setEditing("");
              }}
            />
          ) : (
            <button
              type="button"
              role="tab"
              aria-selected={active === page.id}
              key={page.id}
              ref={active === page.id ? selected : null}
              onDoubleClick={() => !readOnly && setEditing(page.id)}
              onClick={() => {
                setConfirming("");
                onSwitch(page.id);
              }}
            >
              {page.name}
            </button>
          ),
        )}
      </div>
      {!readOnly &&
        (confirming === active ? (
          <>
            <button
              type="button"
              onClick={() => {
                setConfirming("");
                onDelete();
              }}
            >
              {t("pages.confirmDelete")}
            </button>
            <button type="button" onClick={() => setConfirming("")}>
              {t("buttons.cancel")}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              title={t("pages.create")}
              aria-label={t("pages.create")}
              onClick={onCreate}
            >
              ＋
            </button>
            <button
              type="button"
              title={t("pages.rename")}
              aria-label={t("pages.rename")}
              onClick={() => setEditing(active)}
            >
              ✎
            </button>
            {pages.length > 1 && (
              <>
                <button
                  type="button"
                  title={t("pages.moveLeft")}
                  aria-label={t("pages.moveLeft")}
                  disabled={!index}
                  onClick={() => move(-1)}
                >
                  ‹
                </button>
                <button
                  type="button"
                  title={t("pages.moveRight")}
                  aria-label={t("pages.moveRight")}
                  disabled={index === pages.length - 1}
                  onClick={() => move(1)}
                >
                  ›
                </button>
                <button
                  type="button"
                  title={t("pages.delete")}
                  aria-label={t("pages.delete")}
                  onClick={() => setConfirming(active)}
                >
                  ×
                </button>
              </>
            )}
          </>
        ))}
    </div>
  );
};
