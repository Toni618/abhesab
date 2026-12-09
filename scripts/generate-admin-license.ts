// Generates a high-entropy license code. Copy it once into ABHESAB_ADMIN_LICENSE secret.
import { generateLicenseCode } from "../lib/security";
console.log(generateLicenseCode());
