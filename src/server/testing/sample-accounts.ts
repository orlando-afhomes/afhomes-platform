import { randomUUID } from "node:crypto";
import { buildSampleSeed } from "@/data/seed/sample";
import { SAMPLE_PASSWORD } from "@/data/seed/sample-marker";
import type { SeedAccount } from "@/data/seed/dev-credentials";
import { TEST_EMULATOR_HOSTS } from "./emulator";

const accounts = new Map(buildSampleSeed().accounts.map((account) => [account.identityId, account]));

export function account(identityId: string): SeedAccount {
  const row = accounts.get(identityId);
  if (!row) throw new Error(`Test account ${identityId} has not been set up.`);
  return row;
}

/** Add only the extra Auth identity a suite's authorization case needs. */
export async function addTestAccount(kind: "outsider" | "deactivated"): Promise<() => Promise<void>> {
  if (process.env.FIREBASE_PROJECT_ID !== "demo-afhomes" || process.env.FIREBASE_AUTH_EMULATOR_HOST !== TEST_EMULATOR_HOSTS.auth
    || process.env.DATA_CONNECT_EMULATOR_HOST !== TEST_EMULATOR_HOSTS.dataconnect) {
    throw new Error("Test identities require the disposable emulators.");
  }
  const { getAuth } = await import("firebase-admin/auth");
  const { getAdminApp } = await import("@/server/firebase-admin");
  const { dbWrite } = await import("@/server/db");
  const auth = getAuth(getAdminApp());
  const memberId = kind === "outsider" ? randomUUID() : null;
  const uid = `test-${kind}-${randomUUID()}`;
  const id = randomUUID();
  const email = `${uid}@example.test`;
  const displayName = kind === "outsider" ? "Outside Team Seller" : "Deactivated Account";
  const portal = memberId ? "sales" : "staff";
  const role = memberId ? "ost" : "clerk";
  await auth.createUser({ uid, email, password: SAMPLE_PASSWORD, displayName });
  try {
    const member = memberId ? "member_insert(data: $member)" : "";
    await dbWrite(`mutation($user: UserAccount_Data!${memberId ? ", $member: Member_Data!" : ""}, $role: RoleAssignment_Data!) @transaction {
      ${member}
      userAccount_insert(data: $user)
      roleAssignment_insert(data: $role)
    }`, {
      user: { id, firebaseUid: uid, email, displayName, status: memberId ? "active" : "deactivated", portal, memberId },
      ...(memberId ? { member: { id: memberId, displayName, designation: "OST", branchId: "branch-b", status: "active", normalizedEmail: email } } : {}),
      role: { userId: id, role, status: "active" },
    });
  } catch (error) {
    await auth.deleteUser(uid);
    throw error;
  }
  const key = `test-${kind}`;
  accounts.set(key, { identityId: key, email, portal, password: SAMPLE_PASSWORD });
  return async () => {
    await dbWrite(`mutation($id: UUID!${memberId ? ", $member: UUID!" : ""}) @transaction {
      auditEvent_deleteMany(where: { actor: { id: { eq: $id } } })
      roleAssignment_deleteMany(where: { user: { id: { eq: $id } } })
      userAccount_delete(id: $id)
      ${memberId ? "member_delete(id: $member)" : ""}
    }`, { id, ...(memberId ? { member: memberId } : {}) });
    await auth.deleteUser(uid);
    accounts.delete(key);
  };
}
