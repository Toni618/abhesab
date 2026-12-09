import assert from "node:assert/strict";
import path from "node:path";
import { promises as fs } from "node:fs";
import { db, DATA_ROOT } from "../lib/db";

const expected = [
  ["ABHESAB-KHWR-FARM-0001", "FARMER", false],
  ["ABHESAB-KHWR-AGRO-0002", "AGRONOMIST", false],
  ["ABHESAB-KHWR-MGRF-0003", "FARM_MANAGER", false],
  ["ABHESAB-KHWR-ORGM-0004", "ORG_MANAGER", false],
  ["ABHESAB-KHWR-RESE-0005", "RESEARCHER", false],
  ["ABHESAB-KHWR-ADMN-0006", "FARMER", true],
] as const;

async function main() {
  const expectedRoot = path.resolve(process.cwd(), "prisma", "judging-data");
  assert.equal(path.resolve(DATA_ROOT), expectedRoot, "Refusing to test demo licenses outside prisma/judging-data");
  for (const [code, role, isAdmin] of expected) {
    const license = await db.license.findUnique({ where: { code }, include: { user: true } });
    assert.ok(license, `Missing judging license ${code}`);
    assert.equal(license.isAdmin, isAdmin, `${code}: admin flag mismatch`);
    if (!isAdmin) assert.equal(license.role, role, `${code}: role mismatch`);
    assert.ok(license.user, `${code}: pre-created user missing`);
  }
  const farmer = await db.user.findFirstOrThrow({ where: { license: { code: expected[0][0] } } });
  const agronomist = await db.user.findFirstOrThrow({ where: { license: { code: expected[1][0] } } });
  const farmManager = await db.user.findFirstOrThrow({ where: { license: { code: expected[2][0] } } });
  const orgManager = await db.user.findFirstOrThrow({ where: { license: { code: expected[3][0] } } });
  const researcher = await db.user.findFirstOrThrow({ where: { license: { code: expected[4][0] } } });
  const farm = await db.farm.findUniqueOrThrow({ where: { id: "khwarizmi-demo-farm" }, include: { fields: true, accesses: true, organization: true } });
  assert.equal(farm.ownerId, farmer.id, "Farmer must own demo farm");
  assert.equal(farm.fields.length, 1, "Demo farm must include one synthetic field");
  assert.ok(farm.organization, "Demo farm must be connected to the demo organization");
  const orgMembership = await db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: farm.organizationId!, userId: orgManager.id } } });
  assert.equal(orgMembership?.status, "ACTIVE", "Organization manager must have an active membership");
  assert.equal(orgMembership?.role, "ORG_MANAGER", "Organization manager role must be retained");
  const grants = new Map(farm.accesses.map((entry) => [entry.userId, entry.permission]));
  assert.equal(grants.get(agronomist.id), "ANALYZE_COMMENT");
  assert.equal(grants.get(farmManager.id), "MANAGE");
  assert.equal(grants.get(researcher.id), "VIEW");
  const farmerMembership = await db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: farm.organizationId!, userId: farmer.id } } });
  assert.equal(farmerMembership?.status, "ACTIVE", "Farmer must explicitly be an organization member to approve farm linking");
  const project = await db.researchProject.findUniqueOrThrow({ where: { id: "khwarizmi-demo-project" }, include: { documents: true, owner: true } });
  assert.equal(project.ownerId, researcher.id, "Researcher must own demo project");
  assert.ok(project.documents.some((doc) => doc.category === "DEMO"), "Synthetic sample document must exist");
  const docPath = path.join(DATA_ROOT, "private-documents", "demo-synthetic-protocol.csv");
  const stat = await fs.stat(docPath);
  assert.ok(stat.size > 0, "Private synthetic CSV must exist");
  console.log("Khwarizmi isolated demo database passed: six licenses, six roles, farm ownership/shares, organization membership and private research document.");
}

main().catch((error) => {
  console.error("Judging demo integration test failed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
}).finally(async () => { await db.$disconnect(); });
