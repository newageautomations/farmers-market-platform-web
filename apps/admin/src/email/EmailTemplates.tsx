import { useCallback, useId, useState } from 'react';
import {
  safeError,
  type EmailTemplateApi,
  type EmailTemplateStatus,
  type EmailTemplatesOverview,
} from '@market/api';
import {
  Alert,
  Badge,
  Dialog,
  EmptyState,
  Field,
  Input,
  UtilityIcon,
} from '@market/ui';
import {
  FarmstandButton,
  FarmstandIcon,
  FarmstandSelect,
  FarmstandTable,
} from '@market/ui/farmstand';
import type { StatusTone } from '@market/ui/presentation';
import { SettingsPanel } from '@market/ui/workspace';
import { usePhoneRecords } from '../market/mobile';
import { ReadState, useRead } from '../vendor/common';
import { EmailTime } from './EmailActivity';
import './email-template-editor.css';

export const templateStatus: Record<EmailTemplateStatus, [string, StatusTone]> =
  {
    DEFAULT: ['Business default', 'neutral'],
    DRAFT: ['Draft, not published', 'warning'],
    PUBLISHED: ['Published', 'success'],
    CHANGED: ['Unpublished changes', 'warning'],
  };

type Template = EmailTemplatesOverview['templates'][number];
type Design = 'BUSINESS_DEFAULT' | 'PUBLISHED' | 'DRAFT' | 'CHANGED';
const designLabels: Record<Design, [string, StatusTone]> = {
  BUSINESS_DEFAULT: ['Business default', 'neutral'],
  PUBLISHED: ['Published', 'success'],
  DRAFT: ['Draft, not published', 'warning'],
  CHANGED: ['Unpublished changes', 'warning'],
};
/** A template's design state as the table shows it: published templates without edits follow the default. */
const designOf = (t: Template): Design =>
  t.status === 'DEFAULT' || (t.status === 'PUBLISHED' && !t.customized)
    ? 'BUSINESS_DEFAULT'
    : t.status;
const typeLabel = (t: Template) =>
  t.classification === 'MARKETING' ? 'Marketing' : 'Transactional';

function Swatches({ colors }: { colors: string[] }) {
  return (
    <span className="ui-palette-swatches" aria-hidden="true">
      {colors.map((color, index) => (
        <span
          key={index}
          className="ui-palette-swatch"
          style={{ background: color }}
        />
      ))}
    </span>
  );
}

/**
 * Email › Templates: the business default design, per-email templates grouped by category and
 * saved campaign designs. Editing opens the full-screen editor at `?edit=<key>`, which
 * EmailWorkspace mounts outside the workspace frame.
 */
export function EmailTemplates({
  api,
  href,
  navigate,
}: {
  api: EmailTemplateApi;
  href: string;
  navigate: (path: string) => void;
}) {
  const read = useCallback(() => api.overview(), [api]);
  const query = useRead('templates', read);
  const phone = usePhoneRecords();
  const [naming, setNaming] = useState<{ from?: string; name: string }>();
  const [archive, setArchive] = useState<{ key: string; name: string }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const filterId = useId();
  const [type, setType] = useState<'' | Template['classification']>('');
  const [design, setDesign] = useState<'' | Design>('');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const open = (key: string) =>
    navigate(`${href}?edit=${encodeURIComponent(key)}`);

  const data: EmailTemplatesOverview | undefined = query.data;
  const theme = data?.themes.find((t) => t.id === data.design.theme);
  // Undated templates (never edited) always follow the dated ones.
  const templates = (data?.templates ?? [])
    .filter(
      (t) =>
        (!type || t.classification === type) &&
        (!design || designOf(t) === design),
    )
    .sort((a, b) =>
      a.updatedAt && b.updatedAt
        ? sort === 'newest'
          ? b.updatedAt.localeCompare(a.updatedAt)
          : a.updatedAt.localeCompare(b.updatedAt)
        : a.updatedAt
          ? -1
          : b.updatedAt
            ? 1
            : a.label.localeCompare(b.label),
    );
  const run = async (action: () => Promise<unknown>, after?: () => void) => {
    setPending(true);
    setError(undefined);
    try {
      await action();
      after?.();
      query.refresh();
    } catch (cause) {
      setError(safeError(cause).message);
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="email-templates">
      <ReadState {...query} retry={query.refresh} />
      {error && <Alert severity="error">{error}</Alert>}
      {data && (
        <>
          <SettingsPanel
            icon="palette"
            title="Default email design"
            description="Every email from your business uses this theme and branding unless a template overrides it."
            actions={
              <FarmstandButton
                onClick={() => open('design')}
                disabled={!data.canManage}
              >
                Edit design
              </FarmstandButton>
            }
          >
            <dl className="email-template-facts">
              <div>
                <dt>Theme</dt>
                <dd>
                  {theme?.label ?? 'Harvest'}{' '}
                  {theme && (
                    <Swatches
                      colors={[
                        theme.palette.background,
                        theme.palette.accent,
                        theme.palette.buttonBackground,
                        theme.palette.text,
                      ]}
                    />
                  )}
                </dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>
                  <Badge tone={templateStatus[data.design.status][1]}>
                    {data.design.published
                      ? templateStatus[data.design.status][0]
                      : 'Farmerlane default (Harvest)'}
                  </Badge>
                </dd>
              </div>
            </dl>
          </SettingsPanel>

          <SettingsPanel
            icon="inbox"
            title="Communication templates"
            description="Customize the presentation of individual emails. Required details, secure links and compliance footers are always added by Farmerlane."
            className="email-templates-panel"
          >
            <div className="email-filters">
              <Field
                id={`${filterId}-type`}
                label={<span className="sr-only">Email type</span>}
              >
                <FarmstandSelect
                  id={`${filterId}-type`}
                  value={type}
                  onChange={(event) =>
                    setType(event.target.value as typeof type)
                  }
                >
                  <option value="">All types</option>
                  <option value="TRANSACTIONAL">Transactional</option>
                  <option value="MARKETING">Marketing</option>
                </FarmstandSelect>
              </Field>
              <Field
                id={`${filterId}-design`}
                label={<span className="sr-only">Design</span>}
              >
                <FarmstandSelect
                  id={`${filterId}-design`}
                  value={design}
                  onChange={(event) =>
                    setDesign(event.target.value as typeof design)
                  }
                >
                  <option value="">All designs</option>
                  {(Object.keys(designLabels) as Design[]).map((value) => (
                    <option key={value} value={value}>
                      {designLabels[value][0]}
                    </option>
                  ))}
                </FarmstandSelect>
              </Field>
              <Field
                id={`${filterId}-sort`}
                label={<span className="sr-only">Sort by</span>}
              >
                <FarmstandSelect
                  id={`${filterId}-sort`}
                  icon="arrow-right"
                  value={sort}
                  onChange={(event) =>
                    setSort(event.target.value as typeof sort)
                  }
                >
                  <option value="newest">Recently updated</option>
                  <option value="oldest">Least recently updated</option>
                </FarmstandSelect>
              </Field>
            </div>
            {templates.length ? (
              <FarmstandTable
                label="Communication templates"
                headings={[
                  'Email',
                  'Type',
                  'Category',
                  'Design',
                  'Updated',
                  '',
                ]}
                sort={{
                  heading: 'Updated',
                  direction: sort === 'newest' ? 'descending' : 'ascending',
                }}
                recordDetails={phone({ status: 3, action: 5 })}
                className="email-templates-table"
              >
                {templates.map((t) => (
                  <tr key={t.key}>
                    <th scope="row">
                      <span className="market-application-name">{t.label}</span>
                      <span className="email-row-secondary">
                        {t.description}
                      </span>
                    </th>
                    <td>{typeLabel(t)}</td>
                    <td>{t.category}</td>
                    <td>
                      <Badge tone={designLabels[designOf(t)][1]}>
                        {designLabels[designOf(t)][0]}
                      </Badge>
                    </td>
                    <td>
                      {t.updatedAt ? <EmailTime value={t.updatedAt} /> : '—'}
                    </td>
                    <td>
                      <div className="markets-row-actions">
                        <FarmstandButton
                          variant="secondary"
                          aria-label={`${data.canManage ? 'Edit' : 'Preview'} ${t.label}`}
                          onClick={() => open(t.key)}
                        >
                          {data.canManage ? 'Edit' : 'Preview'}
                          <FarmstandIcon name="chevron-right" />
                        </FarmstandButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </FarmstandTable>
            ) : (
              <EmptyState title="No matching templates">
                <p>Try another type or design.</p>
              </EmptyState>
            )}
          </SettingsPanel>

          <SettingsPanel
            icon="file-text"
            title="Bulk email designs"
            description="Reusable designs for bulk emails. Recipients, consent and approval stay in Bulk."
            actions={
              data.canManage && (
                <FarmstandButton
                  variant="secondary"
                  onClick={() => setNaming({ name: '' })}
                >
                  New bulk email design
                </FarmstandButton>
              )
            }
          >
            {data.campaignDesigns.length ? (
              <FarmstandTable
                label="Saved bulk email designs"
                headings={['Name', 'Status', 'Updated', '']}
                recordDetails={phone({ status: 1, action: 3 })}
              >
                {data.campaignDesigns.map((design) => (
                  <tr key={design.key}>
                    <th scope="row">
                      <span className="market-application-name">
                        {design.name}
                      </span>
                    </th>
                    <td>
                      <Badge tone={templateStatus[design.status][1]}>
                        {templateStatus[design.status][0]}
                      </Badge>
                    </td>
                    <td>
                      <EmailTime value={design.updatedAt} />
                    </td>
                    <td>
                      <div className="markets-row-actions">
                        {data.canManage && (
                          <>
                            <FarmstandButton
                              variant="secondary"
                              iconOnly
                              aria-label={`Duplicate ${design.name}`}
                              title="Duplicate"
                              onClick={() =>
                                setNaming({
                                  from: design.key,
                                  name: `${design.name} (copy)`.slice(0, 100),
                                })
                              }
                            >
                              <UtilityIcon name="copy" />
                            </FarmstandButton>
                            <FarmstandButton
                              variant="secondary"
                              iconOnly
                              aria-label={`Archive ${design.name}`}
                              title="Archive"
                              onClick={() => setArchive(design)}
                            >
                              <FarmstandIcon name="archive" />
                            </FarmstandButton>
                          </>
                        )}
                        <FarmstandButton
                          variant="secondary"
                          aria-label={`${data.canManage ? 'Edit' : 'Preview'} ${design.name}`}
                          onClick={() => open(design.key)}
                        >
                          {data.canManage ? 'Edit' : 'Preview'}
                          <FarmstandIcon name="chevron-right" />
                        </FarmstandButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </FarmstandTable>
            ) : (
              <EmptyState title="No saved bulk email designs">
                <p>Bulk emails use the default bulk email design.</p>
              </EmptyState>
            )}
          </SettingsPanel>
        </>
      )}
      {naming && (
        <Dialog
          open
          className="farmstand-controls"
          title={
            naming.from
              ? 'Duplicate bulk email design'
              : 'New bulk email design'
          }
          busy={pending}
          onClose={() => setNaming(undefined)}
          actions={
            <>
              <FarmstandButton
                variant="secondary"
                disabled={pending}
                onClick={() => setNaming(undefined)}
              >
                Cancel
              </FarmstandButton>
              <FarmstandButton
                loading={pending}
                disabled={pending || !naming.name.trim()}
                onClick={() =>
                  void run(async () => {
                    const key = await api.createCampaignDesign(
                      naming.name,
                      naming.from,
                    );
                    setNaming(undefined);
                    open(key);
                  })
                }
              >
                Create
              </FarmstandButton>
            </>
          }
        >
          <Field id="campaign-design-name" label="Name">
            <Input
              id="campaign-design-name"
              maxLength={100}
              value={naming.name}
              onChange={(event) =>
                setNaming({ ...naming, name: event.target.value })
              }
            />
          </Field>
        </Dialog>
      )}
      {archive && (
        <Dialog
          open
          className="farmstand-controls"
          title="Archive bulk email design"
          busy={pending}
          onClose={() => setArchive(undefined)}
          actions={
            <>
              <FarmstandButton
                variant="secondary"
                disabled={pending}
                onClick={() => setArchive(undefined)}
              >
                Cancel
              </FarmstandButton>
              <FarmstandButton
                variant="destructive"
                loading={pending}
                onClick={() =>
                  void run(
                    () => api.archiveCampaignDesign(archive.key),
                    () => setArchive(undefined),
                  )
                }
              >
                Archive
              </FarmstandButton>
            </>
          }
        >
          <p>
            {archive.name} will no longer be offered to new bulk emails. Bulk
            emails already confirmed keep the design they were approved with.
          </p>
        </Dialog>
      )}
    </div>
  );
}
