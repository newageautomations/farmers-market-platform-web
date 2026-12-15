import { createContext, useContext, useId, useState } from 'react';
import type {
  AssistantAction,
  AssistantPreviewWebsiteChange,
  AssistantWebsiteChangeLine,
  AssistantWebsitePicture,
} from '@market/api';
import { Alert, Badge, formatPublicPhone } from '@market/ui';
import { FarmstandButton } from '@market/ui/farmstand';
import { RouteLink } from '../vendor/common';
import {
  CardPictureChooser,
  pictureRights,
  safePictureUrl,
  type CardPictures,
} from './card-picture';
import './website-ai.css';

/**
 * P09-A website proposals (`vendor.website.propose`, `market.website.propose`). Approving one
 * changes nothing on the server: the website editor that hosts the conversation applies the
 * approved candidate as one undoable change. It is saved as a draft by Save draft or before the
 * person's next message (owner QA 2026-12-14), and made public only with Publish. Outside that editor the card can only be declined or opened from the
 * Websites page, so no surface approves a proposal it cannot apply.
 *
 * Like layout-proposal.tsx and dashboard-change.tsx it extends ActionPreview for these tools and
 * reuses its card, the `.assistant-facts` rows, Badge, Alert and FarmstandButton. No new primitive.
 *
 * P09-C pictures (owner decision 2026-12-14, plan 10.10): a proposal may ask for pictures
 * (`websiteChange.pictures`). In the editor the card lists each one with Choose picture, which opens
 * the editor's own picture dialog (card-picture.tsx); Accept waits until every one is chosen. The
 * model never sees or picks a picture.
 */
export const websiteProposalTools: readonly string[] = [
  'vendor.website.propose',
  'market.website.propose',
];
export const isWebsiteProposal = (action: AssistantAction) =>
  websiteProposalTools.includes(action.tool);

export function websiteChangeOf(
  action: AssistantAction,
): AssistantPreviewWebsiteChange | null {
  return isWebsiteProposal(action)
    ? (action.preview?.websiteChange ?? null)
    : null;
}

/** The Websites page of the business that owns the proposal. */
export const websitesPage = (action: AssistantAction) =>
  action.tool.startsWith('market.')
    ? '/market/storefront'
    : '/vendor/storefront';

export interface WebsiteProposalHost {
  websiteId: string;
  /** Why this action cannot be previewed or applied now, or null when it can. */
  blocked(action: AssistantAction): string | null;
  /** True after this editor applied the action. */
  applied(actionId: string): boolean;
  /** The action shown in the editor's preview, if any. */
  previewing: string | null;
  togglePreview(action: AssistantAction): void;
  /** Approves a pending proposal (the human decision) and applies it as one editor change. */
  accept(action: AssistantAction): void;
  /** A preview or accept is in progress. */
  busy: boolean;
  /** P09-C: the theme whose Theme Images the picture dialog offers. */
  themeId?: string;
  /** P09-C: the card's action changed (a picture was chosen): refresh its preview if shown. */
  refresh(action: AssistantAction): void;
}
export const WebsiteProposalContext = createContext<WebsiteProposalHost | null>(
  null,
);

const groupTitles: Record<string, string> = {
  pages: 'Pages',
  structure: 'Sections',
  pictures: 'Pictures',
  text: 'Text',
  settings: 'Settings',
};
const groupOrder = ['pages', 'structure', 'pictures', 'text', 'settings'];
const planNotes = [
  'Nothing changes on your website when you approve. Accept to apply this in the editor as one undoable change. It is saved as a draft when you press Save draft or send your next message, and your public website changes only when you Publish.',
  'Check every fact. The Assistant may word things you have not told it.',
];
const foldLines = 6;
/** About six lines of card text at the dock's width. */
const foldChars = 420;

/** Long text shows its first six lines with a Show full text toggle. */
function ChangeText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const long = text.split('\n').length > foldLines || text.length > foldChars;
  return (
    <div className="website-change-value">
      <p
        id={id}
        className="website-change-text"
        data-folded={long && !open ? '' : undefined}
      >
        {text}
      </p>
      {long && (
        <FarmstandButton
          variant="tertiary"
          size="compact"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? 'Show less' : 'Show full text'}
        </FarmstandButton>
      )}
    </div>
  );
}

/** A contact phone reads as the public site shows it (`+1 (830) 555-0123`). */
const shownAs = (line: AssistantWebsiteChangeLine, value: string) =>
  line.group === 'contact' && /phone/i.test(line.label)
    ? formatPublicPhone(value)
    : value;

function BeforeAfter({
  line,
  fold = true,
}: {
  line: AssistantWebsiteChangeLine;
  fold?: boolean;
}) {
  const value = (text: string | null, empty: string) =>
    text === null ? (
      <span className="assistant-muted">{empty}</span>
    ) : fold ? (
      <ChangeText text={shownAs(line, text)} />
    ) : (
      <span className="website-change-text">{shownAs(line, text)}</span>
    );
  return (
    <dl className="website-change-pair">
      <div>
        <dt>Before</dt>
        <dd>{value(line.before, 'Not set')}</dd>
      </div>
      <div>
        <dt>After</dt>
        <dd>{value(line.after, 'Removed')}</dd>
      </div>
    </dl>
  );
}

function ChangeLine({ line }: { line: AssistantWebsiteChangeLine }) {
  const destination =
    /destination|where a button goes/i.test(line.label) &&
    !/^changes where a button goes/i.test(line.label);
  return (
    <li className="website-change-line">
      <div className="website-change-label">
        <strong>{line.label}</strong>
        {line.before === null && line.after !== null && (
          <Badge tone="info">Added</Badge>
        )}
        {line.after === null && line.before !== null && (
          <Badge tone="neutral">Removed</Badge>
        )}
        {destination && (
          <Badge tone="warning">Changes where a button goes</Badge>
        )}
      </div>
      {(line.before !== null || line.after !== null) &&
        // A page switch or a move reads as its label; values are shown when they add something.
        !(line.group === 'pages' && line.before === null) && (
          <BeforeAfter line={line} />
        )}
      {line.note && <p className="website-change-note">{line.note}</p>}
    </li>
  );
}

/**
 * The card body: the server's summary, a Contact details block first (never folded), then the
 * other lines by group, then the plan's two notes unless the server already listed them.
 */
export function WebsiteChangeFacts({
  change,
  notes,
}: {
  change: AssistantPreviewWebsiteChange;
  notes?: readonly string[] | null;
}) {
  const contact = change.lines.filter((line) => line.group === 'contact');
  const groups = [
    ...groupOrder,
    ...new Set(
      change.lines
        .map((line) => line.group)
        .filter((group) => group !== 'contact' && !groupOrder.includes(group)),
    ),
  ]
    .map((group) => ({
      group,
      lines: change.lines.filter((line) => line.group === group),
    }))
    .filter((entry) => entry.lines.length > 0);
  return (
    <div className="website-change">
      {change.summary && <p>{change.summary}</p>}
      {contact.length > 0 && (
        <section
          className="website-change-contact"
          aria-label="Contact details"
        >
          <h4>Contact details</h4>
          <dl className="assistant-facts">
            {contact.map((line, index) => (
              <div key={index}>
                <dt>{line.label}</dt>
                <dd>
                  <BeforeAfter line={line} fold={false} />
                  {line.note && (
                    <p className="website-change-note">{line.note}</p>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {groups.map(({ group, lines }) => (
        <section key={group} aria-label={groupTitles[group] ?? 'Changes'}>
          <h4>{groupTitles[group] ?? 'Changes'}</h4>
          <ul className="website-change-lines">
            {lines.map((line, index) => (
              <ChangeLine key={index} line={line} />
            ))}
          </ul>
        </section>
      ))}
      {planNotes
        .filter((note) => !notes?.includes(note))
        .map((note) => (
          <p key={note} className="assistant-muted">
            {note}
          </p>
        ))}
    </div>
  );
}

/** P09-C: the pictures a proposal asks for still waiting for the person's choice. */
export const waitingPictures = (change: AssistantPreviewWebsiteChange) =>
  (change.pictures ?? []).filter((picture) => !picture.chosen);

/**
 * P09-C: each requested picture with its chosen thumbnail and Choose picture (the editor's own
 * picture dialog). Choosing attaches it to this proposal; the server checks it and re-plans.
 */
function WebsitePictures({
  action,
  pictures,
  requested,
  themeId,
  disabled,
  onChosen,
  onBusyChange,
}: {
  action: AssistantAction;
  pictures: CardPictures;
  requested: readonly AssistantWebsitePicture[];
  themeId?: string;
  disabled: boolean;
  onChosen: (action: AssistantAction) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  return (
    <section aria-label="Pictures to choose" className="website-change">
      <h4>Pictures to choose</h4>
      <ul className="website-change-lines">
        {requested.map((picture) => {
          const url = safePictureUrl(picture.url);
          return (
            <li key={picture.field} className="website-change-line">
              <div className="website-change-label">
                <strong>{picture.label}</strong>
                <Badge tone={picture.chosen ? 'success' : 'warning'}>
                  {picture.chosen ? 'Chosen' : 'To choose'}
                </Badge>
              </div>
              {url && (
                <img
                  className="assistant-rental-picture"
                  src={url}
                  alt={picture.alt || `Chosen picture for ${picture.label}`}
                  loading="lazy"
                />
              )}
              {picture.alt && (
                <p className="website-change-note">Alt text: {picture.alt}</p>
              )}
              <div className="assistant-action-buttons">
                <CardPictureChooser
                  action={action}
                  pictures={pictures}
                  label={picture.chosen ? 'Change picture' : 'Choose picture'}
                  chosen={{ id: picture.assetId, preview: picture.url }}
                  themeId={themeId}
                  disabled={disabled}
                  onBusyChange={onBusyChange}
                  onChoose={async (image) => {
                    const updated = await pictures.attachWebsite(
                      action,
                      picture.field,
                      image.id,
                    );
                    if (updated) onChosen(updated);
                  }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="assistant-muted">{pictureRights}</p>
    </section>
  );
}

export function WebsiteProposalControls({
  action,
  change,
  deciding,
  pictures,
  onDecline,
}: {
  action: AssistantAction;
  change: AssistantPreviewWebsiteChange;
  deciding: string | null;
  pictures?: CardPictures;
  onDecline: () => void;
}) {
  const host = useContext(WebsiteProposalContext);
  const [choosing, setChoosing] = useState(false);
  const pending = action.status === 'pending' && !!action.previewHash;
  const succeeded = action.status === 'succeeded';
  const waiting = waitingPictures(change);
  if (!host || String(host.websiteId) !== String(change.websiteId))
    return pending ? (
      <>
        <p className="assistant-muted">
          Website proposals are previewed and accepted in the website editor’s
          Write with AI panel.
          {waiting.length > 0 &&
            ' Choose the pictures this proposal asks for there.'}
        </p>
        <div className="assistant-action-buttons">
          <RouteLink to={websitesPage(action)}>Open Websites</RouteLink>
          <FarmstandButton
            variant="secondary"
            disabled={!!deciding}
            onClick={onDecline}
          >
            Decline
          </FarmstandButton>
        </div>
      </>
    ) : null;
  const reason = host.blocked(action);
  const applied = host.applied(action.id);
  const previewing = host.previewing === action.id;
  const requested = change.pictures ?? [];
  if (pending)
    return (
      <>
        {reason && <Alert severity="warning">{reason}</Alert>}
        {requested.length > 0 && pictures && (
          <WebsitePictures
            action={action}
            pictures={pictures}
            requested={requested}
            themeId={host.themeId}
            disabled={!!reason || !!deciding || host.busy}
            onChosen={host.refresh}
            onBusyChange={setChoosing}
          />
        )}
        {waiting.length > 0 && (
          <p className="assistant-muted">
            {pictures
              ? 'Choose every picture this proposal asks for to accept it.'
              : 'This proposal asks for pictures that cannot be chosen here.'}
          </p>
        )}
        <div className="assistant-action-buttons">
          <FarmstandButton
            variant="tertiary"
            disabled={!!reason || host.busy}
            aria-pressed={previewing}
            onClick={() => host.togglePreview(action)}
          >
            {previewing ? 'Hide preview' : 'Preview'}
          </FarmstandButton>
          <FarmstandButton
            variant="secondary"
            disabled={!!deciding || host.busy}
            onClick={onDecline}
          >
            Reject
          </FarmstandButton>
          <FarmstandButton
            variant="primary"
            loading={host.busy && deciding === action.id}
            disabled={
              !!reason ||
              !!deciding ||
              host.busy ||
              choosing ||
              waiting.length > 0
            }
            onClick={() => host.accept(action)}
          >
            Accept
          </FarmstandButton>
        </div>
      </>
    );
  if (!succeeded) return null;
  if (applied)
    return (
      <p className="assistant-muted">
        Applied to the editor as one change. Undo removes it until it is saved.
        It is saved as a draft when you press Save draft or send your next
        message; Publish makes it public.
      </p>
    );
  // Approved but not applied here (for example after a reload): the same approved candidate
  // may be applied once while the saved website is unchanged.
  return reason ? null : (
    <div className="assistant-action-buttons">
      <span className="assistant-muted">Approved, not yet applied here.</span>
      <FarmstandButton
        variant="primary"
        disabled={host.busy}
        onClick={() => host.accept(action)}
      >
        Apply to editor
      </FarmstandButton>
    </div>
  );
}
