// @vitest-environment node
// Phase 2: Testing mode, audit delete and a customer cascade on the local emulators.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

describe.skipIf(!up)("permanent data cleanup (emulators)", () => {
  let cleanup: typeof import("@/server/services/data-cleanup");
  let auth: typeof import("@/server/auth/actor");
  let db: typeof import("@/server/db");
  let newId: typeof import("@/server/services/common").newId;
  let nowIso: typeof import("@/server/services/common").nowIso;
  let superAdmin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let admin: typeof superAdmin;
  const suffix = Date.now();
  const payoutListIds: string[] = [];

  beforeAll(async () => {
    cleanup = await import("@/server/services/data-cleanup");
    auth = await import("@/server/auth/actor");
    db = await import("@/server/db");
    newId = (await import("@/server/services/common")).newId;
    nowIso = (await import("@/server/services/common")).nowIso;
    const session = await import("@/app/api/v1/session/route");
    const cookie = async (identityId: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(identityId).email, account(identityId).password)))!;
    superAdmin = await cookie("sample-super-orlando");
    admin = await cookie("sample-admin");
  }, 60_000);

  afterAll(async () => {
    await cleanup.setTestingMode(superAdmin, false);
    // An emptied list for a real month would stop that month's own list from being prepared in the next test file.
    for (const id of payoutListIds) await db.dbWrite(`mutation($id: UUID!) { commissionPayoutList_delete(id: $id) }`, { id });
    // The disposable test database is reset on emulator restart; notes are removed by the note tests.
    await db.dbWrite(`mutation { auditEvent_deleteMany(where: { action: { in: ["TEST_PURGE", "DATA_CLEANUP_PURGED", "CLOSED_MONTH_CHANGED_AFTER_CLOSE"] } }) }`).catch(() => undefined);
  });

  it("blocks permanent deletion while the switch is off", async () => {
    await expect(cleanup.getPurgeSettings(admin)).rejects.toMatchObject({ status: 403 });
    await expect(cleanup.previewPurge(admin, { type: "customer", customerId: newId() })).rejects.toMatchObject({ status: 403 });
    await cleanup.setTestingMode(superAdmin, false);
    await expect(cleanup.setTestingMode(admin, true)).rejects.toMatchObject({ status: 403 });
    const off = { status: 403, code: "testing_mode_off" };
    await expect(cleanup.previewPurge(superAdmin, { type: "customer", customerId: newId() })).rejects.toMatchObject(off);
    await expect(cleanup.purge(superAdmin, { type: "audit", ids: [newId()], confirmation: "DELETE", reason: "test" })).rejects.toMatchObject(off);
    await expect(cleanup.deletePurgeRecords(superAdmin, { all: true })).rejects.toMatchObject(off);
    await cleanup.setTestingMode(superAdmin, true);
  }, 60_000);

  it("rolls back a destructive transaction when its settings-row guard loses to OFF", async () => {
    const id = newId();
    const key = `test-guard-${id}`;
    const { transact } = await import("@/server/services/common");
    await db.dbWrite(`mutation($id: UUID!, $key: String!) { purgeSettings_insert(data: { id: $id, key: $key, testingMode: true }) }`, { id, key });
    try {
      await db.dbWrite(`mutation($id: UUID!) { purgeSettings_update(id: $id, data: { testingMode: false }) }`, { id });
      await expect(transact(superAdmin, {
        variableDefinitions: "$id: UUID!",
        fields: `gate: purgeSettings_updateMany(where: { id: { eq: $id }, testingMode: { eq: true } }, data: { testingMode: true }) @check(expr: "this == 1", message: "PURGE_OFF")
          purgeSettings_delete(id: $id)`,
        variables: { id },
        audit: [],
      })).rejects.toThrow(/PURGE_OFF/);
      const result = await db.dbRead(`query($id: UUID!) { purgeSettings(id: $id) { testingMode } }`, { id });
      expect(result).toEqual({ purgeSettings: { testingMode: false } });
    } finally {
      await db.dbWrite(`mutation($id: UUID!) { purgeSettings_delete(id: $id) }`, { id });
    }
  });

  it("permanently deletes a department: its roles go, its staff stay unlinked, and a note is kept", async () => {
    const db2 = db;
    const departmentId = newId();
    const roleId = newId();
    const staffId = newId();
    const name = `Purge Test Department ${suffix}`;
    await db2.dbWrite(
      `mutation($d: Department_Data!, $r: DepartmentRole_Data!, $s: StaffMember_Data!) {
        department: department_insert(data: $d)
        role: departmentRole_insert(data: $r)
        staff: staffMember_insert(data: $s)
      }`,
      {
        d: { id: departmentId, name, code: `DEPT-DEL-${suffix}`.slice(0, 40), description: "", status: "active" },
        r: { id: roleId, name: "Purge role", departmentId, moduleIds: [], status: "active", isProtected: false, createdAt: nowIso() },
        s: { id: staffId, displayName: "Purge Staff", position: "Clerk", departmentId, departmentRoleId: roleId, status: "active", email: `purge-staff-${suffix}@sample.afhomes.test`, createdAt: nowIso() },
      },
    );

    const preview = await cleanup.previewPurge(superAdmin, { type: "department", departmentId });
    expect(preview.recordLabel).toBe(name);
    expect(preview.counts.departmentRoles).toBe(1);
    expect(preview.counts.staffMembersUnlinked).toBe(1);

    const request = { type: "department" as const, departmentId, confirmation: name, reason: "Emulator test cleanup" };
    await cleanup.setTestingMode(superAdmin, false);
    try {
      await expect(cleanup.purge(superAdmin, request)).rejects.toMatchObject({ status: 403, code: "testing_mode_off" });
      expect(await db2.dbRead(`query($id: UUID!) { department(id: $id) { id } }`, { id: departmentId })).toEqual({ department: { id: departmentId } });
    } finally {
      await cleanup.setTestingMode(superAdmin, true);
    }
    const note = await cleanup.purge(superAdmin, request);
    expect(note.recordType).toBe("department");
    expect(note.recordIds).toEqual([departmentId]);

    const left = await db2.dbRead<{ department: { id: string } | null; departmentRole: { id: string } | null; staffMember: { id: string; department: { id: string } | null } | null }>(
      `query($d: UUID!, $r: UUID!, $s: UUID!) {
        department(id: $d) { id }
        departmentRole(id: $r) { id }
        staffMember(id: $s) { id department { id } }
      }`,
      { d: departmentId, r: roleId, s: staffId },
    );
    expect(left.department).toBeNull();
    expect(left.departmentRole).toBeNull();
    expect(left.staffMember?.id).toBe(staffId);
    expect(left.staffMember?.department).toBeNull();
  }, 60_000);

  it("permanently deletes a role: staff keep their department and lose only the role", async () => {
    const departmentId = newId();
    const roleId = newId();
    const staffId = newId();
    const roleName = `Purge Role ${suffix}`;
    await db.dbWrite(
      `mutation($d: Department_Data!, $r: DepartmentRole_Data!, $s: StaffMember_Data!) {
        department: department_insert(data: $d)
        role: departmentRole_insert(data: $r)
        staff: staffMember_insert(data: $s)
      }`,
      {
        d: { id: departmentId, name: `Role Test Dept ${suffix}`, code: `ROLE-DEPT-${suffix}`.slice(0, 40), description: "", status: "active" },
        r: { id: roleId, name: roleName, departmentId, moduleIds: [], status: "active", isProtected: false, createdAt: nowIso() },
        s: { id: staffId, displayName: "Role Staff", position: "Clerk", departmentId, departmentRoleId: roleId, status: "active", email: `role-staff-${suffix}@sample.afhomes.test`, createdAt: nowIso() },
      },
    );

    const preview = await cleanup.previewPurge(superAdmin, { type: "role", roleId });
    expect(preview.recordLabel).toBe(roleName);
    expect(preview.counts.staffMembersUnlinked).toBe(1);

    const note = await cleanup.purge(superAdmin, { type: "role", roleId, confirmation: roleName, reason: "Emulator test cleanup" });
    expect(note.recordType).toBe("role");

    const left = await db.dbRead<{ departmentRole: { id: string } | null; staffMember: { id: string; department: { id: string } | null; departmentRole: { id: string } | null } | null }>(
      `query($r: UUID!, $s: UUID!) {
        departmentRole(id: $r) { id }
        staffMember(id: $s) { id department { id } departmentRole { id } }
      }`,
      { r: roleId, s: staffId },
    );
    expect(left.departmentRole).toBeNull();
    expect(left.staffMember?.id).toBe(staffId);
    expect(left.staffMember?.department?.id).toBe(departmentId);
    expect(left.staffMember?.departmentRole).toBeNull();
  }, 60_000);

  it("permanently deletes a standalone account and its status history", async () => {
    const accountId = newId();
    const eventId = newId();
    const accountName = `Purge Account ${suffix}`;
    await db.dbWrite(
      `mutation($a: UserAccount_Data!, $e: AccountStatusEvent_Data!) {
        account: userAccount_insert(data: $a)
        event: accountStatusEvent_insert(data: $e)
      }`,
      {
        a: { id: accountId, email: `purge-account-${suffix}@sample.afhomes.test`, displayName: accountName, status: "pending", portal: "admin" },
        e: { id: eventId, accountId, previousStatus: null, newStatus: "pending", reason: "Emulator test", actorId: superAdmin.userId, occurredAt: nowIso() },
      },
    );

    const preview = await cleanup.previewPurge(superAdmin, { type: "account", accountId });
    expect(preview.recordLabel).toBe(accountName);
    expect(preview.counts.accountStatusEvents).toBe(1);

    const note = await cleanup.purge(superAdmin, { type: "account", accountId, confirmation: accountName, reason: "Emulator test cleanup" });
    expect(note.recordType).toBe("account");

    const left = await db.dbRead<{ userAccount: { id: string } | null; accountStatusEvent: { id: string } | null }>(
      `query($a: UUID!, $e: UUID!) { userAccount(id: $a) { id } accountStatusEvent(id: $e) { id } }`,
      { a: accountId, e: eventId },
    );
    expect(left.userAccount).toBeNull();
    expect(left.accountStatusEvent).toBeNull();
  }, 60_000);

  it("refuses to delete your own login, which belongs to an employee", async () => {
    // The sample Super Administrator is linked to an employee, so the account purge refuses it before any delete.
    await expect(cleanup.purge(superAdmin, { type: "account", accountId: superAdmin.userId, confirmation: "x", reason: "self" })).rejects.toMatchObject({ status: 409, code: "linked_to_staff" });
  }, 60_000);

  it("permanently deletes a card level together with its products", async () => {
    const tierId = newId();
    const tierKey = `purge-tier-${suffix}`;
    const code = `P${String(suffix % 10)}`;
    const tierName = `Purge Tier ${suffix}`;
    await db.dbWrite(
      `mutation($t: TierLevel_Data!, $p: Product_Data!) {
        tier: tierLevel_insert(data: $t)
        product: product_insert(data: $p)
      }`,
      {
        t: { id: tierId, key: tierKey, name: tierName, colorKey: "neutral", sortOrder: 99, status: "active", configVersion: 1 },
        p: { code, name: `Purge Product ${suffix}`, tierLevelId: tierId, priceCentavos: "0", priceStatus: "conflict", validityYears: 1, earningCycles: 1, vipDiscountPercent: 0, lifetimePoints: 0, pointsPerCycle: 0, weekdayPointsPerCycle: 0, weekendPointsPerCycle: 0, minSpendPerCycleCentavos: "0", supplementaryHolders: 0, status: "retired", approvalStatus: "draft", publiclyListed: false, configVersion: 1 },
      },
    );

    const preview = await cleanup.previewPurge(superAdmin, { type: "tierLevel", tierLevelId: tierKey });
    expect(preview.recordLabel).toBe(tierName);
    expect(preview.counts.products).toBe(1);

    const note = await cleanup.purge(superAdmin, { type: "tierLevel", tierLevelId: tierKey, confirmation: tierName, reason: "Emulator test cleanup" });
    expect(note.recordType).toBe("tierLevel");

    const left = await db.dbRead<{ tierLevel: { id: string } | null; products: Array<{ code: string }> }>(
      `query($t: UUID!, $c: String!) { tierLevel(id: $t) { id } products(where: { code: { eq: $c } }, limit: 1) { code } }`,
      { t: tierId, c: code },
    );
    expect(left.tierLevel).toBeNull();
    expect(left.products).toHaveLength(0);
  }, 60_000);

  it("blocks a card level whose product is used by a contract or sale", async () => {
    const tierId = newId();
    const tierKey = `purge-used-tier-${suffix}`;
    const code = `U${String(suffix % 10)}`;
    const tierName = `Used Tier ${suffix}`;
    await db.dbWrite(
      `mutation($t: TierLevel_Data!, $p: Product_Data!) {
        tier: tierLevel_insert(data: $t)
        product: product_insert(data: $p)
      }`,
      {
        t: { id: tierId, key: tierKey, name: tierName, colorKey: "neutral", sortOrder: 98, status: "active", configVersion: 1 },
        p: { code, name: `Used Product ${suffix}`, tierLevelId: tierId, priceCentavos: "0", priceStatus: "conflict", validityYears: 1, earningCycles: 1, vipDiscountPercent: 0, lifetimePoints: 0, pointsPerCycle: 0, weekdayPointsPerCycle: 0, weekendPointsPerCycle: 0, minSpendPerCycleCentavos: "0", supplementaryHolders: 0, status: "retired", approvalStatus: "draft", publiclyListed: false, configVersion: 1 },
      },
    );
    // The product is used by a seeded contract. Its own card level is moved onto this test level, checked, then put back exactly.
    const used = await db.dbRead<{ contracts: Array<{ productCode: string }> }>(`query { contracts(limit: 1) { productCode } }`);
    const usedCode = used.contracts[0]?.productCode;
    const original = usedCode
      ? await db.dbRead<{ products: Array<{ tierLevelId: string }> }>(`query($c: String!) { products(where: { code: { eq: $c } }, limit: 1) { tierLevelId } }`, { c: usedCode })
      : null;
    const originalTier = original?.products[0]?.tierLevelId;
    try {
      if (!usedCode || !originalTier) throw new Error("The seeded contract's product is needed for this check.");
      await db.dbWrite(`mutation($c: String!, $tier: UUID!) { product_updateMany(where: { code: { eq: $c } }, data: { tierLevelId: $tier }) }`, { c: usedCode, tier: tierId });

      await expect(cleanup.purge(superAdmin, { type: "tierLevel", tierLevelId: tierKey, confirmation: tierName, reason: "Emulator test cleanup" }))
        .rejects.toMatchObject({ status: 409, code: "product_in_use" });
      const still = await db.dbRead<{ tierLevel: { id: string } | null }>(`query($t: UUID!) { tierLevel(id: $t) { id } }`, { t: tierId });
      expect(still.tierLevel?.id).toBe(tierId);
    } finally {
      // Put the seeded product back on its own card level, and remove this test's card level.
      await db.dbWrite(`mutation($c: String!, $tier: UUID!) { product_updateMany(where: { code: { eq: $c } }, data: { tierLevelId: $tier }) }`, { c: usedCode, tier: originalTier });
      await db.dbWrite(`mutation($c: String!) { product_deleteMany(where: { code: { eq: $c } }) }`, { c: code }).catch(() => undefined);
      await db.dbWrite(`mutation($t: UUID!) { tierLevel_deleteMany(where: { id: { eq: $t } }) }`, { t: tierId }).catch(() => undefined);
    }
  }, 60_000);

  it("permanently deletes an unused list entry and an outlet", async () => {
    const entryId = newId();
    const outletId = newId();
    const entryLabel = `Purge Entry ${suffix}`;
    const outletName = `Purge Outlet ${suffix}`;
    await db.dbWrite(
      `mutation($e: ReferenceEntry_Data!, $o: Outlet_Data!) {
        entry: referenceEntry_insert(data: $e)
        outlet: outlet_insert(data: $o)
      }`,
      {
        e: { id: entryId, key: `purge-entry-${suffix}`, list: "bank", value: `PE${suffix}`, label: entryLabel, status: "active", sortOrder: 999 },
        o: { id: outletId, key: `purge-outlet-${suffix}`, name: outletName, type: "other", status: "active", sample: true },
      },
    );

    // The page sends each row's key; the test passes the key it created.
    const entryNote = await cleanup.purge(superAdmin, { type: "referenceEntry", referenceEntryId: `purge-entry-${suffix}`, confirmation: entryLabel, reason: "Emulator test cleanup" });
    expect(entryNote.recordType).toBe("referenceEntry");
    const outletNote = await cleanup.purge(superAdmin, { type: "outlet", outletId: `purge-outlet-${suffix}`, confirmation: outletName, reason: "Emulator test cleanup" });
    expect(outletNote.recordType).toBe("outlet");

    const left = await db.dbRead<{ referenceEntries: Array<{ id: string }>; outlets: Array<{ id: string }> }>(
      `query($e: String!, $o: String!) { referenceEntries(where: { key: { eq: $e } }, limit: 1) { id } outlets(where: { key: { eq: $o } }, limit: 1) { id } }`,
      { e: `purge-entry-${suffix}`, o: `purge-outlet-${suffix}` },
    );
    expect(left.referenceEntries).toHaveLength(0);
    expect(left.outlets).toHaveLength(0);
  }, 60_000);

  it("permanently deletes an unused IGP unit", async () => {
    const projectId = newId();
    const unitId = newId();
    const unitLabel = `Purge Lot ${suffix}`;
    await db.dbWrite(
      `mutation($p: IgpProject_Data!, $u: IgpUnit_Data!) {
        project: igpProject_insert(data: $p)
        unit: igpUnit_insert(data: $u)
      }`,
      {
        p: { id: projectId, name: `Purge Project ${suffix}`, location: "Test", status: "active", createdAt: nowIso() },
        u: { id: unitId, projectId, unitOrLot: unitLabel, propertyOwner: "Test Owner", status: "active", createdAt: nowIso() },
      },
    );

    const preview = await cleanup.previewPurge(superAdmin, { type: "igpUnit", igpUnitId: unitId });
    expect(preview.recordLabel).toBe(unitLabel);
    expect(preview.counts.igpSales).toBe(0);

    const note = await cleanup.purge(superAdmin, { type: "igpUnit", igpUnitId: unitId, confirmation: unitLabel, reason: "Emulator test cleanup" });
    expect(note.recordType).toBe("igpUnit");

    const left = await db.dbRead<{ igpUnit: { id: string } | null }>(`query($u: UUID!) { igpUnit(id: $u) { id } }`, { u: unitId });
    expect(left.igpUnit).toBeNull();
  }, 60_000);

  it("permanently deletes an unused IGP project together with its units", async () => {
    const projectId = newId();
    const unitIds = [newId(), newId()];
    const projectName = `Purge Whole Project ${suffix}`;
    await db.dbWrite(
      `mutation($p: IgpProject_Data!, $a: IgpUnit_Data!, $b: IgpUnit_Data!) {
        project: igpProject_insert(data: $p)
        a: igpUnit_insert(data: $a)
        b: igpUnit_insert(data: $b)
      }`,
      {
        p: { id: projectId, name: projectName, location: "Test", status: "active", createdAt: nowIso() },
        a: { id: unitIds[0], projectId, unitOrLot: `Lot A ${suffix}`, propertyOwner: "Test Owner", status: "active", createdAt: nowIso() },
        b: { id: unitIds[1], projectId, unitOrLot: `Lot B ${suffix}`, propertyOwner: "Test Owner", status: "active", createdAt: nowIso() },
      },
    );

    const preview = await cleanup.previewPurge(superAdmin, { type: "igpProject", igpProjectId: projectId });
    expect(preview.recordLabel).toBe(projectName);
    expect(preview.counts.igpUnits).toBe(2);
    expect(preview.counts.igpSales).toBe(0);

    await expect(cleanup.purge(superAdmin, { type: "igpProject", igpProjectId: projectId, confirmation: "wrong name", reason: "Emulator test cleanup" }))
      .rejects.toMatchObject({ status: 422 });

    const note = await cleanup.purge(superAdmin, { type: "igpProject", igpProjectId: projectId, confirmation: projectName, reason: "Emulator test cleanup" });
    expect(note.recordType).toBe("igpProject");

    const left = await db.dbRead<{ igpProject: { id: string } | null; igpUnits: Array<{ id: string }> }>(
      `query($p: UUID!, $u: [UUID!]!) { igpProject(id: $p) { id } igpUnits(where: { id: { in: $u } }) { id } }`,
      { p: projectId, u: unitIds },
    );
    expect(left.igpProject).toBeNull();
    expect(left.igpUnits).toHaveLength(0);
  }, 60_000);

  it("previews and purges a card level and an outlet that use readable ids, as the seed does", async () => {
    const tierId = `purge-readable-tier-${suffix}`;
    const outletId = `purge-readable-outlet-${suffix}`;
    await db.dbWrite(
      `mutation($t: TierLevel_Data!, $o: Outlet_Data!) {
        tier: tierLevel_insert(data: $t)
        outlet: outlet_insert(data: $o)
      }`,
      {
        t: { id: newId(), key: tierId, name: `Readable Tier ${suffix}`, colorKey: "neutral", sortOrder: 97, status: "active", configVersion: 1 },
        o: { id: newId(), key: outletId, name: `Readable Outlet ${suffix}`, type: "other", status: "active", sample: true },
      },
    );

    const tierPreview = await cleanup.previewPurge(superAdmin, { type: "tierLevel", tierLevelId: tierId });
    expect(tierPreview.recordLabel).toBe(`Readable Tier ${suffix}`);
    await cleanup.purge(superAdmin, { type: "tierLevel", tierLevelId: tierId, confirmation: `Readable Tier ${suffix}`, reason: "Readable id test" });

    const outletPreview = await cleanup.previewPurge(superAdmin, { type: "outlet", outletId });
    expect(outletPreview.recordLabel).toBe(`Readable Outlet ${suffix}`);
    await cleanup.purge(superAdmin, { type: "outlet", outletId, confirmation: `Readable Outlet ${suffix}`, reason: "Readable id test" });

    const left = await db.dbRead<{ tierLevels: Array<{ id: string }>; outlets: Array<{ id: string }> }>(
      `query($t: String!, $o: String!) { tierLevels(where: { key: { eq: $t } }, limit: 1) { id } outlets(where: { key: { eq: $o } }, limit: 1) { id } }`,
      { t: tierId, o: outletId },
    );
    expect(left.tierLevels).toHaveLength(0);
    expect(left.outlets).toHaveLength(0);
  }, 60_000);

  it("previews and purges a role through the real HTTP routes (the browser path)", async () => {
    const { call } = await import("@/server/testing/emulator");
    const preview = await import("@/app/api/v1/data-cleanup/preview/route");
    const purge = await import("@/app/api/v1/data-cleanup/purge/route");
    const cookie = await sessionCookieFor((await import("@/app/api/v1/session/route")).POST, account("sample-super-orlando").email, account("sample-super-orlando").password);
    const roleId = newId();
    const roleName = `Route Role ${suffix}`;
    const departmentId = newId();
    await db.dbWrite(
      `mutation($d: Department_Data!, $r: DepartmentRole_Data!) {
        department: department_insert(data: $d)
        role: departmentRole_insert(data: $r)
      }`,
      {
        d: { id: departmentId, name: `Route Dept ${suffix}`, code: `ROUTE-${suffix}`.slice(0, 40), description: "", status: "active" },
        r: { id: roleId, name: roleName, departmentId, moduleIds: [], status: "active", isProtected: false, createdAt: nowIso() },
      },
    );

    const previewed = await call(preview.POST as never, { method: "POST", path: "/api/v1/data-cleanup/preview", body: { type: "role", roleId }, cookie });
    expect(previewed.status).toBe(200);
    expect((previewed.body as { recordLabel: string }).recordLabel).toBe(roleName);

    const purged = await call(purge.POST as never, { method: "POST", path: "/api/v1/data-cleanup/purge", body: { type: "role", roleId, confirmation: roleName, reason: "Route test" }, cookie });
    expect(purged.status).toBe(200);
    const left = await db.dbRead<{ departmentRole: { id: string } | null }>(`query($r: UUID!) { departmentRole(id: $r) { id } }`, { r: roleId });
    expect(left.departmentRole).toBeNull();
    await db.dbWrite(`mutation($d: UUID!) { department_deleteMany(where: { id: { eq: $d } }) }`, { d: departmentId }).catch(() => undefined);
  }, 60_000);

  it("deletes a customer with no linked rows", async () => {
    const customerId = newId();
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName: `Purge Customer ${suffix}`, status: "draft" } });
    const preview = await cleanup.previewCustomer(superAdmin, customerId);
    expect(preview.recordLabel).toBe(`Purge Customer ${suffix}`);
    await expect(cleanup.purgeCustomer(superAdmin, { customerId, confirmation: "wrong", reason: "test" })).rejects.toMatchObject({ status: 422 });
    const note = await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: `Purge Customer ${suffix}`, reason: "Emulator cleanup test" });
    expect(note.rowsRemoved.customers).toBe(1);
    const left = await db.dbRead<{ customer: { id: string } | null }>(`query($id: UUID!) { customer(id: $id) { id } }`, { id: customerId });
    expect(left.customer).toBeNull();
    // Owner instruction 2026-12-10: the cleanup writes no audit entry.
    const audits = await db.dbRead<{ auditEvents: Array<{ action: string }> }>(`query($id: String!) { auditEvents(where: { entityId: { eq: $id }, action: { eq: "DATA_CLEANUP_PURGED" } }) { action } }`, { id: customerId });
    expect(audits.auditEvents).toHaveLength(0);
  }, 60_000);

  it("deletes a customer with contracts, money, commissions, points, payout references and audit references", async () => {
    const customerId = newId();
    const contractId = newId();
    const saleId = newId();
    const paymentId = newId();
    const membershipId = newId();
    const commissionId = newId();
    const clawbackId = newId();
    const payoutListId = newId();
    payoutListIds.push(payoutListId);
    const relatedAuditId = newId();
    const recipient = (await db.dbRead<{ members: Array<{ id: string }> }>(`query { members(limit: 1) { id } }`)).members[0];
    const displayName = `Full Purge ${suffix}`;
    const now = new Date().toISOString();
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName, status: "draft" } });
    await db.dbWrite(`mutation($d: Contract_Data!) { contract_insert(data: $d) }`, {
      d: { id: contractId, customerId, productCode: "B1", priceCentavos: "100000", classification: "S", status: "finalized", createdAt: now, details: { genealogy: [] } },
    });
    await db.dbWrite(`mutation($d: Sale_Data!) { sale_insert(data: $d) }`, {
      d: { id: saleId, contractId, customerId, productCode: "B1", branchId: "branch-test", valueCentavos: "100000", recordedDate: "2026-12-01", status: "confirmed", details: { team: [] } },
    });
    await db.dbWrite(`mutation($d: Payment_Data!) { payment_insert(data: $d) }`, {
      d: { id: paymentId, contractId, customerId, purpose: "full", amountCentavos: "100000", method: "Cash", paidDate: "2026-12-01", status: "verified", submittedAt: now },
    });
    await db.dbWrite(`mutation($d: Membership_Data!) { membership_insert(data: $d) }`, {
      d: { id: membershipId, customerId, contractId, productCode: "B1", status: "active" },
    });
    await db.dbWrite(`mutation($d: StayPointsLedgerEntry_Data!) { stayPointsLedgerEntry_insert(data: $d) }`, {
      d: { membershipId, tranche: 1, bucket: "weekday", type: "release", points: 100, date: "2026-12-01" },
    });
    await db.dbWrite(`mutation($d: Commission_Data!) { commission_insert(data: $d) }`, {
      d: { id: commissionId, saleId, contractId, recipientMemberId: recipient.id, recipientName: "Purge Recipient", recipientDesignation: "OST", product: "VIP", role: "DSC", stage: "stage1", basisCentavos: "100000", percentBp: 1000, amountCentavos: "10000", status: "released" },
    });
    await db.dbWrite(`mutation($d: CommissionClawback_Data!) { commissionClawback_insert(data: $d) }`, {
      d: { id: clawbackId, commissionId, saleId, recipientMemberId: recipient.id, trigger: "cancellation", raisedDate: "2026-12-01", amountCentavos: "10000" },
    });
    await db.dbWrite(`mutation($d: CommissionPayoutList_Data!) { commissionPayoutList_insert(data: $d) }`, {
      d: { id: payoutListId, month: "2026-12", entries: [{ commissionId, saleId, recipientMemberId: recipient.id, amountCentavos: 10000 }], approvedCommissionIds: [commissionId], offsets: [{ recipientMemberId: recipient.id, clawbackId, amountCentavos: 10000 }], preparedAt: now },
    });
    await db.dbWrite(`mutation($d: AuditEvent_Data!) { auditEvent_insert(data: $d) }`, {
      d: { id: relatedAuditId, action: "TEST_RELATED_PURGE", entityType: "test", entityId: "other", module: "audit", details: { relatedRecordIds: [contractId] } },
    });

    const preview = await cleanup.previewCustomer(superAdmin, customerId);
    expect(preview.counts.contracts).toBe(1);
    expect(preview.counts.commissions).toBe(1);
    expect(preview.counts.auditEvents).toBeGreaterThanOrEqual(1);
    expect(preview.moneyCentavos).toBe(100000);
    const note = await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: displayName, reason: "Full cascade test" });
    expect(note.rowsRemoved.customers).toBe(1);
    expect(note.rowsRemoved.contracts).toBe(1);
    expect(note.rowsRemoved.payments).toBe(1);

    for (const [table, field] of [["customers", "id"], ["contracts", "id"], ["sales", "id"], ["payments", "id"], ["memberships", "id"], ["commissions", "id"], ["commissionClawbacks", "id"]] as const) {
      const result = await db.dbRead<Record<string, Array<{ id: string }>>>(`query($id: UUID!) { ${table}(where: { ${field}: { eq: $id } }) { id } }`, { id: table === "customers" ? customerId : table === "contracts" ? contractId : table === "sales" ? saleId : table === "payments" ? paymentId : table === "memberships" ? membershipId : table === "commissions" ? commissionId : clawbackId });
      expect(result[table], table).toHaveLength(0);
    }
    const points = await db.dbRead<{ stayPointsLedgerEntries: Array<{ membership: { id: string } }> }>(`query($id: UUID!) { stayPointsLedgerEntries(where: { membership: { id: { eq: $id } } }) { membership { id } } }`, { id: membershipId });
    expect(points.stayPointsLedgerEntries).toHaveLength(0);
    const list = (await db.dbRead<{ commissionPayoutList: { entries: unknown[]; approvedCommissionIds: string[]; offsets: unknown[] } | null }>(`query($id: UUID!) { commissionPayoutList(id: $id) { entries approvedCommissionIds offsets } }`, { id: payoutListId })).commissionPayoutList;
    expect(list).toMatchObject({ entries: [], approvedCommissionIds: [], offsets: [] });
    const audit = await db.dbRead<{ auditEvent: { id: string } | null }>(`query($id: UUID!) { auditEvent(id: $id) { id } }`, { id: relatedAuditId });
    expect(audit.auditEvent).toBeNull();
  }, 60_000);

  it("deletes a verified receipt, reverses the sale and re-runs the collection checks", async () => {
    const customerId = newId();
    const contractId = newId();
    const saleId = newId();
    const paymentId = newId();
    const now = new Date().toISOString();
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName: `Receipt Purge ${suffix}`, status: "draft" } });
    await db.dbWrite(`mutation($d: Contract_Data!) { contract_insert(data: $d) }`, {
      d: { id: contractId, customerId, productCode: "B1", priceCentavos: "100000", classification: "S", status: "finalized", createdAt: now, details: { schedule: [] } },
    });
    await db.dbWrite(`mutation($d: Sale_Data!) { sale_insert(data: $d) }`, {
      d: { id: saleId, contractId, customerId, productCode: "B1", branchId: "branch-test", valueCentavos: "100000", recordedDate: "2026-12-01", status: "confirmed", confirmedDate: "2026-12-02", details: { team: [] } },
    });
    await db.dbWrite(`mutation($d: Payment_Data!) { payment_insert(data: $d) }`, {
      d: { id: paymentId, contractId, customerId, purpose: "full", amountCentavos: "100000", method: "Cash", paidDate: "2026-12-01", status: "verified", submittedAt: now, verifiedAt: now, verifiedDate: "2026-12-02" },
    });
    const preview = await cleanup.previewReceipt(superAdmin, paymentId);
    expect(preview.moneyCentavos).toBe(100000);
    const note = await cleanup.purgeReceipt(superAdmin, { paymentId, confirmation: preview.recordLabel, reason: "Receipt purge test" });
    expect(note.rowsRemoved.payments).toBe(1);
    const payment = await db.dbRead<{ payment: { id: string } | null }>(`query($id: UUID!) { payment(id: $id) { id } }`, { id: paymentId });
    expect(payment.payment).toBeNull();
    const sale = (await db.dbRead<{ sale: { status: string } | null }>(`query($id: UUID!) { sale(id: $id) { status } }`, { id: saleId })).sale;
    expect(sale?.status).toBe("pending");
    const adjustments = await db.dbRead<{ paymentAdjustments: Array<{ id: string }> }>(`query($id: UUID!) { paymentAdjustments(where: { payment: { id: { eq: $id } } }) { id } }`, { id: paymentId });
    expect(adjustments.paymentAdjustments).toHaveLength(0);
    await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: `Receipt Purge ${suffix}`, reason: "Receipt test cleanup" });
  }, 60_000);

  it("deletes a member, re-parents the downline, keeps sales and reassigns a required IGP seller", async () => {
    const sponsorId = newId();
    const memberId = newId();
    const childId = newId();
    const accountId = newId();
    const accreditationId = newId();
    const aaNumber = `AA-${suffix}-M`;
    const customerId = newId();
    const contractId = newId();
    const saleId = newId();
    const igpSaleId = newId();
    const commissionId = newId();
    const clawbackId = newId();
    const payoutListId = newId();
    payoutListIds.push(payoutListId);
    const now = new Date().toISOString();
    const memberName = `Purge Member ${suffix}`;
    const insertMember = async (id: string, displayName: string, designation: string, parentId: string | null) =>
      db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, {
        d: { id, displayName, designation, branchId: "branch-test", status: "active", normalizedEmail: `${id}@example.test`, referralCode: `ref-${id}`, ...(parentId ? { parentId } : {}) },
      });
    await insertMember(sponsorId, `Sponsor ${suffix}`, "SVD", null);
    await insertMember(memberId, memberName, "OST", sponsorId);
    await insertMember(childId, `Child ${suffix}`, "OST", memberId);
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName: `Member Purge Customer ${suffix}`, status: "draft" } });
    await db.dbWrite(`mutation($d: UserAccount_Data!) { userAccount_insert(data: $d) }`, {
      d: { id: accountId, email: `purge-member-${suffix}@example.test`, displayName: memberName, status: "active", portal: "sales", memberId },
    });
    await db.dbWrite(`mutation($d: RoleAssignment_Data!) { roleAssignment_insert(data: $d) }`, { d: { userId: accountId, role: "ost", status: "active" } });
    await db.dbWrite(`mutation($d: Accreditation_Data!) { accreditation_insert(data: $d) }`, {
      d: { id: accreditationId, memberId, classification: "OST", adminStatus: "active", effectiveDate: "2026-12-01", aaNumber },
    });
    await db.dbWrite(`mutation($d: AccreditationNumber_Data!) { accreditationNumber_insert(data: $d) }`, {
      d: { aaNumber, memberId, accreditationId, month: "202612", sequence: 1, issuedOn: "2026-12-01" },
    });
    await db.dbWrite(`mutation($d: Contract_Data!) { contract_insert(data: $d) }`, {
      d: { id: contractId, customerId, productCode: "B1", priceCentavos: "100000", classification: "S", status: "finalized", sellerMemberId: memberId, createdAt: now, details: { schedule: [], genealogy: [memberId, childId] } },
    });
    await db.dbWrite(`mutation($d: Sale_Data!) { sale_insert(data: $d) }`, {
      d: { id: saleId, contractId, customerId, productCode: "B1", branchId: "branch-test", valueCentavos: "100000", recordedDate: "2026-12-01", status: "pending", sellerMemberId: memberId, referrerMemberId: memberId, details: { team: [memberId, childId] } },
    });
    await db.dbWrite(`mutation($d: IgpSale_Data!) { igpSale_insert(data: $d) }`, {
      d: { id: igpSaleId, customerId, priceCentavos: "100000", scheme: "C", termMonths: 12, clauses: "S", date: "2026-12-01", sellerMemberId: memberId, seriesNumber: `IGP-${suffix}`, sequence: 1, status: "pending" },
    });
    await db.dbWrite(`mutation($d: Commission_Data!) { commission_insert(data: $d) }`, {
      d: { id: commissionId, recipientMemberId: memberId, recipientName: memberName, recipientDesignation: "OST", product: "VIP", role: "DSC", stage: "stage1", basisCentavos: "100000", percentBp: 1000, amountCentavos: "10000", status: "released" },
    });
    await db.dbWrite(`mutation($d: CommissionClawback_Data!) { commissionClawback_insert(data: $d) }`, {
      d: { id: clawbackId, commissionId, recipientMemberId: memberId, trigger: "cancellation", raisedDate: "2026-12-01", amountCentavos: "10000" },
    });
    await db.dbWrite(`mutation($d: CommissionPayoutList_Data!) { commissionPayoutList_insert(data: $d) }`, {
      d: { id: payoutListId, month: "2026-12", entries: [{ commissionId }], approvedCommissionIds: [commissionId], offsets: [{ recipientMemberId: memberId, clawbackId, amountCentavos: 10000 }], preparedAt: now },
    });
    const preview = await cleanup.previewMember(superAdmin, memberId);
    expect(preview.counts.downlineMoved).toBe(1);
    const note = await cleanup.purgeMember(superAdmin, { memberId, confirmation: memberName, reason: "Member purge test" });
    expect(note.rowsRemoved.members).toBe(1);
    expect(note.rowsRemoved.downlineMoved).toBe(1);
    const member = await db.dbRead<{ member: { id: string } | null }>(`query($id: UUID!) { member(id: $id) { id } }`, { id: memberId });
    expect(member.member).toBeNull();
    const child = (await db.dbRead<{ member: { parent: { id: string } | null } | null }>(`query($id: UUID!) { member(id: $id) { parent { id } } }`, { id: childId })).member;
    expect(child?.parent?.id).toBe(sponsorId);
    const contract = (await db.dbRead<{ contract: { sellerMember: { id: string } | null; details: { genealogy: string[] } } | null }>(`query($id: UUID!) { contract(id: $id) { sellerMember { id } details } }`, { id: contractId })).contract;
    expect(contract?.sellerMember).toBeNull();
    expect(contract?.details.genealogy).toEqual([childId]);
    const sale = (await db.dbRead<{ sale: { sellerMember: { id: string } | null; referrerMember: { id: string } | null; details: { team: string[] } } | null }>(`query($id: UUID!) { sale(id: $id) { sellerMember { id } referrerMember { id } details } }`, { id: saleId })).sale;
    expect(sale?.sellerMember).toBeNull();
    expect(sale?.referrerMember).toBeNull();
    expect(sale?.details.team).toEqual([childId]);
    const igp = (await db.dbRead<{ igpSale: { sellerMember: { id: string; displayName: string } | null } | null }>(`query($id: UUID!) { igpSale(id: $id) { sellerMember { id displayName } } }`, { id: igpSaleId })).igpSale;
    expect(igp?.sellerMember?.displayName).toBe("Deleted member");
    const account = await db.dbRead<{ userAccount: { id: string } | null }>(`query($id: UUID!) { userAccount(id: $id) { id } }`, { id: accountId });
    expect(account.userAccount).toBeNull();
    const list = (await db.dbRead<{ commissionPayoutList: { entries: unknown[]; approvedCommissionIds: string[]; offsets: unknown[] } | null }>(`query($id: UUID!) { commissionPayoutList(id: $id) { entries approvedCommissionIds offsets } }`, { id: payoutListId })).commissionPayoutList;
    expect(list).toMatchObject({ entries: [], approvedCommissionIds: [], offsets: [] });
    await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: `Member Purge Customer ${suffix}`, reason: "Member test cleanup" });
    await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: childId }).catch(() => undefined);
    await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: sponsorId }).catch(() => undefined);
  }, 60_000);

  it("deletes staff with the login and keeps records that require a user by reassigning them", async () => {
    const memberId = newId();
    const staffId = newId();
    const accountId = newId();
    const departmentId = newId();
    const reviewId = newId();
    const now = new Date().toISOString();
    const staffName = `Purge Staff ${suffix}`;
    await db.dbWrite(`mutation($d: Member_Data!) { member_insert(data: $d) }`, {
      d: { id: memberId, displayName: `Review Member ${suffix}`, designation: "SM", branchId: "branch-test", status: "active", normalizedEmail: `${memberId}@example.test`, referralCode: `ref-${memberId}` },
    });
    await db.dbWrite(`mutation($d: StaffMember_Data!) { staffMember_insert(data: $d) }`, {
      d: { id: staffId, displayName: staffName, position: "Clerk", status: "active", email: `purge-staff-${suffix}@example.test` },
    });
    await db.dbWrite(`mutation($d: UserAccount_Data!) { userAccount_insert(data: $d) }`, {
      d: { id: accountId, email: `purge-staff-account-${suffix}@example.test`, displayName: staffName, status: "active", portal: "admin", staffId },
    });
    await db.dbWrite(`mutation($d: RoleAssignment_Data!) { roleAssignment_insert(data: $d) }`, { d: { userId: accountId, role: "clerk", status: "active" } });
    await db.dbWrite(`mutation($d: Department_Data!) { department_insert(data: $d) }`, {
      d: { id: departmentId, name: `Purge Dept ${suffix}`, code: `PURGE-${suffix}`, description: "Test department", headStaffId: staffId, status: "active" },
    });
    await db.dbWrite(`mutation($d: AllowanceReview_Data!) { allowanceReview_insert(data: $d) }`, {
      d: { id: reviewId, month: "2026-12", memberId, result: {}, inputs: {}, reviewedById: accountId, reviewedAt: now },
    });
    await db.dbWrite(`mutation($d: AuditEvent_Data!) { auditEvent_insert(data: $d) }`, {
      d: { action: "TEST_STAFF_ACTOR", entityType: "test", entityId: `staff-audit-${suffix}`, module: "audit", actorId: accountId, details: {} },
    });
    const preview = await cleanup.previewStaff(superAdmin, staffId);
    expect(preview.counts.reassigned).toBe(1);
    const note = await cleanup.purgeStaff(superAdmin, { staffId, confirmation: staffName, reason: "Staff purge test" });
    expect(note.rowsRemoved.staffMembers).toBe(1);
    const staff = await db.dbRead<{ staffMember: { id: string } | null }>(`query($id: UUID!) { staffMember(id: $id) { id } }`, { id: staffId });
    expect(staff.staffMember).toBeNull();
    const account = await db.dbRead<{ userAccount: { id: string } | null }>(`query($id: UUID!) { userAccount(id: $id) { id } }`, { id: accountId });
    expect(account.userAccount).toBeNull();
    const department = (await db.dbRead<{ department: { headStaffId: string | null } | null }>(`query($id: UUID!) { department(id: $id) { headStaffId } }`, { id: departmentId })).department;
    expect(department?.headStaffId).toBeNull();
    const review = (await db.dbRead<{ allowanceReview: { reviewedBy: { id: string } | null } | null }>(`query($id: UUID!) { allowanceReview(id: $id) { reviewedBy { id } } }`, { id: reviewId })).allowanceReview;
    expect(review?.reviewedBy?.id).toBe(superAdmin.userId);
    const auditRead = await import("@/server/services/audit-read");
    const history = await auditRead.listAuditEvents(superAdmin, { action: "TEST_STAFF_ACTOR" });
    expect(history.items[0]?.actorName).toBe("Deleted user");
    await db.dbWrite(`mutation { auditEvent_deleteMany(where: { action: { eq: "TEST_STAFF_ACTOR" } }) }`);
    await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: memberId }).catch(() => undefined);
  }, 60_000);

  it("refuses to delete the signed-in account or the last Super Administrator", async () => {
    const staffId = superAdmin.identity.staffId;
    expect(staffId).toBeTruthy();
    await expect(cleanup.purgeStaff(superAdmin, { staffId: staffId!, confirmation: "x", reason: "Self delete test" })).rejects.toMatchObject({ status: 409, code: "self_delete" });
  }, 30_000);

  it("flags a closed month that a permanent delete changed", async () => {
    const customerId = newId();
    const contractId = newId();
    const saleId = newId();
    const paymentId = newId();
    const now = new Date().toISOString();
    const month = "2020-01";
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName: `Closed Month ${suffix}`, status: "draft" } });
    await db.dbWrite(`mutation($d: Contract_Data!) { contract_insert(data: $d) }`, {
      d: { id: contractId, customerId, productCode: "B1", priceCentavos: "100000", classification: "S", status: "finalized", createdAt: now, details: { schedule: [] } },
    });
    await db.dbWrite(`mutation($d: Sale_Data!) { sale_insert(data: $d) }`, {
      d: { id: saleId, contractId, customerId, productCode: "B1", branchId: "branch-test", valueCentavos: "100000", recordedDate: `${month}-10`, status: "confirmed", details: { team: [] } },
    });
    await db.dbWrite(`mutation($d: Payment_Data!) { payment_insert(data: $d) }`, {
      d: { id: paymentId, contractId, customerId, purpose: "full", amountCentavos: "100000", method: "Cash", paidDate: `${month}-10`, status: "verified", submittedAt: now, verifiedAt: now, verifiedDate: `${month}-10` },
    });
    await db.dbWrite(`mutation($month: String!) { closedMonth_deleteMany(where: { month: { eq: $month } }) }`, { month });
    await db.dbWrite(`mutation($d: ClosedMonth_Data!) { closedMonth_insert(data: $d) }`, {
      d: { month, closedAt: now, snapshot: { month } },
    });
    const preview = await cleanup.previewReceipt(superAdmin, paymentId);
    expect(preview.closedMonths).toContain(month);
    await cleanup.purgeReceipt(superAdmin, { paymentId, confirmation: preview.recordLabel, reason: "Closed month flag test" });
    const payments = await import("@/server/services/payments");
    const closed = await payments.listClosedMonths(superAdmin);
    expect(closed.find((row) => row.month === month)?.changedAfterClose).toBe(true);
    await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: `Closed Month ${suffix}`, reason: "Closed month test cleanup" });
  }, 60_000);

  it("flags the posting month of a receipt, not the month it was verified", async () => {
    const customerId = newId();
    const contractId = newId();
    const saleId = newId();
    const paymentId = newId();
    const now = new Date().toISOString();
    const postedMonth = "2020-01";
    const verifiedMonth = "2020-02";
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName: `Posting Month ${suffix}`, status: "draft" } });
    await db.dbWrite(`mutation($d: Contract_Data!) { contract_insert(data: $d) }`, {
      d: { id: contractId, customerId, productCode: "B1", priceCentavos: "100000", classification: "S", status: "finalized", createdAt: now, details: { schedule: [] } },
    });
    await db.dbWrite(`mutation($d: Sale_Data!) { sale_insert(data: $d) }`, {
      d: { id: saleId, contractId, customerId, productCode: "B1", branchId: "branch-test", valueCentavos: "100000", recordedDate: `${postedMonth}-10`, status: "confirmed", details: { team: [] } },
    });
    await db.dbWrite(`mutation($d: Payment_Data!) { payment_insert(data: $d) }`, {
      d: {
        id: paymentId, contractId, customerId, purpose: "full", amountCentavos: "100000", method: "Cash",
        paidDate: `${postedMonth}-10`, countedDate: `${postedMonth}-10`, status: "verified",
        submittedAt: now, verifiedAt: now, verifiedDate: `${verifiedMonth}-10`,
      },
    });
    await db.dbWrite(`mutation($month: String!) { closedMonth_deleteMany(where: { month: { eq: $month } }) }`, { month: postedMonth });
    await db.dbWrite(`mutation($d: ClosedMonth_Data!) { closedMonth_insert(data: $d) }`, {
      d: { month: postedMonth, closedAt: now, snapshot: { month: postedMonth } },
    });
    const preview = await cleanup.previewReceipt(superAdmin, paymentId);
    expect(preview.closedMonths).toContain(postedMonth);
    expect(preview.closedMonths).not.toContain(verifiedMonth);
    await cleanup.purgeReceipt(superAdmin, { paymentId, confirmation: preview.recordLabel, reason: "Posting month test" });
    const payments = await import("@/server/services/payments");
    const closed = await payments.listClosedMonths(superAdmin);
    expect(closed.find((row) => row.month === postedMonth)?.changedAfterClose).toBe(true);
    await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: `Posting Month ${suffix}`, reason: "Posting month cleanup" });
  }, 60_000);

  it("removes the private files and writes one note with the real file count", async () => {
    const storage = await import("@/server/storage");
    const { getStorage } = await import("firebase-admin/storage");
    const { getAdminApp } = await import("@/server/firebase-admin");
    const bucket = getStorage(getAdminApp()).bucket(process.env.FIREBASE_STORAGE_BUCKET ?? "demo-afhomes.appspot.com");
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n1cAAAAASUVORK5CYII=", "base64");
    const customerId = newId();
    const contractId = newId();
    const paymentId = newId();
    const now = new Date().toISOString();
    const displayName = `File Purge ${suffix}`;
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName, status: "draft" } });
    await db.dbWrite(`mutation($d: Contract_Data!) { contract_insert(data: $d) }`, {
      d: { id: contractId, customerId, productCode: "B1", priceCentavos: "100000", classification: "S", status: "finalized", createdAt: now, details: { schedule: [] } },
    });
    await db.dbWrite(`mutation($d: Payment_Data!) { payment_insert(data: $d) }`, {
      d: { id: paymentId, contractId, customerId, purpose: "reservation", amountCentavos: "100000", method: "Cash", paidDate: "2026-12-01", status: "submitted", submittedAt: now },
    });
    await storage.attachCustomerIdentityImage(superAdmin, customerId, null, png, "identity.png");
    await storage.attachPaymentEvidence(superAdmin, paymentId, png, "receipt.png");
    const profile = (await db.dbRead<{ customer: { profile: Record<string, unknown> } | null }>(
      `query($id: UUID!) { customer(id: $id) { profile } }`, { id: customerId },
    )).customer!.profile;
    const paymentDetails = (await db.dbRead<{ payment: { details: Record<string, unknown> } | null }>(
      `query($id: UUID!) { payment(id: $id) { details } }`, { id: paymentId },
    )).payment!.details;
    const identityPath = (profile.identityFile as { storagePath: string }).storagePath;
    const evidencePath = (paymentDetails.evidence as { storagePath: string }).storagePath;
    expect((await bucket.file(identityPath).exists())[0]).toBe(true);
    expect((await bucket.file(evidencePath).exists())[0]).toBe(true);

    const preview = await cleanup.previewCustomer(superAdmin, customerId);
    expect(preview.files).toBe(2);
    const note = await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: displayName, reason: "File cleanup test" });
    expect(note.filesRemoved).toBe(2);
    expect((await bucket.file(identityPath).exists())[0]).toBe(false);
    expect((await bucket.file(evidencePath).exists())[0]).toBe(false);
    const notes = await cleanup.listPurgeRecords(superAdmin);
    expect(notes.filter((row) => row.recordIds.includes(customerId))).toHaveLength(1);
  }, 60_000);

  /** A card with an open member app: one access row, two sessions, a picture and three receipts (one waits, one is saved, one refused). */
  async function openApp(name: string) {
    const storage = await import("@/server/storage");
    const ids = { customerId: newId(), contractId: newId(), saleId: newId(), membershipId: newId(), accessId: newId() };
    const now = new Date().toISOString();
    const photo = await storage.writePortalPhoto(ids.accessId, Buffer.from("test picture"));
    const receiptIds = [newId(), newId(), newId()];
    const receiptPhoto = await storage.writeReceiptPhoto(receiptIds[0], Buffer.from("test receipt"));
    // Saved in the store while its receipt was being deleted, so no row names it.
    const latePhoto = await storage.writeReceiptPhoto(receiptIds[1], Buffer.from("late receipt"));
    await db.dbWrite(`mutation($c: Customer_Data!, $k: Contract_Data!, $s: Sale_Data!, $m: Membership_Data!, $a: PortalAccess_Data!, $p: PortalSession_Data!, $q: PortalSession_Data!, $r: [PortalReceipt_Data!]!) @transaction {
      customer_insert(data: $c) contract_insert(data: $k) sale_insert(data: $s) membership_insert(data: $m) portalAccess_insert(data: $a)
      first: portalSession_insert(data: $p) second: portalSession_insert(data: $q) portalReceipt_insertMany(data: $r)
    }`, {
      c: { id: ids.customerId, displayName: name, status: "draft" },
      k: { id: ids.contractId, customerId: ids.customerId, productCode: "B1", priceCentavos: "100000", classification: "S", status: "finalized", createdAt: now, details: { schedule: [] } },
      s: { id: ids.saleId, contractId: ids.contractId, customerId: ids.customerId, productCode: "B1", branchId: "branch-test", valueCentavos: "100000", recordedDate: "2026-12-01", status: "confirmed", details: { team: [] } },
      m: { id: ids.membershipId, customerId: ids.customerId, contractId: ids.contractId, productCode: "B1", status: "active" },
      a: { id: ids.accessId, membershipId: ids.membershipId, customerId: ids.customerId, photoFileId: photo.fileId, photoPath: photo.storagePath },
      p: { accessId: ids.accessId, accessVersion: 1, tokenHash: `purge-a-${ids.accessId}`, expiresAt: now },
      q: { accessId: ids.accessId, accessVersion: 1, tokenHash: `purge-b-${ids.accessId}`, expiresAt: now },
      r: ["sent", "saved", "declined"].map((status, index) => ({ id: receiptIds[index], membershipId: ids.membershipId, customerId: ids.customerId, date: "2026-12-01", grossCentavos: "100000", receiptNumber: `OR ${index + 1}`, status, openKey: status === "declined" ? null : `${ids.membershipId}:${index + 1}`, photoPath: index ? null : receiptPhoto })),
    });
    const left = async () => {
      const rows = await db.dbRead<{ portalAccess: unknown; portalSessions: unknown[]; portalReceipts: unknown[]; membership: unknown }>(
        `query($a: UUID!, $m: UUID!, $t: [String!]!) { portalAccess(id: $a) { id } portalSessions(where: { tokenHash: { in: $t } }) { id } portalReceipts(where: { membership: { id: { eq: $m } } }) { id } membership(id: $m) { id } }`,
        { a: ids.accessId, m: ids.membershipId, t: [`purge-a-${ids.accessId}`, `purge-b-${ids.accessId}`] });
      const picture = await storage.readPortalPhoto(photo.storagePath).then(() => true, () => false);
      const papers = await Promise.all([receiptPhoto, latePhoto].map((path) => storage.readPortalPhoto(path).then(() => true, () => false)));
      expect(papers[0]).toBe(papers[1]);
      const paper = papers[0];
      return { access: rows.portalAccess !== null, sessions: rows.portalSessions.length, receipts: rows.portalReceipts.length, membership: rows.membership !== null, picture, paper };
    };
    expect(await left()).toEqual({ access: true, sessions: 2, receipts: 3, membership: true, picture: true, paper: true });
    return { ...ids, left };
  }

  it("deletes the member app access, its sessions, its receipts and its picture with the customer", async () => {
    const name = `App Customer Purge ${suffix}`;
    const app = await openApp(name);
    const preview = await cleanup.previewCustomer(superAdmin, app.customerId);
    expect(preview).toMatchObject({ files: 2, counts: { portalAccesses: 1, portalSessions: 2, portalReceipts: 3 } });
    const note = await cleanup.purgeCustomer(superAdmin, { customerId: app.customerId, confirmation: name, reason: "Member app purge test" });
    expect(note).toMatchObject({ filesRemoved: 3, failures: [], rowsRemoved: { portalAccesses: 1, portalSessions: 2, portalReceipts: 3, memberships: 1 } });
    expect(await app.left()).toEqual({ access: false, sessions: 0, receipts: 0, membership: false, picture: false, paper: false });
  }, 60_000);

  it("deletes the member app access, its sessions, its receipts and its picture with the sale, and keeps the customer", async () => {
    const app = await openApp(`App Sale Purge ${suffix}`);
    const preview = await cleanup.previewSale(superAdmin, app.saleId);
    expect(preview).toMatchObject({ files: 2, counts: { portalAccesses: 1, portalSessions: 2, portalReceipts: 3 } });
    const note = await cleanup.purgeSale(superAdmin, { saleId: app.saleId, confirmation: preview.recordLabel, reason: "Member app purge test" });
    expect(note).toMatchObject({ filesRemoved: 3, failures: [], rowsRemoved: { portalAccesses: 1, portalSessions: 2, portalReceipts: 3, memberships: 1 } });
    expect(await app.left()).toEqual({ access: false, sessions: 0, receipts: 0, membership: false, picture: false, paper: false });
    expect(await db.dbRead(`query($id: UUID!) { customer(id: $id) { id } }`, { id: app.customerId })).toEqual({ customer: { id: app.customerId } });
    await db.dbWrite(`mutation($id: UUID!) { customer_delete(id: $id) }`, { id: app.customerId });
  }, 60_000);

  it("deletes a former holder whose transferred card still names them on its app access", async () => {
    const name = `App Former Holder ${suffix}`;
    const app = await openApp(`App Next Holder ${suffix}`);
    const formerId = newId();
    await db.dbWrite(`mutation($c: Customer_Data!) { customer_insert(data: $c) }`, { c: { id: formerId, displayName: name, status: "draft" } });
    await db.dbWrite(`mutation($a: UUID!, $c: UUID!) { portalAccess_update(id: $a, data: { customerId: $c }) }`, { a: app.accessId, c: formerId });
    await db.dbWrite(`mutation($r: PortalReceipt_Data!) { portalReceipt_insert(data: $r) }`, { r: { membershipId: app.membershipId, customerId: formerId, date: "2026-11-01", grossCentavos: "100000", receiptNumber: "OR 9", status: "sent", openKey: `${app.membershipId}:9` } });
    const note = await cleanup.purgeCustomer(superAdmin, { customerId: formerId, confirmation: name, reason: "Member app purge test" });
    expect(note.rowsRemoved).toMatchObject({ customers: 1, portalAccesses: 1, portalSessions: 2, portalReceipts: 1 });
    // The card and its three receipts belong to the next holder and stay; only the former holder's own receipt goes.
    expect(await app.left()).toEqual({ access: false, sessions: 0, receipts: 3, membership: true, picture: false, paper: true });
    await cleanup.purgeCustomer(superAdmin, { customerId: app.customerId, confirmation: `App Next Holder ${suffix}`, reason: "Member app purge test" });
  }, 60_000);

  it("counts and deletes the next holder's card, app and pictures when they hang on the deleted customer's contract", async () => {
    const storage = await import("@/server/storage");
    const name = `App Contract Holder ${suffix}`;
    const app = await openApp(name);
    const nextId = newId();
    // What a transfer and a new code leave: the contract stays with the first holder, the card and its app belong to the next.
    await db.dbWrite(`mutation($c: Customer_Data!, $m: UUID!, $a: UUID!, $n: UUID!) @transaction {
      customer_insert(data: $c) membership_update(id: $m, data: { customerId: $n }) portalAccess_update(id: $a, data: { customerId: $n })
    }`, { c: { id: nextId, displayName: `App Card Holder ${suffix}`, status: "draft" }, m: app.membershipId, a: app.accessId, n: nextId });
    const forgotten = (await storage.writePortalPhoto(app.accessId, Buffer.from("forgotten picture"))).storagePath;
    expect(await cleanup.previewCustomer(superAdmin, app.customerId)).toMatchObject({ files: 2, counts: { memberships: 1, portalAccesses: 1, portalSessions: 2, portalReceipts: 3 } });
    const note = await cleanup.purgeCustomer(superAdmin, { customerId: app.customerId, confirmation: name, reason: "Member app purge test" });
    expect(note).toMatchObject({ filesRemoved: 4, failures: [], rowsRemoved: { memberships: 1, portalAccesses: 1, portalSessions: 2, portalReceipts: 3 } });
    expect(await app.left()).toEqual({ access: false, sessions: 0, receipts: 0, membership: false, picture: false, paper: false });
    await expect(storage.readPortalPhoto(forgotten)).rejects.toMatchObject({ status: 404 });
    await db.dbWrite(`mutation($id: UUID!) { customer_delete(id: $id) }`, { id: nextId });
  }, 60_000);

  it("resumes an interrupted file cleanup and keeps one note", async () => {
    const storage = await import("@/server/storage");
    const { getStorage } = await import("firebase-admin/storage");
    const { getAdminApp } = await import("@/server/firebase-admin");
    const bucket = getStorage(getAdminApp()).bucket(process.env.FIREBASE_STORAGE_BUCKET ?? "demo-afhomes.appspot.com");
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n1cAAAAASUVORK5CYII=", "base64");
    const customerId = newId();
    const jobKey = newId();
    const displayName = `Resume Purge ${suffix}`;
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName, status: "draft" } });
    await storage.attachCustomerIdentityImage(superAdmin, customerId, null, png, "identity.png");
    const profile = (await db.dbRead<{ customer: { profile: Record<string, unknown> } | null }>(
      `query($id: UUID!) { customer(id: $id) { profile } }`, { id: customerId },
    )).customer!.profile;
    const identityPath = (profile.identityFile as { storagePath: string }).storagePath;
    await db.dbWrite(`mutation($d: PurgeJob_Data!) { purgeJob_insert(data: $d) }`, {
      d: {
        key: jobKey, actorId: superAdmin.userId, occurredAt: new Date().toISOString(), recordType: "customer",
        recordIds: [customerId], reason: "Interrupted cleanup test", rowsRemoved: { customers: 1 },
        payload: { customerProfile: profile, expectedFiles: 1 }, attempts: 0, failures: [],
      },
    });
    await db.dbWrite(`mutation($id: UUID!) { customer_delete(id: $id) }`, { id: customerId });

    await cleanup.resumePendingPurgeJobs(superAdmin);
    expect((await bucket.file(identityPath).exists())[0]).toBe(false);
    const job = await db.dbRead<{ purgeJobs: Array<{ key: string }> }>(`query($key: String!) { purgeJobs(where: { key: { eq: $key } }) { key } }`, { key: jobKey });
    expect(job.purgeJobs).toHaveLength(0);
    const notes = await cleanup.listPurgeRecords(superAdmin);
    const matching = notes.filter((row) => row.recordIds.includes(customerId));
    expect(matching).toHaveLength(1);
    expect(matching[0].filesRemoved).toBe(1);
    await cleanup.resumePendingPurgeJobs(superAdmin);
    expect((await cleanup.listPurgeRecords(superAdmin)).filter((row) => row.recordIds.includes(customerId))).toHaveLength(1);
  }, 60_000);

  it("resumes a receipt purge job whose payment still exists", async () => {
    const customerId = newId();
    const contractId = newId();
    const saleId = newId();
    const paymentId = newId();
    const jobKey = newId();
    const now = new Date().toISOString();
    const displayName = `Receipt Resume ${suffix}`;
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName, status: "draft" } });
    await db.dbWrite(`mutation($d: Contract_Data!) { contract_insert(data: $d) }`, {
      d: { id: contractId, customerId, productCode: "B1", priceCentavos: "100000", classification: "S", status: "finalized", createdAt: now, details: { schedule: [] } },
    });
    await db.dbWrite(`mutation($d: Sale_Data!) { sale_insert(data: $d) }`, {
      d: { id: saleId, contractId, customerId, productCode: "B1", branchId: "branch-test", valueCentavos: "100000", recordedDate: "2026-12-01", status: "confirmed", confirmedDate: "2026-12-02", details: { team: [] } },
    });
    await db.dbWrite(`mutation($d: Payment_Data!) { payment_insert(data: $d) }`, {
      d: { id: paymentId, contractId, customerId, purpose: "full", amountCentavos: "100000", method: "Cash", paidDate: "2026-12-01", status: "verified", submittedAt: now, verifiedAt: now, verifiedDate: "2026-12-02", countedDate: "2026-12-01" },
    });
    await db.dbWrite(`mutation($d: PurgeJob_Data!) { purgeJob_insert(data: $d) }`, {
      d: {
        key: jobKey, actorId: superAdmin.userId, occurredAt: now, recordType: "receipt", recordIds: [paymentId],
        reason: "Resumed receipt purge", rowsRemoved: { payments: 1, paymentAdjustments: 1, unmatchedReceipts: 0, auditEvents: 1 },
        payload: { paymentDetails: [], expectedFiles: 0 }, attempts: 0, failures: [],
        createdAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
      },
    });
    await cleanup.resumePendingPurgeJobs(superAdmin);
    const payment = await db.dbRead<{ payment: { id: string } | null }>(`query($id: UUID!) { payment(id: $id) { id } }`, { id: paymentId });
    expect(payment.payment).toBeNull();
    const job = await db.dbRead<{ purgeJobs: Array<{ key: string }> }>(`query($key: String!) { purgeJobs(where: { key: { eq: $key } }) { key } }`, { key: jobKey });
    expect(job.purgeJobs).toHaveLength(0);
    const notes = await cleanup.listPurgeRecords(superAdmin);
    expect(notes.filter((row) => row.recordIds.includes(paymentId))).toHaveLength(1);
    await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: displayName, reason: "Receipt resume cleanup" });
  }, 60_000);

  it("refuses a bulk staff selection that contains the signed-in account before deleting anything", async () => {
    const staffId = newId();
    const staffName = `Bulk Protected Staff ${suffix}`;
    await db.dbWrite(`mutation($d: StaffMember_Data!) { staffMember_insert(data: $d) }`, {
      d: { id: staffId, displayName: staffName, position: "Clerk", status: "active", email: `bulk-protected-${suffix}@example.test` },
    });
    await expect(cleanup.purgeBulk(superAdmin, {
      type: "staff", ids: [staffId, superAdmin.identity.staffId!], confirmation: "DELETE", reason: "Protected bulk test",
    })).rejects.toMatchObject({ status: 409, code: "self_delete" });
    const left = await db.dbRead<{ staffMember: { id: string } | null }>(`query($id: UUID!) { staffMember(id: $id) { id } }`, { id: staffId });
    expect(left.staffMember?.id).toBe(staffId);
    await db.dbWrite(`mutation($id: UUID!) { staffMember_delete(id: $id) }`, { id: staffId });
  }, 60_000);

  it("bulk deletes exactly the previewed records at the 50-record cap", async () => {
    const ids: string[] = [];
    for (let index = 0; index < 50; index += 1) {
      const id = newId();
      ids.push(id);
      await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, {
        d: { id, displayName: `Bulk Purge ${suffix} ${index}`, status: "draft" },
      });
    }
    const preview = await cleanup.previewBulk(superAdmin, { type: "customer", ids });
    expect(preview.counts.customers).toBe(50);
    const note = await cleanup.purgeBulk(superAdmin, { type: "customer", ids, confirmation: "DELETE", reason: "Bulk cap test" });
    expect(note.rowsRemoved.customers).toBe(50);
    const left = await db.dbRead<{ customers: Array<{ id: string }> }>(`query($ids: [UUID!]!) { customers(where: { id: { in: $ids } }) { id } }`, { ids });
    expect(left.customers).toHaveLength(0);
  }, 120_000);

  it("previews and deletes only the records that still exist", async () => {
    const existing = newId();
    const gone = newId();
    const name = `Stale Retry ${suffix}`;
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: existing, displayName: name, status: "draft" } });

    const preview = await cleanup.previewBulk(superAdmin, { type: "customer", ids: [existing, gone] });
    expect(preview.recordIds).toEqual([existing]);
    expect(preview.missingRecordIds).toEqual([gone]);

    const note = await cleanup.purgeBulk(superAdmin, { type: "customer", ids: [existing, gone], confirmation: "DELETE", reason: "Stale retry test" });
    expect(note.recordIds).toEqual([existing]);
    expect(note.failures.some((failure) => failure.includes("already deleted"))).toBe(true);
    const left = await db.dbRead<{ customer: { id: string } | null }>(`query($id: UUID!) { customer(id: $id) { id } }`, { id: existing });
    expect(left.customer).toBeNull();
  }, 60_000);

  it("refuses a record bulk over the 50-record cap before doing any work", async () => {
    const ids = Array.from({ length: 51 }, () => newId());
    await expect(cleanup.previewBulk(superAdmin, { type: "customer", ids })).rejects.toMatchObject({ status: 409, code: "bulk_cap" });
    await expect(cleanup.purgeBulk(superAdmin, { type: "customer", ids, confirmation: "DELETE", reason: "Cap test" })).rejects.toMatchObject({ status: 409, code: "bulk_cap" });
  }, 30_000);

  it("previews and deletes only the ticked audit events and keeps one note", async () => {
    const keepId = newId();
    const firstId = newId();
    const secondId = newId();
    const goneId = newId();
    const insert = (id: string) => db.dbWrite(`mutation($d: AuditEvent_Data!) { auditEvent_insert(data: $d) }`, {
      d: { id, action: "TEST_AUDIT_SELECTION", entityType: "test", entityId: `audit-${suffix}`, module: "audit" },
    });
    for (const id of [keepId, firstId, secondId]) await insert(id);
    await expect(cleanup.previewAuditBulk(admin, [firstId])).rejects.toMatchObject({ status: 403 });

    const preview = await cleanup.previewPurge(superAdmin, { type: "audit", ids: [firstId, secondId, goneId] });
    expect(preview.counts.auditEvents).toBe(2);
    expect(preview.recordIds).toEqual([firstId, secondId]);
    expect(preview.missingRecordIds).toEqual([goneId]);

    const note = await cleanup.purge(superAdmin, { type: "audit", ids: [firstId, secondId, goneId], confirmation: "DELETE", reason: "Audit selection test" });
    expect(note.recordType).toBe("audit");
    expect(note.rowsRemoved.auditEvents).toBe(2);
    expect(note.failures.some((failure) => failure.includes("already deleted"))).toBe(true);

    const left = await db.dbRead<{ auditEvents: Array<{ id: string }> }>(`query($ids: [UUID!]!) { auditEvents(where: { id: { in: $ids } }) { id } }`, { ids: [keepId, firstId, secondId] });
    expect(left.auditEvents.map((row) => row.id)).toEqual([keepId]);
    const written = await db.dbRead<{ purgeRecords: Array<{ recordType: string }> }>(`query($id: UUID!) { purgeRecords(where: { id: { eq: $id } }) { recordType } }`, { id: note.id });
    expect(written.purgeRecords[0]?.recordType).toBe("audit");
    await db.dbWrite(`mutation($id: UUID!) { auditEvent_delete(id: $id) }`, { id: keepId }).catch(() => undefined);
  }, 60_000);

  it("refuses an audit bulk over the 50-record cap before doing any work", async () => {
    const ids = Array.from({ length: 51 }, () => newId());
    await expect(cleanup.previewAuditBulk(superAdmin, ids)).rejects.toMatchObject({ status: 409, code: "bulk_cap" });
    await expect(cleanup.purgeAuditBulk(superAdmin, { ids, confirmation: "DELETE", reason: "Cap test" })).rejects.toMatchObject({ status: 409, code: "bulk_cap" });
  }, 30_000);

  it("removes delete notes themselves without writing any audit entry", async () => {
    const auditCount = async () => (await db.dbRead<{ auditEvents: Array<{ id: string }> }>(`query { auditEvents(where: { action: { eq: "DATA_CLEANUP_PURGED" } }) { id } }`)).auditEvents.length;
    const before = await auditCount();
    const customerId = newId();
    await db.dbWrite(`mutation($d: Customer_Data!) { customer_insert(data: $d) }`, { d: { id: customerId, displayName: `Note Purge ${suffix}`, status: "draft" } });
    const note = await cleanup.purgeCustomer(superAdmin, { customerId, confirmation: `Note Purge ${suffix}`, reason: "Delete-note test" });
    expect(await auditCount()).toBe(before);
    const removed = await cleanup.deletePurgeRecords(superAdmin, { ids: [note.id] });
    expect(removed.deleted).toBe(1);
    expect((await cleanup.listPurgeRecords(superAdmin)).some((row) => row.id === note.id)).toBe(false);
    expect(await auditCount()).toBe(before);
  }, 60_000);

  it("clears every delete note at once", async () => {
    await cleanup.deletePurgeRecords(superAdmin, { all: true });
    expect(await cleanup.listPurgeRecords(superAdmin)).toHaveLength(0);
  }, 60_000);
});
