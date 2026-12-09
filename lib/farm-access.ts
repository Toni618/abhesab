import { db } from "@/lib/db";
import { canFarm, type FarmPermission, type RequiredFarmPermission } from "@/lib/permission-rules";
export { canFarm } from "@/lib/permission-rules";
export type { FarmPermission } from "@/lib/permission-rules";

export async function getFarmPermission(farmId: string, userId: string, role?: string): Promise<FarmPermission | null> {
  if (role === "SUPER_ADMIN") return "OWNER";
  const farm = await db.farm.findUnique({
    where: { id: farmId },
    include: {
      accesses: { where: { userId } },
      organization: { include: { members: { where: { userId, status: "ACTIVE" } } } },
    },
  });
  if (!farm) return null;
  if (farm.ownerId === userId) return "OWNER";
  const orgMembership = farm.organization?.members[0];
  if (orgMembership?.role === "ORG_MANAGER") return "MANAGE";
  const access = farm.accesses[0];
  if (!access || (access.expiresAt && access.expiresAt.getTime() <= Date.now())) return null;
  if (["VIEW", "ANALYZE", "COMMENT", "ANALYZE_COMMENT", "MANAGE"].includes(access.permission)) return access.permission as FarmPermission;
  return null;
}


export async function accessibleField(fieldId: string, userId: string, role: string, required: RequiredFarmPermission = "VIEW") {
  const field = await db.field.findUnique({ where: { id: fieldId }, include: { farm: true } });
  if (!field) return null;
  const permission = await getFarmPermission(field.farmId, userId, role);
  return canFarm(permission, required) ? field : null;
}

export async function accessibleFarms(userId: string, role?: string) {
  const now = new Date();
  if (role === "SUPER_ADMIN") {
    const all = await db.farm.findMany({ include: { fields: true, owner: { select: { id: true, name: true } }, organization: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } });
    return all.map((farm) => ({ ...farm, accessPermission: "OWNER" as FarmPermission }));
  }
  const farms = await db.farm.findMany({
    where: {
      OR: [
        { ownerId: userId },
        { accesses: { some: { userId, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } } },
        { organization: { is: { members: { some: { userId, status: "ACTIVE", role: "ORG_MANAGER" } } } } },
      ],
    },
    include: { fields: true, owner: { select: { id: true, name: true } }, organization: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });
  return Promise.all(farms.map(async (farm) => ({ ...farm, accessPermission: await getFarmPermission(farm.id, userId) })));
}
