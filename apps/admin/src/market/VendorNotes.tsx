import type {
  DirectoryEntry,
  OperationsCommand,
  VendorFlagsApi,
} from '@market/api';
import { VendorFlagDialog } from './VendorFlags';

export function VendorNotesDialog({
  open,
  vendorId,
  directory,
  flagApi,
  name,
  notes,
  revision,
  run,
  onClose,
  onSaved,
}: {
  open: boolean;
  vendorId?: number;
  directory?: DirectoryEntry;
  flagApi?: VendorFlagsApi;
  name: string;
  notes: string;
  revision?: number;
  run: (command: OperationsCommand) => Promise<unknown>;
  onClose: () => void;
  onSaved: () => void;
}) {
  if (!open || (vendorId === undefined && !directory)) return null;
  const target =
    vendorId !== undefined
      ? { kind: 'vendor' as const, id: vendorId }
      : { kind: 'directory' as const, id: directory!.id };
  return (
    <VendorFlagDialog
      api={flagApi}
      target={target}
      name={name}
      canManage
      onClose={onClose}
      onSaved={onSaved}
      notes={{
        value: notes,
        save: (value) =>
          vendorId !== undefined
            ? run({
                action: 'SAVE_VENDOR_NOTES',
                expectedRevision: revision,
                data: { vendorId, notes: value },
              })
            : run({
                action: 'SAVE_DIRECTORY',
                id: directory!.id,
                expectedRevision: directory!.revision,
                data: { contact: directory!.contact, managerNotes: value },
              }),
      }}
    />
  );
}
