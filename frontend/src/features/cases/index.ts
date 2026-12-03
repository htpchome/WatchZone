import { normalizePlainText } from "../../core/plain-text";

export const MAX_CASE_NAME_LENGTH = 100;
export const MAX_CASE_DESCRIPTION_LENGTH = 1_000;

export function normalizeCaseName(value: string): string {
  return normalizePlainText(value, { maxLength: MAX_CASE_NAME_LENGTH });
}

export function normalizeCaseDescription(value: string): string {
  return normalizePlainText(value, { maxLength: MAX_CASE_DESCRIPTION_LENGTH });
}
