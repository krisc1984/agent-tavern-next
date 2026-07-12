import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import { exportCharacterCardJson, normalizeCharacterCard, parseCharacterCardPng } from './character-card-v2.js';
import { normalizePreset, looksLikeAuxiliaryPreset } from './preset.js';
import { normalizeRegexProfile, previewRegexRule } from './regex.js';
import { exportWorldBookJson, normalizeWorldBook } from './worldbook.js';

const legacyRoot = 'D:/codebaby/Opencode--AIRP-SillyTavern';

describe('SillyTavern compatibility parsers', () => {
  it('normalizes a real AIRP character card', () => {
    const raw = JSON.parse(readFileSync(`${legacyRoot}/角色卡/example-card/card.json`, 'utf8'));
    const card = normalizeCharacterCard(raw, 'example-card');
    expect(card.id).toBe('example-card');
    expect(card.data.name.length).toBeGreaterThan(0);
    expect(card.data.extensions).toBeDefined();
  });

  it('parses a PNG tEXt/chara character card', () => {
    const cardJson = JSON.stringify({
      spec: 'chara_card_v2',
      data: {
        name: 'PNG角色',
        description: 'from png',
        personality: 'calm',
        scenario: 'test',
        first_mes: '你好',
        mes_example: '',
        alternate_greetings: ['晚上好'],
        tags: ['png'],
      },
    });
    const png = makePngWithTextChunk('chara', Buffer.from(cardJson, 'utf8').toString('base64'));
    const card = parseCharacterCardPng(png, 'png-card');
    expect(card.id).toBe('png-card');
    expect(card.spec).toBe('chara_card_v2');
    expect(card.data.name).toBe('PNG角色');
    expect(card.data.alternate_greetings).toEqual(['晚上好']);
  });

  it('exports a character card back to compatible JSON', () => {
    const card = normalizeCharacterCard({
      spec: 'chara_card_v2',
      data: {
        name: '导出角色',
        description: 'keeps fields',
        personality: 'sharp',
        scenario: 'export',
        first_mes: '开场',
        mes_example: '',
        alternate_greetings: [],
        tags: ['export'],
        custom_field: 'preserved',
      },
    }, 'export-card');
    const exported = JSON.parse(exportCharacterCardJson(card, 0));
    const roundTrip = normalizeCharacterCard(exported, card.id);
    expect(exported.spec).toBe('chara_card_v2');
    expect(roundTrip.data.name).toBe('导出角色');
    expect(roundTrip.data.extensions.custom_field).toBe('preserved');
  });

  it('normalizes a real AIRP worldbook', () => {
    const raw = JSON.parse(readFileSync(`${legacyRoot}/角色卡/example-card/worldbooks/main.json`, 'utf8'));
    const worldbook = normalizeWorldBook(raw, 'main');
    expect(worldbook.entries.length).toBeGreaterThan(0);
    expect(worldbook.entries[0]?.content).toEqual(expect.any(String));
  });

  it('exports a worldbook back to compatible JSON', () => {
    const worldbook = normalizeWorldBook({
      name: '导出世界书',
      entries: {
        10: {
          uid: 10,
          key: ['图书馆'],
          keysecondary: ['星象仪'],
          comment: 'lore',
          content: '隐藏房间在北侧。',
          constant: false,
          selective: true,
          order: 5,
          position: 0,
          disable: false,
          custom_entry_field: 'kept',
        },
      },
      custom_book_field: 'kept',
    }, 'book-export');
    const exported = JSON.parse(exportWorldBookJson(worldbook, 0));
    const roundTrip = normalizeWorldBook(exported, worldbook.id);
    expect(Object.keys(exported.entries)).toContain('10');
    expect(roundTrip.entries[0]?.key).toEqual(['图书馆']);
    expect(roundTrip.entries[0]?.extensions?.custom_entry_field).toBe('kept');
    expect(roundTrip.extensions?.custom_book_field).toBe('kept');
  });

  it('normalizes a real SillyTavern preset', () => {
    const raw = JSON.parse(readFileSync(`${legacyRoot}/presets/TaverndeepSeek_GrayWill-0.45.3.json`, 'utf8'));
    const preset = normalizePreset(raw, 'graywill');
    expect(preset.entries.length).toBeGreaterThan(0);
    expect(looksLikeAuxiliaryPreset('regex-test.json')).toBe(true);
  });

  it('normalizes and previews a real regex profile', () => {
    const raw = JSON.parse(readFileSync(`${legacyRoot}/web-frontend/regex/这回真不改了喵.json`, 'utf8'));
    const profile = normalizeRegexProfile(raw, 'leni');
    expect(profile.rules.length).toBeGreaterThan(0);
    const rule = profile.rules.find((item) => item.findRegex);
    expect(rule).toBeDefined();
    expect(previewRegexRule(rule!, 'hello')).toEqual(expect.any(String));
  });

  it('marks dangerous regex replacements with warnings', () => {
    const profile = normalizeRegexProfile({
      rules: [{
        scriptName: 'unsafe html',
        findRegex: '/hello/gm',
        replaceString: '<img src=x onerror=alert(1)>',
      }],
    }, 'unsafe');
    expect(profile.rules[0]?.warnings).toContain('replaceString contains inline event handler');
  });
});

function makePngWithTextChunk(keyword: string, text: string) {
  const signature = Buffer.from('89504e470d0a1a0a', 'hex');
  const textData = Buffer.concat([Buffer.from(keyword, 'latin1'), Buffer.from([0]), Buffer.from(text, 'utf8')]);
  return Buffer.concat([
    signature,
    makeChunk('tEXt', textData),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function makeChunk(type: string, data: Buffer) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  return Buffer.concat([length, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]);
}
