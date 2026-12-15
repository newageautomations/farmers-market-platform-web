import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AssistantAction } from '@market/api';
import { Alert, Button } from '@market/ui';
import {
  editorialMarketHiddenText,
  headingOnlyMarketText,
  marketTextFields,
  storefrontAppearanceSchema,
  themeOffersButtonHover,
  themePageStructure,
  type MarketTextKey,
  type StorefrontAppearance,
} from '@market/theme/storefront';
import { PanelSection } from '../market/phase14/LayoutEditorChrome';
import { ConversationView } from './AssistantChat';
import type { AssistantHost } from './assistant-host';
import {
  useAssistantChat,
  type ChatBinding,
  type ConversationMemory,
} from './useAssistantChat';
import {
  WebsiteProposalContext,
  websiteChangeOf,
  type WebsiteProposalHost,
} from './website-proposal';
import './website-ai.css';

/*
 * "Write with AI" drawer of the website editor (P09-A). New composition, like the layout editor's
 * Design with AI drawer: no existing editor panel holds a conversation, and the assistant page and
 * dock cannot preview or apply a proposal in this editor. It reuses the shared ConversationView
 * (composer, credits, messages, ActionPreview cards), PanelSection, Button and Alert, and the
 * layout drawer's `.designer-ai` classes. It adds no renderer: a candidate previews in the
 * editor's own iframe (the real Astro pages), and an accepted one is one editor history entry.
 *
 * Authority stays on the server: every message carries `websiteId`, which the server verifies per
 * turn, and each proposal is validated against the saved draft and bound to its version. This
 * panel only applies an approved candidate once. Before each message it saves unsaved edits as a
 * draft through the editor's own Save draft (owner QA 2026-12-14), so the assistant always reads
 * what the person sees; it never publishes. Publish stays the editor's own button.
 */

/** One open conversation per website, in memory only (like the floating panel). */
const conversations = new Map<string, string | null>();
/** Actions this page applied, so one approval never becomes two edits. */
const appliedActions = new Set<string>();
/**
 * The last applied proposal per website and the editor state it produced. While that state is
 * unsaved, no other proposal is accepted over it, so accepting never silently undoes an accepted
 * change; the next message saves it first and the assistant prepares new proposals on top of it.
 */
const lastApplied = new Map<string, { actionId: string; result: string }>();

const starters = {
  copy: 'Read my website and suggest clearer, friendlier homepage copy. Keep every fact as it is, and ask me before adding anything new.',
  faq: 'Read my FAQ and tighten the wording of the questions and answers. Keep every fact as it is, and ask me if something is unclear.',
  order:
    'Look at the order of the sections on my homepage and suggest a better order. Tell me why before you propose it.',
} as const;

const stale =
  'This proposal was prepared for an earlier version of this website. Nothing was changed. Ask the assistant for an updated proposal.';
const edited =
  'You changed the website after this proposal was prepared, so accepting it would drop your edits. Ask the assistant for an updated proposal: your edits are saved as a draft first.';
const superseded =
  'Accepting this would undo the change you just accepted. Ask the assistant to prepare it again: your accepted change is saved as a draft first.';

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * P09-C: the theme settings (Modern Farmhouse Premium, Editorial Market) that stay hand edits:
 * pictures, and settings the editor does not offer or the site does not render. The assistant
 * may change the rest (text, options, homepage order) and, since owner QA on 2026-12-14, the
 * Farmhouse featured and collection products and discovery tile links, chosen by name. Editorial
 * keeps its legacy products and categories settings locked (no hand control; its showcase
 * sections carry the choice). Pictures (P09-C, plan 10.10): the person chooses them on the card,
 * so the Farmhouse hero, discovery, story and collection photos and discovery tile photos (picture
 * and alt text) and the Editorial hero and footer pictures may change; their crops, the logo,
 * the products and invitation photos, Editorial alt text and categories stay hand edits. The
 * server refuses these too. Not an authority boundary.
 */
function handEditedThemeSettings(
  template: StorefrontAppearance['template'],
  market: boolean,
): unknown {
  if (!template) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const s = template.settings as any;
  // A picture the card chooses: only its crop (and, for Editorial, its alt text) stays a hand edit.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const crop = (photo: any, keepAlt = false) =>
    photo && typeof photo === 'object'
      ? {
          ...photo,
          assetId: undefined,
          url: undefined,
          alt: keepAlt ? photo.alt : undefined,
        }
      : photo;
  if (template.id === 'modern-farmhouse')
    return {
      id: template.id,
      version: template.version,
      logo: s.header?.logo ?? null,
      overlay: s.header?.overlay,
      message: s.header?.message,
      footer: s.footer,
      gallery: s.pages?.gallery,
      natives: (s.sections ?? [])
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .filter((section: any) => !('type' in section))
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((section: any) => ({
          id: section.id,
          visible: section.visible,
          photo:
            section.id === 'products' || section.id === 'invitation'
              ? section.photo
              : crop(section.photo),
          ...(section.id === 'products' || section.id === 'collection'
            ? {}
            : { productIds: section.productIds }),
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          tiles: (section.tiles ?? []).map((tile: any) => ({
            photo: crop(tile.photo),
          })),
          ...(section.id === 'discovery'
            ? { label: section.label, destination: section.destination }
            : section.id === 'collection'
              ? { destination: section.destination }
              : {}),
        }))
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .sort((a: any, b: any) => String(a.id).localeCompare(String(b.id))),
    };
  return {
    id: template.id,
    version: template.version,
    assets: Object.fromEntries(
      Object.entries(s.assets ?? {}).map(([key, photo]) => [
        key,
        crop(photo, true),
      ]),
    ),
    categories: s.categories,
    products: s.products,
    impact: s.impact,
    ...(market
      ? {
          findUsLabel: s.header?.findUsLabel,
          footerShopLabel: s.footer?.shopLabel,
          footerStoryLabel: s.footer?.storyLabel,
          pages: s.pages,
        }
      : {}),
  };
}

/**
 * Why a candidate changes a control the open theme does not show, or null. The editor's own hide
 * rules (`themePageStructure`, `headingOnlyMarketText`, the Pasture hero shape and the button
 * hover rule) decide, so the assistant never sets a value the person cannot see or edit here.
 * Saved values of hidden controls are kept (05_EDITOR.md rule 5). Not an authority boundary.
 */
export function hiddenControlChange(
  saved: StorefrontAppearance,
  candidate: StorefrontAppearance,
  market: boolean,
): string | null {
  const theme = candidate.theme;
  const structure = themePageStructure(theme, market ? 'MARKET' : 'VENDOR');
  if (
    !same(
      handEditedThemeSettings(saved.template, market),
      handEditedThemeSettings(candidate.template, market),
    )
  )
    return 'It changes pictures or a theme setting you edit by hand.';
  if (
    !themeOffersButtonHover(theme) &&
    !same(saved.buttonHover, candidate.buttonHover)
  )
    return 'This theme has no button hover effect.';
  if (market) {
    const hiddenText: readonly MarketTextKey[] = [
      ...headingOnlyMarketText(theme),
      ...(candidate.template?.id === 'editorial-market'
        ? editorialMarketHiddenText
        : []),
    ];
    for (const key of hiddenText)
      if (!same(saved.market?.text?.[key], candidate.market?.text?.[key]))
        return `This theme does not show “${marketTextFields[key].label}”.`;
    if (
      theme === 'pasture' &&
      !same(saved.market?.heroShape, candidate.market?.heroShape)
    )
      return 'Pasture does not offer a hero image shape.';
    if (
      !structure.marketTermsPage &&
      !same(saved.marketTerms, candidate.marketTerms)
    )
      return 'This theme has no Terms & Conditions page.';
  } else if (!same(saved.terms, candidate.terms))
    return 'Terms & Conditions are edited by hand.';
  if (
    !(market && structure.marketContactForm) &&
    !same(saved.contact?.form, candidate.contact?.form)
  )
    return 'This website has no editable contact form.';
  if (
    structure.fixedFindUs &&
    !same(saved.pageSections?.['find-us'], candidate.pageSections?.['find-us'])
  )
    return 'The Find Us page on this theme takes no added sections.';
  return null;
}

export interface WebsiteAiDrawerProps {
  host: AssistantHost;
  /** The website open in the editor; every message carries it. */
  websiteId: string;
  /** The saved website version (`record.version`). */
  version: number;
  market: boolean;
  /** The saved draft the editor opened with (`record.draft`). */
  saved: StorefrontAppearance;
  /** The editor's current draft. */
  current: StorefrontAppearance;
  dirty: boolean;
  previewing: string | null;
  /** Shows a candidate in the editor's preview without adding history, or clears it. */
  onPreview: (
    preview: { actionId: string; draft: StorefrontAppearance } | null,
  ) => void;
  /** Applies one draft as a single undoable editor change. */
  onApply: (draft: StorefrontAppearance) => void;
  /**
   * The editor's own Save draft, run before each message while there are unsaved edits. Resolves
   * to null once saved, or to why it could not save (for example a phone number with letters).
   */
  autosave: () => Promise<string | null>;
}

export function WebsiteAiDrawer(props: WebsiteAiDrawerProps) {
  const { host, websiteId } = props;
  const memory = useMemo<ConversationMemory>(
    () => ({
      initial: () => conversations.get(websiteId) ?? null,
      remember: (id) => conversations.set(websiteId, id),
    }),
    [websiteId],
  );
  const binding = useMemo<ChatBinding>(() => ({ websiteId }), [websiteId]);
  const chat = useAssistantChat(
    host.connection,
    memory,
    host.preferences,
    binding,
  );
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  // Accept awaits the approval, then applies to the editor state current at that moment.
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });

  /** clean: nothing unsaved. own: exactly this drawer's last accepted change. other: manual edits. */
  const state = (p: WebsiteAiDrawerProps) => {
    if (!p.dirty) return 'clean' as const;
    const last = lastApplied.get(p.websiteId);
    return last && last.result === JSON.stringify(p.current)
      ? ('own' as const)
      : ('other' as const);
  };
  /** Why this proposal cannot be previewed or applied now, from what the card already holds. */
  const blocked = (action: AssistantAction, p: WebsiteAiDrawerProps) => {
    const change = websiteChangeOf(action);
    if (!change)
      return 'This proposal cannot be shown. Ask the assistant for a new proposal.';
    if (String(change.websiteId) !== String(p.websiteId))
      return 'This proposal is for a different website.';
    if (change.version !== p.version) return stale;
    const now = state(p);
    if (now === 'other') return edited;
    if (now === 'own' && lastApplied.get(p.websiteId)?.actionId !== action.id)
      return superseded;
    return null;
  };
  /** The server's candidate for this proposal, checked against this editor, or why not. */
  const candidate = async (
    action: AssistantAction,
    p: WebsiteAiDrawerProps,
  ): Promise<StorefrontAppearance | string> => {
    const change = websiteChangeOf(action);
    if (!change) return 'This proposal cannot be shown.';
    let value: Awaited<ReturnType<typeof chat.websiteCandidate>>;
    try {
      value = await chat.websiteCandidate(action.id);
    } catch {
      return 'This proposal could not be loaded. The website may have changed since it was prepared. Nothing was changed. Ask the assistant for an updated proposal.';
    }
    if (
      !value ||
      String(value.websiteId) !== String(p.websiteId) ||
      value.version !== change.version ||
      value.version !== p.version
    )
      return stale;
    // The server returns the theme's own settings (`template`, Modern Farmhouse and Editorial
    // Market) with the candidate (P09-C). Without them, the editor keeps its saved ones.
    const raw = value.draft;
    const draft = (
      raw && typeof raw === 'object' && !('template' in raw) && p.saved.template
        ? { ...raw, template: p.saved.template }
        : raw
    ) as StorefrontAppearance;
    const parsed = storefrontAppearanceSchema.safeParse(draft);
    const saved = storefrontAppearanceSchema.safeParse(p.saved);
    if (!parsed.success)
      return 'This proposal does not fit this website’s settings. Nothing was changed. Ask the assistant for a corrected proposal.';
    // Compared in the schema's normalised form, so formatting differences never count as changes.
    const hidden =
      parsed.data.theme !== p.saved.theme
        ? 'It changes the theme, which is fixed for each website.'
        : hiddenControlChange(
            saved.success ? saved.data : p.saved,
            parsed.data,
            p.market,
          );
    if (hidden)
      return `This proposal changes something this theme does not show here. ${hidden} Nothing was changed. Ask the assistant for a proposal without it.`;
    return draft;
  };

  const accept = async (action: AssistantAction) => {
    const change = websiteChangeOf(action);
    if (!change || busy) return;
    setApplyError(null);
    const check = blocked(action, latest.current);
    if (check) return setApplyError(check);
    setBusy(true);
    try {
      // Refuse before approving, so an approval is never spent on a candidate this editor refuses.
      const first = await candidate(action, latest.current);
      if (typeof first === 'string') return setApplyError(first);
      if (action.status === 'pending') {
        // The human approval: single-use, bound to the server-validated preview and version.
        const status = await chat.decide(action, true);
        if (status !== 'SUCCEEDED' && status !== 'ALREADY_COMPLETED') return;
      }
      if (appliedActions.has(action.id)) return;
      const again = blocked(action, latest.current);
      if (again) return setApplyError(again);
      const draft = await candidate(action, latest.current);
      if (typeof draft === 'string') return setApplyError(draft);
      const now = latest.current;
      const final = blocked(action, now);
      if (final) return setApplyError(final);
      appliedActions.add(action.id);
      lastApplied.set(now.websiteId, {
        actionId: action.id,
        result: JSON.stringify(draft),
      });
      now.onPreview(null);
      now.onApply(draft);
    } finally {
      setBusy(false);
    }
  };
  const togglePreview = async (action: AssistantAction) => {
    if (busy) return;
    if (props.previewing === action.id) return props.onPreview(null);
    setApplyError(null);
    const check = blocked(action, props);
    if (check) return setApplyError(check);
    setBusy(true);
    try {
      const draft = await candidate(action, latest.current);
      if (typeof draft === 'string') return setApplyError(draft);
      latest.current.onPreview({ actionId: action.id, draft });
    } finally {
      setBusy(false);
    }
  };

  const proposals: WebsiteProposalHost = {
    websiteId,
    blocked: (action) => blocked(action, props),
    applied: (id) => appliedActions.has(id),
    previewing: props.previewing,
    busy,
    togglePreview: (action) => void togglePreview(action),
    accept: (action) => void accept(action),
    themeId: props.saved.template?.id ?? props.saved.theme,
    // A chosen picture re-plans the proposal: show the new candidate if this one is previewed.
    refresh: (action) => {
      if (latest.current.previewing !== action.id) return;
      void (async () => {
        const draft = await candidate(action, latest.current);
        if (latest.current.previewing !== action.id) return;
        if (typeof draft === 'string') return setApplyError(draft);
        latest.current.onPreview({ actionId: action.id, draft });
      })();
    },
  };

  // A preview never outlives its drawer.
  useEffect(() => () => latest.current.onPreview(null), []);
  // Nor its proposal: Reject, expiry, approval elsewhere or another conversation clears it at
  // once, the same way Undo and Accept do (owner QA step 5).
  const previewedStatus = props.previewing
    ? chat.conversation?.messages.find(
        (message) => message.action?.id === props.previewing,
      )?.action?.status
    : undefined;
  useEffect(() => {
    if (props.previewing && previewedStatus !== 'pending')
      latest.current.onPreview(null);
  }, [props.previewing, previewedStatus]);

  // Resolved once the editor shows the saved state, so the message's editor hint is current.
  const settled = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!props.dirty && settled.current) {
      settled.current();
      settled.current = null;
    }
  });
  /**
   * Owner QA 2026-12-14: before each message, unsaved edits (an accepted proposal or hand edits)
   * are saved as a draft through the editor's own Save draft, with no setting and no prompt. A
   * save the editor refuses stops the message and says why; nothing is sent or written.
   */
  const saveBeforeMessage = async () => {
    setApplyError(null);
    if (!latest.current.dirty) return true;
    setSaving(true);
    try {
      const error = await latest.current.autosave();
      if (error) {
        setApplyError(
          `Your message was not sent, because your edits could not be saved as a draft. ${error}`,
        );
        return false;
      }
      if (latest.current.dirty)
        await new Promise<void>((resolve) => {
          settled.current = resolve;
          setTimeout(resolve, 1000);
        });
      return true;
    } finally {
      setSaving(false);
    }
  };
  const send: typeof chat.send = async (options) =>
    (await saveBeforeMessage()) ? chat.send(options) : false;
  const decide: typeof chat.decide = (action, approve, confirmation) => {
    if (!approve && latest.current.previewing === action.id)
      latest.current.onPreview(null);
    return chat.decide(action, approve, confirmation);
  };
  const drawerChat = {
    ...chat,
    send,
    decide,
    sending: chat.sending || saving,
  };

  // A starter removes the Start menu with its focused button. Focus waits on the chat region
  // (the composer is disabled while sending) and moves to the composer once it is enabled again.
  const chatRegion = useRef<HTMLDivElement>(null);
  const [focusComposer, setFocusComposer] = useState(false);
  const start = (kind: keyof typeof starters) => {
    chatRegion.current?.focus({ preventScroll: true });
    setFocusComposer(true);
    void send({ text: starters[kind] });
  };
  const locked = chat.sending || !!chat.deciding || busy || saving;
  useEffect(() => {
    if (!focusComposer || drawerChat.sending) return;
    setFocusComposer(false);
    const composer = chatRegion.current?.querySelector('textarea');
    if (
      composer &&
      !composer.disabled &&
      chatRegion.current?.contains(document.activeElement)
    )
      composer.focus({ preventScroll: true });
  }, [focusComposer, drawerChat.sending]);
  // Owner 2026-12-14: the intro and the Start menu only stand before a conversation. A sent
  // message (shown at once as pending) or a remembered conversation still loading counts.
  const started = !!chat.activeId || !!chat.conversation?.messages.length;
  return (
    <div className="designer-ai">
      {!started && (
        <p className="designer-ai-intro">
          Proposals use this editor’s own pages, sections and settings. Before
          each message, your unsaved edits are saved as a draft, so the
          assistant reads what you see. Nothing changes until you accept a
          proposal, and your public website changes only when you Publish.
        </p>
      )}
      {!started && (
        <PanelSection title="Start" defaultOpen={!chat.conversation}>
          <div className="designer-ai-starters">
            <Button
              variant="secondary"
              size="compact"
              disabled={locked}
              onClick={() => start('copy')}
            >
              Improve the homepage copy
            </Button>
            <Button
              variant="secondary"
              size="compact"
              disabled={locked}
              onClick={() => start('faq')}
            >
              Tighten the FAQ
            </Button>
            <Button
              variant="secondary"
              size="compact"
              disabled={locked}
              onClick={() => start('order')}
            >
              Suggest a better section order
            </Button>
          </div>
        </PanelSection>
      )}
      {applyError && <Alert severity="warning">{applyError}</Alert>}
      <div className="designer-ai-chat" ref={chatRegion} tabIndex={-1}>
        <WebsiteProposalContext.Provider value={proposals}>
          <ConversationView
            chat={drawerChat}
            allowed={host.allowed}
            rows={2}
            empty={
              <p>
                Ask for clearer copy, a tidier FAQ, a better section order or
                updated contact details. The assistant reads your saved website
                first, then proposes changes you can preview, accept or reject.
              </p>
            }
          />
        </WebsiteProposalContext.Provider>
      </div>
    </div>
  );
}
