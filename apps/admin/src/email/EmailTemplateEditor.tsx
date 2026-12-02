import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  safeError,
  type EmailColorKey,
  type EmailDesignSettings,
  type EmailImage,
  type EmailSection,
  type EmailTemplateApi,
  type EmailThemeId,
  type EmailTemplateDetail,
  type EmailTemplatePreview,
  type EmailTemplateSettings,
  type EmailTemplatesOverview,
} from '@market/api';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Dialog,
  ErrorState,
  Field,
  Input,
  SelectField,
  Textarea,
  UtilityIcon,
} from '@market/ui';
import { buttonClassName } from '@market/ui/presentation';
import '../market/phase14/designer.css';
import '../storefront-appearance.css';
import '../website-editor.css';
import { WebsiteInspectorContent } from '../WebsiteEditorContext';
import { WebsiteRailList } from '../WebsiteRailList';
import { PanelSection } from '../market/phase14/LayoutEditorChrome';
import { CategoryImageField } from '../vendor/categories';
import { ReadState, useRead } from '../vendor/common';
import { emailColorPresets } from './email-color-presets';
import { sectionsToSource, sourceToSections } from './email-template-source';
import './email-template-editor.css';

type Value = EmailDesignSettings | EmailTemplateSettings;
const colorLabels: Record<EmailColorKey, string> = {
  background: 'Page background',
  content: 'Content background',
  text: 'Text',
  accent: 'Accent',
  buttonBackground: 'Button',
  buttonText: 'Button text',
  footerBackground: 'Footer background',
  footerText: 'Footer text',
};
const sectionLabels: Record<EmailSection['type'], string> = {
  heading: 'Heading',
  text: 'Paragraph',
  callout: 'Callout',
  divider: 'Divider',
  spacer: 'Spacer',
  image: 'Image',
  button: 'Button',
  block: 'Required content',
};
type Panel =
  'theme' | 'branding' | 'colors' | 'typography' | 'footer' | 'source';
const panelLabels: Record<Panel, string> = {
  theme: 'Theme',
  branding: 'Branding and header',
  colors: 'Colors',
  typography: 'Typography',
  footer: 'Footer',
  source: 'HTML source',
};
/** Add-section picker entries, shown like the website editor's section picker. */
const sectionOptions: Record<
  Exclude<EmailSection['type'], 'block'>,
  {
    icon:
      'text' | 'notebook' | 'sparkle' | 'line' | 'expand' | 'image' | 'link';
    description: string;
  }
> = {
  heading: {
    icon: 'text',
    description: 'A large title. Leave it blank to use the email subject.',
  },
  text: { icon: 'notebook', description: 'A block of body text.' },
  callout: {
    icon: 'sparkle',
    description: 'Highlighted text set apart from the rest of the message.',
  },
  divider: { icon: 'line', description: 'A horizontal line between sections.' },
  spacer: { icon: 'expand', description: 'Empty space between sections.' },
  image: {
    icon: 'image',
    description: 'A picture from your image library, with an optional link.',
  },
  button: {
    icon: 'link',
    description: 'A call-to-action button that opens a web page.',
  },
};
const testMessages: Record<string, string> = {
  CAPTURED: 'Test email sent. Open Mailpit to review it.',
  CAPTURE_UNCONFIRMED:
    'The test email was submitted but capture was not confirmed.',
  SENDER_UNAVAILABLE:
    'Set up an active sender in Email settings before sending a test.',
  TEST_RECIPIENT_REQUIRED:
    'Verify a reply address in Email settings, or verify your account email, to receive tests.',
  RATE_LIMITED: 'Too many test emails. Try again later.',
  EMAIL_TEMPLATE_INVALID: 'Fix the issues listed above before sending a test.',
};
const newId = (type: string) =>
  `${type}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const isDesign = (key: string) => key === 'design';

function sectionTitle(
  section: EmailSection,
  blocks: EmailTemplateDetail['blocks'],
) {
  if (section.type === 'block')
    return `${blocks.find((b) => b.name === section.block)?.label ?? section.block} (required)`;
  const text =
    'text' in section
      ? section.text
      : section.type === 'button'
        ? section.label
        : section.type === 'image'
          ? section.image.alt
          : null;
  return text
    ? `${sectionLabels[section.type]}: ${text.slice(0, 40)}`
    : sectionLabels[section.type];
}

/**
 * The email preview runs in a sandboxed frame that cannot run scripts. It keeps
 * same-origin access only so the editor can carry the reader's scroll position
 * across preview refreshes; without scripts the email itself can do nothing with it.
 */
function PreviewFrame({
  html,
  viewport,
}: {
  html: string;
  viewport: 'desktop' | 'mobile';
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const scroll = useRef(0);
  // Each edit replaces srcDoc, which reloads the frame at the top. The old
  // document is still showing when this layout effect runs, so read its
  // position here, then put the reader back as soon as the new document has a
  // body, and again on load once images have their height.
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const previous = frame.contentDocument;
    if (previous?.body) scroll.current = frame.contentWindow?.scrollY ?? 0;
    let rafId = 0;
    const started = performance.now();
    const restore = () => {
      const doc = frame.contentDocument;
      if (doc && doc !== previous && doc.body) {
        frame.contentWindow?.scrollTo(0, scroll.current);
        return;
      }
      if (performance.now() - started < 3000)
        rafId = requestAnimationFrame(restore);
    };
    rafId = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(rafId);
  }, [html]);
  return (
    <div
      className="visual-editor-viewport email-template-viewport"
      data-viewport={viewport}
    >
      <iframe
        ref={frameRef}
        title="Email preview"
        sandbox="allow-same-origin"
        referrerPolicy="no-referrer"
        srcDoc={html}
        onLoad={() =>
          frameRef.current?.contentWindow?.scrollTo(0, scroll.current)
        }
      />
    </div>
  );
}

function ColorFields({
  value,
  defaults,
  disabled,
  onChange,
}: {
  value: Partial<Record<EmailColorKey, string>>;
  defaults: Record<EmailColorKey, string>;
  disabled: boolean;
  onChange: (value: Partial<Record<EmailColorKey, string>>) => void;
}) {
  return (
    <div className="ui-palette-fields">
      {(Object.keys(colorLabels) as EmailColorKey[]).map((key) => (
        <Field key={key} id={`email-color-${key}`} label={colorLabels[key]}>
          <div className="ui-palette-field">
            <input
              type="color"
              aria-label={`${colorLabels[key]} color picker`}
              disabled={disabled}
              value={(/^#[0-9a-f]{6}$/i.test(value[key] ?? '')
                ? value[key]
                : defaults[key])!.toLowerCase()}
              onChange={(event) =>
                onChange({ ...value, [key]: event.target.value.toUpperCase() })
              }
            />
            <Input
              id={`email-color-${key}`}
              value={value[key] ?? defaults[key]}
              maxLength={7}
              pattern="#[0-9a-fA-F]{6}"
              disabled={disabled}
              onChange={(event) =>
                onChange({ ...value, [key]: event.target.value })
              }
            />
          </div>
        </Field>
      ))}
    </div>
  );
}

/** Opens the shared business image library (the website editor's chooser and upload). */
function ImageButton({
  media,
  label,
  variant = 'tertiary',
  className,
  children,
  disabled,
  onChoose,
}: {
  media: Pick<EmailTemplateApi, 'images' | 'upload'>;
  label: string;
  variant?: 'secondary' | 'tertiary';
  /** Trigger class and content, e.g. a section-picker option; defaults to the label. */
  className?: string;
  children?: ReactNode;
  disabled: boolean;
  onChoose: (image: EmailImage) => void;
}) {
  return (
    <CategoryImageField
      api={media}
      label={label}
      presentation="library"
      value={null}
      renderTrigger={(open, busy) => (
        <Button
          variant={variant}
          className={className}
          aria-haspopup="dialog"
          disabled={disabled || busy}
          onClick={open}
        >
          {children ?? label}
        </Button>
      )}
      onImageChange={(image) =>
        image &&
        onChoose({
          assetId: image.id,
          url: image.source ?? image.preview,
          alt: image.name,
        })
      }
    />
  );
}

export function EmailTemplateEditor({
  api,
  templateKey,
  exitHref,
  navigate,
}: {
  api: EmailTemplateApi;
  templateKey: string;
  exitHref: string;
  navigate: (path: string) => void;
}) {
  const readDetail = useCallback(
    () => api.detail(templateKey),
    [api, templateKey],
  );
  const detailQuery = useRead(`template:${templateKey}`, readDetail);
  const readOverview = useCallback(() => api.overview(), [api]);
  const overviewQuery = useRead('template-overview', readOverview);
  const detail = detailQuery.data;
  const overview = overviewQuery.data;
  if (!detail || !overview)
    return (
      <section
        className="visual-storefront-editor designer website-editor-workspace email-template-editor"
        aria-label="Email editor"
      >
        <div className="visual-editor-toolbar designer-chrome">
          <a
            className={buttonClassName({ variant: 'tertiary' })}
            href={exitHref}
            onClick={(event) => {
              event.preventDefault();
              navigate(exitHref);
            }}
          >
            <UtilityIcon name="close" /> Exit
          </a>
        </div>
        <div className="email-template-loading">
          <ReadState
            {...(detailQuery.error ? detailQuery : overviewQuery)}
            retry={() => {
              detailQuery.refresh();
              overviewQuery.refresh();
            }}
            skeleton="spinner"
          />
        </div>
      </section>
    );
  return (
    <Editor
      key={`${detail.draftRevision}:${detail.publishedVersion ?? 0}`}
      api={api}
      detail={detail}
      overview={overview}
      exitHref={exitHref}
      navigate={navigate}
      reload={detailQuery.refresh}
    />
  );
}

function Editor({
  api,
  detail,
  overview,
  exitHref,
  navigate,
  reload,
}: {
  api: EmailTemplateApi;
  detail: EmailTemplateDetail;
  overview: EmailTemplatesOverview;
  exitHref: string;
  navigate: (path: string) => void;
  reload: () => void;
}) {
  const key = detail.key;
  const design = isDesign(key);
  const readOnly = !detail.canManage;
  const [history, setHistory] = useState<{
    past: Value[];
    value: Value;
    future: Value[];
  }>({ past: [], value: detail.draft, future: [] });
  const value = history.value;
  const [saved, setSaved] = useState(JSON.stringify(detail.draft));
  const [savedName, setSavedName] = useState(detail.name);
  // Saved but not yet published. A save always leaves the draft ahead of the live revision.
  const [unpublished, setUnpublished] = useState(
    detail.hasUnpublishedChanges || detail.publishedVersion == null,
  );
  const [revision, setRevision] = useState(detail.draftRevision);
  const [name, setName] = useState(detail.name);
  const [viewport, setViewport] = useState<'desktop' | 'mobile' | 'text'>(
    'desktop',
  );
  const [preview, setPreview] = useState<EmailTemplatePreview>();
  const [selected, setSelected] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [issues, setIssues] = useState<
    { path: string; message: string; line: number | null }[]
  >([]);
  const media = useMemo(
    () => ({ images: api.images, upload: api.upload }),
    [api],
  );
  const [confirmExit, setConfirmExit] = useState(false);
  const [panel, setPanel] = useState<Panel>(
    !design && (detail.draft as EmailTemplateSettings).content.mode === 'html'
      ? 'source'
      : 'theme',
  );
  const [picker, setPicker] = useState(false);
  const [sourceNote, setSourceNote] = useState<string>();
  const sourceRef = useRef<HTMLTextAreaElement>(null);
  const dirty = JSON.stringify(value) !== saved || name !== savedName;
  const marketing = detail.classification === 'MARKETING';
  const campaign = key.startsWith('campaign:');

  const update = (next: Value) =>
    setHistory((h) => ({
      past: [...h.past.slice(-49), h.value],
      value: next,
      future: [],
    }));
  const designValue = design ? (value as EmailDesignSettings) : undefined;
  const templateValue = design ? undefined : (value as EmailTemplateSettings);
  const businessTheme =
    overview.themes.find((t) => t.id === detail.businessDesign.theme) ??
    overview.themes[0]!;
  const activeTheme =
    overview.themes.find(
      (t) =>
        t.id ===
        (designValue?.theme ??
          templateValue?.design?.theme ??
          detail.businessDesign.theme),
    ) ?? businessTheme;

  // Debounced server preview through the same validation and rendering pipeline as delivery.
  useEffect(() => {
    let current = true;
    const timer = window.setTimeout(() => {
      api.preview(key, value).then(
        (result) => current && setPreview(result),
        (cause) => current && setError(cause),
      );
    }, 350);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [api, key, value]);

  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);

  const act = async (action: () => Promise<void>) => {
    setBusy(true);
    setNotice(undefined);
    setError(undefined);
    try {
      await action();
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
  };
  const saveDraft = () =>
    act(async () => {
      const result = await api.save(
        key,
        revision,
        value,
        campaign ? name : undefined,
      );
      setIssues(result.issues);
      if (result.issues.length) return;
      setRevision(result.revision);
      setSaved(JSON.stringify(value));
      setSavedName(name);
      setUnpublished(true);
      setNotice('Draft saved. Live emails are unchanged until you publish.');
    });
  const publish = () =>
    act(async () => {
      const result = await api.publish(key, revision);
      setIssues(result.issues);
      if (result.issues.length) return;
      setNotice(
        `Published version ${result.version}. New emails use it from now on.`,
      );
      reload();
    });
  const reset = () =>
    act(async () => {
      const result = await api.reset(key, revision);
      setIssues(result.issues);
      reload();
    });
  const sendTest = () =>
    act(async () => {
      const result = await api.sendTest(key);
      setNotice(testMessages[result] ?? result);
    });

  const sections =
    templateValue?.content.mode === 'visual'
      ? templateValue.content.sections
      : [];
  const setSections = (next: EmailSection[]) =>
    templateValue &&
    update({ ...templateValue, content: { mode: 'visual', sections: next } });
  const changeSection = (next: EmailSection) =>
    setSections(sections.map((s) => (s.id === next.id ? next : s)));
  const current = sections.find((s) => s.id === selected);
  const allowed: Exclude<EmailSection['type'], 'block'>[] = marketing
    ? ['heading', 'text', 'callout', 'button', 'image', 'divider', 'spacer']
    : ['heading', 'text', 'callout', 'divider', 'spacer'];
  const addSection = (
    type: Exclude<EmailSection['type'], 'image' | 'block'>,
  ) => {
    const id = newId(type);
    const section: EmailSection =
      type === 'heading'
        ? { id, type: 'heading', text: 'A new heading' }
        : type === 'text' || type === 'callout'
          ? { id, type, text: 'Write something here.' }
          : type === 'spacer'
            ? { id, type: 'spacer', size: 'medium' }
            : type === 'button'
              ? { id, type: 'button', label: 'Shop now', url: 'https://' }
              : { id, type: 'divider' };
    setSections([...sections, section]);
    setSelected(id);
  };
  const themed = !!(design || templateValue?.design);
  const panels: Panel[] = [
    'theme',
    ...(design ? (['branding'] as const) : []),
    ...(themed ? (['colors', 'typography'] as const) : []),
    'footer',
    ...(templateValue ? (['source'] as const) : []),
  ];
  const activePanel = panels.includes(panel) ? panel : 'theme';
  const currentColors: Partial<Record<EmailColorKey, string>> =
    (design ? designValue?.colors : templateValue?.design?.colors) ?? {};
  const colorDefaults = (
    design
      ? activeTheme.palette
      : {
          ...activeTheme.palette,
          ...(activeTheme.id === businessTheme.id
            ? detail.businessDesign.colors
            : {}),
        }
  ) as Record<EmailColorKey, string>;
  const effectiveColors = { ...colorDefaults, ...currentColors };
  const sameColors = (palette: Record<EmailColorKey, string>) =>
    (Object.keys(colorLabels) as EmailColorKey[]).every(
      (key) =>
        effectiveColors[key]?.toUpperCase() === palette[key].toUpperCase(),
    );
  const selectedColorTheme = !Object.keys(currentColors).length
    ? 'theme'
    : (emailColorPresets.find((preset) => sameColors(preset.palette))?.id ??
      (sameColors(colorDefaults) ? 'theme' : 'custom'));
  const setColors = (colors: Partial<Record<EmailColorKey, string>>) => {
    if (design && designValue) update({ ...designValue, colors });
    else if (templateValue?.design)
      update({ ...templateValue, design: { ...templateValue.design, colors } });
  };
  const insertVariable = (name: string, url: boolean) => {
    const token = `{{ ${name} }}`;
    if (templateValue?.content.mode === 'html') {
      const area = sourceRef.current;
      const source = templateValue.content.source;
      const at = area?.selectionStart ?? source.length;
      const snippet = url ? `<a href="${token}">Open</a>` : token;
      update({
        ...templateValue,
        content: {
          ...templateValue.content,
          source:
            source.slice(0, at) +
            snippet +
            source.slice(area?.selectionEnd ?? at),
        },
      });
      return;
    }
    if (
      current &&
      (current.type === 'text' ||
        current.type === 'callout' ||
        current.type === 'heading') &&
      !url
    )
      changeSection({
        ...current,
        text: `${current.text ?? ''}${current.text ? ' ' : ''}${token}`,
      } as EmailSection);
    else if (current?.type === 'button' && url)
      changeSection({ ...current, url: token });
    else
      setNotice(
        url
          ? 'Select a button section to use this link.'
          : 'Select a heading, paragraph or callout to insert this variable.',
      );
  };
  const toSource = () => {
    if (!templateValue || templateValue.content.mode !== 'visual') return;
    update({
      ...templateValue,
      content: {
        mode: 'html',
        ...sectionsToSource(templateValue.content.sections),
      },
    });
    setSourceNote(undefined);
  };
  const toVisual = () => {
    if (!templateValue || templateValue.content.mode !== 'html') return;
    const parsed = sourceToSections(
      templateValue.content.source,
      templateValue.content.images,
    );
    if (!parsed) {
      setSourceNote(
        'This HTML uses markup the visual editor cannot show faithfully, so it stays in source mode. Your HTML is kept as written.',
      );
      return;
    }
    update({ ...templateValue, content: { mode: 'visual', sections: parsed } });
    setSourceNote(undefined);
  };
  const status =
    detail.publishedVersion == null
      ? 'Not published'
      : dirty || unpublished
        ? 'Unpublished changes'
        : 'Published';
  const exit = () => (dirty ? setConfirmExit(true) : navigate(exitHref));
  const variablesGroup = templateValue && (
    <PanelSection
      title="Variables"
      defaultOpen={false}
      className="website-inspector-group"
    >
      <p className="website-inspector-empty">
        {templateValue.content.mode === 'html'
          ? 'Inserts at the cursor in the HTML source.'
          : 'Inserts into this section.'}{' '}
        Values come from the real order, invoice or event when the email is
        sent. Amounts and statuses can be shown but never typed or changed.
      </p>
      <ul className="email-template-variables">
        {detail.variables.map((variable) => (
          <li key={variable.name}>
            <Button
              variant="tertiary"
              size="compact"
              disabled={readOnly}
              title={variable.label}
              onClick={() => insertVariable(variable.name, variable.url)}
            >
              <code>{`{{ ${variable.name} }}`}</code>
            </Button>
            <span>{variable.label}</span>
          </li>
        ))}
      </ul>
      <p className="website-inspector-empty">
        Required blocks:{' '}
        {detail.blocks
          .map((block) => `[[ ${block.name} ]] (${block.label})`)
          .join(', ')}
        . Farmerlane adds any you leave out.
      </p>
    </PanelSection>
  );
  const shownIssues = issues.length ? issues : (preview?.issues ?? []);

  return (
    <section
      className="visual-storefront-editor designer website-editor-workspace email-template-editor"
      aria-label="Email editor"
    >
      <div className="visual-editor-toolbar designer-chrome">
        <a
          className={buttonClassName({ variant: 'tertiary' })}
          href={exitHref}
          aria-label="Exit to Templates"
          title="Exit to Templates"
          onClick={(event) => {
            event.preventDefault();
            exit();
          }}
        >
          <UtilityIcon name="close" /> Exit
        </a>
        <div className="designer-title">
          <strong>{name}</strong>
          <p>
            {design
              ? 'Default email design'
              : marketing
                ? 'Marketing email template'
                : 'Transactional email template'}
          </p>
        </div>
        <div className="ui-actions visual-editor-history">
          <Button
            variant="tertiary"
            iconOnly
            aria-label="Undo"
            title="Undo"
            disabled={busy || !history.past.length}
            onClick={() =>
              setHistory((h) => ({
                past: h.past.slice(0, -1),
                value: h.past.at(-1)!,
                future: [h.value, ...h.future],
              }))
            }
          >
            <UtilityIcon name="undo" />
          </Button>
          <Button
            variant="tertiary"
            iconOnly
            aria-label="Redo"
            title="Redo"
            disabled={busy || !history.future.length}
            onClick={() =>
              setHistory((h) => ({
                past: [...h.past, h.value],
                value: h.future[0]!,
                future: h.future.slice(1),
              }))
            }
          >
            <UtilityIcon name="redo" />
          </Button>
        </div>
        <div className="visual-editor-preview-tools">
          <div className="ui-actions" aria-label="Preview viewport">
            {(['desktop', 'mobile'] as const).map((option) => (
              <Button
                key={option}
                variant="tertiary"
                className="button-selection-fill"
                iconOnly
                aria-label={option === 'desktop' ? 'Desktop' : 'Mobile'}
                title={option === 'desktop' ? 'Desktop' : 'Mobile'}
                aria-pressed={viewport === option}
                onClick={() => setViewport(option)}
              >
                <UtilityIcon name={option} />
              </Button>
            ))}
            <Button
              variant="tertiary"
              className="button-selection-fill"
              aria-pressed={viewport === 'text'}
              onClick={() => setViewport('text')}
            >
              Plain text
            </Button>
          </div>
        </div>
        <Badge
          tone={
            dirty ? 'danger' : status === 'Published' ? 'success' : 'warning'
          }
        >
          {dirty ? 'Unsaved changes' : status}
        </Badge>
        {!readOnly && (
          <div className="ui-actions">
            <Button
              variant="tertiary"
              disabled={busy || dirty}
              onClick={() => void sendTest()}
            >
              Send test
            </Button>
            <Button
              loading={busy}
              disabled={busy || !dirty}
              onClick={() => void saveDraft()}
            >
              Save draft
            </Button>
            <Button
              variant="secondary"
              disabled={busy || dirty || !unpublished || revision === 0}
              onClick={() => void publish()}
            >
              Publish
            </Button>
          </div>
        )}
      </div>
      <div
        className="visual-editor-feedback designer-chrome"
        aria-live="polite"
      >
        {dirty && (
          <p>
            Save your draft before publishing or sending a test. The preview
            includes unsaved changes and uses sample data.
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {!!shownIssues.length && (
          <Alert severity="warning">
            {shownIssues.map((issue, index) => (
              <span key={index} className="email-template-issue">
                {issue.line ? `Line ${issue.line}: ` : ''}
                {issue.message}
              </span>
            ))}
            {preview?.fallback && (
              <span className="email-template-issue">
                Until these are fixed, emails would use the trusted default
                layout.
              </span>
            )}
          </Alert>
        )}
        {!!preview?.warnings.length && (
          <p>{preview.warnings.map((w) => w.message).join(' ')}</p>
        )}
        {!!error && <ErrorState error={safeError(error)} />}
      </div>
      <div className="visual-editor-body">
        <aside
          className="visual-editor-sidebar designer-chrome"
          aria-label="Email structure"
        >
          {campaign && (
            <Field id="email-template-name" label="Design name">
              <Input
                id="email-template-name"
                maxLength={100}
                value={name}
                disabled={readOnly}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
          )}
          <nav aria-label="Email structure" className="visual-editor-sections">
            <div className="website-inspector-title">Email settings</div>
            <div
              className="website-block-hierarchy"
              aria-label="Email settings"
            >
              {panels.map((option) => (
                <div
                  key={option}
                  className="website-block-row"
                  data-selected={
                    (!current && activePanel === option) || undefined
                  }
                >
                  <Button
                    variant="tertiary"
                    size="compact"
                    aria-pressed={!current && activePanel === option}
                    onClick={() => {
                      setSelected(undefined);
                      setPanel(option);
                    }}
                  >
                    {panelLabels[option]}
                  </Button>
                </div>
              ))}
            </div>
            {templateValue && (
              <>
                <div className="website-inspector-title">Content</div>
                {templateValue.content.mode === 'visual' ? (
                  <WebsiteRailList
                    items={sections}
                    label="Email sections"
                    noun="section"
                    itemLabel={(section) =>
                      sectionTitle(section, detail.blocks)
                    }
                    selectedId={selected}
                    busy={busy || readOnly}
                    onSelect={(section) =>
                      setSelected(
                        section.id === selected ? undefined : section.id,
                      )
                    }
                    onReorder={setSections}
                    addLabel="Add section"
                    addDisabled={readOnly || sections.length >= 40}
                    onAdd={() => setPicker(true)}
                  />
                ) : (
                  <p className="website-inspector-empty">
                    This template is edited as HTML source.
                  </p>
                )}
              </>
            )}
          </nav>
        </aside>
        <div
          className="visual-editor-preview designer-chrome"
          aria-label="Email preview"
        >
          <div className="visual-editor-preview-status">
            <p>
              <strong>Subject:</strong>{' '}
              {preview?.subject ?? detail.sampleSubject}
            </p>
            <Badge tone="info">Sample data</Badge>
          </div>
          {viewport === 'text' ? (
            <pre className="email-template-text">{preview?.text ?? ''}</pre>
          ) : (
            <PreviewFrame html={preview?.html ?? ''} viewport={viewport} />
          )}
        </div>
        <aside
          className="website-editor-inspector designer-chrome"
          aria-label="Selection settings"
        >
          <div className="website-inspector-title">
            {current ? sectionLabels[current.type] : panelLabels[activePanel]}
          </div>
          <WebsiteInspectorContent>
            {current ? (
              current.type === 'block' ? (
                <p className="website-inspector-empty">
                  Farmerlane fills this block with the authoritative{' '}
                  {current.block === 'message'
                    ? 'bulk email message'
                    : current.block === 'action'
                      ? 'secure link'
                      : 'order, invoice or event details'}
                  . You can move it, but it cannot be removed or edited.
                </p>
              ) : (
                <>
                  {(current.type === 'heading' ||
                    current.type === 'text' ||
                    current.type === 'callout') && (
                    <Field
                      id="email-section-text"
                      label={
                        current.type === 'heading' ? 'Heading text' : 'Text'
                      }
                    >
                      {current.type === 'heading' ? (
                        <Input
                          id="email-section-text"
                          maxLength={200}
                          disabled={readOnly}
                          placeholder={detail.sampleSubject}
                          value={current.text ?? ''}
                          onChange={(event) =>
                            changeSection({
                              ...current,
                              text: event.target.value || null,
                            })
                          }
                        />
                      ) : (
                        <Textarea
                          id="email-section-text"
                          rows={8}
                          maxLength={2000}
                          disabled={readOnly}
                          value={current.text}
                          onChange={(event) =>
                            changeSection({
                              ...current,
                              text: event.target.value,
                            })
                          }
                        />
                      )}
                    </Field>
                  )}
                  {current.type === 'heading' && (
                    <p className="website-inspector-empty">
                      Leave blank to use the email subject.
                    </p>
                  )}
                  {current.type === 'spacer' && (
                    <SelectField
                      id="email-spacer"
                      label="Space"
                      disabled={readOnly}
                      value={current.size}
                      onChange={(event) =>
                        changeSection({
                          ...current,
                          size: event.target.value as 'small',
                        })
                      }
                    >
                      <option value="small">Small</option>
                      <option value="medium">Medium</option>
                      <option value="large">Large</option>
                    </SelectField>
                  )}
                  {current.type === 'divider' && (
                    <p className="website-inspector-empty">
                      A divider has no settings. It uses the theme's colors.
                    </p>
                  )}
                  {current.type === 'button' && (
                    <>
                      <Field id="email-button-label" label="Button label">
                        <Input
                          id="email-button-label"
                          maxLength={60}
                          disabled={readOnly}
                          value={current.label}
                          onChange={(event) =>
                            changeSection({
                              ...current,
                              label: event.target.value,
                            })
                          }
                        />
                      </Field>
                      <Field id="email-button-url" label="Link (https://)">
                        <Input
                          id="email-button-url"
                          maxLength={2000}
                          disabled={readOnly}
                          value={current.url}
                          onChange={(event) =>
                            changeSection({
                              ...current,
                              url: event.target.value,
                            })
                          }
                        />
                      </Field>
                    </>
                  )}
                  {current.type === 'image' && (
                    <>
                      <img
                        className="email-template-thumb"
                        src={current.image.url}
                        alt=""
                      />
                      <Field id="email-image-alt" label="Alternative text">
                        <Input
                          id="email-image-alt"
                          maxLength={200}
                          disabled={readOnly}
                          value={current.image.alt}
                          onChange={(event) =>
                            changeSection({
                              ...current,
                              image: {
                                ...current.image,
                                alt: event.target.value,
                              },
                            })
                          }
                        />
                      </Field>
                      <Field
                        id="email-image-link"
                        label="Link (optional, https://)"
                      >
                        <Input
                          id="email-image-link"
                          maxLength={2000}
                          disabled={readOnly}
                          value={current.href ?? ''}
                          onChange={(event) =>
                            changeSection({
                              ...current,
                              href: event.target.value || null,
                            })
                          }
                        />
                      </Field>
                    </>
                  )}
                  {current.type !== 'divider' &&
                    current.type !== 'spacer' &&
                    current.type !== 'image' &&
                    variablesGroup}
                  <Button
                    variant="destructive-outline"
                    disabled={readOnly}
                    onClick={() => {
                      setSections(sections.filter((s) => s.id !== current.id));
                      setSelected(undefined);
                    }}
                  >
                    Remove section
                  </Button>
                </>
              )
            ) : activePanel === 'theme' ? (
              <>
                {!design && (
                  <div className="email-template-check">
                    <Checkbox
                      id="email-template-inherit"
                      checked={!templateValue?.design}
                      disabled={readOnly}
                      onChange={(event) =>
                        templateValue &&
                        update({
                          ...templateValue,
                          design: event.target.checked
                            ? null
                            : {
                                theme: detail.businessDesign.theme,
                                colors: {},
                                fonts: {},
                              },
                        })
                      }
                    />
                    <label htmlFor="email-template-inherit">
                      Use the business default design
                    </label>
                  </div>
                )}
                {(design || templateValue?.design) && (
                  <>
                    <SelectField
                      id="email-template-theme"
                      label="Theme"
                      className="ui-palette-select"
                      disabled={readOnly}
                      value={activeTheme.id}
                      onChange={(event) => {
                        const theme = event.target.value as EmailThemeId;
                        // Switching theme resets colors and fonts to the theme's own; content is kept.
                        if (design)
                          update({
                            ...designValue!,
                            theme,
                            colors: {},
                            fonts: {},
                          });
                        else
                          update({
                            ...templateValue!,
                            design: { theme, colors: {}, fonts: {} },
                          });
                      }}
                    >
                      {overview.themes.map((theme) => (
                        <option key={theme.id} value={theme.id}>
                          <span className="ui-palette-option">
                            <span className="ui-palette-option-label">
                              {theme.label}
                            </span>
                            <span
                              className="ui-palette-swatches"
                              aria-hidden="true"
                            >
                              {[
                                theme.palette.background,
                                theme.palette.accent,
                                theme.palette.buttonBackground,
                                theme.palette.text,
                              ].map((color, index) => (
                                <span
                                  key={index}
                                  className="ui-palette-swatch"
                                  style={{ backgroundColor: color }}
                                />
                              ))}
                            </span>
                          </span>
                        </option>
                      ))}
                    </SelectField>
                    <p className="website-inspector-empty">
                      {activeTheme.description}
                    </p>
                  </>
                )}
                {!design && !templateValue?.design && (
                  <p className="website-inspector-empty">
                    This email uses your default design ({businessTheme.label}
                    {detail.businessDesignPublished
                      ? ''
                      : ', not yet published'}
                    ).{' '}
                    <a
                      href={`${exitHref}?edit=design`}
                      onClick={(event) => {
                        event.preventDefault();
                        navigate(`${exitHref}?edit=design`);
                      }}
                    >
                      Edit the default design
                    </a>
                  </p>
                )}
                {!design && !readOnly && (
                  <Button
                    variant="tertiary"
                    disabled={busy}
                    onClick={() => void reset()}
                  >
                    Reset to inherited default
                  </Button>
                )}
              </>
            ) : activePanel === 'branding' && designValue ? (
              <>
                {designValue.logo ? (
                  <div className="email-template-logo">
                    <img src={designValue.logo.url} alt="" />
                    <Field id="email-logo-alt" label="Logo alternative text">
                      <Input
                        id="email-logo-alt"
                        maxLength={200}
                        disabled={readOnly}
                        value={designValue.logo.alt}
                        onChange={(event) =>
                          update({
                            ...designValue,
                            logo: {
                              ...designValue.logo!,
                              alt: event.target.value,
                            },
                          })
                        }
                      />
                    </Field>
                    <div className="ui-actions">
                      <ImageButton
                        media={media}
                        label="Replace logo"
                        disabled={readOnly}
                        onChoose={(image) =>
                          update({ ...designValue, logo: image })
                        }
                      />
                      <Button
                        variant="tertiary"
                        disabled={readOnly}
                        onClick={() => update({ ...designValue, logo: null })}
                      >
                        Remove logo
                      </Button>
                    </div>
                  </div>
                ) : (
                  <ImageButton
                    media={media}
                    label="Choose a logo"
                    variant="secondary"
                    disabled={readOnly}
                    onChoose={(image) =>
                      update({ ...designValue, logo: image })
                    }
                  />
                )}
                <div className="email-template-check">
                  <Checkbox
                    id="email-template-show-name"
                    checked={designValue.showBusinessName}
                    disabled={readOnly}
                    onChange={(event) =>
                      update({
                        ...designValue,
                        showBusinessName: event.target.checked,
                      })
                    }
                  />
                  <label htmlFor="email-template-show-name">
                    Show the business name in the header
                  </label>
                </div>
                <SelectField
                  id="email-header-align"
                  label="Header alignment"
                  disabled={readOnly}
                  value={designValue.headerAlign ?? ''}
                  onChange={(event) =>
                    update({
                      ...designValue,
                      headerAlign: (event.target.value || null) as
                        'left' | null,
                    })
                  }
                >
                  <option value="">Theme default</option>
                  <option value="left">Left</option>
                  <option value="center">Centered</option>
                </SelectField>
              </>
            ) : activePanel === 'colors' && themed ? (
              <>
                <SelectField
                  id="email-color-theme"
                  label="Color theme"
                  className="ui-palette-select"
                  disabled={readOnly}
                  value={selectedColorTheme}
                  onChange={(event) => {
                    const id = event.target.value;
                    if (id === 'custom') return;
                    setColors(
                      id === 'theme'
                        ? {}
                        : {
                            ...emailColorPresets.find((p) => p.id === id)!
                              .palette,
                          },
                    );
                  }}
                >
                  {[
                    {
                      id: 'custom',
                      label: 'Custom colors',
                      palette: effectiveColors,
                    },
                    {
                      id: 'theme',
                      label: `${activeTheme.label} default`,
                      palette: colorDefaults,
                    },
                    ...emailColorPresets,
                  ].map(({ id, label, palette }) => (
                    <option key={id} value={id} disabled={id === 'custom'}>
                      <span className="ui-palette-option">
                        <span className="ui-palette-option-label">{label}</span>
                        <span
                          className="ui-palette-swatches"
                          aria-hidden="true"
                        >
                          {(
                            [
                              'background',
                              'accent',
                              'buttonBackground',
                              'text',
                            ] as const
                          ).map((key) => (
                            <span
                              key={key}
                              className="ui-palette-swatch"
                              style={{ backgroundColor: palette[key] }}
                            />
                          ))}
                        </span>
                      </span>
                    </option>
                  ))}
                </SelectField>
                <ColorFields
                  value={currentColors}
                  defaults={colorDefaults}
                  disabled={readOnly}
                  onChange={setColors}
                />
                <p className="website-inspector-empty">
                  Pick a color theme, then adjust any color. Colors that are
                  hard to read are replaced with the theme's colors when the
                  email is sent.
                </p>
              </>
            ) : activePanel === 'typography' && themed ? (
              <>
                {(['heading', 'body'] as const).map((slot) => {
                  const fonts =
                    (design
                      ? designValue!.fonts
                      : templateValue!.design!.fonts) ?? {};
                  return (
                    <SelectField
                      key={slot}
                      id={`email-font-${slot}`}
                      label={slot === 'heading' ? 'Heading font' : 'Body font'}
                      disabled={readOnly}
                      value={fonts[slot] ?? ''}
                      onChange={(event) => {
                        const next = {
                          ...fonts,
                          [slot]: event.target.value || undefined,
                        };
                        if (design) update({ ...designValue!, fonts: next });
                        else
                          update({
                            ...templateValue!,
                            design: {
                              ...templateValue!.design!,
                              fonts: next,
                            },
                          });
                      }}
                    >
                      <option value="">Theme default</option>
                      {overview.fonts.map((font) => (
                        <option key={font.id} value={font.id}>
                          {font.label}
                        </option>
                      ))}
                    </SelectField>
                  );
                })}
                {design && (
                  <SelectField
                    id="email-base-size"
                    label="Body text size"
                    disabled={readOnly}
                    value={String(designValue!.baseSize ?? '')}
                    onChange={(event) =>
                      update({
                        ...designValue!,
                        baseSize: event.target.value
                          ? Number(event.target.value)
                          : null,
                      })
                    }
                  >
                    <option value="">Theme default</option>
                    {[14, 15, 16, 17, 18].map((size) => (
                      <option key={size} value={size}>
                        {size}px
                      </option>
                    ))}
                  </SelectField>
                )}
                <p className="website-inspector-empty">
                  Email clients only show fonts installed on the reader's
                  device, so each choice includes safe fallbacks.
                </p>
              </>
            ) : activePanel === 'footer' ? (
              <>
                {design && designValue ? (
                  <Field id="email-footer-note" label="Footer note">
                    <Textarea
                      id="email-footer-note"
                      rows={3}
                      maxLength={300}
                      disabled={readOnly}
                      value={designValue.footerNote}
                      onChange={(event) =>
                        update({
                          ...designValue,
                          footerNote: event.target.value,
                        })
                      }
                    />
                  </Field>
                ) : (
                  <p className="website-inspector-empty">
                    The footer note comes from your default design.
                  </p>
                )}
                <p className="website-inspector-empty">
                  {marketing || design
                    ? 'Marketing emails always end with the Farmerlane compliance footer: your business, confirmed mailing address, why the reader is subscribed, a working unsubscribe link and preference access. It is added by the platform and cannot be edited, hidden or replaced.'
                    : 'Transactional emails end with a short Farmerlane attribution.'}
                </p>
              </>
            ) : activePanel === 'source' && templateValue ? (
              templateValue.content.mode === 'visual' ? (
                <>
                  <p className="website-inspector-empty">
                    Switch to HTML to control the markup of the message body.
                    The header, footer and required content stay
                    platform-controlled.
                  </p>
                  <Button
                    variant="secondary"
                    disabled={readOnly}
                    onClick={toSource}
                  >
                    Edit HTML source
                  </Button>
                </>
              ) : (
                <>
                  <Field id="email-template-source" label="Message body HTML">
                    <Textarea
                      ref={sourceRef}
                      id="email-template-source"
                      className="email-template-source"
                      rows={18}
                      spellCheck={false}
                      disabled={readOnly}
                      value={templateValue.content.source}
                      onChange={(event) =>
                        update({
                          ...templateValue,
                          content: {
                            ...templateValue.content,
                            source: event.target.value,
                          } as EmailTemplateSettings['content'],
                        })
                      }
                    />
                  </Field>
                  {variablesGroup}
                  <p className="website-inspector-empty">
                    Use simple email HTML with inline styles: p, h1–h4, a, img,
                    table, ul, ol, blockquote, hr. Scripts, forms, iframes, SVG,
                    style tags, CSS imports and hidden content are rejected. Put
                    required blocks such as [[ details ]] on their own line.{' '}
                    {marketing
                      ? 'Links must use https://. '
                      : 'Links can only use {{ action.url }}. '}
                    {
                      'Use {{ brand.logo_url }} as an image address for your logo.'
                    }
                  </p>
                  {marketing && (
                    <ImageButton
                      media={media}
                      label="Insert image"
                      disabled={readOnly}
                      onChoose={(image) => {
                        if (templateValue.content.mode !== 'html') return;
                        const area = sourceRef.current;
                        const source = templateValue.content.source;
                        const at = area?.selectionStart ?? source.length;
                        update({
                          ...templateValue,
                          content: {
                            mode: 'html',
                            images: [
                              ...templateValue.content.images.filter(
                                (i) => i.assetId !== image.assetId,
                              ),
                              image,
                            ],
                            source: `${source.slice(0, at)}<img src="${image.url}" alt="${image.alt.replace(/"/g, '&quot;')}" width="520">${source.slice(at)}`,
                          },
                        });
                      }}
                    />
                  )}
                  {sourceNote && <Alert severity="info">{sourceNote}</Alert>}
                  <Button
                    variant="secondary"
                    disabled={readOnly}
                    onClick={toVisual}
                  >
                    Return to visual editor
                  </Button>
                </>
              )
            ) : null}
          </WebsiteInspectorContent>
        </aside>
      </div>
      <Dialog
        open={picker}
        title="Add section"
        onClose={() => setPicker(false)}
      >
        <p>Choose a section to add it to the end of the email.</p>
        <div className="farmhouse-section-picker email-template-picker">
          {allowed.map((type) => {
            const option = (
              <>
                <UtilityIcon name={sectionOptions[type].icon} />
                <span>
                  <strong>{sectionLabels[type]}</strong>
                  <span>{sectionOptions[type].description}</span>
                </span>
              </>
            );
            return type === 'image' ? (
              <ImageButton
                key={type}
                media={media}
                label="Choose an image to add"
                variant="secondary"
                className="farmhouse-section-option"
                disabled={readOnly || sections.length >= 40}
                onChoose={(image) => {
                  const id = newId('image');
                  setSections([
                    ...sections,
                    { id, type: 'image', image, href: null },
                  ]);
                  setSelected(id);
                  setPicker(false);
                }}
              >
                {option}
              </ImageButton>
            ) : (
              <Button
                key={type}
                variant="secondary"
                className="farmhouse-section-option"
                disabled={readOnly || sections.length >= 40}
                onClick={() => {
                  addSection(type);
                  setPicker(false);
                }}
              >
                {option}
              </Button>
            );
          })}
        </div>
        {!marketing && (
          <p>
            Transactional emails can add headings, text, callouts, dividers and
            spacing. Links, images and promotions are reserved for marketing
            emails.
          </p>
        )}
      </Dialog>
      {confirmExit && (
        <Dialog
          open
          title="Leave without saving?"
          onClose={() => setConfirmExit(false)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setConfirmExit(false)}>
                Keep editing
              </Button>
              <Button variant="destructive" onClick={() => navigate(exitHref)}>
                Discard changes
              </Button>
            </>
          }
        >
          <p>
            Your unsaved changes to this email will be lost. Published emails
            are not affected.
          </p>
        </Dialog>
      )}
    </section>
  );
}
