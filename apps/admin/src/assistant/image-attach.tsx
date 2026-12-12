import { useEffect, useId, useRef, useState } from 'react';
import { AppError } from '@market/api';
import { Alert, Field, Input } from '@market/ui';
import { FarmstandButton } from '@market/ui/farmstand';

/**
 * Shared assistant image attach control (P13-11b, owner answer 3a). Extracted from the layout
 * designer's inline reference intake so the Design with AI drawer and the rental picture card share
 * one upload flow. It is built from the approved `Field`, `Input` and `FarmstandButton` (plus `Alert`)
 * and adds no primitive.
 *
 * Why new: `CategoryImageField`/`LayoutImagePicker` and the profile picture upload publish to the
 * public market media library at once, while assistant images stay private until an approved
 * action uses them, so none of them can be reused here.
 *
 * Privacy: the preview is always the server's re-encoded copy (`view`), never the local file
 * (no object URLs). The local file name is shown only in this browser (the chip or caption); it
 * leaves the browser only inside the multipart upload body.
 */
export interface AttachedImage {
  id: string;
  /** Shown in this browser only: the server's name when it returns one, else the local name. */
  name: string;
  /** The server's normalized copy. Absent until (or unless) the view query returns it. */
  dataUrl?: string;
}
export interface ImageAttachProps {
  /** Uploads the file privately. `name` is used only when the server returns one. */
  upload: (file: File) => Promise<{ id: string; name?: string }>;
  /** Reads the server's stored copy; null when it is gone. */
  view: (id: string) => Promise<{ dataUrl: string } | null>;
  value: AttachedImage | null;
  onChange: (value: AttachedImage | null) => void;
  /** Reports uploads in progress, for hosts that lock other controls meanwhile. */
  onUploadingChange?: (uploading: boolean) => void;
  /** The file input's `accept` list, for example ".jpg,.jpeg,.png,.webp". */
  accept: string;
  /**
   * `field`: a labelled file input with a captioned preview (layout designer).
   * `compact`: an attach button with a removable chip (the rental picture card keeps `value` null,
   * so only the button shows).
   */
  layout: 'field' | 'compact';
  /** The file input's label (`field`) or the attach button's text (`compact`). */
  label: string;
  disabled?: boolean;
  uploadingText: string;
  /** Messages for backend error codes. */
  messages: Record<string, string>;
  forbiddenText: string;
  failedText: string;
  /** `field` preview alt text (the `compact` chip names the file beside a decorative thumbnail). */
  imageAlt: string;
  /** `field` caption for the attached image. */
  caption?: (name: string) => string;
  /** `compact` remove button's accessible name. */
  removeLabel?: (name: string) => string;
  /** `field` only: host class names, so existing host styles keep applying. */
  statusClassName?: string;
  previewClassName?: string;
}

export function ImageAttach(props: ImageAttachProps) {
  const { value, onChange, layout, disabled } = props;
  const fileId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Only the latest upload may update the value: a removal or a newer upload wins.
  const latest = useRef(0);
  // After Remove, focus returns to the attach button that replaces the chip.
  const root = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (!refocus.current || value) return;
    refocus.current = false;
    root.current
      ?.querySelector<HTMLButtonElement>('.assistant-attach-button')
      ?.focus();
  }, [value]);

  const setBusy = (busy: boolean) => {
    setUploading(busy);
    props.onUploadingChange?.(busy);
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    const request = ++latest.current;
    setBusy(true);
    setError(null);
    try {
      const uploaded = await props.upload(file);
      if (latest.current !== request) return;
      const name = uploaded.name ?? file.name;
      onChange({ id: uploaded.id, name });
      // Read back from private storage, never from the local file.
      const image = await props.view(uploaded.id).catch(() => null);
      if (image && latest.current === request)
        onChange({ id: uploaded.id, name, dataUrl: image.dataUrl });
    } catch (caught) {
      if (latest.current !== request) return;
      setError(
        (caught instanceof AppError &&
          caught.code &&
          props.messages[caught.code]) ||
          (caught instanceof AppError && caught.kind === 'forbidden'
            ? props.forbiddenText
            : props.failedText),
      );
    } finally {
      // Hosts disable the input while uploading, so no other upload can be running here.
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };
  const remove = () => {
    latest.current += 1;
    setError(null);
    refocus.current = true;
    onChange(null);
  };

  if (layout === 'field')
    return (
      <>
        <Field id={fileId} label={props.label}>
          <Input
            ref={fileInput}
            id={fileId}
            type="file"
            accept={props.accept}
            disabled={disabled}
            onChange={(event) => void upload(event.currentTarget.files?.[0])}
          />
        </Field>
        {uploading && (
          <p className={props.statusClassName} role="status">
            {props.uploadingText}
          </p>
        )}
        {error && <Alert severity="error">{error}</Alert>}
        {value && (
          <figure className={props.previewClassName}>
            {value.dataUrl && <img src={value.dataUrl} alt={props.imageAlt} />}
            <figcaption>
              {props.caption ? props.caption(value.name) : value.name}
            </figcaption>
          </figure>
        )}
      </>
    );

  return (
    <div className="assistant-attach" ref={root}>
      {/* The button is the visible control; the native input keeps its own accessible name. */}
      <Input
        ref={fileInput}
        id={fileId}
        type="file"
        className="assistant-attach-input"
        accept={props.accept}
        aria-label={props.label}
        tabIndex={-1}
        disabled={disabled || uploading}
        onChange={(event) => void upload(event.currentTarget.files?.[0])}
      />
      {value ? (
        <span className="assistant-attach-chip">
          {value.dataUrl ? (
            // The file name sits beside the thumbnail, so the image itself is decorative.
            <img src={value.dataUrl} alt="" />
          ) : (
            <span className="assistant-attach-thumb" aria-hidden="true" />
          )}
          <span className="assistant-attach-name">{value.name}</span>
          <FarmstandButton
            variant="tertiary"
            size="compact"
            className="assistant-attach-remove"
            aria-label={
              props.removeLabel ? props.removeLabel(value.name) : 'Remove'
            }
            disabled={disabled}
            onClick={remove}
          >
            <span aria-hidden="true">×</span>
          </FarmstandButton>
        </span>
      ) : (
        <FarmstandButton
          variant="secondary"
          size="compact"
          className="assistant-attach-button"
          loading={uploading}
          disabled={disabled || uploading}
          onClick={() => fileInput.current?.click()}
        >
          {props.label}
        </FarmstandButton>
      )}
      {uploading && (
        <span className="assistant-muted assistant-attach-status" role="status">
          {props.uploadingText}
        </span>
      )}
      {error && (
        <div className="assistant-attach-error">
          <Alert severity="error">{error}</Alert>
        </div>
      )}
    </div>
  );
}

/**
 * Wraps a view query so each image id is read once per mount of the caller: transcript cards
 * re-render often, and the stored copy never changes. Null (expired or foreign) is kept;
 * failures are not, so a later render can retry.
 */
export function cachedImageView<T>(
  view: (id: string) => Promise<T | null>,
): (id: string) => Promise<T | null> {
  const cache = new Map<string, Promise<T | null>>();
  return (id) => {
    let entry = cache.get(id);
    if (!entry) {
      entry = view(id);
      cache.set(id, entry);
      entry.catch(() => cache.delete(id));
    }
    return entry;
  };
}
