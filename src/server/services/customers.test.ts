// @vitest-environment node
// F3: customer lifecycle, duplicate IDs, export and private ID images on the local emulators.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

describe.skipIf(!up)("customer applications and record access (emulators)", () => {
  let customers: typeof import("@/server/services/customers");
  let network: typeof import("@/server/services/sales-network");
  let catalog: typeof import("@/server/repositories/catalog");
  let db: typeof import("@/server/db");
  let auth: typeof import("@/server/auth/actor");
  let admin: Awaited<ReturnType<typeof import("@/server/auth/actor").requireActor>>;
  let clerk: typeof admin;
  let ost: typeof admin;
  let svd: typeof admin;
  let superAdmin: typeof admin;
  let accreditation: typeof import("@/server/services/accreditation");
  const createdCustomerIds: string[] = [];
  const createdMemberIds: string[] = [];
  const createdAccreditationIds: string[] = [];
  const suffix = Date.now();

  const fullInput = async () => {
    const [products, schemes] = await Promise.all([catalog.loadProducts(), catalog.loadPaymentSchemes()]);
    const product = products.find((item) => item.code === "B1") ?? products[0];
    const scheme = schemes.find((item) => item.availability === "available") ?? schemes[0];
    return { vipPlan: product.code, paymentSchemeId: scheme.id, contractClassification: "S" as const, consentDataPrivacy: true, idReceivedCertified: true };
  };

  const draftInput = (n: number, ownerMemberId: string | null, extra: Record<string, unknown> = {}) => ({
    displayName: "",
    firstName: "Test",
    middleName: "",
    lastName: `Customer${String.fromCharCode(65 + (n % 26))}`,
    suffix: "",
    gender: "Male",
    civilStatus: "Single",
    dateOfBirth: "1990-01-01",
    mobileNumber: `0917111${String(n).padStart(4, "0")}`,
    email: `customer-${suffix}-${n}@example.com`,
    street: "1 Test Street",
    address: { street: "1 Test Street", province: "Laguna", city: "Calamba", barangay: "Banlic", postalCode: "4027" },
    ownerMemberId,
    ...extra,
  });

  const createAndSubmit = async (n: number) => {
    const members = await network.listMembers(admin);
    const seller = members.find((member) => member.designation === "SM")!;
    const draft = await customers.createCustomerDraft(clerk, draftInput(n, seller.id) as never);
    createdCustomerIds.push(draft.id);
    const fields = await fullInput();
    const submitted = await customers.submitCustomer(clerk, draft.id, { ...draftInput(n, seller.id), ...fields } as never);
    return { draft, submitted };
  };

  it("saves a draft without seller, recommender, referrer, or branch", async () => {
    const officeUser = { ...clerk, identity: { ...clerk.identity, branchId: null } };
    const draft = await customers.createCustomerDraft(officeUser as never, draftInput(98, null) as never);
    createdCustomerIds.push(draft.id);
    expect(draft.status).toBe("draft");
    expect(draft.ownerMemberId).toBeNull();
    expect(draft.branchId).toBeNull();
    expect(draft.recommenderMemberId).toBeUndefined();
    expect(draft.referrerMemberId).toBeUndefined();
  });

  beforeAll(async () => {
    customers = await import("@/server/services/customers");
    network = await import("@/server/services/sales-network");
    catalog = await import("@/server/repositories/catalog");
    db = await import("@/server/db");
    auth = await import("@/server/auth/actor");
    accreditation = await import("@/server/services/accreditation");
    const session = await import("@/app/api/v1/session/route");
    const actor = async (identityId: string) => (await auth.resolveActorFromSessionCookie(await sessionCookieFor(session.POST, account(identityId).email, account(identityId).password)))!;
    admin = await actor("sample-admin");
    superAdmin = await actor("sample-super-orlando");
    clerk = await actor("sample-clerk");
    ost = await actor("sample-ost");
    svd = await actor("sample-svd");
  }, 60_000);

  afterAll(async () => {
    const storage = await import("@/server/storage");
    for (const id of createdCustomerIds) {
      const row = await db.dbRead<{ customer: { profile: Record<string, unknown> | null } | null }>(`query($id: UUID!) { customer(id: $id) { profile } }`, { id }).catch(() => ({ customer: null }));
      if (row.customer?.profile) await storage.deleteCustomerIdentityFile(row.customer.profile);
      await db.dbWrite(`mutation($id: UUID!) { customer_delete(id: $id) }`, { id }).catch(() => undefined);
    }
    for (const accreditationId of createdAccreditationIds) {
      await db.dbWrite(`mutation($id: UUID!) { accreditationNumber_deleteMany(where: { accreditationId: { eq: $id } }) }`, { id: accreditationId }).catch(() => undefined);
      await db.dbWrite(`mutation($id: UUID!) { accreditation_delete(id: $id) }`, { id: accreditationId }).catch(() => undefined);
    }
    for (const memberId of createdMemberIds) {
      await db.dbWrite(`mutation($id: UUID!) { member_delete(id: $id) }`, { id: memberId }).catch(() => undefined);
    }
  });

  it("runs draft â†’ submit â†’ approve with an automatic Customer ID", async () => {
    const members = await network.listMembers(admin);
    const seller = members.find((member) => member.designation === "SM")!;
    const draft = await customers.createCustomerDraft(clerk, draftInput(1, seller.id) as never);
    createdCustomerIds.push(draft.id);
    const updated = await customers.updateCustomerDraft(clerk, draft.id, { occupation: "Tester" } as never);
    expect(updated.occupation).toBe("Tester");
    const fields = await fullInput();
    const submitted = await customers.submitCustomer(clerk, draft.id, { ...draftInput(1, seller.id), ...fields } as never);
    expect(submitted.status).toBe("submitted");
    expect(submitted.customerNumber).toMatch(/^\d{4}-\d{4}$/);
    const approved = await customers.approveCustomer(admin, draft.id);
    expect(approved.status).toBe("approved");
  }, 60_000);

  it("uses the same customer scope on list and detail without borrowing sales permissions", async () => {
    const { getCustomerView } = await import("@/server/services/views");
    const own = await customers.createCustomerDraft(clerk, draftInput(94, svd.identity.memberId) as never);
    const downline = await customers.createCustomerDraft(clerk, draftInput(95, ost.identity.memberId) as never);
    createdCustomerIds.push(own.id, downline.id);
    const scoped = (grants: string[]) => ({ ...svd, identity: { ...svd.identity, roleAccess: { svd: ["crud:customers:view", ...grants] } } });
    const ownOnly = scoped(["op:customers.viewOwn", "op:sales.viewTeam"]);
    expect((await customers.visibleCustomerList(ownOnly))?.map(({ id }) => id)).toContain(own.id);
    expect(await getCustomerView(ownOnly, own.id)).toMatchObject({ id: own.id });
    await expect(getCustomerView(ownOnly, downline.id)).rejects.toMatchObject({ status: 404 });

    const downlineOnly = scoped(["op:customers.viewDownline"]);
    expect((await customers.visibleCustomerList(downlineOnly))?.map(({ id }) => id)).toContain(downline.id);
    expect(await getCustomerView(downlineOnly, downline.id)).toMatchObject({ id: downline.id, restricted: true });
    await expect(getCustomerView(downlineOnly, own.id)).rejects.toMatchObject({ status: 404 });
  });

  it("flags self-approval when the approver also submitted the customer", async () => {
    const members = await network.listMembers(admin);
    const seller = members.find((member) => member.designation === "SM")!;
    const draft = await customers.createCustomerDraft(admin, draftInput(5, seller.id) as never);
    createdCustomerIds.push(draft.id);
    const fields = await fullInput();
    await customers.submitCustomer(admin, draft.id, { ...draftInput(5, seller.id), ...fields } as never);
    await customers.approveCustomer(admin, draft.id);
    const rows = await db.dbRead<{ auditEvents: Array<{ details: Record<string, unknown> | null }> }>(
      `query($id: String!) { auditEvents(where: { entityId: { eq: $id }, action: { eq: "CUSTOMER_APPROVED" } }) { details } }`,
      { id: draft.id },
    );
    expect(String(rows.auditEvents[0]?.details?.reason ?? "")).toContain("Self-approved");
  }, 60_000);

  it("refuses a manual Customer ID already in use", async () => {
    const first = await createAndSubmit(2);
    const members = await network.listMembers(admin);
    const seller = members.find((member) => member.designation === "SM")!;
    const duplicate = await customers.createCustomerDraft(clerk, draftInput(3, seller.id, { customerNumber: first.submitted.customerNumber, customerIdMode: "manual" }) as never);
    createdCustomerIds.push(duplicate.id);
    const fields = await fullInput();
    await expect(customers.submitCustomer(clerk, duplicate.id, { ...draftInput(3, seller.id), ...fields, customerNumber: first.submitted.customerNumber, customerIdMode: "manual" } as never))
      .rejects.toMatchObject({ status: 422, fields: { customerNumber: "This Customer ID is already in use." } });
  }, 60_000);

  it("sends back, resubmits, rejects and refuses to correct a rejected record", async () => {
    const { draft } = await createAndSubmit(4);
    const sentBack = await customers.sendBackCustomer(admin, draft.id, "Correct the address.");
    expect(sentBack).toMatchObject({ status: "sent_back", reviewReason: "Correct the address." });
    const fields = await fullInput();
    const resubmitted = await customers.submitCustomer(clerk, draft.id, { ...draftInput(4, draft.ownerMemberId), ...fields } as never);
    expect(resubmitted.status).toBe("submitted");
    const rejected = await customers.rejectCustomer(admin, draft.id, "Duplicate person.");
    expect(rejected.status).toBe("rejected");
    await expect(customers.correctCustomer(clerk, draft.id, { ...draftInput(4, draft.ownerMemberId), ...fields } as never, "Fix")).rejects.toMatchObject({ status: 409 });
  }, 60_000);

  it("deletes a rejected application permanently, only for an Administrator, and keeps a data-free audit event", async () => {
    const { draft } = await createAndSubmit(96);
    // Not rejected yet: refused for everyone.
    await expect(customers.deleteRejectedCustomer(admin, draft.id)).rejects.toMatchObject({ status: 409 });
    await customers.rejectCustomer(admin, draft.id, "Duplicate person.");
    // A Clerk has no approve right.
    await expect(customers.deleteRejectedCustomer(clerk, draft.id)).rejects.toMatchObject({ status: 403 });
    await customers.deleteRejectedCustomer(superAdmin, draft.id);
    const records = await import("@/server/repositories/records");
    expect(await records.loadCustomer(draft.id)).toBeNull();
    const rows = await db.dbRead<{ auditEvents: Array<{ details: Record<string, unknown> | null }> }>(
      `query($id: String!) { auditEvents(where: { entityId: { eq: $id }, action: { eq: "CUSTOMER_REJECTED_DELETED" } }) { details } }`,
      { id: draft.id },
    );
    expect(rows.auditEvents).toHaveLength(1);
    expect(JSON.stringify(rows.auditEvents[0].details)).not.toContain("Customer");
    // The earlier audit history of the deleted record is still there.
    const history = await db.dbRead<{ auditEvents: Array<{ action: string }> }>(`query($id: String!) { auditEvents(where: { entityId: { eq: $id } }) { action } }`, { id: draft.id });
    expect(history.auditEvents.map((event) => event.action)).toContain("CUSTOMER_REJECTED");
    await expect(customers.deleteRejectedCustomer(admin, draft.id)).rejects.toMatchObject({ status: 404 });
  }, 60_000);

  it("refuses to delete a rejected application that has a contract, in the service and inside the transaction", async () => {
    const contractsService = await import("@/server/services/contracts");
    const records = await import("@/server/repositories/records");
    const { draft } = await createAndSubmit(95);
    const fields = await fullInput();
    const contract = await contractsService.prepareContract(clerk, { customerId: draft.id, schemeId: fields.paymentSchemeId, productCode: fields.vipPlan, customerAccepted: true, sellerMemberId: draft.ownerMemberId ?? undefined });
    // The same guard text the service sends, run alone: it is what stops a race after the service's own pre-check.
    const guardedDelete = (id: string) => db.dbWrite(`mutation($id: UUID!) @transaction {\n${customers.DELETE_REJECTED_FIELDS}\n}`, { id });
    try {
      await customers.rejectCustomer(admin, draft.id, "Duplicate person.");
      await expect(customers.deleteRejectedCustomer(admin, draft.id)).rejects.toMatchObject({ status: 409, code: "has_contract" });
      await expect(guardedDelete(draft.id)).rejects.toThrow(/HAS_CONTRACT/);
      expect(await records.loadCustomer(draft.id)).not.toBeNull();
      expect((await records.loadContractsOfCustomer(draft.id)).map((item) => item.id)).toContain(contract.id);
    } finally {
      await db.dbWrite(`mutation($id: UUID!) { contract_delete(id: $id) }`, { id: contract.id }).catch(() => undefined);
    }

    // A customer that is not rejected is also kept by the transaction itself.
    const { draft: submitted } = await createAndSubmit(94);
    await expect(guardedDelete(submitted.id)).rejects.toThrow(/NOT_REJECTED/);
    expect(await records.loadCustomer(submitted.id)).not.toBeNull();
  }, 60_000);

  it("exports visible rows and audits the count only", async () => {
    const rows = await customers.exportCustomers(admin, { format: "csv", count: 5000 });
    const visible = await customers.listCustomers(admin, { limit: 5000 });
    expect(rows).toHaveLength(visible.total);
    expect(rows.length).toBeGreaterThan(0);
    const audits = await db.dbRead<{ auditEvents: Array<{ details: Record<string, unknown> }> }>(
      `query { auditEvents(where: { action: { eq: "CUSTOMERS_EXPORTED" } }) { details } }`,
    );
    expect(audits.auditEvents.some((event) => /rows:\d+/.test(JSON.stringify(event.details)))).toBe(true);
    expect(JSON.stringify(audits.auditEvents)).not.toContain("@");
  });

  it("exports only the named customers, chosen before the row cap", async () => {
    const all = await customers.exportCustomers(admin, { format: "csv", count: 5000 });
    const picked = all.slice(-2).map((customer) => customer.id);
    const rows = await customers.exportCustomers(admin, { format: "csv", count: picked.length, ids: picked });
    expect(rows.map((customer) => customer.id).sort()).toEqual([...picked].sort());
  });

  it("stores the ID image privately and serves it only to someone who may see the customer", async () => {
    const members = await network.listMembers(admin);
    const seller = members.find((member) => member.designation === "SM")!;
    const draft = await customers.createCustomerDraft(clerk, draftInput(5, seller.id) as never);
    createdCustomerIds.push(draft.id);
    const uploaded = await customers.uploadCustomerIdImage(clerk, draft.id, PNG, "id.png");
    const raw = await db.dbRead<{ customer: { profile: Record<string, unknown> } }>(`query($id: UUID!) { customer(id: $id) { profile } }`, { id: draft.id });
    expect(raw.customer.profile.identityFile).toMatchObject({ fileId: uploaded.fileId });
    expect(raw.customer.profile).toMatchObject({ firstName: "Test", email: `customer-${suffix}-5@example.com` });
    for (const column of ["id", "displayName", "branchId", "ownerMemberId", "status", "governmentIdImage"]) {
      expect(raw.customer.profile).not.toHaveProperty(column);
    }
    const view = await customers.downloadCustomerIdImage(clerk, draft.id, uploaded.fileId);
    expect(view.bytes.length).toBe(PNG.length);
    expect(view.meta.contentType).toBe("image/png");
    await expect(customers.downloadCustomerIdImage(ost, draft.id, uploaded.fileId)).rejects.toMatchObject({ status: 404 });
  }, 60_000);

  it("shows the downline only a restricted projection", async () => {
    const visible = await customers.listCustomers(svd, { limit: 100 });
    const restricted = visible.items.filter((customer) => customer.restricted);
    expect(restricted.length).toBeGreaterThan(0);
    for (const customer of restricted) {
      expect(customer.email).toBeUndefined();
      expect(customer.mobileNumber).toBeUndefined();
      expect(customer.address).toBeUndefined();
    }
    const own = await customers.listCustomers(ost, { limit: 100 });
    expect(own.items.every((customer) => !customer.restricted)).toBe(true);
  });

  it("gives Finance only the columns of the customer report, and other jobs without Customers nothing", async () => {
    const session = await import("@/app/api/v1/session/route");
    const actorOf = async (id: string) => auth.requireActor(await sessionCookieFor(session.POST, account(id).email, account(id).password));
    const finance = await actorOf("sample-finance");
    const { submitted } = await createAndSubmit(31);
    const [page, office] = await Promise.all([customers.listCustomers(finance, { page: 1, limit: 100 }), customers.listCustomers(admin, { page: 1, limit: 100 })]);
    expect(page.total).toBe(office.total);
    const row = page.items.find((item) => item.id === submitted.id)!;
    expect(row).toMatchObject({ status: "submitted", vipPlan: submitted.vipPlan, restricted: true });
    expect(Object.keys(row).sort()).toEqual(["branchId", "createdAt", "customerNumber", "displayName", "id", "ownerMemberId", "restricted", "status", "vipPlan"]);
    const period = await customers.listCustomers(finance, { limit: 100, from: "2020-01-01", to: "2099-12-31" });
    expect(period.items.every((item) => item.restricted && item.mobileNumber === undefined)).toBe(true);
    expect(period.items.length).toBeGreaterThan(0);
    await expect(customers.listCustomers(finance, { limit: 100 })).rejects.toMatchObject({ status: 403 });
    for (const id of ["sample-hr", "sample-gsd"]) await expect(customers.listCustomers(await actorOf(id), { page: 1, limit: 10 })).rejects.toMatchObject({ status: 403 });
  }, 60_000);

  it("pages and filters the list in SQL with the same totals, scope and one contract link per row", async () => {
    const everything = await customers.listCustomers(admin, { limit: 5000 });
    const drafts = everything.items.filter((customer) => customer.status === "draft");
    const pageOne = await customers.listCustomers(admin, { limit: 3, page: 1 });
    expect(pageOne.total).toBe(everything.total);
    expect(pageOne.items.length).toBe(Math.min(3, everything.total));
    expect(Object.keys("contractLinks" in pageOne ? pageOne.contractLinks : {}).sort()).toEqual(pageOne.items.map((customer) => customer.id).sort());
    const draftPage = await customers.listCustomers(admin, { limit: 5000, page: 1, status: "draft" });
    expect(draftPage.total).toBe(drafts.length);
    expect(draftPage.items.every((customer) => customer.status === "draft")).toBe(true);
    const own = await customers.listCustomers(ost, { limit: 5000, page: 1, status: "open" });
    expect(own.items.every((customer) => customer.ownerMemberId === ost.identity.memberId && (customer.status === "draft" || customer.status === "sent_back"))).toBe(true);
  });

  it("serves the default list from SQL with the same rows, order, totals and counts as the in-memory list", async () => {
    const { reconcileCustomerListColumns } = await import("@/server/services/customer-columns");
    await reconcileCustomerListColumns({ apply: true });
    // Two same-day drafts and one submitted record: same date and status, different ids, plus a rank change through a write.
    const members = await network.listMembers(admin);
    const seller = members.find((member) => member.designation === "SM")!;
    const twins: string[] = [];
    for (const n of [70, 71]) twins.push((await customers.createCustomerDraft(clerk, draftInput(n, seller.id) as never)).id);
    createdCustomerIds.push(...twins);
    createdCustomerIds.push((await createAndSubmit(72)).draft.id);
    expect(await reconcileCustomerListColumns({ apply: false })).toMatchObject({ mismatched: 0 });
    const [firstTwin, secondTwin] = [...twins].sort();
    // Newest first: the draft created later leads while it keeps its creation time.
    // Both times fall on January 1, 1970 in Manila.
    const setCreatedDate = (id: string, profile: { createdAt?: string }) => db.dbWrite(
      "mutation($id: UUID!, $profile: Any!) { customer_update(id: $id, data: { profile: $profile, createdOn: \"1970-01-01\" }) }",
      { id, profile },
    );
    await setCreatedDate(firstTwin, { createdAt: "1969-12-31T16:30:00Z" });
    await setCreatedDate(secondTwin, { createdAt: "1969-12-31T17:00:00Z" });

    const run = async (actor: typeof admin, query: Parameters<typeof customers.listCustomers>[1], sql: boolean) => {
      process.env.AFHOMES_CUSTOMERS_SQL_LIST = sql ? "1" : "0";
      try {
        return await customers.listCustomers(actor, query);
      } finally {
        delete process.env.AFHOMES_CUSTOMERS_SQL_LIST;
      }
    };
    const draftQuery = { limit: 5000, page: 1, status: "draft" };
    const listedTwins = async (sql: boolean) => (await run(admin, draftQuery, sql)).items.map((customer) => customer.id).filter((id) => twins.includes(id));
    expect(await listedTwins(true)).toEqual([secondTwin, firstTwin]);
    expect(await listedTwins(false)).toEqual([secondTwin, firstTwin]);
    const withMember = { ...admin, identity: { ...admin.identity, memberId: seller.id } } as typeof admin;
    const noMember = { ...admin, identity: { ...admin.identity, memberId: null } } as typeof admin;
    for (const actor of [admin, clerk, superAdmin, withMember]) {
      for (const status of [undefined, "draft", "submitted", "open", "holder", "approved", "rejected"]) {
        for (const owner of [undefined, "me" as const]) {
          for (const limit of [1, 3, 7, 100]) {
            const first = await run(actor, { limit, page: 1, status, owner }, false);
            const pages = Math.min(Math.ceil(first.total / limit), 4);
            for (let page = 1; page <= Math.max(pages, 1); page += 1) {
              const query = { limit, page, status, owner };
              expect(await run(actor, query, true)).toEqual(await run(actor, query, false));
            }
          }
        }
      }
    }
    const mine = await run(noMember, { limit: 10, page: 1, owner: "me" }, true);
    expect(mine).toMatchObject({ items: [], total: 0, nextCursor: null, counts: { submitted: 0, draft: 0 } });
    // Backdating the first twin reverses the pair regardless of unrelated drafts.
    await db.dbWrite("mutation($id: UUID!) { customer_update(id: $id, data: { createdOn: \"1969-12-31\", listRank: 9 }) }", { id: firstTwin });
    expect(await reconcileCustomerListColumns({ apply: false })).toMatchObject({ wrongDate: 1, wrongRank: 1, mismatched: 1 });
    expect(await listedTwins(true)).toEqual([secondTwin, firstTwin]);
    expect(await reconcileCustomerListColumns({ apply: true })).toMatchObject({ mismatched: 1, repaired: 1, skipped: 0 });
    expect(await reconcileCustomerListColumns({ apply: false })).toMatchObject({ mismatched: 0 });
    expect(await listedTwins(true)).toEqual([secondTwin, firstTwin]);
  }, 120_000);

  it("accepts a recommender and referrer whose accreditation is current", async () => {
    const members = await network.listMembers(admin);
    const seller = members.find((member) => member.designation === "SM")!;
    const draft = await customers.createCustomerDraft(clerk, draftInput(6, seller.id, { recommenderMemberId: seller.id, referrerMemberId: seller.id }) as never);
    createdCustomerIds.push(draft.id);
  });

  it("lets a seller save a draft whose outside referrer the office recorded, but not name another one", async () => {
    const members = await network.listMembers(admin);
    const [first, second] = members.filter((member) => member.id !== ost.identity.memberId && member.status === "active");
    const seller = ost.identity.memberId!;
    const draft = await customers.createCustomerDraft(ost, draftInput(97, seller) as never);
    createdCustomerIds.push(draft.id);
    const named = (id: string) => draftInput(97, seller, { recommenderMemberId: id, referrerMemberId: id }) as never;
    await expect(customers.updateCustomerDraft(ost, draft.id, named(first.id))).rejects.toMatchObject({ status: 422 });
    await customers.updateCustomerDraft(clerk, draft.id, named(first.id));
    expect((await customers.updateCustomerDraft(ost, draft.id, named(first.id))).referrerMemberId).toBe(first.id);
    await expect(customers.updateCustomerDraft(ost, draft.id, named(second.id))).rejects.toMatchObject({ status: 422 });
  }, 60_000);

  it("issues a yearly RF referral number on submit when the seller is also the referrer", async () => {
    const members = await network.listMembers(admin);
    const seller = members.find((member) => member.designation === "SM")!;
    const fields = await fullInput();
    const same = { recommenderMemberId: seller.id, referrerMemberId: seller.id };
    const first = await customers.createCustomerDraft(clerk, draftInput(80, seller.id, same) as never);
    const second = await customers.createCustomerDraft(clerk, draftInput(81, seller.id, same) as never);
    createdCustomerIds.push(first.id, second.id);
    await expect(customers.submitCustomer(clerk, first.id, { ...draftInput(80, seller.id, same), ...fields } as never))
      .rejects.toMatchObject({ status: 422, fields: { referralDate: expect.stringContaining("date") } });
    await expect(customers.submitCustomer(clerk, first.id, { ...draftInput(80, seller.id, same), ...fields, referralDate: "2999-01-01" } as never))
      .rejects.toMatchObject({ status: 422, fields: { referralDate: expect.stringContaining("later than today") } });
    // Two Clerks submitting at once still get different numbers.
    const [a, b] = await Promise.all([
      customers.submitCustomer(clerk, first.id, { ...draftInput(80, seller.id, same), ...fields, referralDate: "2026-12-01", referralReference: "typed by client" } as never),
      customers.submitCustomer(clerk, second.id, { ...draftInput(81, seller.id, same), ...fields, referralDate: "2026-12-02" } as never),
    ]);
    const year = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }).slice(0, 4);
    expect(a.referralReference).toMatch(new RegExp(`^RF-${year}-\\d{4} · dated 2026-12-01$`));
    expect(b.referralReference).toMatch(new RegExp(`^RF-${year}-\\d{4} · dated 2026-12-02$`));
    expect(a.referralReference!.slice(0, 12)).not.toBe(b.referralReference!.slice(0, 12));
  }, 60_000);

  it("refuses a recommender whose accreditation is pending", async () => {
    const members = await network.listMembers(admin);
    const seller = members.find((member) => member.designation === "SM")!;
    const parent = (await network.listEligibleParents(superAdmin, "SM"))[0]!;
    const pending = await network.createMember(superAdmin, { displayName: `Pending Seller ${suffix}`, designation: "SM", parentId: parent.id });
    createdMemberIds.push(pending.id);
    const issued = await accreditation.issuePendingAccreditation(superAdmin, pending.id);
    createdAccreditationIds.push(issued.id);
    await expect(customers.createCustomerDraft(clerk, draftInput(7, seller.id, { recommenderMemberId: pending.id }) as never))
      .rejects.toMatchObject({ status: 422, fields: { recommenderMemberId: expect.stringContaining("has pending accreditation") } });
  }, 60_000);
});
