"use client";

import { ReadOpenedRecord } from "../notifications/record-read";

import { EMPTY } from "@/shared/lib/empty-value";
import { useId, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, BadgeCheck, Briefcase, CalendarDays, FileText, History, Home, Layers, MapPin, Network, Phone, User, Users } from "lucide-react";
import type { OrgMember } from "@/modules/organization/types";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { useMembers, useSalesNetworkMemberByKey, useMemberAccreditations, useSeatVacancies, useChangeSalesNetworkMemberStatus, useDeleteSalesNetworkMember, useIssuePendingAccreditation, useRenewAccreditation } from "@/data/queries";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { getDescendantIds } from "@/modules/identity/record-scope";
import { useProducts, useAccounts } from "@/data/queries";
import { buildAuthorizedGenealogyTree } from "@/modules/sales-network/genealogy";
import { resolveEffectiveAccreditationEligibility, getCurrentAccreditationRecord, canReaccreditSeller, hasAmbiguousAccreditation } from "@/modules/accreditation/eligibility";
import { ACCREDITATION_REMINDER_LABELS, getAccreditationReminder, manilaToday } from "@/modules/accreditation/dates";
import { findOpenVacancy, openVacancyStartByMember } from "@/modules/sales-network/vacancy";
import { aaDisplay, designationLabel, resolveAccreditationDisplay, teamDisplayName } from "@/modules/sales-network/display";
import { programCategoryLabel } from "@/modules/sales-network/accredited-seller";
import { useProgramCategoryLabels } from "@/data/settings-queries";
import { maskGovIdNumber } from "@/shared/forms";
import { formatDate } from "@/shared/lib/format-date";
import { PageContainer } from "@/shared/components/modern/page-container";
import { PageHeader } from "@/shared/components/modern/page-header";
import { InfoGrid, InfoItem } from "@/shared/components/modern/info-grid";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/ui/avatar";
import { Button, buttonVariants } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { Card } from "@/shared/ui/card";
import { AdminPage, AdminSection, AdminSectionHeading, DetailHero } from "@/shared/components/admin";
import { AdminTabs, type AdminTabItem } from "@/shared/components/admin/admin-tabs";
import { DetailSkeleton } from "@/shared/components/modern/skeletons";
import { ErrorState } from "@/shared/components/modern/error-state";
import { DataTable, type ColumnDef } from "@/shared/components/modern/data-table";
import { RecordDetailsSheet } from "@/shared/components/modern/record-sheet";
import { ConfirmDialog } from "@/shared/components/modern/confirm-dialog";
import { useConfirmRun } from "@/shared/components/modern/use-confirm";
import { DetailActions } from "@/shared/components/modern/detail-actions";
import { NoticeDialog } from "@/shared/components/modern/confirm-dialog";
import { PurgeDialog, usePurgeSelection } from "../components/purge-button";
import { buildMemberMenuProps, resolveRenewTarget, memberDeleteBlock, memberDeleteConfirmation, memberRenewalConfirmation } from "../actions/sales-network";
import { SalesNetworkMemberDialogs } from "./member-dialogs";
import { toast } from "sonner";
import { notify } from "@/shared/components/modern/app-toaster";
import { AccreditationEligibilityTag } from "../components/accreditation-status";
import { AccreditationChangeHost, type AccreditationChangeTarget } from "../components/status-action";
import { AccreditationRenewAction } from "../components/accreditation-renew";
import { AccreditationDateCorrectionAction } from "../components/accreditation-date";
import { AccreditationLifecycleActions } from "../components/accreditation-lifecycle";
import { FillSeatAction } from "../components/fill-seat";
import { useSellerReset } from "../components/seller-reset";
import { ACCREDITATION_ROW_BUTTON, AccreditationActionList, AccreditationActionRow } from "../components/accreditation-row";
import { AccreditedSellerDialog } from "./seller-dialog";
import { DesignationBadge } from "@/shared/components/business/designation-badge";
import { GenealogyTree } from "./sales-genealogy";
import { humanize } from "@/shared/lib/humanize";

function collectKeys(nodes: ReturnType<typeof buildAuthorizedGenealogyTree>): string[] {
  const keys: string[] = [];
  const visit = (items: typeof nodes) => {
    for (const item of items) {
      keys.push(item.key);
      visit(item.children);
    }
  };
  visit(nodes);
  return keys;
}

export function SalesNetworkMemberDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const { identity } = useDevIdentity();
  const access = useAccessSnapshot();
  const [tab, setTab] = useState<string>("overview");
  // The product names (VIP card level, Profile tab) and the account names (History tab) are read only when that tab is opened.
  const productsQuery = useProducts({ enabled: tab === "profile" });
  const accountsQuery = useAccounts({ enabled: tab === "history" });
  const memberQuery = useSalesNetworkMemberByKey(id);
  const membersQuery = useMembers();
  const accreditationsQuery = useMemberAccreditations(memberQuery.data?.id ?? "");
  const vacanciesQuery = useSeatVacancies();
  const programCategoryLabels = useProgramCategoryLabels();

  const member = memberQuery.data ?? null;
  const members = useMemo<OrgMember[]>(() => membersQuery.data ?? [], [membersQuery.data]);
  const accreditations = accreditationsQuery.data ?? [];
  const currentAccreditation = getCurrentAccreditationRecord(accreditations);
  const ambiguousAccreditation = hasAmbiguousAccreditation(accreditations);
  const eligibility = member ? resolveEffectiveAccreditationEligibility(member, accreditations, manilaToday()) : null;
  const reminder = getAccreditationReminder(currentAccreditation?.expiryDate ?? null, manilaToday());
  const vacantSince = useMemo(() => openVacancyStartByMember(vacanciesQuery.data ?? []), [vacanciesQuery.data]);
  const openVacancy = member ? findOpenVacancy(vacanciesQuery.data ?? [], member.id) : null;
  const canRenew = identity.status === "active" && identity.roles.some((role) => role === "super_admin" || role === "admin");
  const canManage = access.can("sales-network-members", "edit");
  const canTransfer = access.can("sales-network-members", "edit");
  const canChangeStatus = access.can("sales-network-members", "delete");
  const isAdmin = identity.roles.some((role) => role === "super_admin" || role === "admin");
  const canDelete = isAdmin && identity.status === "active";
  const canPurge = usePurgeSelection();
  const canEditAccreditation = identity.status === "active" && identity.roles.some((role) => role === "super_admin" || role === "admin");
  const canReaccredit = Boolean(
    member
    && identity.status === "active"
    && isAdmin
    && access.can("sales-network-members", "create")
    && canReaccreditSeller(currentAccreditation, manilaToday()),
  );
  const { confirmRun, dialog: confirmDialog } = useConfirmRun();
  const { canReset, resetPassword, resetNotice } = useSellerReset(confirmRun);
  const { mutateAsync: changeStatus } = useChangeSalesNetworkMemberStatus();
  const { mutateAsync: deleteMember } = useDeleteSalesNetworkMember();
  const router = useRouter();
  const issuePending = useIssuePendingAccreditation();
  const renewAccreditation = useRenewAccreditation();
  const [editOpen, setEditOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [accreditOpen, setAccreditOpen] = useState(false);
  const [reaccreditOpen, setReaccreditOpen] = useState(false);
  const [accreditationChange, setAccreditationChange] = useState<AccreditationChangeTarget | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [renewOpen, setRenewOpen] = useState(false);
  const directDownline = member ? members.filter((item) => item.parentId === member.id) : [];
  const parent = member?.parentId ? members.find((item) => item.id === member.parentId) : undefined;
  const downlineTree = useMemo(() => {
    if (!member) return [];
    const descendantIds = getDescendantIds(member.id, members);
    const ids = new Set<string>([member.id, ...descendantIds]);
    // The whole member list is passed so each person's Team Name still comes from the real root above this branch.
    return buildAuthorizedGenealogyTree(members, ids).map((root) => ({ ...root, restrictedParent: false }));
  }, [member, members]);
  // The downline is fully expanded by default; the user can collapse branches.
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [historyKey, setHistoryKey] = useState<string | null>(null);
  const tabPrefix = useId();
  const historyDetail = historyKey ? (member?.parentHistory ?? []).find((item) => `${item.changedAt}-${item.operation}-${item.actorId}` === historyKey) ?? null : null;
  const expandedKeys = useMemo(() => collectKeys(downlineTree).filter((key) => !collapsed.includes(key)), [downlineTree, collapsed]);
  const memberNameById = useMemo(() => new Map(members.map((item) => [item.id, item.displayName])), [members]);
  const parentLabel = (id: string | null | undefined) => (id ? (memberNameById.get(id) ?? EMPTY) : EMPTY);
  const actorLabel = (id: string) => accountsQuery.data?.find((account) => account.id === id)?.displayName ?? memberNameById.get(id) ?? "System";
  const historyColumns = useMemo<ColumnDef<NonNullable<OrgMember["parentHistory"]>[number], unknown>[]>(
    () => [
      { id: "operation", header: "Operation", cell: ({ row }) => humanize(row.original.operation) },
      { id: "previousParent", header: "Previous Head", cell: ({ row }) => parentLabel(row.original.previousParentId) },
      { id: "newParent", header: "New Head", cell: ({ row }) => parentLabel(row.original.newParentId) },
      { id: "actor", header: "Actor", cell: ({ row }) => actorLabel(row.original.actorId) },
      { id: "timestamp", header: "Timestamp", cell: ({ row }) => row.original.changedAt },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [memberNameById],
  );

  if (!access.can("sales-network", "view")) {
    return (
      <PageContainer>
        <PageHeader title="Access Restricted" description="This account does not have access to Sales Network." />
      </PageContainer>
    );
  }

  if (memberQuery.isLoading) {
    return (
      <PageContainer>
        <DetailSkeleton />
      </PageContainer>
    );
  }

  // A failed load is never a "not found": the error branch comes first with a retry.
  if (memberQuery.error && !member) {
    return (
      <PageContainer>
        <ErrorState
          text={memberQuery.error instanceof Error ? memberQuery.error.message : undefined}
          onRetry={() => void memberQuery.refetch()}
        />
        <div className="tw:mt-3 tw:flex tw:justify-center">
          <Link href="/admin/sales-network/members" className={cn(buttonVariants({ variant: "outline" }), "tw:min-h-11 tw:sm:min-h-8")}>
            <ArrowLeft aria-hidden="true" /> Back to Members
          </Link>
        </div>
      </PageContainer>
    );
  }

  // Accreditation records drive the badges and validity on this page; a
  // first-load failure leaves nothing to render, so it blocks like the
  // shared contract frame's data error. A failed background refetch keeps
  // its data and is allowed to stay on screen.
  if (accreditationsQuery.error && accreditationsQuery.data === undefined) {
    return (
      <PageContainer>
        <ErrorState
          title="Accreditation data could not be loaded"
          text="The accreditation records could not be loaded, so the status and validity on this page would be incomplete. Try again before acting on this member."
          onRetry={() => void accreditationsQuery.refetch()}
        />
        <div className="tw:mt-3 tw:flex tw:justify-center">
          <Link href="/admin/sales-network/members" className={cn(buttonVariants({ variant: "outline" }), "tw:min-h-11 tw:sm:min-h-8")}>
            <ArrowLeft aria-hidden="true" /> Back to Members
          </Link>
        </div>
      </PageContainer>
    );
  }

  if (!member) {
    return (
      <PageContainer>
        <Card className="tw:p-8 tw:text-center tw:text-muted-foreground">Member not found or restricted.</Card>
        <div className="tw:mt-3 tw:flex tw:justify-center">
          <Link href="/admin/sales-network/members" className={cn(buttonVariants({ variant: "outline" }), "tw:min-h-11 tw:sm:min-h-8")}>
            <ArrowLeft aria-hidden="true" /> Back to Members
          </Link>
        </div>
      </PageContainer>
    );
  }

  const classification = designationLabel(member.designation === "OST" ? "OST" : "IST");
  const profile = member.sellerProfile;
  const display = resolveAccreditationDisplay(accreditations);
  const downlineTotal = Math.max(0, collectKeys(downlineTree).length - 1);
  const hasHistory = (member.parentHistory?.length ?? 0) > 0;
  // A Sales Vice Director is top level (no sponsor), so they head their own team.
  const parentDisplay = parent
    ? `${parent.displayName} (${designationLabel(parent.designation)})`
    : member.designation === "SVD"
      ? "Self (Top level)"
      : "—";

  const toggleStatus = () => {
    const reactivate = member.status !== "active";
    confirmRun({
      title: reactivate ? `Reactivate ${member.displayName}?` : `Deactivate ${member.displayName}?`,
      description: reactivate
        ? "The member and the seller sign-in will be restored. An account deactivated for another reason is not turned on by this action."
        : isAdmin
          ? "The member will stop selling, and the seller sign-in will be turned off unless the login also has another active role. Office access stays."
          : "The member will stop selling. Their sign-in stays on so they can view their records.",
      confirmText: reactivate ? "Reactivate" : "Deactivate",
      danger: !reactivate, tone: reactivate ? "success" : "destructive",
      action: () => changeStatus({ id: member.id, status: reactivate ? "active" : "inactive" }),
      successTitle: reactivate ? "Member reactivated." : "Member deactivated.",
      successDescription: `${member.displayName} is now ${reactivate ? "Active" : "Inactive"}.`,
      errorTitle: "Status update failed.",
    });
  };
  const renewTarget = resolveRenewTarget(accreditations);
  const menu = buildMemberMenuProps(
    member,
    {
      canManage,
      canTransfer,
      canChangeStatus: canChangeStatus && (member.id !== identity.memberId || isAdmin),
      canResetPassword: canReset(member),
      canReactivate: isAdmin,
      canEditAccreditation,
      canRenew,
      accreditationNone: display.kind === "none",
      renewalAllowed: renewTarget.open,
      canDelete,
      canPurge,
      accreditationEditable: display.kind === "action" ? display.value : null,
    },
    {
      onEdit: () => setEditOpen(true),
      onTransfer: () => setTransferOpen(true),
      onChangeStatus: toggleStatus,
      onResetPassword: () => resetPassword(member),
      onDelete: canDelete ? () => {
        const block = memberDeleteBlock(member, members, identity.memberId);
        if (block) setNotice(block);
        else confirmRun(memberDeleteConfirmation(member, async () => {
          await deleteMember(member.id);
          router.push("/admin/sales-network/members");
        }));
      } : undefined,
      onDeletePermanently: canPurge ? () => setPurgeOpen(true) : undefined,
      onSetAccreditation: () => setAccreditOpen(true),
      onAccreditationChange: display.kind === "action"
        ? (requested) => setAccreditationChange({ recordId: display.recordId, current: display.value, requested, memberName: member.displayName, aaNumber: member.aaNumber ?? null })
        : undefined,
      onRenew: renewTarget.record ? () => setRenewOpen(true) : undefined,
    },
  );

  const accreditationBadge =
    display.kind === "none" ? (
      <StatusBadge status={EMPTY} />
    ) : display.kind === "ambiguous" ? (
      <StatusBadge status="Review records" tone="warning" />
    ) : display.kind === "static" ? (
      <StatusBadge status={display.label} />
    ) : (
      <StatusBadge status={display.value === "active" ? "Accredited" : "Pending"} />
    );
  const validityNode = eligibility ? <AccreditationEligibilityTag eligible={eligibility.eligible} expired={eligibility.eligible && eligibility.expired === true} /> : "—";
  const aaNumberHistory = currentAccreditation?.aaNumberHistory ?? [];

  const tabItems: AdminTabItem[] = [
    { value: "overview", label: "Overview", Icon: Home },
    ...(profile ? [{ value: "profile", label: "Profile", Icon: User }] : []),
    { value: "downline", label: "Team Below", Icon: Users, count: downlineTotal },
    ...(hasHistory ? [{ value: "history", label: "History", Icon: History }] : []),
  ];
  const activeTab = tabItems.some((item) => item.value === tab) ? tab : "overview";

  return (
    <AdminPage
      anyOf={["sales-network"]}
      title={member.displayName}
      crumbs={[
        { label: "Sales Network" },
        { label: "Members", href: "/admin/sales-network/members" },
        { label: member.displayName },
      ]}
      actions={<DetailActions header actions={menu.extraItems} />}
      back={
        <Link href="/admin/sales-network/members" aria-label="Back to members" title="Back" className={cn(buttonVariants({ variant: "outline", size: "icon" }), "tw:size-11 tw:rounded-full tw:sm:size-10")}>
          <ArrowLeft aria-hidden="true" />
        </Link>
      }
    >
      <ReadOpenedRecord type="member" id={memberQuery.isSuccess ? member.id : null} />
      <div className="tw:flex tw:flex-col tw:gap-6">
        <DetailHero
          ariaLabel={`Member summary for ${member.displayName}`}
          avatar={
            <Avatar className="tw:size-16 tw:text-base">
              {profile?.profilePhotoUrl ? <AvatarImage src={profile.profilePhotoUrl} alt={`Profile photo of ${member.displayName}`} /> : null}
              <AvatarFallback aria-label={`No profile photo for ${member.displayName}`}>
                {profile ? `${profile.firstName.charAt(0)}${profile.lastName.charAt(0)}`.toUpperCase() : member.displayName.charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>
          }
          name={member.displayName}
          badges={
            <>
              <DesignationBadge designation={member.designation} full />
              <StatusBadge status={member.status} />
              {accreditationBadge}
              {openVacancy ? <StatusBadge status={`Seat vacant since ${formatDate(openVacancy.startDate)}`} tone="warning" /> : null}
            </>
          }
          subtitle={aaDisplay(member)}
          meta={[
            { label: "Team", value: teamDisplayName(member, members), Icon: Layers },
            { label: "Head", value: parentDisplay, Icon: Network },
            { label: "Team Below", value: `${directDownline.length} direct · ${downlineTotal} whole team`, Icon: Users },
            { label: "Validity", value: validityNode, Icon: BadgeCheck },
            { label: "Approved Expiry", value: formatDate(currentAccreditation?.expiryDate), Icon: CalendarDays },
          ]}
        />

        <AdminTabs items={tabItems} value={activeTab} onChange={setTab} label="Member detail views" idPrefix={tabPrefix} />

        {activeTab === "overview" ? (
          <div role="tabpanel" id={`${tabPrefix}-panel-overview`} aria-labelledby={`${tabPrefix}-tab-overview`} className="tw:grid tw:grid-cols-1 tw:gap-5 tw:lg:grid-cols-2">
            <AdminSection title="Membership" icon={User}>
              <InfoGrid label="Membership details" columns={2}>
                <InfoItem term="Accreditation Number">{aaDisplay(member)}</InfoItem>
                <InfoItem term="Position">
                  <DesignationBadge designation={member.designation} full />
                </InfoItem>
                <InfoItem term="Member Status">
                  <StatusBadge status={member.status} />
                </InfoItem>
                <InfoItem term="Team">{teamDisplayName(member, members)}</InfoItem>
                {openVacancy ? <InfoItem term="Seat">Vacant since {formatDate(openVacancy.startDate)}</InfoItem> : null}
                <InfoItem term="Head" wide>
                  {parentDisplay}
                </InfoItem>
              </InfoGrid>
            </AdminSection>
            <AdminSection title="Accreditation" icon={BadgeCheck}>
              <InfoGrid label="Accreditation details" columns={2}>
                <InfoItem term="Accreditation Number">{currentAccreditation?.aaNumber ?? member.aaNumber ?? "Pending Accreditation Number"}</InfoItem>
                <InfoItem term="Seller Type">{currentAccreditation?.classification ?? classification}</InfoItem>
                <InfoItem term="Accreditation Status">{accreditationBadge}</InfoItem>
                <InfoItem term="Validity">{validityNode}</InfoItem>
                <InfoItem term="Original Accreditation Date">{formatDate(currentAccreditation?.originalAccreditationDate)}</InfoItem>
                <InfoItem term="Approved Period">
                  {currentAccreditation?.effectiveDate && currentAccreditation.expiryDate
                    ? `${formatDate(currentAccreditation.effectiveDate)} to ${formatDate(currentAccreditation.expiryDate)}`
                    : formatDate(currentAccreditation?.effectiveDate ?? currentAccreditation?.expiryDate)}
                </InfoItem>
                {reminder ? <InfoItem term="Renewal Reminder">{ACCREDITATION_REMINDER_LABELS[reminder]}</InfoItem> : null}
              </InfoGrid>
              <AccreditationActionList>
                <FillSeatAction vacancy={openVacancy} seat={member} members={members} />
                <AccreditationRenewAction record={currentAccreditation} memberName={member.displayName} canRenew={canRenew} />
                <AccreditationDateCorrectionAction record={currentAccreditation} canCorrect={canRenew} />
                {canReaccredit ? (
                  <AccreditationActionRow title="Returning seller" description="Same login, new accreditation number">
                    <Button type="button" variant="outline" className={ACCREDITATION_ROW_BUTTON} onClick={() => setReaccreditOpen(true)}>
                      Accredit again
                    </Button>
                  </AccreditationActionRow>
                ) : null}
                <AccreditationLifecycleActions record={currentAccreditation} memberName={member.displayName} canManage={canEditAccreditation} />
              </AccreditationActionList>
              {ambiguousAccreditation ? (
                <p role="note" className="tw:mt-4 tw:text-sm tw:text-muted-foreground">
                  Multiple accreditation records share the latest date; status cannot be resolved automatically.
                </p>
              ) : null}
            </AdminSection>
            {aaNumberHistory.length > 0 ? (
              <AdminSection title="Accreditation Number History" icon={History} className="tw:lg:col-span-2">
                <ul aria-label="Accreditation Number History" className="tw:flex tw:flex-col tw:gap-1 tw:text-sm">
                  {aaNumberHistory.map((entry) => (
                    <li key={entry.aaNumber}>
                      <span className="tw:font-medium">{entry.aaNumber}</span> replaced by {entry.replacedBy} on {formatDate(entry.replacedOn)}
                    </li>
                  ))}
                </ul>
              </AdminSection>
            ) : null}
          </div>
        ) : null}

        {activeTab === "profile" && profile ? (
          <div role="tabpanel" id={`${tabPrefix}-panel-profile`} aria-labelledby={`${tabPrefix}-tab-profile`} className="tw:grid tw:grid-cols-1 tw:gap-5 tw:lg:grid-cols-2">
            <AdminSection title="Personal" icon={User}>
              <InfoGrid label="Personal details" columns={2}>
                <InfoItem term="First Name">{profile.firstName}</InfoItem>
                <InfoItem term="Middle Name">{profile.middleName ?? "—"}</InfoItem>
                <InfoItem term="Last Name">{profile.lastName}</InfoItem>
                {profile.suffix ? <InfoItem term="Suffix">{profile.suffix}</InfoItem> : null}
                <InfoItem term="Date of Birth">{formatDate(profile.dateOfBirth)}</InfoItem>
                <InfoItem term="Gender">{profile.gender}</InfoItem>
                <InfoItem term="Civil Status">{profile.civilStatus}</InfoItem>
              </InfoGrid>
            </AdminSection>
            <AdminSection title="Contact" icon={Phone}>
              <InfoGrid label="Contact details" columns={2}>
                <InfoItem term="Mobile Number">{profile.mobileNumber}</InfoItem>
                {profile.telephone ? <InfoItem term="Telephone / Landline">{profile.telephone}</InfoItem> : null}
                <InfoItem term="Email" wide>
                  {profile.email}
                </InfoItem>
                {profile.facebook ? (
                  <InfoItem term="Facebook / Messenger" wide>
                    {profile.facebook}
                  </InfoItem>
                ) : null}
              </InfoGrid>
            </AdminSection>
            <AdminSection title="Address" icon={MapPin} className="tw:lg:col-span-2">
              <InfoGrid label="Address" columns={2}>
                <InfoItem term="Number / Street" wide>
                  {profile.address.street}
                </InfoItem>
                <InfoItem term="Barangay">{profile.address.barangay}</InfoItem>
                <InfoItem term="City / Municipality">{profile.address.city}</InfoItem>
                <InfoItem term="Province">{profile.address.province}</InfoItem>
                <InfoItem term="ZIP / Postal Code">{profile.address.postalCode}</InfoItem>
              </InfoGrid>
            </AdminSection>
            <AdminSection title="Government ID and Card" icon={FileText}>
              <InfoGrid label="Government ID and card details" columns={2}>
                <InfoItem term="Government ID">{profile.governmentIdType}</InfoItem>
                <InfoItem term="Government ID Number">{maskGovIdNumber(profile.governmentIdNumber)}</InfoItem>
                {profile.tin ? <InfoItem term="TIN">{profile.tin}</InfoItem> : null}
                <InfoItem term="Date of Card Application">{formatDate(profile.cardApplicationDate)}</InfoItem>
                <InfoItem term="Program Category">{programCategoryLabel(profile.programCategory, programCategoryLabels)}</InfoItem>
                {profile.vipCardLevel ? <InfoItem term="VIP Card Level">{productsQuery.data?.find((product) => product.code === profile.vipCardLevel)?.name ?? profile.vipCardLevel}</InfoItem> : null}
                <InfoItem term="Seller Source">Manual admin creation</InfoItem>
              </InfoGrid>
            </AdminSection>
            {profile.businessEmployer || profile.businessAddress || profile.jobPosition ? (
              <AdminSection title="Employment" icon={Briefcase} className="tw:lg:col-span-2">
                <InfoGrid label="Employment details" columns={2}>
                  {profile.businessEmployer ? <InfoItem term="Business / Employer">{profile.businessEmployer}</InfoItem> : null}
                  {profile.jobPosition ? <InfoItem term="Job Position">{profile.jobPosition}</InfoItem> : null}
                  {profile.businessAddress?.street ? (
                    <InfoItem term="Business Address" wide>{profile.businessAddress.street}</InfoItem>
                  ) : null}
                  {profile.businessAddress?.barangay ? <InfoItem term="Barangay">{profile.businessAddress.barangay}</InfoItem> : null}
                  {profile.businessAddress?.city ? <InfoItem term="City / Municipality">{profile.businessAddress.city}</InfoItem> : null}
                  {profile.businessAddress?.province ? <InfoItem term="Province">{profile.businessAddress.province}</InfoItem> : null}
                  {profile.businessAddress?.postalCode ? <InfoItem term="ZIP / Postal Code">{profile.businessAddress.postalCode}</InfoItem> : null}
                </InfoGrid>
              </AdminSection>
            ) : null}
          </div>
        ) : null}

        {activeTab === "downline" ? (
          <div role="tabpanel" id={`${tabPrefix}-panel-downline`} aria-labelledby={`${tabPrefix}-tab-downline`}>
            <section aria-label="Team below" className="tw:flex tw:flex-col tw:gap-3">
              <AdminSectionHeading title="Team Below" icon={Network} />
              {directDownline.length === 0 ? (
                <p className="tw:p-4 tw:text-center tw:text-muted-foreground">No direct team members.</p>
              ) : (
                <div className="tw:overflow-x-auto">
                  <GenealogyTree
                    nodes={downlineTree}
                    members={members}
                    selectedKey={null}
                    onSelect={() => {}}
                    vacantSince={vacantSince}
                    expandedKeys={expandedKeys}
                    onToggle={(key) => setCollapsed((previous) => (previous.includes(key) ? previous.filter((item) => item !== key) : [...previous, key]))}
                    detailed
                  />
                </div>
              )}
            </section>
          </div>
        ) : null}

        {activeTab === "history" && hasHistory ? (
          <div role="tabpanel" id={`${tabPrefix}-panel-history`} aria-labelledby={`${tabPrefix}-tab-history`}>
            <section aria-label="Relationship history" className="tw:flex tw:flex-col tw:gap-3">
              <AdminSectionHeading title="Relationship History" icon={History} />
              <DataTable
                data={member.parentHistory ?? []}
                columns={historyColumns}
                getRowId={(row) => `${row.changedAt}-${row.operation}-${row.actorId}`}
                emptyText="No relationship history."
                caption="Relationship History"
                onRowOpen={(row) => setHistoryKey(`${row.changedAt}-${row.operation}-${row.actorId}`)}
                getRowLabel={(row) => `Open ${humanize(row.operation)} change`}
              />
              <RecordDetailsSheet
                open={historyDetail !== null}
                onClose={() => setHistoryKey(null)}
                title={historyDetail ? humanize(historyDetail.operation) : "Relationship Change"}
                subtitle={historyDetail?.changedAt}
                sections={
                  historyDetail
                    ? [
                        {
                          title: "Change",
                          rows: [
                            { label: "Previous head", value: parentLabel(historyDetail.previousParentId) },
                            { label: "New head", value: parentLabel(historyDetail.newParentId) },
                            { label: "Actor", value: actorLabel(historyDetail.actorId) },
                          ],
                        },
                      ]
                    : []
                }
              />
            </section>
          </div>
        ) : null}
      </div>
      <SalesNetworkMemberDialogs
        editMember={editOpen ? member : null}
        transferMember={transferOpen ? member : null}
        onCloseEdit={() => setEditOpen(false)}
        onCloseTransfer={() => setTransferOpen(false)}
        canChangeDesignation={access.can("accounts", "edit")}
      />
      {reaccreditOpen ? (
        <AccreditedSellerDialog
          mode={member.designation === "OST" ? "OST" : "IST"}
          open
          returningMember={member}
          onClose={() => setReaccreditOpen(false)}
          onCreated={(memberKey) => {
            setReaccreditOpen(false);
            router.push(`/admin/sales-network/members/${memberKey}`);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={accreditOpen}
        title="Create Pending Accreditation"
        description={`Create a pending accreditation with automatic accreditation number issuance for seller ${member.displayName}?`}
        confirmText="Create"
        pending={issuePending.isPending}
        onConfirm={() => {
          void issuePending.mutateAsync(member.id).then(
            (created) => {
              setAccreditOpen(false);
              toast.success("Pending accreditation created.", {
                description: `Issued ${created.aaNumber ?? "accreditation number"}. Accreditation stays Pending until approval.`,
              });
            },
            (err: unknown) => {
              setAccreditOpen(false);
              notify.actionError(err, "Creation failed.");
            },
          );
        }}
        onClose={() => setAccreditOpen(false)}
      />
      {confirmDialog}
      {resetNotice}
      <ConfirmDialog
        open={renewOpen && renewTarget.record !== null}
        title="Renew Accreditation?"
        description={renewTarget.record ? memberRenewalConfirmation(renewTarget.record, member.displayName) : ""}
        confirmText="Renew" tone="success"
        pending={renewAccreditation.isPending}
        onConfirm={() => {
          const target = renewTarget.record;
          if (!target) return;
          void renewAccreditation.mutateAsync({ recordId: target.id, expectedAaNumber: target.aaNumber ?? undefined }).then(
            (renewed) => {
              setRenewOpen(false);
              toast.success("Accreditation renewed.", { description: `New accreditation number ${renewed.aaNumber ?? ""}, valid until ${formatDate(renewed.expiryDate)}.` });
            },
            (err: unknown) => {
              setRenewOpen(false);
              notify.actionError(err, "Renewal failed.");
            },
          );
        }}
        onClose={() => setRenewOpen(false)}
      />
      <NoticeDialog open={notice !== null} title="Deletion unavailable" description={notice ?? ""} onClose={() => setNotice(null)} />
      {purgeOpen ? <PurgeDialog type="member" recordId={member.id} open onClose={() => setPurgeOpen(false)} onDone={() => router.push("/admin/sales-network/members")} /> : null}
      <AccreditationChangeHost target={accreditationChange} onClose={() => setAccreditationChange(null)} />
    </AdminPage>
  );
}
