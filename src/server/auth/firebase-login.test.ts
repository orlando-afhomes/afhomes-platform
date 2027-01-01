// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const firebase = { getUser: vi.fn(), updateUser: vi.fn() };
vi.mock("firebase-admin/auth", () => ({ getAuth: () => firebase }));
vi.mock("@/server/firebase-admin", () => ({ getAdminApp: () => ({}) }));
const { withSignInEmail } = await import("./firebase-login");
const failure = (code: string) => Object.assign(new Error(code), { code });

beforeEach(() => {
  firebase.getUser.mockReset().mockResolvedValue({ email: "old@example.test", emailVerified: true });
  firebase.updateUser.mockReset().mockResolvedValue({});
});

it("changes the sign-in email before the database save", async () => {
  const save = vi.fn(async () => {
    expect(firebase.updateUser.mock.calls).toEqual([["uid-1", { email: "new@example.test", emailVerified: false }]]);
    return "saved";
  });
  await expect(withSignInEmail("uid-1", "new@example.test", save)).resolves.toBe("saved");
  expect(firebase.updateUser).toHaveBeenCalledTimes(1);
});

it("puts the old sign-in email back when the database save fails", async () => {
  await expect(withSignInEmail("uid-1", "new@example.test", async () => { throw new Error("database down"); })).rejects.toThrow("database down");
  expect(firebase.updateUser.mock.calls.at(-1)).toEqual(["uid-1", { email: "old@example.test", emailVerified: true }]);
});

it("saves nothing when another sign-in already uses the email", async () => {
  const save = vi.fn();
  firebase.updateUser.mockRejectedValue(failure("auth/email-already-exists"));
  await expect(withSignInEmail("uid-1", "taken@example.test", save)).rejects.toMatchObject({ status: 409, code: "account_email_exists" });
  expect(save).not.toHaveBeenCalled();
});

it("still saves a record whose sign-in no longer exists", async () => {
  firebase.getUser.mockRejectedValue(failure("auth/user-not-found"));
  await expect(withSignInEmail("uid-1", "new@example.test", async () => "saved")).resolves.toBe("saved");
  expect(firebase.updateUser).not.toHaveBeenCalled();
});
