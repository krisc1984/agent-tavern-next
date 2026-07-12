import { describe, expect, it } from 'vitest';
import {
  characterImportLimitBytes,
  estimateCharacterImportBytes,
  isCharacterImportWithinLimit,
  stripDataUrl,
} from './character-import-policy.js';

describe('character import policy', () => {
  it('uses a safe default and accepts valid positive env overrides', () => {
    expect(characterImportLimitBytes(undefined)).toBe(8 * 1024 * 1024);
    expect(characterImportLimitBytes('4096')).toBe(4096);
    expect(characterImportLimitBytes('0')).toBe(8 * 1024 * 1024);
    expect(characterImportLimitBytes('not-a-number')).toBe(8 * 1024 * 1024);
  });

  it('estimates JSON text and object payload sizes as UTF-8 bytes', () => {
    expect(estimateCharacterImportBytes({ text: '角色' })).toBe(Buffer.byteLength('角色', 'utf8'));
    expect(estimateCharacterImportBytes({ json: { name: 'Meihua' } })).toBe(Buffer.byteLength(JSON.stringify({ name: 'Meihua' }), 'utf8'));
    expect(estimateCharacterImportBytes({ character: { id: 'card-1' } })).toBe(Buffer.byteLength(JSON.stringify({ id: 'card-1' }), 'utf8'));
  });

  it('estimates PNG imports from decoded base64 size and strips data URLs', () => {
    expect(stripDataUrl('data:image/png;base64,QUJDRA==')).toBe('QUJDRA==');
    expect(estimateCharacterImportBytes({ pngBase64: 'data:image/png;base64,QUJDRA==' })).toBe(6);
  });

  it('rejects oversized imports before parsing', () => {
    expect(isCharacterImportWithinLimit({ text: '12345' }, 5)).toBe(true);
    expect(isCharacterImportWithinLimit({ text: '123456' }, 5)).toBe(false);
  });
});
