import { z } from "zod";

const namePartPattern = /^[\p{L}\p{M} .'-]*$/u;

const requiredNamePart = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `Enter your ${label}.`)
    .max(50, `${label} must be 50 characters or fewer.`)
    .regex(namePartPattern, "Use only letters, spaces, hyphens, apostrophes, and periods.");

export const namePartsSchema = z.object({
  lastName: requiredNamePart("last name"),
  middleName: z
    .string()
    .trim()
    .max(50, "Middle name must be 50 characters or fewer.")
    .regex(namePartPattern, "Use only letters, spaces, hyphens, apostrophes, and periods.")
    .transform((value) => value || null),
  firstName: requiredNamePart("first name"),
});

export function buildFullName(name: {
  firstName: string;
  middleName: string | null;
  lastName: string;
}): string {
  return [name.firstName, name.middleName, name.lastName]
    .filter((part): part is string => part !== null && part.length > 0)
    .join(" ");
}
