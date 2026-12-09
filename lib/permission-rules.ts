export type FarmPermission = "VIEW" | "ANALYZE" | "COMMENT" | "ANALYZE_COMMENT" | "MANAGE" | "OWNER";
export type RequiredFarmPermission = "VIEW" | "ANALYZE" | "COMMENT" | "MANAGE";

export function canFarm(permission: FarmPermission | null, required: RequiredFarmPermission): boolean {
  if (!permission) return false;
  if (permission === "OWNER" || permission === "MANAGE") return true;
  if (required === "VIEW") return true;
  if (permission === "ANALYZE_COMMENT") return required === "ANALYZE" || required === "COMMENT";
  return permission === required;
}
