import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppError,
  assistantRentalImageMessages,
  type AssistantAction,
  type CategoryImage,
} from '@market/api';
import { Alert } from '@market/ui';
import { FarmstandButton, FarmstandIcon } from '@market/ui/farmstand';
import {
  CategoryImageField,
  type StockLibraryImage,
} from '../vendor/categories';

/**
 * P09-C (owner decision 2026-12-14, plan 10.10; P09 decision 13): a card's picture button. It opens
 * the native picture dialog, `CategoryImageField` in its library presentation (Stock Images when
 * offered, My Images, Theme Images, Upload), exactly as the website editor and the Rentals page do.
 * The model never takes part: the person chooses, the card attaches the chosen id, and the server
 * checks it and derives its URL. Uploads go to the card's own scanned, re-encoded upload
 * (`uploadAssistantImage`) and land in the business's media library.
 *
 * Why new: a small composition of the existing dialog, FarmstandButton and Alert for cards; no
 * existing card control opens the picture dialog. No new primitive or styling.
 */
export interface CardPictures {
  /** My Images and Theme Images from the storefront media adapter; absent without a channel. */
  media?: {
    images: (skip?: number) => Promise<CategoryImage[]>;
    themeImages?: (themeId: string) => Promise<CategoryImage[]>;
  };
  /** The dialog's Upload tab for this card (scanned, re-encoded, stored in the media library). */
  upload: (actionId: string, file: File) => Promise<CategoryImage>;
  /** Binds a chosen rental picture (asset or stock id) and swaps the card's action in place. */
  attachRental: (action: AssistantAction, imageId: string) => Promise<void>;
  /** Binds a chosen website picture to one position and swaps the card's action in place. */
  attachWebsite: (
    action: AssistantAction,
    position: string,
    assetId: string,
  ) => Promise<AssistantAction | null>;
}

export const pictureRights =
  'Only upload pictures you own or have permission to use.';

/** Server-built picture URLs only; anything else is not rendered. */
export function safePictureUrl(url: string | null | undefined) {
  if (!url) return null;
  return /^(https?:\/\/|\/(?!\/))/i.test(url) ? url : null;
}

/** The intake's refusal in plain words: the dialog shows an AppError's own message. */
function uploadError(error: unknown): unknown {
  if (!(error instanceof AppError) || !error.code) return error;
  const text = assistantRentalImageMessages[error.code];
  if (!text) return error;
  const plain = new AppError(error.kind, error.code);
  plain.message = text;
  return plain;
}

const attachError = (error: unknown) =>
  error instanceof AppError && error.kind === 'forbidden'
    ? 'The picture could not be attached. This request may have expired or been decided, or your access changed.'
    : ((error instanceof AppError && error.code
        ? assistantRentalImageMessages[error.code]
        : undefined) ?? 'The picture could not be attached. Try again.');

export function CardPictureChooser({
  action,
  pictures,
  label,
  chosen,
  themeId,
  stockImages,
  disabled,
  onChoose,
  onBusyChange,
  onError,
}: {
  action: AssistantAction;
  pictures: CardPictures;
  /** The button text, for example Choose picture or Change picture. */
  label: string;
  /** The picture chosen so far (its id and URL), if any. */
  chosen?: { id: string | null; preview: string | null };
  themeId?: string;
  stockImages?: readonly StockLibraryImage[];
  disabled?: boolean;
  /** Attaches the chosen picture; errors are shown here. */
  onChoose: (image: CategoryImage) => Promise<void>;
  onBusyChange?: (busy: boolean) => void;
  /** Shows the attach error elsewhere (outside a button row); otherwise it is shown here. */
  onError?: (message: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { media } = pictures;
  // The chat hook rebuilds `pictures` on each render: keep the dialog's api stable so its image
  // reads do not repeat (CategoryImageField keys them on the api object).
  const upload = useRef(pictures.upload);
  useEffect(() => {
    upload.current = pictures.upload;
  });
  const api = useMemo(
    () =>
      media && {
        images: (skip?: number) => media.images(skip),
        themeImages: media.themeImages,
        upload: (file: File) =>
          upload.current(action.id, file).catch((error: unknown) => {
            throw uploadError(error);
          }),
      },
    [media, action.id],
  );
  if (!api)
    return (
      <p className="assistant-muted">
        Pictures are chosen in the website editor of this business.
      </p>
    );
  const choose = async (image: CategoryImage | null) => {
    if (!image) return;
    setBusy(true);
    onBusyChange?.(true);
    setError(null);
    onError?.(null);
    try {
      await onChoose(image);
    } catch (problem) {
      if (onError) onError(attachError(problem));
      else setError(attachError(problem));
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };
  return (
    <>
      <CategoryImageField
        api={api}
        presentation="library"
        value={chosen?.id ?? null}
        preview={chosen?.preview ?? null}
        label={label}
        themeId={themeId}
        stockImages={stockImages}
        onImageChange={(image) => void choose(image)}
        renderTrigger={(open, triggerDisabled) => (
          <FarmstandButton
            variant="secondary"
            size="compact"
            loading={busy}
            disabled={disabled || busy || triggerDisabled}
            onClick={open}
          >
            <FarmstandIcon name="file-image" />
            {label}
          </FarmstandButton>
        )}
      />
      {error && <Alert severity="warning">{error}</Alert>}
    </>
  );
}
