import { describe, expect, it } from 'vitest';
import type { CharacterCard } from '@agent-tavern/shared';
import { assemblePrompt } from './assembler.js';

const character: CharacterCard = {
  id: 'macro-card',
  spec: 'chara_card_v2',
  data: {
    name: '梅花',
    description: '角色说明：{{char}} 与 {{user}}，身份 {{getvar::用户.身份}}。',
    personality: '温柔',
    scenario: '云来居',
    first_mes: '',
    mes_example: '',
    system_prompt: '原文：{{original}}；好感 {{getvar::角色.好感}}；地点 {{getvar::/世界/场景}}。',
    post_history_instructions: '出口 {{outlet::旁白}} 未实现。',
    alternate_greetings: [],
    tags: [],
    extensions: {},
  },
};

describe('assemblePrompt macro resolver', () => {
  it('resolves original and getvar macros from dot and JSON pointer paths', () => {
    const compiled = assemblePrompt({
      character,
      userMessage: '今晚去哪里？',
      variables: {
        世界: { 场景: '云来居·房间' },
        角色: { 好感: 11 },
        用户: { 身份: '新搬来的居民' },
      },
      persona: { name: '玩家' },
    });

    expect(compiled.system).toContain('原文：今晚去哪里？');
    expect(compiled.system).toContain('好感 11');
    expect(compiled.system).toContain('地点 云来居·房间');
    expect(compiled.system).toContain('角色说明：梅花 与 玩家，身份 新搬来的居民。');
  });

  it('keeps outlet macros reserved and records warnings', () => {
    const compiled = assemblePrompt({
      character,
      userMessage: '继续',
      variables: {},
      persona: { name: '玩家' },
    });

    expect(compiled.system).toContain('{{outlet::旁白}}');
    expect(compiled.summary.warnings).toContain('Reserved outlet macro: {{outlet::旁白}}');
    expect(compiled.summary.warnings).toContain('Missing variable macro: {{getvar::角色.好感}}');
  });

  it('injects memory files as observable prompt blocks', () => {
    const compiled = assemblePrompt({
      character,
      userMessage: '继续',
      memory: {
        project: '# 项目记忆\n主线在云来居展开。',
        user: '# 用户画像\n玩家偏好慢节奏。',
        storyPlan: '# 剧情计划\n下一步调查房间。',
      },
      persona: { name: '玩家' },
    });

    expect(compiled.system).toContain('主线在云来居展开。');
    expect(compiled.system).toContain('玩家偏好慢节奏。');
    expect(compiled.system).toContain('下一步调查房间。');
    expect(compiled.blocks.map((block) => block.id)).toEqual(expect.arrayContaining(['memoryProject', 'memoryUser', 'memoryStoryPlan']));
  });
});
