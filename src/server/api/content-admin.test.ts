// @vitest-environment node
// Settings content writes (reference lists, outlets, experiences) on the disposable emulators.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { call, configureEmulatorEnv, emulatorsUp, sessionCookieFor } from "@/server/testing/emulator";

configureEmulatorEnv();
const up = await emulatorsUp();
const { account } = await import("@/server/testing/sample-accounts");

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

describe.skipIf(!up)("settings content writes (emulators)", () => {
  let routes: Record<string, Record<string, any>>; // eslint-disable-line @typescript-eslint/no-explicit-any
  let db: typeof import("@/server/db");
  let adminCookie = "";
  let ostCookie = "";
  const suffix = Date.now();
  const categoryLabel = `QA1202 Category ${suffix}`;
  const experienceSlug = `qa1202-experience-${suffix}`;
  let categoryId = "";
  let outletId = "";

  beforeAll(async () => {
    const session = await import("@/app/api/v1/session/route");
    db = await import("@/server/db");
    routes = {
      referenceLists: await import("@/app/api/v1/reference-lists/route"),
      referenceList: await import("@/app/api/v1/reference-lists/[id]/route"),
      referenceDeactivate: await import("@/app/api/v1/reference-lists/[id]/deactivate/route"),
      referenceDelete: await import("@/app/api/v1/reference-lists/[id]/delete/route"),
      outlets: await import("@/app/api/v1/outlets/route"),
      outlet: await import("@/app/api/v1/outlets/[id]/route"),
      outletDelete: await import("@/app/api/v1/outlets/[id]/delete/route"),
      experiences: await import("@/app/api/v1/experiences/route"),
      experience: await import("@/app/api/v1/experiences/[id]/route"),
      experiencePublish: await import("@/app/api/v1/experiences/[id]/publish/route"),
      publicExperiences: await import("@/app/api/v1/public/experiences/route"),
    };
    adminCookie = await sessionCookieFor(session.POST, account("sample-admin").email, account("sample-admin").password);
    ostCookie = await sessionCookieFor(session.POST, account("sample-ost").email, account("sample-ost").password);
  }, 60_000);

  afterAll(async () => {
    if (categoryId) await db.dbWrite(`mutation($k: String!) { referenceEntry_deleteMany(where: { key: { eq: $k } }) }`, { k: categoryId }).catch(() => undefined);
    await db.dbWrite(`mutation($k: String!) { experience_deleteMany(where: { key: { eq: $k } }) }`, { k: `experience-${experienceSlug}` }).catch(() => undefined);
    if (outletId) await db.dbWrite(`mutation($k: String!) { outlet_deleteMany(where: { key: { eq: $k } }) }`, { k: outletId }).catch(() => undefined);
  });

  it("stores a government ID type by its name, and refuses the same name again", async () => {
    const label = `QA1223 ID-Type ${suffix}`;
    const add = () => call(routes.referenceLists.POST as never, { path: "/api/v1/reference-lists", method: "POST", cookie: adminCookie, body: { list: "gov-id-type", label } });
    const created = await add();
    try {
      expect(created.status).toBe(201);
      expect(created.body.entry).toMatchObject({ value: label, label });
      expect((await add()).status).toBe(409);
    } finally {
      if (created.body.entry) await db.dbWrite(`mutation($k: String!) { referenceEntry_deleteMany(where: { key: { eq: $k } }) }`, { k: created.body.entry.id });
    }
  });

  it("creates, edits, deactivates and deletes an unused reference entry", async () => {
    const created = await call(routes.referenceLists.POST as never, { path: "/api/v1/reference-lists", method: "POST", cookie: adminCookie, body: { list: "program-category", label: categoryLabel } });
    expect(created.status).toBe(201);
    categoryId = created.body.entry.id;
    expect(created.body.entry).toMatchObject({ label: categoryLabel, status: "active", inUse: false });

    const duplicate = await call(routes.referenceLists.POST as never, { path: "/api/v1/reference-lists", method: "POST", cookie: adminCookie, body: { list: "program-category", label: categoryLabel } });
    expect(duplicate.status).toBe(409);

    const edited = await call(routes.referenceList.POST as never, { path: `/api/v1/reference-lists/${categoryId}`, method: "POST", params: { id: categoryId }, cookie: adminCookie, body: { label: `${categoryLabel} Updated` } });
    expect(edited.status).toBe(200);
    expect(edited.body.entry.label).toBe(`${categoryLabel} Updated`);

    const deactivated = await call(routes.referenceDeactivate.POST as never, { path: `/api/v1/reference-lists/${categoryId}/deactivate`, method: "POST", params: { id: categoryId }, cookie: adminCookie });
    expect(deactivated.body.entry.status).toBe("inactive");

    const removed = await call(routes.referenceDelete.POST as never, { path: `/api/v1/reference-lists/${categoryId}/delete`, method: "POST", params: { id: categoryId }, cookie: adminCookie });
    expect(removed.status).toBe(200);
    categoryId = "";
  });

  it("refuses an unauthorized writer", async () => {
    const denied = await call(routes.referenceLists.POST as never, { path: "/api/v1/reference-lists", method: "POST", cookie: ostCookie, body: { list: "program-category", label: "QA1202 Denied" } });
    expect(denied.status).toBe(403);
  });

  it("creates an outlet and refuses a duplicate name", async () => {
    const name = `QA1202 Outlet ${suffix}`;
    const created = await call(routes.outlets.POST as never, { path: "/api/v1/outlets", method: "POST", cookie: adminCookie, body: { name, type: "shop" } });
    expect(created.status).toBe(201);
    const duplicate = await call(routes.outlets.POST as never, { path: "/api/v1/outlets", method: "POST", cookie: adminCookie, body: { name, type: "shop" } });
    expect(duplicate.status).toBe(409);
    const id = created.body.outlet.id;
    outletId = id;
    const edited = await call(routes.outlet.POST as never, { path: `/api/v1/outlets/${id}`, method: "POST", params: { id }, cookie: adminCookie, body: { status: "inactive" } });
    expect(edited.body.outlet.status).toBe("inactive");
    const removed = await call(routes.outletDelete.POST as never, { path: `/api/v1/outlets/${id}/delete`, method: "POST", params: { id }, cookie: adminCookie });
    expect(removed.status).toBe(200);
    outletId = "";
  });

  it("publishes and archives an experience, and the public read follows", async () => {
    const body = {
      title: "QA1202 Experience", slug: experienceSlug, category: "QA", summary: "QA1202 summary.",
      status: "Opening soon", statusTone: "upcoming", imageSrc: "/images/logo.png", imageAlt: "QA image",
      overview: "QA1202 overview for the new experience.", highlights: [{ title: "QA", text: "QA highlight." }],
    };
    const created = await call(routes.experiences.POST as never, { path: "/api/v1/experiences", method: "POST", cookie: adminCookie, body });
    expect(created.status).toBe(201);
    const id = created.body.experience.id;
    const before = (await call(routes.publicExperiences.GET as never, { path: "/api/v1/public/experiences" })).body.items as Json[];
    expect(before.map((item) => item.slug)).not.toContain(experienceSlug);

    const published = await call(routes.experiencePublish.POST as never, { path: `/api/v1/experiences/${id}/publish`, method: "POST", params: { id }, cookie: adminCookie, body: { published: true } });
    expect(published.body.experience.published).toBe(true);
    const after = (await call(routes.publicExperiences.GET as never, { path: "/api/v1/public/experiences" })).body.items as Json[];
    expect(after.map((item) => item.slug)).toContain(experienceSlug);

    const duplicate = await call(routes.experiences.POST as never, { path: "/api/v1/experiences", method: "POST", cookie: adminCookie, body });
    expect(duplicate.status).toBe(409);

    const archived = await call(routes.experiencePublish.POST as never, { path: `/api/v1/experiences/${id}/publish`, method: "POST", params: { id }, cookie: adminCookie, body: { published: false } });
    expect(archived.body.experience.published).toBe(false);
    const final = (await call(routes.publicExperiences.GET as never, { path: "/api/v1/public/experiences" })).body.items as Json[];
    expect(final.map((item) => item.slug)).not.toContain(experienceSlug);
  });
});
