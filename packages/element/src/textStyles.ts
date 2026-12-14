import diff from "fast-diff";

import { getFontString, isRTL } from "@excalidraw/common";

import { getLineWidth } from "./textMeasurements";
import { getWrappedTextLines } from "./textWrapping";

import type { RenderEnvironment } from "./renderEnvironment";
import type { ExcalidrawTextElement, TextStyleRange } from "./types";

// Latest write wins per layer, with a stable tie break for concurrent writes.
// Split only at style boundaries, never into individual characters.
export const normalizeTextStyles = (
  ranges: readonly TextStyleRange[],
  length: number,
): TextStyleRange[] => {
  if (!Array.isArray(ranges)) {
    return [];
  }
  const result: TextStyleRange[] = [];
  for (const kind of ["color", "highlight"] as const) {
    const layer = ranges
      .filter(
        (r) =>
          r?.kind === kind &&
          Number.isSafeInteger(r.start) &&
          Number.isSafeInteger(r.end) &&
          r.end > r.start &&
          r.start < length &&
          r.end > 0 &&
          (r.value === null ||
            (typeof r.value === "string" &&
              /^(#[\da-f]{3,8}|[a-z]+|rgba?\([\d.,% ]+\))$/i.test(r.value))),
      )
      .map((r) => ({
        kind,
        start: Math.max(0, r.start),
        end: Math.min(length, r.end),
        value: r.value,
        version: Number.isSafeInteger(r.version) ? r.version : 0,
      }));
    const boundaries = [
      ...new Set(layer.flatMap((r) => [r.start, r.end])),
    ].sort((a, b) => a - b);
    layer.sort((a, b) => a.start - b.start);
    let active: TextStyleRange[] = [];
    let cursor = 0;
    for (let i = 0; i < boundaries.length - 1; i++) {
      const start = boundaries[i];
      const end = boundaries[i + 1];
      active = active.filter((r) => r.end > start);
      while (layer[cursor]?.start === start) {
        active.push(layer[cursor++]);
      }
      if (!active.length) {
        continue;
      }
      const winner = active.reduce((a, b) =>
        a.version !== b.version
          ? a.version > b.version
            ? a
            : b
          : (a.value ?? "") < (b.value ?? "")
          ? a
          : b,
      );
      const prev = result[result.length - 1];
      if (
        prev?.kind === kind &&
        prev.end === start &&
        prev.version === winner.version &&
        prev.value === winner.value
      ) {
        result[result.length - 1] = { ...prev, end };
      } else {
        result.push({ ...winner, start, end });
      }
    }
  }
  return result;
};

// Insertions strictly inside a range inherit it. At either edge they belong
// outside. Use the editor's cursor to disambiguate edits in repeated text.
export const remapTextStyles = (
  ranges: readonly TextStyleRange[],
  before: string,
  after: string,
  cursor?: diff.CursorInfo,
) => {
  let offset = 0;
  let result = [...ranges];
  const edits = diff(before, after, cursor);
  for (let i = 0; i < edits.length; i++) {
    const [op, text] = edits[i];
    if (op === diff.EQUAL) {
      offset += text.length;
      continue;
    }
    // Treat delete + insert as one replacement so retyping a selected
    // word retains the styles that covered the entire selection.
    const removed = op === diff.DELETE ? text.length : 0;
    const inserted =
      op === diff.INSERT
        ? text.length
        : edits[i + 1]?.[0] === diff.INSERT
        ? edits[++i][1].length
        : 0;
    const from = offset;
    const to = from + removed;
    const delta = inserted - removed;
    result = result
      .map((r) => {
        if (r.end <= from) {
          return r;
        }
        if (r.start >= to) {
          return { ...r, start: r.start + delta, end: r.end + delta };
        }
        return {
          ...r,
          start: r.start <= from ? r.start : from + inserted,
          end: r.end >= to ? r.end + delta : from,
        };
      })
      .filter((r) => r.start < r.end);
    offset += inserted;
  }
  return result;
};

export const getTextRuns = (
  text: string,
  ranges: readonly TextStyleRange[],
  offset = 0,
) => {
  const end = offset + text.length;
  // Ranges in the same layer never overlap. Apply changes at the
  // boundaries so long selections do not rescan every range per run.
  const changes = new Map<number, { color?: string; highlight?: string }>();
  for (const r of ranges) {
    if (!r.value || r.start >= end || r.end <= offset) {
      continue;
    }
    const start = Math.max(offset, r.start);
    const stop = Math.min(end, r.end);
    changes.set(start, { ...changes.get(start), [r.kind]: r.value });
    changes.set(stop, { [r.kind]: undefined, ...changes.get(stop) });
  }
  const boundaries = [...new Set([offset, ...changes.keys(), end])].sort(
    (a, b) => a - b,
  );
  const style: { color?: string; highlight?: string } = {};
  return boundaries.slice(1).map((to, i) => {
    const from = boundaries[i];
    Object.assign(style, changes.get(from));
    return { text: text.slice(from - offset, to - offset), ...style };
  });
};

// Use the exact persisted visual lines, even when the export host has
// different font metrics. Soft breaks may replace trailing whitespace.
export const layoutTextRuns = (
  element: ExcalidrawTextElement,
  env?: RenderEnvironment,
) => {
  const font = getFontString(element);
  const rtl = isRTL(element.text);
  const original = element.originalText;
  const source =
    element.text === original ? original : original.normalize("NFC");
  const styles = element.textStyles ?? [];
  // Tokenization normalizes decomposed characters when wrapping. Map
  // boundaries, including a range covering the composed character itself.
  const ranges =
    source === original
      ? styles
      : styles.map((r) => ({
          ...r,
          start: original.slice(0, r.start).normalize("NFC").length,
          end: original.slice(0, r.end).normalize("NFC").length,
        }));
  const lines = getWrappedTextLines(
    source,
    font,
    element.text === original ? Infinity : element.width,
    env,
  );
  const rendered = element.text.replace(/\r\n?/g, "\n").split("\n");
  const matches =
    lines.length === rendered.length &&
    lines.every((line, i) => line.text === rendered[i]);
  let offset = 0;
  return rendered.map((line, index) => {
    let start = lines[index]?.start;
    if (!matches) {
      // Bound labels can be narrower than the container's wrap width.
      // Consume the saved lines in order, skipping trimmed spaces only.
      const normalized = line.normalize("NFC");
      while (
        !source.startsWith(normalized, offset) &&
        /\s/.test(source[offset])
      ) {
        offset++;
      }
      start = offset;
      offset += normalized.length;
      if (source[offset] === "\n") {
        offset++;
      }
    }
    const width = getLineWidth(line, font, env);
    const left =
      element.textAlign === "center"
        ? (element.width - width) / 2
        : element.textAlign === "right"
        ? element.width - width
        : 0;
    let prefix = "";
    let advance = 0;
    return getTextRuns(line, ranges, start).map((run) => {
      prefix += run.text;
      const next =
        prefix.length === line.length ? width : getLineWidth(prefix, font, env);
      const x = left + (rtl ? width - next : advance);
      const runWidth = next - advance;
      advance = next;
      return { ...run, x, width: runWidth };
    });
  });
};
