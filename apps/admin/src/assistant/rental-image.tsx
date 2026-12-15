import type { AssistantAction, AssistantPreviewRentalImage } from '@market/api';
import { Alert } from '@market/ui';
import { rentalStockImages } from '../market/phase14/rental-stock';
import {
  CardPictureChooser,
  pictureRights,
  safePictureUrl,
  type CardPictures,
} from './card-picture';

/**
 * P13-11b rental picture content. Extends ActionPreview like dashboard-change.tsx and
 * team-change.tsx: when a preview carries `rentalImage` (market.rental.image, or market.rental.save
 * when its picture changes) the card shows the rental and its current and new pictures below the
 * generic fields list, which stays (rental saves also list price changes).
 * Owner change 2026-12-12: the picture is chosen on the card, not in the chat composer. P09-C
 * decision 13: the card's picture button opens the same picture dialog as the Rentals page (Stock
 * Images, My Images, Upload); uploads are scanned, re-encoded and land in the market's media
 * library. Like Approve and Decline it never goes to the model (`RentalPictureChoose`).
 *
 * Why new: no approved before/after image comparison exists; it composes the existing
 * `.assistant-facts` rows and the shared card picture chooser. No new primitive.
 */
export function rentalImageOf(
  action: AssistantAction,
): AssistantPreviewRentalImage | null {
  return action.preview?.rentalImage ?? null;
}

export function RentalImageFacts({
  change,
}: {
  change: AssistantPreviewRentalImage;
}) {
  const current = safePictureUrl(change.currentImageUrl);
  const next = safePictureUrl(change.imageUrl);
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
          {next ? (
            <img
              className="assistant-rental-picture"
              src={next}
              alt="After the change"
              loading="lazy"
            />
          ) : change.imageId ? (
            <span className="assistant-muted">Picture chosen</span>
          ) : change.remove ? (
            <span>Removes the picture</span>
          ) : (
            <span className="assistant-muted">No picture chosen yet</span>
          )}
        </dd>
      </div>
    </dl>
  );
}

/** The card offers Choose (or Change) picture: a picture is requested, not removed. */
export function attachesPicture(change: AssistantPreviewRentalImage | null) {
  return !!change && !change.remove;
}

/**
 * The card's Choose picture / Change picture button: the Rentals page's picture dialog with its
 * stock pictures. The chosen id is attached to the action, which comes back re-planned.
 */
export function RentalPictureChoose({
  action,
  pictures,
  disabled,
  onBusyChange,
  onError,
}: {
  action: AssistantAction;
  pictures: CardPictures;
  disabled?: boolean;
  onBusyChange: (busy: boolean) => void;
  onError: (message: string | null) => void;
}) {
  const change = action.preview?.rentalImage;
  return (
    <>
      <CardPictureChooser
        action={action}
        pictures={pictures}
        label={change?.imageId ? 'Change picture' : 'Choose picture'}
        chosen={{
          id: change?.imageId ?? null,
          preview: change?.imageUrl ?? null,
        }}
        stockImages={rentalStockImages}
        disabled={disabled}
        onBusyChange={onBusyChange}
        onError={onError}
        onChoose={(image) => pictures.attachRental(action, image.id)}
      />
    </>
  );
}

/** Shown above the card's buttons while it offers Choose picture, with the last attach error. */
export function RentalPictureRights({ error }: { error: string | null }) {
  return (
    <>
      {error && <Alert severity="warning">{error}</Alert>}
      <p className="assistant-muted">{pictureRights}</p>
    </>
  );
}
