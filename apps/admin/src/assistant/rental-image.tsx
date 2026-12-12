import {
  assistantRentalImageMessages,
  type AssistantAction,
  type AssistantPreviewRentalImage,
} from '@market/api';
import { useEffect, useRef, useState } from 'react';
import { Spinner } from '@market/ui';
import { ImageAttach } from './image-attach';

/**
 * P13-11b rental picture content. Extends ActionPreview like dashboard-change.tsx and
 * team-change.tsx: when a preview carries `rentalImage` (market.rental.image, or market.rental.save
 * when its picture changes) the card shows the rental and its current and new pictures below the
 * generic fields list, which stays (rental saves also list price changes). The new picture is the
 * server's private copy (`assistantRentalImage`); the model never sees it.
 * Owner change 2026-12-12: the picture is attached on the card, not in the chat composer. A pending
 * card that asks for a picture ends with Attach picture (then Swap picture) beside Approve and
 * Decline; like them it never goes to the model (`RentalPictureAttach`).
 *
 * Why new: no approved before/after image comparison exists; it composes the existing
 * `.assistant-facts` rows, `Spinner` and the shared `ImageAttach` control. No new primitive.
 */
export type RentalImageLoader = (
  id: string,
) => Promise<{ dataUrl: string } | null>;
/** Uploads a picture privately and binds it to the pending action (useAssistantChat). */
export type RentalImageAttacher = (
  action: AssistantAction,
  file: File,
) => Promise<{ id: string }>;

export function rentalImageOf(
  action: AssistantAction,
): AssistantPreviewRentalImage | null {
  return action.preview?.rentalImage ?? null;
}

/** Stored pictures are server-built URLs; anything else is not rendered. */
function safeImageUrl(url: string | null | undefined) {
  if (!url) return null;
  return /^(https?:\/\/|\/(?!\/))/i.test(url) ? url : null;
}

/** Loads one private picture once per id; `undefined` while loading, null when gone. */
function usePrivateImage(
  id: string | null,
  load: RentalImageLoader | undefined,
) {
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const [loaded, setLoaded] = useState<{
    id: string;
    dataUrl: string | null;
    failed: boolean;
  } | null>(null);
  const available = !!load;
  useEffect(() => {
    if (!id || !available) return;
    let live = true;
    loadRef.current!(id).then(
      (image) =>
        live &&
        setLoaded({ id, dataUrl: image?.dataUrl ?? null, failed: false }),
      () => live && setLoaded({ id, dataUrl: null, failed: true }),
    );
    return () => {
      live = false;
    };
  }, [id, available]);
  return loaded?.id === id ? loaded : undefined;
}

function NewPicture({
  imageId,
  load,
}: {
  imageId: string;
  load: RentalImageLoader | undefined;
}) {
  const image = usePrivateImage(imageId, load);
  if (!load)
    return <span className="assistant-muted">Picture not shown here.</span>;
  if (!image) return <Spinner label="Loading the new picture" />;
  if (image.dataUrl)
    return (
      <img
        className="assistant-rental-picture"
        src={image.dataUrl}
        alt="After the change"
      />
    );
  return (
    <span className="assistant-muted">
      {image.failed
        ? 'Picture could not be loaded.'
        : 'Picture no longer available'}
    </span>
  );
}

export function RentalImageFacts({
  change,
  load,
}: {
  change: AssistantPreviewRentalImage;
  load?: RentalImageLoader;
}) {
  const current = safeImageUrl(change.currentImageUrl);
  return (
    <dl className="assistant-facts assistant-rental-image">
      <div>
        <dt>Rental</dt>
        <dd>{change.rentalName || (change.rentalId ? '—' : 'New rental')}</dd>
      </div>
      <div>
        <dt>Current picture</dt>
        <dd>
          {current ? (
            <img
              className="assistant-rental-picture"
              src={current}
              alt="Before the change"
              loading="lazy"
            />
          ) : (
            <span className="assistant-muted">No picture</span>
          )}
        </dd>
      </div>
      <div>
        <dt>New picture</dt>
        <dd>
          {change.imageId ? (
            <NewPicture imageId={change.imageId} load={load} />
          ) : change.remove ? (
            <span>Removes the picture</span>
          ) : (
            <span className="assistant-muted">No picture attached yet</span>
          )}
        </dd>
      </div>
    </dl>
  );
}

/** The card offers Attach (or Swap) picture: a picture is requested, not removed. */
export function attachesPicture(change: AssistantPreviewRentalImage | null) {
  return !!change && !change.remove;
}

/**
 * The card's Attach picture / Swap picture button: the shared `ImageAttach` compact layout. Its
 * value stays empty, so the button (not a chip) remains; the attached picture is shown in the
 * card's New picture row from the updated action. The intake accepts JPG, PNG or WebP up to 10 MB.
 */
export function RentalPictureAttach({
  action,
  attach,
  load,
  disabled,
  onBusyChange,
}: {
  action: AssistantAction;
  attach: RentalImageAttacher;
  load?: RentalImageLoader;
  disabled?: boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const attached = !!action.preview?.rentalImage?.imageId;
  return (
    <ImageAttach
      layout="compact"
      upload={(file) => attach(action, file)}
      view={load ?? (async () => null)}
      value={null}
      onChange={() => undefined}
      onUploadingChange={onBusyChange}
      accept=".jpg,.jpeg,.png,.webp"
      label={attached ? 'Swap picture' : 'Attach picture'}
      disabled={disabled}
      uploadingText="Uploading and scanning. The picture stays private until you approve."
      messages={assistantRentalImageMessages}
      forbiddenText="The picture could not be attached. This request may have expired or been decided, or you may no longer manage rentals and the market website."
      failedText="The picture could not be attached. Try again."
      imageAlt="New picture"
    />
  );
}
