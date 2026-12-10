import { toast } from "sonner";

type Notices = Pick<typeof toast, "loading" | "success" | "error">;

/**
 * Runs a profile photo upload after the saved record is already on screen: a loading notice, then success, or a failure notice
 * with a Retry action. The saved record is never rolled back by a failed photo. Resolves when the upload settles.
 */
export function uploadPhotoInBackground(upload: () => Promise<unknown>, notices: Notices = toast): Promise<void> {
  const id = notices.loading("Uploading profile photo…");
  return upload().then(
    () => { notices.success("Profile photo saved", { id }); },
    () => {
      notices.error("Profile photo upload failed", {
        id,
        description: "The record is saved. Try the upload again, or set the photo later from Edit Member.",
        action: { label: "Retry", onClick: () => { void uploadPhotoInBackground(upload, notices); } },
        duration: 15_000,
      });
    },
  );
}
