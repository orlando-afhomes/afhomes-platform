import "server-only";
import type { Actor } from "@/server/auth/actor";
import { requireOperation } from "@/server/auth/authorize";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import type { Experience } from "@/modules/experiences/types";
import { EXPERIENCE_STATUS_TONES } from "@/modules/experiences/types";
import { OUTLET_TYPES, REFERENCE_LISTS, slugify, type ListEntryStatus, type Outlet, type OutletType, type ReferenceEntry, type ReferenceListId } from "@/modules/settings/lists";
import type { ExperienceInput } from "@/data/contracts/experience-repository";
import type { OutletView } from "@/data/contracts/outlet-repository";
import type { ReferenceEntryView } from "@/data/contracts/reference-list-repository";
import { loadExperiences, loadOutlets, loadReferenceEntries } from "@/server/repositories/content";
import { conflict, invalid, newId, notFound, nowIso, transact } from "@/server/services/common";
import { listAll } from "@/server/db";

const LIST_MODULE = "vip-products" as const;
const EXPERIENCE_MODULE = "experiences" as const;

/** The three designed destinations keep their fixed routes; no new record may take their slug. */
const RESERVED_STANDARD_SLUGS = new Set(["hotspring-ecofarm-resort", "smart-wellness-hotel", "alm-japanese-restaurant"]);

const isReferenceList = (value: string): value is ReferenceListId => REFERENCE_LISTS.some((item) => item.id === value);
const isOutletType = (value: string): value is OutletType => OUTLET_TYPES.some((item) => item.value === value);
const cleanLabel = (value: string) => value.trim().replace(/\s+/g, " ");

/** One read of every table that can hold a reference value, so the list is not scanned per row. */
async function referenceUsageChecker(): Promise<(entry: ReferenceEntry) => boolean> {
  const [payments, members, customers, staff, registrations] = await Promise.all([
    listAll<{ details: { bankId?: string } | null }>("payments", "details"),
    listAll<{ details: unknown }>("members", "details"),
    listAll<{ profile: unknown }>("customers", "profile"),
    listAll<{ profile: unknown }>("staffMembers", "profile"),
    listAll<{ applicant: unknown; completion: unknown }>("registrationApplications", "applicant completion"),
  ]);
  const bankIds = new Set(payments.map((row) => row.details?.bankId).filter((id): id is string => Boolean(id)));
  const blobs = [...members, ...customers, ...staff, ...registrations].map((row) => JSON.stringify(row));
  return (entry) => entry.list === "bank"
    ? bankIds.has(entry.value)
    : blobs.some((blob) => blob.includes(JSON.stringify(entry.value)));
}

async function referenceUsage(entry: ReferenceEntry): Promise<boolean> {
  return (await referenceUsageChecker())(entry);
}

async function outletUsageChecker(): Promise<(outlet: Outlet) => boolean> {
  const spends = await listAll<{ venue: { key: string } | null }>("resortSpends", "venue { key }");
  const keys = new Set(spends.map((row) => row.venue?.key).filter((key): key is string => Boolean(key)));
  return (outlet) => keys.has(outlet.id);
}

async function outletUsage(outlet: Outlet): Promise<boolean> {
  return (await outletUsageChecker())(outlet);
}

export async function listReferenceEntryViews(): Promise<ReferenceEntryView[]> {
  const [entries, used] = await Promise.all([loadReferenceEntries(), referenceUsageChecker()]);
  return entries.map((entry) => ({ ...entry, inUse: used(entry) }));
}

export async function listOutletViews(): Promise<OutletView[]> {
  const [outlets, used] = await Promise.all([loadOutlets(), outletUsageChecker()]);
  return outlets.map((outlet) => ({ ...outlet, inUse: used(outlet) }));
}

export async function createReferenceEntry(actor: Actor, input: { list: string; label: string }): Promise<ReferenceEntryView> {
  requireOperation(actor, "settings.lists.manage");
  if (!isReferenceList(input.list)) throw invalid("Choose a reference list.");
  const label = cleanLabel(input.label);
  if (!label) throw invalid("Enter the entry name.", { label: "Enter the entry name." });
  if (label.length > 80) throw invalid("The entry name must be 80 characters or fewer.", { label: "The entry name must be 80 characters or fewer." });
  const entries = await loadReferenceEntries();
  const listEntries = entries.filter((item) => item.list === input.list);
  if (listEntries.some((item) => item.label.toLowerCase() === label.toLowerCase() || item.value === slugify(label))) {
    throw conflict("reference_exists", "An entry with this name already exists.");
  }
  const sortOrder = Math.max(0, ...listEntries.map((item) => item.sortOrder)) + 1;
  const key = `ref-${input.list}-${slugify(label) || newId().slice(0, 8)}`;
  const row: ReferenceEntry = { id: key, list: input.list, value: slugify(label), label, status: "active", sortOrder };
  await transact(actor, {
    variableDefinitions: "$d: ReferenceEntry_Data!",
    fields: "entry: referenceEntry_insert(data: $d)",
    variables: { d: { id: newId(), key, list: row.list, value: row.value, label: row.label, status: row.status, sortOrder: row.sortOrder } },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.REFERENCE_ENTRY_CREATED, entityType: "reference-entry", entityId: row.id, details: { module: LIST_MODULE, newValue: row.label } }],
  });
  return { ...row, inUse: false };
}

export async function updateReferenceEntry(actor: Actor, id: string, input: { label?: string; status?: ListEntryStatus }): Promise<ReferenceEntryView> {
  requireOperation(actor, "settings.lists.manage");
  const entries = await loadReferenceEntries();
  const entry = entries.find((item) => item.id === id);
  if (!entry) throw notFound("Reference entry");
  if (input.status !== undefined && input.status !== "active" && input.status !== "inactive") throw invalid("The status must be active or inactive.");
  const label = input.label === undefined ? entry.label : cleanLabel(input.label);
  if (!label) throw invalid("Enter the entry name.", { label: "Enter the entry name." });
  if (entries.some((item) => item.id !== id && item.list === entry.list && item.label.toLowerCase() === label.toLowerCase())) {
    throw conflict("reference_exists", "An entry with this name already exists.");
  }
  const status = input.status ?? entry.status;
  await transact(actor, {
    variableDefinitions: "$key: String!, $label: String!, $status: String!",
    fields: "entry: referenceEntry_updateMany(where: { key: { eq: $key } }, data: { label: $label, status: $status })",
    variables: { key: id, label, status },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.REFERENCE_ENTRY_UPDATED, entityType: "reference-entry", entityId: id, details: { module: LIST_MODULE, previousValue: entry.label, newValue: label, reason: `Status: ${status}` } }],
  });
  return { ...entry, label, status, inUse: await referenceUsage(entry) };
}

export async function deactivateReferenceEntry(actor: Actor, id: string): Promise<ReferenceEntryView> {
  return updateReferenceEntry(actor, id, { status: "inactive" });
}

export async function deleteReferenceEntry(actor: Actor, id: string): Promise<void> {
  requireOperation(actor, "settings.lists.manage");
  const entries = await loadReferenceEntries();
  const entry = entries.find((item) => item.id === id);
  if (!entry) throw notFound("Reference entry");
  if (await referenceUsage(entry)) throw conflict("reference_in_use", "A saved record uses this entry. Deactivate it instead of deleting it.");
  await transact(actor, {
    variableDefinitions: "$key: String!",
    fields: "entry: referenceEntry_deleteMany(where: { key: { eq: $key } })",
    variables: { key: id },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.REFERENCE_ENTRY_DELETED, entityType: "reference-entry", entityId: id, details: { module: LIST_MODULE, previousValue: entry.label } }],
  });
}

export async function createOutlet(actor: Actor, input: { name: string; type: string }): Promise<OutletView> {
  requireOperation(actor, "settings.lists.manage");
  const name = cleanLabel(input.name);
  if (!name) throw invalid("Enter the outlet name.", { name: "Enter the outlet name." });
  if (!isOutletType(input.type)) throw invalid("Choose the outlet type.");
  const outlets = await loadOutlets();
  if (outlets.some((item) => item.name.toLowerCase() === name.toLowerCase())) throw conflict("outlet_exists", "An outlet with this name already exists.");
  const key = `outlet-${slugify(name) || newId().slice(0, 8)}`;
  const row: Outlet = { id: key, name, type: input.type, status: "active", sample: false };
  await transact(actor, {
    variableDefinitions: "$d: Outlet_Data!",
    fields: "outlet: outlet_insert(data: $d)",
    variables: { d: { id: newId(), key, name, type: row.type, status: row.status, sample: row.sample } },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.OUTLET_CREATED, entityType: "outlet", entityId: key, details: { module: LIST_MODULE, newValue: name } }],
  });
  return { ...row, inUse: false };
}

export async function updateOutlet(actor: Actor, id: string, input: { name?: string; type?: string; status?: ListEntryStatus }): Promise<OutletView> {
  requireOperation(actor, "settings.lists.manage");
  const outlets = await loadOutlets();
  const outlet = outlets.find((item) => item.id === id);
  if (!outlet) throw notFound("Outlet");
  if (input.status !== undefined && input.status !== "active" && input.status !== "inactive") throw invalid("The status must be active or inactive.");
  if (input.type !== undefined && !isOutletType(input.type)) throw invalid("Choose the outlet type.");
  const name = input.name === undefined ? outlet.name : cleanLabel(input.name);
  if (!name) throw invalid("Enter the outlet name.", { name: "Enter the outlet name." });
  if (outlets.some((item) => item.id !== id && item.name.toLowerCase() === name.toLowerCase())) throw conflict("outlet_exists", "An outlet with this name already exists.");
  const next = { name, type: input.type ?? outlet.type, status: input.status ?? outlet.status };
  await transact(actor, {
    variableDefinitions: "$key: String!, $name: String!, $type: String!, $status: String!",
    fields: "outlet: outlet_updateMany(where: { key: { eq: $key } }, data: { name: $name, type: $type, status: $status })",
    variables: { key: id, name: next.name, type: next.type, status: next.status },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.OUTLET_UPDATED, entityType: "outlet", entityId: id, details: { module: LIST_MODULE, previousValue: outlet.name, newValue: next.name, reason: `Status: ${next.status}` } }],
  });
  return { ...outlet, ...next, inUse: await outletUsage(outlet) };
}

export async function deactivateOutlet(actor: Actor, id: string): Promise<OutletView> {
  return updateOutlet(actor, id, { status: "inactive" });
}

export async function deleteOutlet(actor: Actor, id: string): Promise<void> {
  requireOperation(actor, "settings.lists.manage");
  const outlets = await loadOutlets();
  const outlet = outlets.find((item) => item.id === id);
  if (!outlet) throw notFound("Outlet");
  if (await outletUsage(outlet)) throw conflict("outlet_in_use", "A saved record uses this outlet. Deactivate it instead of deleting it.");
  await transact(actor, {
    variableDefinitions: "$key: String!",
    fields: "outlet: outlet_deleteMany(where: { key: { eq: $key } })",
    variables: { key: id },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.OUTLET_DELETED, entityType: "outlet", entityId: id, details: { module: LIST_MODULE, previousValue: outlet.name } }],
  });
}

function experienceProblem(input: ExperienceInput, existing: Experience[], selfSlug?: string): string | null {
  const title = input.title.trim();
  const slug = input.slug.trim().toLowerCase();
  if (!title) return "Enter the experience title.";
  if (title.length > 120) return "The title must be 120 characters or fewer.";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return "The page address must be lowercase words joined by hyphens, for example night-market.";
  if (slug.length > 60) return "The page address must be 60 characters or fewer.";
  if (RESERVED_STANDARD_SLUGS.has(slug) && slug !== selfSlug) return "This page address belongs to a standard experience.";
  if (existing.some((item) => item.slug === slug && item.slug !== selfSlug)) return "Another experience already uses this page address.";
  if (!input.summary.trim() || input.summary.length > 240) return "Enter a summary of 240 characters or fewer.";
  if (!input.overview.trim() || input.overview.length > 600) return "Enter an overview of 600 characters or fewer.";
  if (!input.imageSrc.trim()) return "Enter the image path.";
  if (!input.imageAlt.trim()) return "Enter the image description.";
  if (!EXPERIENCE_STATUS_TONES.includes(input.statusTone)) return "Choose a valid status tone.";
  if (!Array.isArray(input.highlights) || input.highlights.some((item) => !item.title?.trim() || !item.text?.trim())) return "Every highlight needs a title and text.";
  return null;
}

const experienceRow = (input: ExperienceInput, existing: Experience | null, published: boolean): Experience => ({
  id: existing?.id ?? newId(),
  slug: input.slug.trim().toLowerCase(),
  title: input.title.trim(),
  category: input.category.trim(),
  summary: input.summary.trim(),
  status: input.status.trim(),
  statusTone: input.statusTone,
  image: { src: input.imageSrc.trim(), alt: input.imageAlt.trim() },
  overview: input.overview.trim(),
  highlights: input.highlights.map((item) => ({ title: item.title.trim(), text: item.text.trim() })),
  standard: existing?.standard ?? false,
  published,
  createdAt: existing?.createdAt ?? nowIso(),
  updatedAt: nowIso(),
});

export async function createExperience(actor: Actor, input: ExperienceInput): Promise<Experience> {
  requireOperation(actor, "experiences.manage");
  const existing = await loadExperiences();
  const slug = input.slug.trim().toLowerCase();
  if (existing.some((item) => item.slug === slug)) throw conflict("experience_exists", "Another experience already uses this page address.");
  const problem = experienceProblem(input, existing);
  if (problem) throw invalid(problem);
  const row = experienceRow(input, null, false);
  row.id = `experience-${row.slug}`;
  await transact(actor, {
    variableDefinitions: "$d: Experience_Data!",
    fields: "experience: experience_insert(data: $d)",
    variables: { d: { id: newId(), key: row.id, slug: row.slug, title: row.title, category: row.category, summary: row.summary, status: row.status, statusTone: row.statusTone, image: row.image, overview: row.overview, highlights: row.highlights, standard: row.standard, published: row.published, createdAt: row.createdAt, updatedAt: row.updatedAt } },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.EXPERIENCE_CREATED, entityType: "experience", entityId: row.id, details: { module: EXPERIENCE_MODULE, newValue: row.title } }],
  });
  return row;
}

export async function updateExperience(actor: Actor, id: string, input: ExperienceInput): Promise<Experience> {
  requireOperation(actor, "experiences.manage");
  const existing = await loadExperiences();
  const current = existing.find((item) => item.id === id);
  if (!current) throw notFound("Experience");
  const slug = input.slug.trim().toLowerCase();
  if (existing.some((item) => item.slug === slug && item.id !== current.id)) throw conflict("experience_exists", "Another experience already uses this page address.");
  const problem = experienceProblem(input, existing, current.slug);
  if (problem) throw invalid(problem);
  if (current.standard && input.slug.trim().toLowerCase() !== current.slug) throw invalid("A standard experience keeps its page address.");
  const row = experienceRow(input, current, current.published);
  await transact(actor, {
    variableDefinitions: "$key: String!, $d: Experience_Data!",
    fields: "experience: experience_updateMany(where: { key: { eq: $key } }, data: $d)",
    variables: { key: current.id, d: { slug: row.slug, title: row.title, category: row.category, summary: row.summary, status: row.status, statusTone: row.statusTone, image: row.image, overview: row.overview, highlights: row.highlights, published: row.published, updatedAt: row.updatedAt } },
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.EXPERIENCE_UPDATED, entityType: "experience", entityId: id, details: { module: EXPERIENCE_MODULE, previousValue: current.title, newValue: row.title } }],
  });
  return row;
}

export async function setExperiencePublished(actor: Actor, id: string, published: boolean): Promise<Experience> {
  requireOperation(actor, "experiences.manage");
  const existing = await loadExperiences();
  const current = existing.find((item) => item.id === id);
  if (!current) throw notFound("Experience");
  const updatedAt = nowIso();
  await transact(actor, {
    variableDefinitions: "$key: String!, $published: Boolean!, $updatedAt: String!",
    fields: "experience: experience_updateMany(where: { key: { eq: $key } }, data: { published: $published, updatedAt: $updatedAt })",
    variables: { key: current.id, published, updatedAt },
    audit: [{ action: published ? BUSINESS_AUDIT_ACTIONS.EXPERIENCE_RESTORED : BUSINESS_AUDIT_ACTIONS.EXPERIENCE_ARCHIVED, entityType: "experience", entityId: id, details: { module: EXPERIENCE_MODULE, newValue: published ? "published" : "archived" } }],
  });
  return { ...current, published, updatedAt };
}

export async function listPublishedExperiences(): Promise<Experience[]> {
  return (await loadExperiences()).filter((item) => item.published);
}

export async function getPublishedExperience(slug: string): Promise<Experience | null> {
  return (await loadExperiences()).find((item) => item.published && item.slug === slug) ?? null;
}
