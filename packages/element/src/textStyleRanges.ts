import { isTransparent } from "@excalidraw/common";

import { getWrappedTextLines, type WrappedTextLine } from "./textWrapping";

import type { RenderEnvironment } from "./renderEnvironment";
import type {
  ExcalidrawTextElement,
  FontString,
  TextStyleRange,
} from "./types";

export type TextStyleUpdate = Readonly<{
  /** string sets text color, null clears override, undefined leaves unchanged */
  color?: string | null;
  /** string sets highlight color (transparent clears), null clears, undefined leaves unchanged */
  backgroundColor?: string | null;
}>;

export type StyledTextRun = Readonly<{
  text: string;
  start: number;
  end: number;
  color?: string;
  backgroundColor?: string;
}>;

export type StyledTextLine = Readonly<{
  line: WrappedTextLine;
  runs: StyledTextRun[];
}>;

const normalizeColorValue = (value: unknown): string | undefined => {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

const normalizeBackgroundColorValue = (value: unknown): string | undefined => {
  const normalized = normalizeColorValue(value);
  if (!normalized || isTransparent(normalized)) {
    return undefined;
  }
  return normalized;
};

const makeRange = (
  start: number,
  end: number,
  color: string | undefined,
  backgroundColor: string | undefined,
): TextStyleRange | null => {
  if (start >= end || (!color && !backgroundColor)) {
    return null;
  }
  const range: {
    start: number;
    end: number;
    color?: string;
    backgroundColor?: string;
  } = { start, end };
  if (color) {
    range.color = color;
  }
  if (backgroundColor) {
    range.backgroundColor = backgroundColor;
  }
  return range;
};

const stylesEqual = (a: TextStyleRange, b: TextStyleRange): boolean =>
  a.color === b.color && a.backgroundColor === b.backgroundColor;

const coalesceSortedRanges = (
  ranges: readonly TextStyleRange[],
): TextStyleRange[] | undefined => {
  if (!ranges.length) {
    return undefined;
  }
  const out: TextStyleRange[] = [];
  for (const range of ranges) {
    if (range.start >= range.end || (!range.color && !range.backgroundColor)) {
      continue;
    }
    const prev = out[out.length - 1];
    if (prev && prev.end === range.start && stylesEqual(prev, range)) {
      out[out.length - 1] = {
        ...prev,
        end: range.end,
      };
    } else {
      out.push(range);
    }
  }
  return out.length > 0 ? out : undefined;
};

const clampOffset = (offset: number, max: number): number =>
  Math.max(0, Math.min(max, Math.floor(offset)));

/**
 * Canonicalizes a list of text style ranges for a string of length `textLength`:
 * clamps offsets, drops empty/invalid ranges, resolves overlaps (later ranges win
 * per property), sorts by `start`, and coalesces adjacent identical ranges.
 * Returns `undefined` when no styled ranges remain.
 */
export const normalizeTextStyleRanges = (
  ranges: readonly TextStyleRange[] | null | undefined,
  textLength: number,
): TextStyleRange[] | undefined => {
  if (!ranges || !ranges.length || textLength <= 0) {
    return undefined;
  }

  let acc: TextStyleRange[] | undefined = undefined;
  for (const raw of ranges) {
    if (!raw || !Number.isFinite(raw.start) || !Number.isFinite(raw.end)) {
      continue;
    }
    const start = clampOffset(raw.start, textLength);
    const end = clampOffset(raw.end, textLength);
    if (start >= end) {
      continue;
    }
    const color = normalizeColorValue(raw.color);
    const backgroundColor = normalizeBackgroundColorValue(raw.backgroundColor);
    if (!color && !backgroundColor) {
      continue;
    }
    acc = applyTextStyleRange(
      acc,
      start,
      end,
      {
        ...(color ? { color } : {}),
        ...(backgroundColor ? { backgroundColor } : {}),
      },
      textLength,
    );
  }

  return acc;
};

/**
 * Restores and sanitizes untrusted `styleRanges` loaded from persisted/legacy files.
 */
export const restoreTextStyleRanges = (
  rawRanges: unknown,
  textLength: number,
): TextStyleRange[] | undefined => {
  if (!Array.isArray(rawRanges) || rawRanges.length === 0 || textLength <= 0) {
    return undefined;
  }
  const candidates: TextStyleRange[] = [];
  for (const item of rawRanges) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const record = item as Record<string, unknown>;
    if (
      typeof record.start !== "number" ||
      typeof record.end !== "number" ||
      !Number.isFinite(record.start) ||
      !Number.isFinite(record.end)
    ) {
      continue;
    }
    const start = clampOffset(record.start, textLength);
    const end = clampOffset(record.end, textLength);
    const color = normalizeColorValue(record.color);
    const backgroundColor = normalizeBackgroundColorValue(
      record.backgroundColor,
    );
    const range = makeRange(start, end, color, backgroundColor);
    if (range) {
      candidates.push(range);
    }
  }
  return normalizeTextStyleRanges(candidates, textLength);
};

/**
 * Applies a style update to `[start, end)` on existing sorted, non-overlapping ranges.
 */
export const applyTextStyleRange = (
  ranges: readonly TextStyleRange[] | null | undefined,
  rawStart: number,
  rawEnd: number,
  style: TextStyleUpdate,
  textLength: number,
): TextStyleRange[] | undefined => {
  if (textLength <= 0) {
    return undefined;
  }

  const start = clampOffset(Math.min(rawStart, rawEnd), textLength);
  const end = clampOffset(Math.max(rawStart, rawEnd), textLength);

  if (start >= end) {
    return coalesceSortedRanges(ranges ?? []);
  }

  const resolveStyle = (
    existing?: TextStyleRange,
  ): { color?: string; backgroundColor?: string } => {
    const color =
      style.color === undefined
        ? existing?.color
        : style.color === null
        ? undefined
        : normalizeColorValue(style.color);
    const backgroundColor =
      style.backgroundColor === undefined
        ? existing?.backgroundColor
        : style.backgroundColor === null
        ? undefined
        : normalizeBackgroundColorValue(style.backgroundColor);
    return { color, backgroundColor };
  };

  const result: TextStyleRange[] = [];
  let cursor = start;

  for (const range of ranges ?? []) {
    if (range.end <= start) {
      result.push(range);
      continue;
    }
    if (range.start >= end) {
      if (cursor < end) {
        const merged = resolveStyle();
        const gap = makeRange(
          cursor,
          end,
          merged.color,
          merged.backgroundColor,
        );
        if (gap) {
          result.push(gap);
        }
        cursor = end;
      }
      result.push(range);
      continue;
    }

    // Leading part of `range` before `start`
    if (range.start < start) {
      const before = makeRange(
        range.start,
        start,
        range.color,
        range.backgroundColor,
      );
      if (before) {
        result.push(before);
      }
    }

    // Gap between `cursor` and `range.start` inside `[start, end)`
    const overlapStart = Math.max(range.start, start);
    if (cursor < overlapStart) {
      const merged = resolveStyle();
      const gap = makeRange(
        cursor,
        overlapStart,
        merged.color,
        merged.backgroundColor,
      );
      if (gap) {
        result.push(gap);
      }
    }

    // Overlapping segment
    const overlapEnd = Math.min(range.end, end);
    const merged = resolveStyle(range);
    const overlapped = makeRange(
      overlapStart,
      overlapEnd,
      merged.color,
      merged.backgroundColor,
    );
    if (overlapped) {
      result.push(overlapped);
    }
    cursor = Math.max(cursor, overlapEnd);

    // Trailing part of `range` after `end`
    if (range.end > end) {
      const after = makeRange(
        end,
        range.end,
        range.color,
        range.backgroundColor,
      );
      if (after) {
        result.push(after);
      }
    }
  }

  // Remaining uncovered tail of `[start, end)`
  if (cursor < end) {
    const merged = resolveStyle();
    const tail = makeRange(cursor, end, merged.color, merged.backgroundColor);
    if (tail) {
      result.push(tail);
    }
  }

  return coalesceSortedRanges(result);
};

/**
 * Shifts style ranges in response to a splice edit at `editStart` that deletes
 * `deleteCount` code units and inserts `insertCount` code units.
 */
export const shiftTextStyleRanges = (
  ranges: readonly TextStyleRange[] | null | undefined,
  editStart: number,
  deleteCount: number,
  insertCount: number,
  nextTextLength: number,
): TextStyleRange[] | undefined => {
  if (!ranges || !ranges.length || nextTextLength <= 0) {
    return undefined;
  }

  const editEnd = editStart + deleteCount;
  const delta = insertCount - deleteCount;
  const shifted: TextStyleRange[] = [];

  for (const range of ranges) {
    let nextStart: number;
    let nextEnd: number;

    if (range.end <= editStart) {
      // Strictly before edit
      nextStart = range.start;
      nextEnd = range.end;
    } else if (range.start >= editEnd) {
      // Strictly at or after edit
      nextStart = range.start + delta;
      nextEnd = range.end + delta;
    } else if (deleteCount === 0) {
      // Pure insertion strictly inside range (range.start < editStart < range.end)
      nextStart = range.start;
      nextEnd = range.end + insertCount;
    } else if (range.start < editStart && range.end > editEnd) {
      // Edit is strictly contained inside the range
      nextStart = range.start;
      nextEnd = range.end + delta;
    } else if (range.start < editStart) {
      // Left overlap: range starts before editStart and ends inside [editStart, editEnd]
      nextStart = range.start;
      nextEnd = editStart;
    } else if (range.end > editEnd) {
      // Right overlap: range starts inside [editStart, editEnd) and ends after editEnd
      nextStart = editStart + insertCount;
      nextEnd = range.end + delta;
    } else {
      // Entire range was deleted/replaced
      continue;
    }

    const clampedStart = clampOffset(nextStart, nextTextLength);
    const clampedEnd = clampOffset(nextEnd, nextTextLength);
    const nextRange = makeRange(
      clampedStart,
      clampedEnd,
      range.color,
      range.backgroundColor,
    );
    if (nextRange) {
      shifted.push(nextRange);
    }
  }

  return coalesceSortedRanges(shifted);
};

/**
 * Computes a single minimal splice `{ start, deleteCount, insertCount }`
 * transforming `prevText` into `nextText`.
 */
export const computeTextEditSplice = (
  prevText: string,
  nextText: string,
  caretEndHint?: number | null,
): { start: number; deleteCount: number; insertCount: number } | null => {
  if (prevText === nextText) {
    return null;
  }

  const minLen = Math.min(prevText.length, nextText.length);
  let prefix = 0;
  while (prefix < minLen && prevText[prefix] === nextText[prefix]) {
    prefix++;
  }

  // If a caret position hint is available (e.g. `textarea.selectionEnd` after
  // an edit), avoid letting the common prefix run past the edit's start when
  // inserting/deleting repeated characters.
  if (typeof caretEndHint === "number" && Number.isFinite(caretEndHint)) {
    const delta = nextText.length - prevText.length;
    const maxPrefix = delta >= 0 ? caretEndHint - delta : caretEndHint;
    if (maxPrefix >= 0 && maxPrefix < prefix) {
      prefix = maxPrefix;
    }
  }

  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    prevText[prevText.length - 1 - suffix] ===
      nextText[nextText.length - 1 - suffix]
  ) {
    suffix++;
  }

  return {
    start: prefix,
    deleteCount: prevText.length - prefix - suffix,
    insertCount: nextText.length - prefix - suffix,
  };
};

/**
 * Updates `styleRanges` when `originalText` changes from `prevText` to `nextText`.
 */
export const updateTextStyleRangesForTextEdit = (
  ranges: readonly TextStyleRange[] | null | undefined,
  prevText: string,
  nextText: string,
  caretEndHint?: number | null,
): TextStyleRange[] | undefined => {
  if (!ranges || !ranges.length) {
    return undefined;
  }
  const splice = computeTextEditSplice(prevText, nextText, caretEndHint);
  if (!splice) {
    return normalizeTextStyleRanges(ranges, nextText.length);
  }
  return shiftTextStyleRanges(
    ranges,
    splice.start,
    splice.deleteCount,
    splice.insertCount,
    nextText.length,
  );
};

/**
 * Deterministically merges `overrideRanges` on top of `baseRanges`.
 * Non-overlapping ranges from both sets are preserved; on overlapping characters,
 * `overrideRanges` takes precedence per style property.
 */
export const mergeTextStyleRanges = (
  baseRanges: readonly TextStyleRange[] | null | undefined,
  overrideRanges: readonly TextStyleRange[] | null | undefined,
  textLength: number,
): TextStyleRange[] | undefined => {
  let merged = normalizeTextStyleRanges(baseRanges, textLength);
  const overrides = normalizeTextStyleRanges(overrideRanges, textLength);
  if (!overrides) {
    return merged;
  }
  for (const range of overrides) {
    merged = applyTextStyleRange(
      merged,
      range.start,
      range.end,
      {
        ...(range.color ? { color: range.color } : {}),
        ...(range.backgroundColor
          ? { backgroundColor: range.backgroundColor }
          : {}),
      },
      textLength,
    );
  }
  return merged;
};

/**
 * Maps each visual line in wrapped `text` back to its `[start, end)` UTF-16
 * code-unit offsets in `originalText`.
 */
export const alignWrappedLinesToOriginalText = (
  text: string,
  originalText: string,
): WrappedTextLine[] => {
  const normalizedText = text.replace(/\r\n?/g, "\n");
  const normalizedOriginal = originalText.replace(/\r\n?/g, "\n");
  const lines = normalizedText.split("\n");
  const result: WrappedTextLine[] = [];
  let cursor = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i > 0) {
      if (line.length > 0 && normalizedOriginal.startsWith(line, cursor)) {
        // Immediate continuation (e.g. mid-word soft wrap)
      } else {
        let scan = cursor;
        while (
          scan < normalizedOriginal.length &&
          normalizedOriginal[scan] !== "\n" &&
          /\s/.test(normalizedOriginal[scan])
        ) {
          if (line.length > 0 && normalizedOriginal.startsWith(line, scan)) {
            break;
          }
          scan++;
        }
        if (
          scan < normalizedOriginal.length &&
          normalizedOriginal[scan] === "\n"
        ) {
          cursor = scan + 1;
        } else if (
          line.length > 0 &&
          normalizedOriginal.startsWith(line, scan)
        ) {
          cursor = scan;
        } else if (line.length > 0) {
          const found = normalizedOriginal.indexOf(line, cursor);
          if (found !== -1) {
            cursor = found;
          }
        }
      }
    }

    const start = Math.min(cursor, normalizedOriginal.length);
    const end = Math.min(start + line.length, normalizedOriginal.length);
    result.push({ text: line, start, end });
    cursor = end;
  }

  return result;
};

/**
 * Splits a visual line into contiguous runs with uniform styling.
 */
export const getStyledRunsForLine = (
  line: WrappedTextLine,
  ranges: readonly TextStyleRange[] | null | undefined,
): StyledTextRun[] => {
  if (!line.text.length) {
    return [];
  }
  if (!ranges || !ranges.length) {
    return [{ text: line.text, start: line.start, end: line.end }];
  }

  const runs: StyledTextRun[] = [];
  let cursor = line.start;

  for (const range of ranges) {
    if (range.end <= line.start) {
      continue;
    }
    if (range.start >= line.end) {
      break;
    }

    const overlapStart = Math.max(range.start, line.start);
    const overlapEnd = Math.min(range.end, line.end);

    if (cursor < overlapStart) {
      runs.push({
        text: line.text.slice(cursor - line.start, overlapStart - line.start),
        start: cursor,
        end: overlapStart,
      });
    }

    if (overlapStart < overlapEnd) {
      const run: {
        text: string;
        start: number;
        end: number;
        color?: string;
        backgroundColor?: string;
      } = {
        text: line.text.slice(
          overlapStart - line.start,
          overlapEnd - line.start,
        ),
        start: overlapStart,
        end: overlapEnd,
      };
      if (range.color) {
        run.color = range.color;
      }
      if (range.backgroundColor) {
        run.backgroundColor = range.backgroundColor;
      }
      runs.push(run);
      cursor = overlapEnd;
    }
  }

  if (cursor < line.end) {
    runs.push({
      text: line.text.slice(cursor - line.start, line.end - line.start),
      start: cursor,
      end: line.end,
    });
  }

  return runs;
};

/**
 * Aligns `text` lines against `originalText` and slices `styleRanges` into
 * per-line styled runs.
 */
export const getStyledTextLines = (
  text: string,
  originalText: string,
  ranges: readonly TextStyleRange[] | null | undefined,
): StyledTextLine[] => {
  const alignedLines = alignWrappedLinesToOriginalText(text, originalText);
  return alignedLines.map((line) => ({
    line,
    runs: getStyledRunsForLine(line, ranges),
  }));
};

/**
 * Wraps `originalText` to `maxWidth` and returns each visual line along with
 * its aligned styled runs.
 */
export const getWrappedStyledTextLines = (
  originalText: string,
  font: FontString,
  maxWidth: number,
  ranges: readonly TextStyleRange[] | null | undefined,
  env?: RenderEnvironment,
): StyledTextLine[] => {
  const wrappedLines = getWrappedTextLines(originalText, font, maxWidth, env);
  return wrappedLines.map((line) => ({
    line,
    runs: getStyledRunsForLine(line, ranges),
  }));
};

/**
 * Returns the common text color and highlight background color across `[start, end)`.
 * Returns `null` for a property when the selection contains mixed values.
 */
export const getCommonTextStyleInRange = (
  element: Pick<
    ExcalidrawTextElement,
    "strokeColor" | "styleRanges" | "originalText"
  >,
  rawStart: number,
  rawEnd: number,
): { color: string | null; backgroundColor: string | null } => {
  const len = element.originalText.length;
  const start = clampOffset(Math.min(rawStart, rawEnd), len);
  const end = clampOffset(Math.max(rawStart, rawEnd), len);

  if (start >= end) {
    return {
      color: element.strokeColor,
      backgroundColor: "transparent",
    };
  }

  const runs = getStyledRunsForLine(
    { text: element.originalText.slice(start, end), start, end },
    element.styleRanges,
  );

  let commonColor: string | null | undefined;
  let commonBg: string | null | undefined;

  for (const run of runs) {
    const runColor = run.color ?? element.strokeColor;
    const runBg = run.backgroundColor ?? "transparent";
    if (commonColor === undefined) {
      commonColor = runColor;
    } else if (commonColor !== runColor) {
      commonColor = null;
    }
    if (commonBg === undefined) {
      commonBg = runBg;
    } else if (commonBg !== runBg) {
      commonBg = null;
    }
  }

  return {
    color: commonColor === undefined ? element.strokeColor : commonColor,
    backgroundColor: commonBg === undefined ? "transparent" : commonBg,
  };
};
