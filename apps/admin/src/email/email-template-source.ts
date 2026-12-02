import type { EmailImage, EmailSection } from '@market/api';

/**
 * Synchronization between the visual section list and HTML source. Visual → source always works.
 * Source → visual only succeeds when the source is exactly the simple markup the visual editor
 * writes; anything richer stays in source mode, so custom HTML is never silently discarded.
 * The server parses and validates the source again; this is presentation only.
 */
const escapeText = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (value: string) => escapeText(value).replace(/"/g, '&quot;');
const spacerHeights = { small: 12, medium: 24, large: 40 } as const;

export function sectionsToSource(sections: EmailSection[]): {
  source: string;
  images: EmailImage[];
} {
  const images: EmailImage[] = [];
  const lines = sections.map((section) => {
    switch (section.type) {
      case 'heading':
        return `<h1>${section.text ? escapeText(section.text) : '{{ email.subject }}'}</h1>`;
      case 'text':
        return `<p>${escapeText(section.text).replace(/\n/g, '<br>')}</p>`;
      case 'callout':
        return `<blockquote>${escapeText(section.text).replace(/\n/g, '<br>')}</blockquote>`;
      case 'divider':
        return '<hr>';
      case 'spacer':
        return `<div style="height:${spacerHeights[section.size]}px"></div>`;
      case 'image': {
        images.push(section.image);
        const img = `<img src="${escapeAttr(section.image.url)}" alt="${escapeAttr(section.image.alt)}">`;
        return `<p>${section.href ? `<a href="${escapeAttr(section.href)}">${img}</a>` : img}</p>`;
      }
      case 'button':
        return `<p><a href="${escapeAttr(section.url)}">${escapeText(section.label)}</a></p>`;
      case 'block':
        return `[[ ${section.block} ]]`;
    }
  });
  return { source: lines.join('\n'), images };
}

const textOf = (element: Element) =>
  [...element.childNodes]
    .map((node) =>
      node.nodeType === Node.TEXT_NODE
        ? (node.textContent ?? '')
        : node.nodeName === 'BR'
          ? '\n'
          : null,
    )
    .reduce<string | null>(
      (all, part) => (all === null || part === null ? null : all + part),
      '',
    );

/** Returns null when the source cannot be represented faithfully by visual sections. */
export function sourceToSections(
  source: string,
  images: EmailImage[],
): EmailSection[] | null {
  const body = new DOMParser().parseFromString(
    `<body>${source}</body>`,
    'text/html',
  ).body;
  const sections: EmailSection[] = [];
  let n = 0;
  const id = (type: string) =>
    `${type}-${++n}-${Math.random().toString(36).slice(2, 7)}`;
  const plain = (element: Element, attributes = 0) =>
    element.attributes.length === attributes;
  for (const node of [...body.childNodes]) {
    if (node.nodeType === Node.TEXT_NODE) {
      for (const line of (node.textContent ?? '')
        .split('\n')
        .map((value) => value.trim())
        .filter(Boolean)) {
        const block = line.match(/^\[\[\s*(details|action|message)\s*\]\]$/);
        if (!block) return null;
        sections.push({
          id: block[1]!,
          type: 'block',
          block: block[1] as 'details',
        });
      }
      continue;
    }
    if (node.nodeType === Node.COMMENT_NODE) return null;
    const element = node as Element;
    const tag = element.tagName.toLowerCase();
    const text = textOf(element);
    if (tag === 'h1' && plain(element) && text !== null) {
      sections.push({
        id: id('heading'),
        type: 'heading',
        text: /^\{\{\s*email\.subject\s*\}\}$/.test(text.trim()) ? null : text,
      });
    } else if (tag === 'p' && plain(element) && text !== null && text.trim()) {
      sections.push({ id: id('text'), type: 'text', text });
    } else if (
      tag === 'blockquote' &&
      plain(element) &&
      text !== null &&
      text.trim()
    ) {
      sections.push({ id: id('callout'), type: 'callout', text });
    } else if (tag === 'hr' && plain(element)) {
      sections.push({ id: id('divider'), type: 'divider' });
    } else if (
      tag === 'div' &&
      plain(element, 1) &&
      !element.childNodes.length
    ) {
      const size = Object.entries(spacerHeights).find(
        ([, px]) => element.getAttribute('style') === `height:${px}px`,
      );
      if (!size) return null;
      sections.push({
        id: id('spacer'),
        type: 'spacer',
        size: size[0] as 'medium',
      });
    } else if (
      tag === 'p' &&
      plain(element) &&
      element.childNodes.length === 1
    ) {
      const child = element.firstElementChild;
      if (!child) return null;
      const link =
        child.tagName === 'A' && child.attributes.length === 1
          ? child.getAttribute('href')
          : null;
      const img =
        child.tagName === 'IMG'
          ? child
          : link &&
              child.childNodes.length === 1 &&
              child.firstElementChild?.tagName === 'IMG'
            ? child.firstElementChild
            : null;
      if (img && img.attributes.length === 2) {
        const image = images.find(
          (candidate) => candidate.url === img.getAttribute('src'),
        );
        if (!image) return null;
        sections.push({
          id: id('image'),
          type: 'image',
          image: { ...image, alt: img.getAttribute('alt') ?? image.alt },
          href: link,
        });
      } else if (link && textOf(child) !== null) {
        sections.push({
          id: id('button'),
          type: 'button',
          label: textOf(child)!,
          url: link,
        });
      } else return null;
    } else return null;
  }
  return sections;
}
