"use client";

import { useMemo, useState } from "react";
import { Archive, ExternalLink, Globe, Mountain, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { useExperiences, useSaveExperience, useSetExperiencePublished } from "@/data/experience-queries";
import type { ExperienceInput } from "@/data/contracts/experience-repository";
import type { Experience, ExperienceHighlight, ExperienceStatusTone } from "@/modules/experiences/types";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { FilterBar } from "@/shared/components/modern/filter-bar";
import { FormDialog } from "@/shared/components/modern/form-dialog";
import { QueryState } from "@/shared/components/modern/query-state";
import { DetailActions, type DetailAction } from "@/shared/components/modern/detail-actions";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { RowActionsMenu, type RowActionItem } from "@/shared/components/modern/row-menu";
import { useOperation } from "@/data/business-queries";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { SelectField, TextAreaField, TextField } from "@/shared/forms/modern";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { experienceDialogDescription, experiencePublicationAction, experienceSaveMessage, experienceStateLabel } from "./experience-publication";
import { ReadOpenedRecord, useUnreadRows } from "../notifications/record-read";
import { formatDate } from "@/shared/lib/format-date";
import { matchesSearch } from "@/shared/lib/search";
import { Button } from "@/shared/ui/button";

const TONE_OPTIONS: ReadonlyArray<{ value: ExperienceStatusTone; label: string }> = [
  { value: "live", label: "Open now" },
  { value: "upcoming", label: "Opening soon" },
  { value: "progress", label: "In development" },
];

const toneLabel = (tone: ExperienceStatusTone) => TONE_OPTIONS.find((item) => item.value === tone)?.label ?? tone;

type ExperienceAction = Omit<RowActionItem, "onClick"> & { variant?: DetailAction["variant"]; href?: string; onClick?: () => void };

/** Public website Experiences editor. A new record is a draft; Publish puts it live and Archive hides it without deleting. */
export function ExperiencesPanel({ creating, onCloseCreate }: { creating: boolean; onCloseCreate: () => void }) {
  const experiences = useExperiences();
  const isRowUnread = useUnreadRows("experience");
  const canEdit = useAccessSnapshot().can("experiences", "edit");
  const canConfigure = useOperation("experiences.manage");
  const canManage = canEdit && canConfigure;
  const setPublished = useSetExperiencePublished();
  const { confirmRun, dialog } = useConfirmRun();
  const [editing, setEditing] = useState<Experience | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState("all");

  const visible = useMemo(
    () => (experiences.data ?? []).filter((item) =>
      (stateFilter === "all" || (stateFilter === "published" ? item.published : !item.published))
      && matchesSearch(search, item.title, item.slug, item.category)),
    [experiences.data, search, stateFilter],
  );
  const detail = (experiences.data ?? []).find((item) => item.id === detailId) ?? null;

  const experienceActions = (experience: Experience): ExperienceAction[] => {
    const publication = experiencePublicationAction(experience.published);
    const actions: ExperienceAction[] = [];
    if (canManage) actions.push({ key: "edit", label: "Edit", icon: Pencil, tone: "warning", variant: "warning", onClick: () => { setDetailId(null); setEditing(experience); } });
    // Unpublished pages are hidden from the public site, so they cannot be opened.
    if (experience.published) actions.push({
      key: "public", label: "View Page", icon: ExternalLink, tone: "info", href: `/experiences/${experience.slug}`,
      onClick: () => undefined,
    });
    if (canManage) actions.push({
      key: experience.published ? "archive" : "publish", label: publication.label, icon: experience.published ? Archive : Globe,
      variant: experience.published ? "destructive" : "success", onClick: () => togglePublished(experience),
    });
    return actions;
  };

  const togglePublished = (experience: Experience) => {
    const action = experiencePublicationAction(experience.published);
    confirmRun({
      title: action.confirmTitle(experience.title),
      description: action.description,
      confirmText: action.confirmText,
      danger: experience.published,
      tone: experience.published ? "destructive" : "success",
      action: () => setPublished.mutateAsync({ id: experience.id, published: !experience.published }),
      successTitle: action.successTitle,
      errorTitle: action.errorTitle,
    });
  };

  const columns = useMemo<ColumnDef<Experience, unknown>[]>(
    () => [
      { id: "title", header: "Experience", cell: ({ row }) => <span className="tw:font-semibold">{row.original.title}</span> },
      { id: "address", header: "Page Address", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => `/experiences/${row.original.slug}` },
      { id: "category", header: "Category", meta: { className: "tw:hidden tw:md:table-cell" }, cell: ({ row }) => row.original.category },
      {
        id: "state",
        header: "State",
        cell: ({ row }) => <StatusBadge status={row.original.published ? "published" : "draft"} />,
      },
      { id: "updated", header: "Last Updated", meta: { className: "tw:hidden tw:sm:table-cell" }, cell: ({ row }) => formatDate(row.original.updatedAt.slice(0, 10)) },
    ],
    [],
  );

  return (
    <>
      <QueryState isLoading={experiences.isLoading} error={experiences.error}>
        <FilterBar
          search={search}
          onSearch={setSearch}
          searchLabel="Search experiences" searchPlaceholder="Title, page address or category"
          filters={[{
            label: "State filter",
            value: stateFilter,
            onChange: setStateFilter,
            options: [{ value: "all", label: "All experiences" }, { value: "published", label: "Published" }, { value: "archived", label: experienceStateLabel(false) }],
          }]}
        />
        <DataTable
          data={visible}
          columns={columns}
          isRowUnread={isRowUnread}
          getRowId={(row) => row.id}
          emptyText={(experiences.data ?? []).length === 0 ? "No experiences." : "No experiences match the filters."}
          caption="Public Experiences"
          onRowOpen={(row) => setDetailId(row.id)}
          getRowLabel={(row) => `Open ${row.title}`}
          rowActions={(row) => {
            const actions = experienceActions(row);
            return actions.length ? <RowActionsMenu itemName={row.title} extraItems={actions.map(({ href, ...action }) => ({ ...action, onClick: href ? () => window.open(href, "_blank", "noopener") : action.onClick ?? (() => undefined) }))} /> : undefined;
          }}
        />
      </QueryState>
      <RecordDetailsSheet
        open={detail !== null}
        onClose={() => setDetailId(null)}
        title={detail?.title ?? "Experience"}
        subtitle={detail ? `/experiences/${detail.slug}` : undefined}
        icon={<Mountain />}
        badge={detail ? <StatusBadge status={detail.published ? "published" : "draft"} /> : undefined}
        sections={detail ? [
          {
            title: "Public content",
            content: <ReadOpenedRecord type="experience" id={detail.id} />,
            rows: [
              { label: "Category", value: detail.category },
              { label: "Status", value: `${detail.status} · ${toneLabel(detail.statusTone)}` },
              { label: "Summary", value: detail.summary, wide: true },
              { label: "Overview", value: detail.overview, wide: true },
              { label: "Image", value: detail.image.src, wide: true },
              { label: "Image description", value: detail.image.alt, wide: true },
            ],
          },
          ...(detail.highlights.length > 0 ? [{
            title: "Highlights",
            rows: detail.highlights.map((item) => ({ label: item.title, value: item.text, wide: true })),
          }] : []),
        ] : []}
        history={detail ? [{ key: detail.updatedAt, when: `Last updated ${formatDate(detail.updatedAt.slice(0, 10))}`, text: detail.category }] : []}
        footer={detail ? <DetailActions actions={experienceActions(detail)} /> : undefined}
      />
      {creating || editing ? (
        <ExperienceDialog
          key={editing?.id ?? "new-experience"}
          experience={editing}
          onClose={() => { setEditing(null); onCloseCreate(); }}
        />
      ) : null}
      {dialog}
    </>
  );
}

function ExperienceDialog({ experience, onClose }: { experience: Experience | null; onClose: () => void }) {
  const save = useSaveExperience();
  const [title, setTitle] = useState(experience?.title ?? "");
  const [slug, setSlug] = useState(experience?.slug ?? "");
  const [category, setCategory] = useState(experience?.category ?? "");
  const [summary, setSummary] = useState(experience?.summary ?? "");
  const [status, setStatus] = useState(experience?.status ?? "");
  const [statusTone, setStatusTone] = useState<ExperienceStatusTone>(experience?.statusTone ?? "upcoming");
  const [imageSrc, setImageSrc] = useState(experience?.image.src ?? "");
  const [imageAlt, setImageAlt] = useState(experience?.image.alt ?? "");
  const [overview, setOverview] = useState(experience?.overview ?? "");
  const [highlights, setHighlights] = useState<ExperienceHighlight[]>(experience?.highlights.map((item) => ({ ...item })) ?? []);
  const [error, setError] = useState<string | undefined>();

  const setHighlight = (index: number, patch: Partial<ExperienceHighlight>) => {
    setHighlights((current) => current.map((item, position) => (position === index ? { ...item, ...patch } : item)));
    setError(undefined);
  };

  const submit = async () => {
    const input: ExperienceInput = { title, slug, category, summary, status, statusTone, imageSrc, imageAlt, overview, highlights };
    try {
      const saved = await save.mutateAsync({ id: experience?.id, experience: input });
      toast.success(experienceSaveMessage(experience, saved));
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save.");
    }
  };

  return (
    <FormDialog
      open
      title={experience ? `Edit ${experience.title}` : "New Experience"}
      description={experienceDialogDescription(experience)}
      submitText={experience ? "Save Changes" : "Create Experience"}
      size="lg"
      scrollBody
      pending={save.isPending}
      error={error}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      {experience ? <ReadOpenedRecord type="experience" id={experience.id} /> : null}
      <div className="tw:grid tw:grid-cols-1 tw:gap-4 tw:sm:grid-cols-2">
        <TextField placeholder="Hotspring Resort" label="Title" required value={title} onChange={(value) => { setTitle(value); setError(undefined); }} />
        <TextField
          label="Page address"
          required
          value={slug}
          maxLength={60}
          disabled={experience?.standard}
          onChange={(value) => { setSlug(value); setError(undefined); }}
          hint={experience?.standard ? "The three original destinations keep their address." : "Lowercase words joined by hyphens, for example night-market."}
        />
        <TextField placeholder="Resort" label="Category" required value={category} onChange={(value) => { setCategory(value); setError(undefined); }} hint="For example Resort, Restaurant, Community." />
        <TextField label="Status label" required value={status} onChange={(value) => { setStatus(value); setError(undefined); }} hint="Shown on the public card, for example Now open." />
        <SelectField label="Status tone" required value={statusTone} options={TONE_OPTIONS.map((item) => ({ ...item }))} onChange={(value) => setStatusTone((value || "upcoming") as ExperienceStatusTone)} />
        <TextField label="Image path" required value={imageSrc} onChange={(value) => { setImageSrc(value); setError(undefined); }} hint="A site path such as /images/site/resort/1-masterplan-new.webp." />
        <TextField label="Image description" required value={imageAlt} onChange={(value) => { setImageAlt(value); setError(undefined); }} hint="Read by screen readers." />
      </div>
      <TextAreaField label="Card summary" required maxLength={240} value={summary} onChange={(value) => { setSummary(value); setError(undefined); }} hint="One or two sentences shown on the public card." />
      {experience?.standard ? (
        <p className="tw:rounded-lg tw:border tw:border-border tw:bg-muted/40 tw:p-3 tw:text-sm tw:text-muted-foreground">
          The designed page keeps its overview and highlights; only newly added experiences edit those fields.
        </p>
      ) : (
        <>
          <TextAreaField label="Overview" required maxLength={600} value={overview} onChange={(value) => { setOverview(value); setError(undefined); }} hint="The welcome paragraph on its own page." />
          <fieldset className="tw:flex tw:flex-col tw:gap-3">
            <legend className="tw:mb-3 tw:text-sm tw:font-medium">Highlights</legend>
            {highlights.map((item, index) => (
              <div key={index} className="tw:grid tw:grid-cols-1 tw:gap-2 tw:rounded-lg tw:border tw:border-border tw:p-3 tw:sm:grid-cols-[1fr_2fr_auto] tw:sm:items-start">
                <TextField label="Highlight title" value={item.title} onChange={(value) => setHighlight(index, { title: value })} />
                <TextAreaField label="Highlight text" maxLength={400} value={item.text} onChange={(value) => setHighlight(index, { text: value })} />
                <Button
                  type="button"
                  variant="outline"
                  className="tw:min-h-11 tw:sm:min-h-8"
                  onClick={() => setHighlights((current) => current.filter((_, position) => position !== index))}
                >
                  Remove
                </Button>
              </div>
            ))}
            {highlights.length < 6 ? (
              <div>
                <Button type="button" variant="outline" className="tw:min-h-11 tw:sm:min-h-8" onClick={() => setHighlights((current) => [...current, { title: "", text: "" }])}>
                  <Plus aria-hidden="true" /> Add highlight
                </Button>
              </div>
            ) : null}
          </fieldset>
        </>
      )}
    </FormDialog>
  );
}
