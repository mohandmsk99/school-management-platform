export type AuthorizationContext = {
  userId: string;
  schoolId: string;
  membershipId: string;
  permissions: readonly string[];
};

export function hasPermission(
  context: AuthorizationContext,
  permission: string,
): boolean {
  return context.permissions.includes(permission);
}
