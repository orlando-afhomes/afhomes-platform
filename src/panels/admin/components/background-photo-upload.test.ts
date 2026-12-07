import { describe, expect, it, vi } from "vitest";
import { uploadPhotoInBackground } from "./background-photo-upload";

const notices = () => ({ loading: vi.fn(() => "notice-1"), success: vi.fn(), error: vi.fn() }) as unknown as Parameters<typeof uploadPhotoInBackground>[1] & { loading: ReturnType<typeof vi.fn>; success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };

describe("background profile photo upload", () => {
  it("shows a loading notice, then success on the same notice", async () => {
    const toastApi = notices();
    await uploadPhotoInBackground(async () => "stored", toastApi);
    expect(toastApi!.loading).toHaveBeenCalledWith("Uploading profile photo…");
    expect(toastApi!.success).toHaveBeenCalledWith("Profile photo saved", { id: "notice-1" });
    expect(toastApi!.error).not.toHaveBeenCalled();
  });

  it("reports a failure with Retry, keeps the record saved, and retries the same upload", async () => {
    const toastApi = notices();
    const upload = vi.fn().mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce("stored");
    await uploadPhotoInBackground(upload, toastApi);
    expect(toastApi!.success).not.toHaveBeenCalled();
    const [title, options] = toastApi!.error.mock.calls[0] as [string, { id: string; description: string; action: { label: string; onClick: () => void } }];
    expect(title).toBe("Profile photo upload failed");
    expect(options.id).toBe("notice-1");
    expect(options.description).toContain("saved");
    expect(options.action.label).toBe("Retry");
    options.action.onClick();
    await vi.waitFor(() => expect(toastApi!.success).toHaveBeenCalledTimes(1));
    expect(upload).toHaveBeenCalledTimes(2);
  });
});
