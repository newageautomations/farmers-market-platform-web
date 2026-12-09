import type { MapElement } from '@market/api';
import {
  align,
  geometry,
  pathElement,
  remove,
  round,
  MAP_COORDINATE_LIMIT,
  type Drawing,
} from './model';
import {
  applyMapStyle,
  boothRow,
  colorBooths,
  createMapLegend,
  equalSpacing,
  insertArrangement,
  isMapLegend,
  mapArrangements,
  mapStylePresets,
  type MapArrangement,
  type MapStylePreset,
} from './smart-design';
import { mapAsset } from './assets';
import { mapFonts } from './visuals';

/**
 * P10/P11 layout design recipes. The assistant server validates a bounded plan of
 * editor steps against the saved layout; this compiler turns an approved plan into
 * one Drawing with the editor's own smart-design and model functions (booth rows,
 * premade arrangements, catalog assets, legend, style presets, align, spacing).
 * It creates no new element types, artwork or SVG, never assigns physical booth
 * identities (SAVE_LAYOUT does that), and is all-or-nothing: the first step that
 * cannot be applied stops it and names the step.
 */
export interface LayoutRecipeStep {
  kind: string;
  [field: string]: unknown;
}
export interface LayoutRecipe {
  pixelsPerFoot: number;
  mode: 'beautify' | 'modify' | 'create';
  steps: LayoutRecipeStep[];
  removalRequested?: boolean;
}
export type LayoutRecipeResult =
  | {
      ok: true;
      drawing: Drawing;
      added: string[];
      changed: string[];
      removed: string[];
    }
  | { ok: false; step: number | null; message: string };

const OBJECT_LIMIT = 1000;
const LINE_WIDTH_LIMIT = 500;
const hex = (value: unknown): value is string =>
  typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
const num = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const text = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;
const list = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string')
    : [];

class StepError extends Error {}
const fail = (message: string): never => {
  throw new StepError(message);
};

/** Booth fields the beautify mode must keep exactly. */
const boothKey = (d: Drawing, e: MapElement) =>
  JSON.stringify([
    e.x,
    e.y,
    e.width,
    e.height,
    e.rotation,
    e.areaId,
    e.text,
    e.displayText,
    d.spaces[e.id] ?? null,
  ]);

/**
 * Compiles an approved recipe against the current editor drawing.
 * `seed` makes element ids deterministic per approved action, so the map preview and
 * the applied edit are identical. `protectedIds` are booths with vendor assignments.
 */
export function compileLayoutRecipe(
  start: Drawing,
  recipe: LayoutRecipe,
  options: { seed: string; areaId?: string; protectedIds?: readonly string[]; defaultBoothTypeId?: number },
): LayoutRecipeResult {
  if (
    Math.abs(recipe.pixelsPerFoot - start.definition.pixelsPerFoot) > 1e-9 ||
    !start.definition.areas.length
  )
    return {
      ok: false,
      step: null,
      message:
        'The layout scale or areas changed after this proposal was prepared. Ask the assistant for an updated proposal.',
    };
  const ppf = start.definition.pixelsPerFoot;
  const existing = new Set(start.definition.elements.map((e) => e.id));
  const prefix = options.seed.replace(/[^\da-z]/gi, '').slice(0, 12) || 'ai';
  let counter = 0;
  const idFactory = () => {
    let id: string;
    do id = `ai-${prefix}-${++counter}`;
    while (existing.has(id));
    existing.add(id);
    return id;
  };
  const defaultArea = start.definition.areas.some(
    (a) => a.id === options.areaId,
  )
    ? options.areaId!
    : start.definition.areas[0]!.id;
  const added = new Set<string>(),
    changed = new Set<string>(),
    removed = new Set<string>();
  let d = start;

  const area = (step: LayoutRecipeStep) => {
    const id = text(step.areaId) ?? defaultArea;
    if (!d.definition.areas.some((a) => a.id === id))
      fail(`Area ${id} is not in this layout.`);
    return id;
  };
  const at = (step: LayoutRecipeStep) => ({
    x: (num(step.x) ?? fail('A position is required.')) * ppf,
    y: (num(step.y) ?? fail('A position is required.')) * ppf,
  });
  const targets = (step: LayoutRecipeStep) => {
    const ids = list(step.ids);
    if (!ids.length) fail('No elements were named.');
    const found = ids.map(
      (id) =>
        d.definition.elements.find((e) => e.id === id) ??
        fail(`Element ${id} is no longer in this layout.`),
    );
    return { ids, found };
  };
  const nextZ = () =>
    Math.max(-1, ...d.definition.elements.map((e) => e.zIndex)) + 1;
  const append = (e: MapElement) => {
    if (d.definition.elements.length >= OBJECT_LIMIT)
      fail('The layout would exceed its 1,000 object limit.');
    d = {
      ...d,
      definition: { ...d.definition, elements: [...d.definition.elements, e] },
    };
    added.add(e.id);
  };
  const patch = (ids: string[], change: (e: MapElement) => MapElement) => {
    const set = new Set(ids);
    d = {
      ...d,
      definition: {
        ...d.definition,
        elements: d.definition.elements.map((e) =>
          set.has(e.id) ? change(e) : e,
        ),
      },
    };
    ids.forEach((id) => !added.has(id) && changed.add(id));
  };

  const apply: Record<string, (step: LayoutRecipeStep) => void> = {
    boothRow(step) {
      const result = boothRow(
        d,
        area(step),
        at(step),
        {
          count: num(step.count) ?? 0,
          widthFeet: num(step.widthFeet) ?? 0,
          depthFeet: num(step.depthFeet) ?? 0,
          gapFeet: num(step.gapFeet) ?? 0,
          orientation:
            step.orientation === 'vertical' ? 'vertical' : 'horizontal',
          start: num(step.start) ?? 1,
          prefix: text(step.prefix) ?? '',
          rotation: num(step.rotation) ?? 0,
          pricingCategoryId: options.defaultBoothTypeId,
          ...(Array.isArray(step.amenities)
            ? { amenities: list(step.amenities) }
            : {}),
        },
        idFactory,
      );
      d = result.drawing;
      const type = text(step.spaceType)?.trim();
      if (type)
        d = {
          ...d,
          spaces: {
            ...d.spaces,
            ...Object.fromEntries(
              result.ids.map((id) => [
                id,
                { ...d.spaces[id]!, spaceType: type },
              ]),
            ),
          },
        };
      if (hex(step.fill))
        patch(result.ids, (e) => ({ ...e, fill: step.fill as string }));
      result.ids.forEach((id) => added.add(id));
    },
    arrangement(step) {
      const key = text(step.arrangement);
      if (!key || !Object.hasOwn(mapArrangements, key))
        fail(
          `${key ?? 'That arrangement'} is not one of the editor's premade arrangements.`,
        );
      const result = insertArrangement(
        d,
        area(step),
        at(step),
        key as MapArrangement,
        idFactory,
      );
      d = result.drawing;
      result.ids.forEach((id) => added.add(id));
    },
    asset(step) {
      const asset = mapAsset(text(step.assetId));
      if (!asset)
        fail(`${String(step.assetId)} is not in the decoration catalog.`);
      const center = at(step),
        width = num(step.widthFeet) ? num(step.widthFeet)! * ppf : asset!.width,
        height = num(step.depthFeet)
          ? num(step.depthFeet)! * ppf
          : asset!.height;
      append({
        id: idFactory(),
        areaId: area(step),
        type: 'IMAGE',
        assetId: asset!.id,
        fill: hex(step.fill) ? step.fill : asset!.color,
        text: text(step.text) ?? asset!.name,
        x: round(center.x - width / 2),
        y: round(center.y - height / 2),
        width,
        height,
        rotation: (((num(step.rotation) ?? 0) % 360) + 360) % 360,
        zIndex: nextZ(),
      });
    },
    shape(step) {
      const type = text(step.shape);
      if (type !== 'RECTANGLE' && type !== 'CIRCLE' && type !== 'TRIANGLE')
        fail('Shapes are rectangles, circles or triangles.');
      const corner = at(step);
      append({
        id: idFactory(),
        areaId: area(step),
        type: type as 'RECTANGLE' | 'CIRCLE' | 'TRIANGLE',
        x: corner.x,
        y: corner.y,
        width: (num(step.widthFeet) ?? 10) * ppf,
        height: (num(step.depthFeet) ?? 10) * ppf,
        rotation: (((num(step.rotation) ?? 0) % 360) + 360) % 360,
        zIndex: nextZ(),
        text: text(step.text) ?? '',
        fill: hex(step.fill) ? step.fill : '#d4dccf',
        ...(hex(step.stroke) ? { stroke: step.stroke } : {}),
        ...(num(step.opacity) !== undefined
          ? { opacity: num(step.opacity) }
          : {}),
        ...(num(step.cornerRadius) !== undefined && type === 'RECTANGLE'
          ? { cornerRadius: num(step.cornerRadius) }
          : {}),
      });
    },
    path(step) {
      const points = (Array.isArray(step.points) ? step.points : []).map(
        (p: unknown) => {
          const point = p as { x?: unknown; y?: unknown };
          return {
            x: (num(point.x) ?? fail('Path points need x and y.')) * ppf,
            y: (num(point.y) ?? fail('Path points need x and y.')) * ppf,
          };
        },
      );
      if (points.length < 2) fail('A path needs at least two points.');
      const strokeWidth = (num(step.strokeFeet) ?? 1) * ppf;
      if (strokeWidth > LINE_WIDTH_LIMIT)
        fail('That line is wider than the editor allows.');
      const closed = step.closed === true,
        fill = hex(step.fill) ? step.fill : closed ? '#d2dfbc' : '#d7c7aa';
      append({
        id: idFactory(),
        areaId: area(step),
        type: 'LINE',
        ...pathElement(points),
        rotation: 0,
        // Closed landscape regions sit beneath booths, as drawn regions do in the editor.
        zIndex: closed
          ? Math.min(0, ...d.definition.elements.map((e) => e.zIndex)) - 1
          : nextZ(),
        text: '',
        fill,
        stroke: fill,
        strokeWidth,
        closed,
        curved: step.curved === true,
        strokePattern:
          step.pattern === 'dashed' || step.pattern === 'dotted'
            ? step.pattern
            : 'solid',
        ...(num(step.opacity) !== undefined
          ? { opacity: num(step.opacity) }
          : {}),
      });
    },
    label(step) {
      const value = text(step.text)?.trim();
      if (!value) fail('A label needs text.');
      const corner = at(step),
        fontSize = num(step.fontSize) ?? 18;
      append({
        id: idFactory(),
        areaId: area(step),
        type: 'TEXT',
        x: corner.x,
        y: corner.y,
        width: num(step.widthFeet) ? num(step.widthFeet)! * ppf : 200,
        height: Math.max(40, Math.ceil(fontSize * 2)),
        rotation: (((num(step.rotation) ?? 0) % 360) + 360) % 360,
        zIndex: nextZ(),
        text: value!,
        fill: hex(step.fill) ? step.fill : '#173925',
        fontSize,
        fontWeight: step.bold === true ? 'bold' : 'normal',
        ...(step.font === 'sans' ||
        step.font === 'serif' ||
        step.font === 'mono'
          ? { fontFamily: step.font }
          : {}),
        ...(hex(step.background)
          ? { labelBackground: step.background, labelPadding: 8 }
          : {}),
      });
    },
    legend(step) {
      const result = createMapLegend(
        d,
        area(step),
        at(step),
        text(step.text) ?? 'Map legend',
        idFactory,
      );
      d = result.drawing;
      result.ids.forEach((id) => added.add(id));
    },
    style(step) {
      const preset = text(step.preset);
      if (!preset || !Object.hasOwn(mapStylePresets, preset))
        fail(
          `${preset ?? 'That style'} is not one of the editor's style presets.`,
        );
      const before = new Map(
        d.definition.elements.map((e) => [e.id, JSON.stringify(e)]),
      );
      d = applyMapStyle(d, preset as MapStylePreset);
      d.definition.elements.forEach(
        (e) =>
          before.get(e.id) !== JSON.stringify(e) &&
          !added.has(e.id) &&
          changed.add(e.id),
      );
    },
    colorBooths(step) {
      const before = new Map(d.definition.elements.map((e) => [e.id, e.fill]));
      d = colorBooths(
        d,
        step.mode === 'type' ? 'type' : 'uniform',
        hex(step.fill) ? step.fill : '#e0ebd9',
      );
      d.definition.elements.forEach(
        (e) =>
          before.get(e.id) !== e.fill && !added.has(e.id) && changed.add(e.id),
      );
    },
    recolor(step) {
      const { ids } = targets(step);
      patch(ids, (e) => ({
        ...e,
        ...(hex(step.fill) ? { fill: step.fill } : {}),
        ...(hex(step.stroke) ? { stroke: step.stroke } : {}),
        ...(num(step.opacity) !== undefined
          ? { opacity: num(step.opacity) }
          : {}),
      }));
    },
    move(step) {
      const { found } = targets(step);
      const dx = (num(step.dxFeet) ?? 0) * ppf,
        dy = (num(step.dyFeet) ?? 0) * ppf;
      d = geometry(
        d,
        found.map((e) => ({ ...e, x: round(e.x + dx), y: round(e.y + dy) })),
      );
      found.forEach((e) => !added.has(e.id) && changed.add(e.id));
    },
    resize(step) {
      const { found } = targets(step);
      if (found.some((e) => e.type === 'SPACE'))
        fail(
          'Booth dimensions are changed in the booth inspector, not by the assistant.',
        );
      d = geometry(
        d,
        found.map((e) => ({
          ...e,
          ...(num(step.widthFeet) ? { width: num(step.widthFeet)! * ppf } : {}),
          ...(num(step.depthFeet)
            ? { height: num(step.depthFeet)! * ppf }
            : {}),
        })),
      );
      found.forEach((e) => !added.has(e.id) && changed.add(e.id));
    },
    rotate(step) {
      const { found } = targets(step);
      const rotation = (((num(step.rotation) ?? 0) % 360) + 360) % 360;
      d = geometry(
        d,
        found.map((e) => ({ ...e, rotation })),
      );
      found.forEach((e) => !added.has(e.id) && changed.add(e.id));
    },
    setText(step) {
      const { ids, found } = targets(step);
      if (found.some((e) => e.type !== 'TEXT' || isMapLegend(e)))
        fail('Only ordinary text labels can be renamed here.');
      patch(ids, (e) => ({ ...e, text: text(step.text) ?? e.text }));
    },
    boothText(step) {
      const patchFields: Partial<MapElement> = {};
      for (const [field, value] of Object.entries(step)) {
        switch (field) {
          case 'kind':
          case 'ids':
          case 'boothScope':
            break;
          case 'text':
            if (recipe.mode !== 'modify')
              fail(
                'Display wording requires a requested change in modify mode.',
              );
            if (
              typeof value !== 'string' ||
              !value.trim() ||
              value.length > 200 ||
              /[\u0000-\u001f\u007f\u2028\u2029]/u.test(value)
            )
              throw new StepError(
                'Use single-line display text of up to 200 characters.',
              );
            patchFields.displayText = value;
            break;
          case 'textColor':
            patchFields.textColor = hex(value)
              ? value
              : fail('Use a hex text color.');
            break;
          case 'fontSize':
            if (
              typeof value !== 'number' ||
              !Number.isInteger(value) ||
              value < 8 ||
              value > 200
            )
              throw new StepError(
                'Font size must be a whole number between 8 and 200.',
              );
            patchFields.fontSize = value;
            break;
          case 'bold':
            if (typeof value !== 'boolean') fail('Bold must be true or false.');
            patchFields.fontWeight = value ? 'bold' : 'normal';
            break;
          case 'font':
            if (typeof value !== 'string' || !Object.hasOwn(mapFonts, value))
              fail('Use an existing map font.');
            patchFields.fontFamily = value as MapElement['fontFamily'];
            break;
          case 'textAlign':
            patchFields.textAlign =
              value === 'left' || value === 'center' || value === 'right'
                ? value
                : fail('Use left, center or right alignment.');
            break;
          default:
            fail(`Booth text does not accept ${field}.`);
        }
      }
      if (!Object.keys(patchFields).length)
        fail('Provide at least one booth text property.');
      const ids =
        step.boothScope === 'all'
          ? start.definition.elements
              .filter((e) => e.type === 'SPACE')
              .map((e) => e.id)
          : list(step.ids);
      if (
        step.boothScope === 'all'
          ? step.ids !== undefined
          : step.boothScope !== undefined ||
            !Array.isArray(step.ids) ||
            step.ids.length !== ids.length ||
            ids.length > 100
      )
        fail('Use booth ids or the all-booths scope.');
      const { found } = targets({ ...step, ids });
      if (
        new Set(ids).size !== ids.length ||
        found.some((e) => e.type !== 'SPACE' || e.locked || !d.spaces[e.id])
      )
        fail('Use distinct, unlocked booth ids from this layout.');
      patch(ids, (e) => ({ ...e, ...patchFields }));
    },
    changeAsset(step) {
      const { ids, found } = targets(step);
      const asset = mapAsset(text(step.assetId));
      if (!asset)
        fail(`${String(step.assetId)} is not in the decoration catalog.`);
      if (found.some((e) => e.type !== 'IMAGE' || !e.assetId))
        fail('Only catalog decorations can change artwork.');
      patch(ids, (e) => ({
        ...e,
        assetId: asset!.id,
        fill: asset!.color,
        text: asset!.name,
      }));
    },
    align(step) {
      const { ids } = targets(step);
      d = align(d, ids, text(step.command) ?? '');
      ids.forEach((id) => !added.has(id) && changed.add(id));
    },
    spacing(step) {
      const { ids } = targets(step);
      d = equalSpacing(
        d,
        ids,
        step.axis === 'y' ? 'y' : 'x',
        num(step.gapFeet) ?? 0,
      );
      ids.forEach((id) => !added.has(id) && changed.add(id));
    },
    remove(step) {
      if (!recipe.removalRequested) fail('Removal was not requested.');
      const { ids, found } = targets(step);
      if (found.some((e) => e.locked))
        fail('Locked elements cannot be removed.');
      d = remove(d, ids);
      ids.forEach((id) => {
        removed.add(id);
        changed.delete(id);
        added.delete(id);
      });
    },
    background(step) {
      if (!hex(step.background)) fail('Background colours are #rrggbb.');
      d = {
        ...d,
        definition: {
          ...d.definition,
          background: {
            ...d.definition.background,
            color: step.background as string,
          },
        },
      };
    },
  };

  for (const [index, step] of recipe.steps.entries()) {
    const run = apply[step.kind];
    try {
      if (!run) fail(`${step.kind} is not an editor tool.`);
      run!(step);
    } catch (error) {
      return {
        ok: false,
        step: index,
        message:
          error instanceof Error
            ? error.message
            : 'This step could not be applied.',
      };
    }
  }

  // Final invariants, checked against the drawing the proposal started from.
  const problem = (() => {
    const elements = d.definition.elements;
    if (elements.length > OBJECT_LIMIT)
      return 'The layout would exceed its 1,000 object limit.';
    if (
      elements.some(
        (e) =>
          ![e.x, e.y, e.width, e.height].every(Number.isFinite) ||
          Math.abs(e.x) > MAP_COORDINATE_LIMIT ||
          Math.abs(e.y) > MAP_COORDINATE_LIMIT,
      )
    )
      return 'An element would fall outside the supported map coordinates.';
    const after = new Map(elements.map((e) => [e.id, e]));
    for (const id of options.protectedIds ?? []) {
      const before = start.definition.elements.find((e) => e.id === id);
      const now = after.get(id);
      if (
        before &&
        (!now ||
          now.x !== before.x ||
          now.y !== before.y ||
          now.width !== before.width ||
          now.height !== before.height ||
          now.rotation !== before.rotation ||
          now.areaId !== before.areaId ||
          now.text !== before.text ||
          JSON.stringify(d.spaces[id]) !== JSON.stringify(start.spaces[id]))
      )
        return `Booth ${start.spaces[id]?.label ?? id} has a vendor assignment and must keep its place and details.`;
    }
    for (const [id, physical] of Object.entries(start.physicalBoothIds ?? {}))
      if (!removed.has(id) && (d.physicalBoothIds ?? {})[id] !== physical)
        return 'A booth identity would change.';
    if (recipe.mode === 'beautify') {
      const booths = (x: Drawing) =>
        x.definition.elements.filter((e) => e.type === 'SPACE');
      const before = booths(start),
        now = booths(d);
      if (before.length !== now.length)
        return 'Beautification cannot add or remove booths.';
      for (const e of before) {
        const current = after.get(e.id);
        if (!current || boothKey(start, e) !== boothKey(d, current))
          return `Beautification must keep booth ${start.spaces[e.id]?.label ?? e.id} in place with the same details.`;
      }
    }
    return null;
  })();
  if (problem) return { ok: false, step: null, message: problem };
  return {
    ok: true,
    drawing: d,
    added: [...added].filter((id) => !removed.has(id)),
    changed: [...changed].filter((id) => !removed.has(id) && !added.has(id)),
    removed: [...removed],
  };
}
