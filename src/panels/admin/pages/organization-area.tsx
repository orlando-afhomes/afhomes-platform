"use client";

import { useState, type ReactNode } from "react";
import { useAccessSnapshot } from "@/data/access-snapshot";
import { activeRoles } from "@/modules/identity/active-roles";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { AreaPage } from "@/shared/components/admin";
import { Button } from "@/shared/ui/button";
import { Plus } from "lucide-react";
import { ADMIN_AREA_TABS, type AdminAreaTabValue } from "../navigation";
import { useAdminAreaTabAccess } from "../use-navigation";
import { StaffPage } from "./staff-page";
import { DepartmentsPage } from "./departments-page";
import { RolesPage } from "./roles-page";

export function OrganizationAreaPage() {
  const access = useAdminAreaTabAccess("organization");
  const snapshot = useAccessSnapshot();
  const { identity } = useDevIdentity();
  const superAdmin = identity.status === "active" && activeRoles(identity).includes("super_admin");
  const [addingStaff, setAddingStaff] = useState(false);
  const [creatingDepartment, setCreatingDepartment] = useState(false);
  const [creatingRole, setCreatingRole] = useState(false);
  const panels: Record<AdminAreaTabValue<"organization">, () => ReactNode> = {
    staff: () => <StaffPage embedded adding={addingStaff} onAddingChange={setAddingStaff} />,
    departments: () => <DepartmentsPage embedded creating={creatingDepartment} onCreatingChange={setCreatingDepartment} />,
    roles: () => <RolesPage embedded creating={creatingRole} onCreatingChange={setCreatingRole} />,
  };
  const tabs = ADMIN_AREA_TABS["organization"].map(({ value, label }) => ({ value, label, allowed: access[value], render: panels[value] }));

  return (
    <AreaPage
      anyOf={["staff", "departments", "roles"]}
      title="Organization"
      tabs={tabs}
      actions={(active) => {
        if (active === "staff") return snapshot.can("staff", "create") ? <AddButton onClick={() => setAddingStaff(true)}>Add staff</AddButton> : null;
        if (active === "departments") return snapshot.can("departments", "create") ? <AddButton onClick={() => setCreatingDepartment(true)}>Create department</AddButton> : null;
        if (active === "roles") return superAdmin && snapshot.can("roles", "create") ? <AddButton onClick={() => setCreatingRole(true)}>Create role</AddButton> : null;
        return null;
      }}
    />
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <Button type="button" onClick={onClick}>
      <Plus aria-hidden="true" /> {children}
    </Button>
  );
}
