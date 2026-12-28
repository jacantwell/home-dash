// Same rule as Settings.admins in backend/api/config.py. Server only: the var isn't public.
export function isAdmin(userId: string | null, ids = process.env.ADMIN_USER_IDS): boolean {
  if (!userId) return false;
  return (ids ?? "").split(",").some((id) => id.trim() === userId);
}
