import assert from "node:assert/strict";
import { canFarm } from "../lib/permission-rules";
import { isLicenseRole, roleFromLicense } from "../lib/roles";

const roles = ["FARMER", "AGRONOMIST", "FARM_MANAGER", "ORG_MANAGER", "RESEARCHER"];
for (const role of roles) assert.equal(isLicenseRole(role), true, `${role} must be a license role`);
assert.equal(isLicenseRole("SUPER_ADMIN"), false, "SUPER_ADMIN must never be selectable through an ordinary license");
assert.equal(roleFromLicense("FARMER", true), "SUPER_ADMIN", "admin privilege is derived only from protected flag");
assert.equal(roleFromLicense("AGRONOMIST", false), "AGRONOMIST");
assert.equal(roleFromLicense("INVALID", false), "FARMER", "unknown license role safely falls back");
assert.equal(canFarm("OWNER", "MANAGE"), true);
assert.equal(canFarm("MANAGE", "ANALYZE"), true);
assert.equal(canFarm("ANALYZE_COMMENT", "ANALYZE"), true);
assert.equal(canFarm("ANALYZE_COMMENT", "COMMENT"), true);
assert.equal(canFarm("ANALYZE_COMMENT", "MANAGE"), false);
assert.equal(canFarm("ANALYZE", "VIEW"), true);
assert.equal(canFarm("VIEW", "ANALYZE"), false);
assert.equal(canFarm(null, "VIEW"), false);
console.log("Role and farm permission matrix passed.");
