export const APP_ROLES = [
  "super_admin",
  "admin",
  "marketing",
  "sales",
  "staff",
  "mentor",
  "student",
] as const;

export type AppRole = (typeof APP_ROLES)[number];

export const ROLE_DEFINITIONS: Record<
  AppRole,
  {
    label: string;
    description: string;
    permissions: string[];
  }
> = {
  super_admin: {
    label: "Super Admin",
    description: "Developer access with complete control of the platform.",
    permissions: [
      "All platform settings",
      "Manage administrators and roles",
      "Manage users and access",
      "All learning and website content",
    ],
  },
  admin: {
    label: "Admin",
    description: "Project owner access for day-to-day business management.",
    permissions: [
      "Create accounts in any role",
      "Manage courses and batches",
      "Manage enrollments and payments",
      "Manage website content",
    ],
  },
  marketing: {
    label: "Marketing",
    description:
      "Manage Meta ad tracking without access to business or student records.",
    permissions: [
      "Manage Meta Pixel settings",
      "Manage Conversions API settings",
      "View the public website",
    ],
  },
  sales: {
    label: "Sales",
    description:
      "Work admissions leads: calls, follow-ups, enrollments and payments for their own leads.",
    permissions: [
      "Add and work their own leads",
      "Log calls, notes and follow-ups",
      "Transfer leads to other sales staff",
      "Enroll leads and record payments",
    ],
  },
  staff: {
    label: "Staff",
    description: "Operational access for enrollment and student support.",
    permissions: [
      "Review enrollments",
      "Manage students",
      "Create student and mentor accounts",
      "View courses and batches",
      "Manage learning resources",
    ],
  },
  mentor: {
    label: "Mentor",
    description: "Teaching access for learners, tests, and feedback.",
    permissions: [
      "View assigned students",
      "Manage practice and mock tests",
      "Review mock-test results",
      "Share learning resources",
    ],
  },
  student: {
    label: "Student",
    description: "Learner access to the student dashboard and course tools.",
    permissions: [
      "Take practice and mock tests",
      "View results and feedback",
      "Access batch resources",
      "Manage own profile",
    ],
  },
};

export const DASHBOARD_ROLES: AppRole[] = [
  "super_admin",
  "admin",
  "staff",
  "mentor",
];

export function canAccessAdminDashboard(role: string | null | undefined) {
  return DASHBOARD_ROLES.includes(role as AppRole);
}

/** Marketing can enter the portal, but cannot use the general admin API. */
export function canAccessAdminPortal(role: string | null | undefined) {
  return (
    role === "marketing" || role === "sales" || canAccessAdminDashboard(role)
  );
}

/** The sales CRM: sales staff (own leads only), Admin and Super Admin (every lead). */
export function canAccessSales(role: string | null | undefined) {
  return role === "sales" || canManageUsers(role);
}

/** Who sees every lead and every sales member's numbers. */
export function canManageAllLeads(role: string | null | undefined) {
  return canManageUsers(role);
}

export function canManageMarketing(role: string | null | undefined) {
  return role === "marketing" || canManageUsers(role);
}

/** Students, plus the Super Admin, who can open both dashboards. */
export function canAccessStudentDashboard(role: string | null | undefined) {
  return role === "student" || role === "super_admin";
}

/** Student features marked "Coming soon": students don't see them at all, only the Super Admin does. */
export function canSeeUpcoming(role: string | null | undefined) {
  return role === "super_admin";
}

export function canManageUsers(role: string | null | undefined) {
  return role === "super_admin" || role === "admin";
}

/** Courses, batches, success stories, website settings and deleting media: Admin and Super Admin. */
export function canManageContent(role: string | null | undefined) {
  return canManageUsers(role);
}

/** Payments (transactions) and student accounts: Admin, Super Admin and Staff, not Mentors. */
export function canManageEnrollments(role: string | null | undefined) {
  return canManageUsers(role) || role === "staff";
}

export function canCreateUsers(role: string | null | undefined) {
  return canManageUsers(role) || role === "staff";
}

/** Who may edit, disable or reset an account: Admins any account, Staff students only. */
export function canManageAccountOf(
  actorRole: string | null | undefined,
  targetRole: string | null | undefined
) {
  return (
    canManageUsers(actorRole) ||
    (actorRole === "staff" && targetRole === "student")
  );
}

/** Roles an Admin ranks above. */
const BELOW_ADMIN: AppRole[] = [
  "marketing",
  "sales",
  "staff",
  "mentor",
  "student",
];

/**
 * Who may change an account's sign-in email: the Super Admin for every account
 * (their own included), an Admin for lower roles only, Staff for students only.
 */
export function canChangeEmailOf(
  actorRole: string | null | undefined,
  targetRole: string | null | undefined
) {
  if (actorRole === "super_admin") return true;
  if (actorRole === "staff") return targetRole === "student";
  return actorRole === "admin" && BELOW_ADMIN.includes(targetRole as AppRole);
}

/** Roles Staff may give new accounts: learners and their teachers. */
export const STAFF_CREATABLE_ROLES: readonly AppRole[] = ["student", "mentor"];

/** The roles this creator may give a new account (empty if they can't create accounts). */
export function creatableRoles(
  creatorRole: string | null | undefined
): readonly AppRole[] {
  if (canManageUsers(creatorRole)) return APP_ROLES;
  if (creatorRole === "staff") return STAFF_CREATABLE_ROLES;
  return [];
}

export function canCreateUserWithRole(
  creatorRole: string | null | undefined,
  newRole: AppRole
) {
  return creatableRoles(creatorRole).includes(newRole);
}
