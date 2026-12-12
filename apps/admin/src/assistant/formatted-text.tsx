import { useMemo, type ReactNode } from 'react';

/**
 * Light Markdown for assistant replies, rendered as React elements (never HTML).
 *
 * Model text is untrusted, so this is a small local formatter rather than a Markdown
 * renderer: it knows **bold**, *italic* or _italic_, `code`, bullet and numbered lists
 * (nested by indentation), `#` headings (shown as a bold line) and blank-line paragraphs.
 * Everything else, including links and unbalanced markers, stays plain text as typed.
 *
 * Every text leaf records its offset in the source text, so a progressive reveal can show
 * the formatted reply up to a source position without ever flashing raw markers.
 */

export type FormattedInline =
  | { kind: 'text'; text: string; start: number }
  | { kind: 'code'; text: string; start: number }
  | { kind: 'strong' | 'em'; start: number; children: FormattedInline[] };

/** One source line of content; `start` is the offset of its first content character. */
export interface FormattedLine {
  start: number;
  inline: FormattedInline[];
}

export interface FormattedListItem {
  start: number;
  lines: FormattedLine[];
  children: FormattedList[];
}

export interface FormattedList {
  kind: 'list';
  ordered: boolean;
  start: number;
  items: FormattedListItem[];
}

export type FormattedBlock =
  | { kind: 'paragraph'; start: number; lines: FormattedLine[] }
  | { kind: 'heading'; start: number; line: FormattedLine }
  | FormattedList;

const listMarker = /^([ \t]*)([-*•]|\d{1,9}[.)])[ \t]+(.*)$/;
const headingMarker = /^ {0,3}#{1,6}[ \t]+(.*)$/;

function indentWidth(space: string): number {
  let width = 0;
  for (const char of space) width += char === '\t' ? 4 : 1;
  return width;
}

const isSpace = (char: string | undefined) => !char || /\s/.test(char);
const isWord = (char: string | undefined) => !!char && /[\p{L}\p{N}]/u.test(char);

/** Parses inline markers in `source[from, to)`; `base` is the offset of `source` in the text. */
function parseInline(
  source: string,
  base: number,
  from = 0,
  to = source.length,
): FormattedInline[] {
  const nodes: FormattedInline[] = [];
  let textStart = from;
  const flush = (end: number) => {
    if (end > textStart)
      nodes.push({
        kind: 'text',
        text: source.slice(textStart, end),
        start: base + textStart,
      });
  };
  let i = from;
  while (i < to) {
    const char = source.charAt(i);
    if (char === '`') {
      let run = 1;
      while (i + run < to && source.charAt(i + run) === '`') run += 1;
      const fence = '`'.repeat(run);
      let close = source.indexOf(fence, i + run);
      // The closing run must be exactly as long as the opening one.
      while (close !== -1 && close + run < to && source.charAt(close + run) === '`')
        close = source.indexOf(fence, close + run + 1);
      if (close !== -1 && close + run <= to && source.slice(i + run, close).trim()) {
        flush(i);
        nodes.push({
          kind: 'code',
          text: source.slice(i + run, close),
          start: base + i + run,
        });
        i = close + run;
        textStart = i;
      } else i += run;
      continue;
    }
    if (char === '*' && source.charAt(i + 1) === '*') {
      const open = i + 2;
      if (!isSpace(source.charAt(open)) && source.charAt(open) !== '*') {
        let close = source.indexOf('**', open);
        while (close !== -1 && close < to && isSpace(source.charAt(close - 1)))
          close = source.indexOf('**', close + 1);
        if (close !== -1 && close + 2 <= to && close > open) {
          flush(i);
          nodes.push({
            kind: 'strong',
            start: base + open,
            children: parseInline(source, base, open, close),
          });
          i = close + 2;
          textStart = i;
          continue;
        }
      }
      i += 2;
      continue;
    }
    if (char === '*' || char === '_') {
      const open = i + 1;
      const opens =
        !isSpace(source.charAt(open)) &&
        source.charAt(open) !== char &&
        (char === '*' || !isWord(source.charAt(i - 1)));
      if (opens) {
        let close = open;
        let found = -1;
        while (close < to) {
          close = source.indexOf(char, close + 1);
          if (close === -1 || close >= to) break;
          const doubled =
            source.charAt(close + 1) === char || source.charAt(close - 1) === char;
          if (
            !doubled &&
            !isSpace(source.charAt(close - 1)) &&
            (char === '*' || !isWord(source.charAt(close + 1)))
          ) {
            found = close;
            break;
          }
        }
        if (found !== -1) {
          flush(i);
          nodes.push({
            kind: 'em',
            start: base + open,
            children: parseInline(source, base, open, found),
          });
          i = found + 1;
          textStart = i;
          continue;
        }
      }
      i += 1;
      continue;
    }
    i += 1;
  }
  flush(to);
  return nodes;
}

function contentLine(raw: string, lineStart: number, offset: number): FormattedLine {
  const rest = raw.slice(offset);
  const lead = rest.length - rest.trimStart().length;
  const content = rest.trim();
  return {
    start: lineStart + offset + lead,
    inline: parseInline(content, lineStart + offset + lead),
  };
}

/** Pure: splits text into paragraphs, headings and (nested) lists. Never throws. */
export function parseFormattedText(text: string): FormattedBlock[] {
  const blocks: FormattedBlock[] = [];
  let paragraph: { kind: 'paragraph'; start: number; lines: FormattedLine[] } | null =
    null;
  /** Open lists, outermost first, with the indentation of their markers. */
  let stack: { indent: number; list: FormattedList }[] = [];
  let blank = false;

  let lineStart = 0;
  for (const rawLine of text.split('\n')) {
    const start = lineStart;
    lineStart += rawLine.length + 1;
    const raw = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;

    if (!raw.trim()) {
      paragraph = null;
      blank = true;
      continue;
    }

    const item = listMarker.exec(raw);
    if (item) {
      paragraph = null;
      const space = item[1] ?? '';
      const marker = item[2] ?? '';
      const indent = indentWidth(space);
      const ordered = /\d/.test(marker);
      const line = contentLine(raw, start, space.length + marker.length);
      const entry: FormattedListItem = {
        start: line.start,
        lines: [line],
        children: [],
      };
      const list: FormattedList = {
        kind: 'list',
        ordered,
        start: line.start,
        items: [entry],
      };
      // Lists stay open across blank lines, so a loose list ("- a", blank, "- b") is one list.
      while (stack.length > 1 && (stack.at(-1)?.indent ?? 0) > indent) stack.pop();
      const top = stack.at(-1);
      const parent = top?.list.items.at(-1);
      if (!top) {
        blocks.push(list);
        stack = [{ indent, list }];
      } else if (indent > top.indent && parent) {
        parent.children.push(list);
        stack.push({ indent, list });
      } else if (top.list.ordered === ordered) {
        top.list.items.push(entry);
      } else {
        // Same level, other list type: a sibling list in the same container.
        const holder = stack.at(-2)?.list.items.at(-1);
        if (holder) holder.children.push(list);
        else blocks.push(list);
        stack[stack.length - 1] = { indent: Math.min(indent, top.indent), list };
      }
      blank = false;
      continue;
    }

    const heading = headingMarker.exec(raw);
    if (heading) {
      paragraph = null;
      stack = [];
      const line = contentLine(raw, start, raw.length - (heading[1] ?? '').length);
      blocks.push({ kind: 'heading', start: line.start, line });
      blank = false;
      continue;
    }

    const line = contentLine(raw, start, 0);
    const indented = /^[ \t]/.test(raw);
    const openItem = stack.at(-1)?.list.items.at(-1);
    if (openItem && indented && !blank) {
      // An indented line under a list item continues that item.
      openItem.lines.push(line);
    } else if (paragraph && !blank) {
      paragraph.lines.push(line);
    } else {
      stack = [];
      paragraph = { kind: 'paragraph', start: line.start, lines: [line] };
      blocks.push(paragraph);
    }
    blank = false;
  }
  return blocks;
}

interface RenderContext {
  limit: number;
  caret: ReactNode;
  caretLine: number;
}

function renderInline(nodes: FormattedInline[], context: RenderContext): ReactNode[] {
  const out: ReactNode[] = [];
  for (const node of nodes) {
    if (node.start >= context.limit) break;
    if (node.kind === 'text') out.push(node.text.slice(0, context.limit - node.start));
    else if (node.kind === 'code')
      out.push(
        <code key={node.start}>{node.text.slice(0, context.limit - node.start)}</code>,
      );
    else {
      const children = renderInline(node.children, context);
      if (!children.length) continue;
      out.push(
        node.kind === 'strong' ? (
          <strong key={node.start}>{children}</strong>
        ) : (
          <em key={node.start}>{children}</em>
        ),
      );
    }
  }
  return out;
}

function renderLines(lines: FormattedLine[], context: RenderContext): ReactNode[] {
  const out: ReactNode[] = [];
  for (const line of lines) {
    if (line.start >= context.limit) break;
    if (out.length) out.push(<br key={`br-${line.start}`} />);
    out.push(...renderInline(line.inline, context));
    if (line.start === context.caretLine) out.push(context.caret);
  }
  return out;
}

function renderList(list: FormattedList, context: RenderContext): ReactNode {
  const Tag = list.ordered ? 'ol' : 'ul';
  return (
    <Tag key={list.start}>
      {list.items
        .filter((item) => item.start < context.limit)
        .map((item) => (
          <li key={item.start}>
            {renderLines(item.lines, context)}
            {item.children
              .filter((child) => child.start < context.limit)
              .map((child) => renderList(child, context))}
          </li>
        ))}
    </Tag>
  );
}

function lineStarts(blocks: FormattedBlock[], into: number[]): number[] {
  for (const block of blocks) {
    if (block.kind === 'heading') into.push(block.line.start);
    else if (block.kind === 'paragraph') into.push(...block.lines.map((l) => l.start));
    else
      for (const item of block.items) {
        into.push(...item.lines.map((l) => l.start));
        lineStarts(item.children, into);
      }
  }
  return into;
}

/**
 * Renders parsed blocks, showing only source text before `limit`, with `caret` (a keyed
 * element) after the last visible line.
 */
export function renderFormattedBlocks(
  blocks: FormattedBlock[],
  limit = Infinity,
  caret: ReactNode = null,
): ReactNode[] {
  let caretLine = -1;
  if (caret)
    for (const start of lineStarts(blocks, []))
      if (start < limit && start > caretLine) caretLine = start;
  if (caret && caretLine === -1) return [caret];
  const context: RenderContext = { limit, caret, caretLine };
  return blocks
    .filter((block) => block.start < limit)
    .map((block) => {
      if (block.kind === 'paragraph')
        return <p key={block.start}>{renderLines(block.lines, context)}</p>;
      if (block.kind === 'heading')
        return (
          <p key={block.start} className="assistant-formatted-heading">
            <strong>{renderLines([block.line], context)}</strong>
          </p>
        );
      return renderList(block, context);
    });
}

/**
 * Assistant reply text with light formatting. With `limit`, only the source text before that
 * offset is shown (for the progressive reveal), followed by `caret`.
 */
export function FormattedText({
  text,
  limit,
  caret,
}: {
  text: string;
  limit?: number;
  caret?: ReactNode;
}) {
  const blocks = useMemo(() => parseFormattedText(text), [text]);
  return <>{renderFormattedBlocks(blocks, limit, caret)}</>;
}
