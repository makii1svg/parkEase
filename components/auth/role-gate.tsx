import type { ReactNode } from "react";
import { connection } from "next/server";
import type { UserRole } from "../../lib/database.types";
import { requireRole } from "../../lib/auth";
import { RoleSidebar } from "../navigation/role-sidebar";

type RoleGateProps = {
  children: ReactNode;
  role: UserRole;
};

export async function RoleGate({ children, role }: RoleGateProps) {
  await connection();
  const profile = await requireRole(role);
  return (
    <RoleSidebar fullName={profile.full_name} role={profile.role}>
      {children}
    </RoleSidebar>
  );
}
