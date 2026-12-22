import type { WorkspaceBranch } from "./branchScope";

export const USER_ROLES = ["admin", "warehouse_manager", "head", "viewer", "project_manager", "technical_director"] as const;
export type UserRole = typeof USER_ROLES[number];
export type UserBranch = WorkspaceBranch;

export function roleRequiresBranch(role: string) {
  return ["warehouse_manager", "head", "technical_director", "project_manager"].includes(role);
}

/** Admin assigns the account role; other branches use Viewer permissions. */
export function effectiveUserRole(role: string | null | undefined, assignedBranch: string | null | undefined, branch: WorkspaceBranch): UserRole | null {
  if (!USER_ROLES.includes(role as UserRole)) return null;
  if (roleRequiresBranch(role!) && assignedBranch !== branch) return "viewer";
  return role as UserRole;
}

export function validateUserAssignment(role: unknown, branch: unknown): { role: UserRole; branch_id: UserBranch } {
  if (typeof role !== "string" || !USER_ROLES.includes(role as UserRole)) throw new Error("Invalid role.");
  if (branch !== "dubai" && branch !== "ksa") throw new Error("Choose UAE or KSA for this user.");
  return { role: role as UserRole, branch_id: branch };
}

export function userRoleLabel(role: string | null | undefined, department?: string | null) {
  if (role === "admin") return "Admin";
  if (role === "warehouse_manager") return "Warehouse Manager";
  if (role === "technical_director") return "Technical Director";
  if (role === "project_manager") return "Project Manager";
  if (role === "head") {
    if (department === "lighting") return "Head of Lighting";
    if (department === "video") return "Head of Video";
    if (department === "rigging") return "Head of Rigging";
    return "Head";
  }
  return role === "viewer" ? "Viewer" : "";
}
