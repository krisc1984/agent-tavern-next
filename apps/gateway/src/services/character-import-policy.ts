import { Buffer } from 'node:buffer';

export type CharacterImportPayload = Partial<{
  text: string;
  json: unknown;
  pngBase64: string;
  character: unknown;
}>;

export const defaultCharacterImportLimitBytes = 8 * 1024 * 1024;

export function characterImportLimitBytes(envValue = process.env.AGENT_TAVERN_MAX_CHARACTER_IMPORT_BYTES) {
  const parsed = Number(envValue);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : defaultCharacterImportLimitBytes;
}

export function estimateCharacterImportBytes(body: CharacterImportPayload) {
  if (body.pngBase64) {
    return Math.ceil(stripDataUrl(body.pngBase64).length * 0.75);
  }
  if (body.text !== undefined) {
    return Buffer.byteLength(body.text, 'utf8');
  }
  if (body.json !== undefined) {
    return Buffer.byteLength(JSON.stringify(body.json), 'utf8');
  }
  if (body.character !== undefined) {
    return Buffer.byteLength(JSON.stringify(body.character), 'utf8');
  }
  return 0;
}

export function isCharacterImportWithinLimit(body: CharacterImportPayload, limitBytes = characterImportLimitBytes()) {
  return estimateCharacterImportBytes(body) <= limitBytes;
}

export function stripDataUrl(value: string) {
  return value.includes(',') ? value.slice(value.indexOf(',') + 1) : value;
}
