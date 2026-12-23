export const ROLE_OWNER = 'owner';
export const ROLE_ADMIN = 'admin';

export function isAdmin(user: { role: string } | null | undefined): boolean {
  return user?.role === ROLE_ADMIN;
}
