export type SkillId =
  | 'mining'
  | 'running'
  | 'melee'
  | 'vitality'
  | 'crafting'
  | 'range'
  | 'gardening'
  | 'fishing'
  | 'cooking'
  | 'magic'
  | 'summoning'
  | 'explosives';

// Exact 3x4 grid order matching Core Keeper UI
export const SKILL_IDS: SkillId[] = [
  'mining',
  'running',
  'melee',
  'vitality',
  'crafting',
  'range',
  'gardening',
  'fishing',
  'cooking',
  'magic',
  'summoning',
  'explosives',
];

export const MAX_SKILL_LEVEL = 100;
export const MAX_SKILL_POINTS = 25;
export const PREREQ_RANK_REQUIRED = 5;

export interface SkillEntry {
  level: number;
  exp: number;
  expToNext: number;
  points: number;
  talents: Record<string, number>;
}

export type PlayerSkills = Record<SkillId, SkillEntry>;

export interface TalentNodeDef {
  id: string;
  skillId: SkillId;
  tier: 0 | 1 | 2 | 3;
  // Percentage horizontal coordinate inside the 4-row diamond tree (matching Core Keeper 1-2-3-2 layout)
  xPct: number;
  name: string;
  maxRank: number;
  requires?: string[]; // unlocked when any listed parent node reaches Rank 5
  effectSummary: (rank: number, maxRank: number) => string;
}

export interface SkillDefinition {
  id: SkillId;
  name: string;
  implementedInGame: boolean;
  actionHint: string;
  baseEffectText: (level: number) => string;
}

export function getSkillExpForNextLevel(level: number): number {
  if (level >= MAX_SKILL_LEVEL) return 0;
  return Math.round(25 + (level - 1) * 14 + Math.pow(level - 1, 1.38) * 3);
}

/** Core Keeper rule: +1 pt every 5 levels (Lv.5..100 = 20) + 5 bonus pts at Lv.100 = 25 max */
export function getEarnedSkillPointsForLevel(level: number): number {
  const clamped = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(level)));
  const multiplesOfFive = Math.floor(clamped / 5);
  const lv100Bonus = clamped >= MAX_SKILL_LEVEL ? 5 : 0;
  return multiplesOfFive + lv100Bonus;
}

export function createDefaultSkillEntry(): SkillEntry {
  return {
    level: 1,
    exp: 0,
    expToNext: getSkillExpForNextLevel(1),
    points: 0,
    talents: {},
  };
}

export function createDefaultSkills(): PlayerSkills {
  return {
    mining: createDefaultSkillEntry(),
    running: createDefaultSkillEntry(),
    melee: createDefaultSkillEntry(),
    vitality: createDefaultSkillEntry(),
    crafting: createDefaultSkillEntry(),
    range: createDefaultSkillEntry(),
    gardening: createDefaultSkillEntry(),
    fishing: createDefaultSkillEntry(),
    cooking: createDefaultSkillEntry(),
    magic: createDefaultSkillEntry(),
    summoning: createDefaultSkillEntry(),
    explosives: createDefaultSkillEntry(),
  };
}

export function normalizeSkills(
  raw?: Partial<Record<string, Partial<SkillEntry>>> | null
): PlayerSkills {
  const defaults = createDefaultSkills();
  if (!raw) return defaults;

  for (const id of SKILL_IDS) {
    const legacyKey = id === 'gardening' && !raw.gardening && raw.farming ? 'farming' : id;
    const src = raw[legacyKey];
    if (!src) continue;

    const lv = Math.max(1, Math.min(MAX_SKILL_LEVEL, Math.floor(src.level ?? 1)));
    const validNodes = SKILL_TREES[id];
    const cleanTalents: Record<string, number> = {};
    let spentPts = 0;

    if (src.talents && validNodes) {
      for (const node of validNodes) {
        const rawRank = Math.floor(src.talents[node.id] ?? 0);
        if (rawRank > 0) {
          const clampedRank = Math.min(node.maxRank, rawRank);
          cleanTalents[node.id] = clampedRank;
          spentPts += clampedRank;
        }
      }
    }

    const totalEarned = getEarnedSkillPointsForLevel(lv);
    if (spentPts > totalEarned) {
      // Safeguard if corrupted/migrated save exceeded earned points: reset talents cleanly
      for (const k of Object.keys(cleanTalents)) delete cleanTalents[k];
      spentPts = 0;
    }

    defaults[id] = {
      level: lv,
      exp: lv >= MAX_SKILL_LEVEL ? 0 : Math.max(0, Math.floor(src.exp ?? 0)),
      expToNext: getSkillExpForNextLevel(lv),
      points: Math.max(0, totalEarned - spentPts),
      talents: cleanTalents,
    };
  }
  return defaults;
}

export function getTalentRank(skills: PlayerSkills, skillId: SkillId, nodeId: string): number {
  return skills[skillId]?.talents?.[nodeId] ?? 0;
}

export function getSpentSkillPoints(entry: SkillEntry): number {
  return Object.values(entry.talents).reduce((acc, r) => acc + (r || 0), 0);
}

export function isTalentReqMet(
  skills: PlayerSkills,
  skillId: SkillId,
  node: TalentNodeDef
): boolean {
  if (!node.requires || node.requires.length === 0) return true;
  const entry = skills[skillId];
  return node.requires.some((reqId) => (entry?.talents[reqId] ?? 0) >= PREREQ_RANK_REQUIRED);
}

export function canUnlockTalent(
  skills: PlayerSkills,
  skillId: SkillId,
  node: TalentNodeDef
): boolean {
  const entry = skills[skillId];
  if (!entry || entry.points <= 0) return false;
  const curRank = entry.talents[node.id] ?? 0;
  if (curRank >= node.maxRank) return false;
  return isTalentReqMet(skills, skillId, node);
}

export function getTotalSkillPoints(skills: PlayerSkills): number {
  return SKILL_IDS.reduce((sum, id) => sum + (skills[id]?.points ?? 0), 0);
}

export function getSumSkillLevelsAboveOne(skills: PlayerSkills): number {
  return SKILL_IDS.reduce((sum, id) => sum + Math.max(0, (skills[id]?.level ?? 1) - 1), 0);
}

export const SKILL_DEFINITIONS: Record<SkillId, SkillDefinition> = {
  mining: {
    id: 'mining',
    name: '採掘',
    implementedInGame: true,
    actionHint: '壁や鉱石に採掘ダメージを与えると経験値獲得',
    baseEffectText: (lv) => `採掘ダメージ +${lv - 1} (Lvごとに+1 / 最大+99)`,
  },
  running: {
    id: 'running',
    name: 'ランニング',
    implementedInGame: true,
    actionHint: '歩いて移動すると移動距離に応じて経験値獲得',
    baseEffectText: (lv) => `移動速度 +${((lv - 1) * 0.1).toFixed(1)}% (Lvごとに+0.1%)`,
  },
  melee: {
    id: 'melee',
    name: '近接戦闘',
    implementedInGame: true,
    actionHint: '近接武器で敵に攻撃を命中させると経験値獲得',
    baseEffectText: (lv) => `物理近接ダメージ +${((lv - 1) * 0.5).toFixed(1)}% (Lvごとに+0.5%)`,
  },
  vitality: {
    id: 'vitality',
    name: '体力',
    implementedInGame: true,
    actionHint: '敵を倒すと経験値獲得',
    baseEffectText: (lv) => `最大体力 +${lv - 1} (Lvごとに+1)`,
  },
  crafting: {
    id: 'crafting',
    name: '製作',
    implementedInGame: true,
    actionHint: 'アイテム・装備・建築物を製作すると経験値獲得',
    baseEffectText: (lv) => `防具防御 +${((lv - 1) * 0.5).toFixed(1)}% (Lvごとに+0.5%)`,
  },
  range: {
    id: 'range',
    name: '遠距離戦闘',
    implementedInGame: true,
    actionHint: '弓などの遠距離武器で敵に命中させると経験値獲得',
    baseEffectText: (lv) => `物理遠距離ダメージ +${((lv - 1) * 0.5).toFixed(1)}% (Lvごとに+0.5%)`,
  },
  gardening: {
    id: 'gardening',
    name: 'ガーデニング',
    implementedInGame: true,
    actionHint: '育った作物を収穫すると経験値獲得',
    baseEffectText: (lv) => `追加収穫確率 +${((lv - 1) * 0.4).toFixed(1)}% (Lvごとに+0.4%)`,
  },
  fishing: {
    id: 'fishing',
    name: '釣り',
    implementedInGame: true,
    actionHint: '水辺に向かって釣りざおを右クリックし、魚を釣り上げると獲得',
    baseEffectText: (lv) => `釣り力 +${lv - 1} (Lvごとに+1)`,
  },
  cooking: {
    id: 'cooking',
    name: '調理',
    implementedInGame: true,
    actionHint: '調理なべで料理を調理すると経験値獲得',
    baseEffectText: (lv) => `料理の追加完成確率 +${((lv - 1) * 0.2).toFixed(1)}% (Lvごとに+0.2%)`,
  },
  magic: {
    id: 'magic',
    name: '魔法',
    implementedInGame: false,
    actionHint: '魔法武器の攻撃を敵に当てると獲得（魔法武器未実装）',
    baseEffectText: (lv) => `魔法ダメージ +${((lv - 1) * 0.5).toFixed(1)}% (Lvごとに+0.5%)`,
  },
  summoning: {
    id: 'summoning',
    name: '召喚',
    implementedInGame: false,
    actionHint: '召喚したミニオンが敵を攻撃すると獲得（召喚武器未実装）',
    baseEffectText: (lv) => `ミニオンダメージ +${((lv - 1) * 0.5).toFixed(1)}% (Lvごとに+0.5%)`,
  },
  explosives: {
    id: 'explosives',
    name: '爆発物',
    implementedInGame: true,
    actionHint: '爆弾を設置して壁や敵にダメージを与えると経験値獲得',
    baseEffectText: (lv) => `爆発物ダメージ +${((lv - 1) * 0.5).toFixed(1)}% (Lvごとに+0.5%)`,
  },
};

// Core Keeper exact 1-2-3-2 8-node talent trees for all 12 skills
export const SKILL_TREES: Record<SkillId, TalentNodeDef[]> = {
  mining: [
    {
      id: 'mine_0',
      skillId: 'mining',
      tier: 0,
      xPct: 50,
      name: '効率的な採掘',
      maxRank: 5,
      effectSummary: (r) => `採掘ダメージ +${r * 2}%`,
    },
    {
      id: 'mine_1l',
      skillId: 'mining',
      tier: 1,
      xPct: 33,
      name: '几帳面な坑夫',
      maxRank: 5,
      requires: ['mine_0'],
      effectSummary: (r) => `鉱石を含む壁から追加鉱石を獲得する確率 +${r * 5}%`,
    },
    {
      id: 'mine_1r',
      skillId: 'mining',
      tier: 1,
      xPct: 67,
      name: '自己修復合金',
      maxRank: 5,
      requires: ['mine_0'],
      effectSummary: (r) => `鉱物を含む壁を破壊時、採掘速度を一時強化 +${r * 4}%`,
    },
    {
      id: 'mine_2l',
      skillId: 'mining',
      tier: 2,
      xPct: 18,
      name: '坑夫の力こぶ',
      maxRank: 5,
      requires: ['mine_1l'],
      effectSummary: (r) => `採掘ダメージの ${r * 2}% を近接ダメージに加算`,
    },
    {
      id: 'mine_2c',
      skillId: 'mining',
      tier: 2,
      xPct: 50,
      name: '月が出た出た！',
      maxRank: 5,
      requires: ['mine_1l', 'mine_1r'],
      effectSummary: (r) => `採掘速度 +${r * 3}%`,
    },
    {
      id: 'mine_2r',
      skillId: 'mining',
      tier: 2,
      xPct: 82,
      name: '発破技師',
      maxRank: 5,
      requires: ['mine_1r'],
      effectSummary: (r) => `爆発物ダメージ +${r * 4}%`,
    },
    {
      id: 'mine_3l',
      skillId: 'mining',
      tier: 3,
      xPct: 33,
      name: '掘って逃げろ！',
      maxRank: 5,
      requires: ['mine_2l', 'mine_2c'],
      effectSummary: (r) => `壁を採掘して破壊した直後、移動速度 +${r * 4}%`,
    },
    {
      id: 'mine_3r',
      skillId: 'mining',
      tier: 3,
      xPct: 67,
      name: '考古学者',
      maxRank: 5,
      requires: ['mine_2c', 'mine_2r'],
      effectSummary: (r) => `壁を採掘した際、貴重品を追加ドロップする確率 +${(r * 0.2).toFixed(1)}%`,
    },
  ],

  running: [
    {
      id: 'run_0',
      skillId: 'running',
      tier: 0,
      xPct: 50,
      name: '耐久ランナー',
      maxRank: 5,
      effectSummary: (r) => `ランニング時の満腹度消費 -${r * 5}%`,
    },
    {
      id: 'run_1l',
      skillId: 'running',
      tier: 1,
      xPct: 33,
      name: 'バランスの良い構え',
      maxRank: 5,
      requires: ['run_0'],
      effectSummary: (r) => `敵攻撃の回避確率 +${r * 2}%`,
    },
    {
      id: 'run_1r',
      skillId: 'running',
      tier: 1,
      xPct: 67,
      name: '速さが足りない！',
      maxRank: 5,
      requires: ['run_0'],
      effectSummary: (r) => `連続で走り続けると移動速度 +${r * 2}%`,
    },
    {
      id: 'run_2l',
      skillId: 'running',
      tier: 2,
      xPct: 18,
      name: '厄介な存在',
      maxRank: 5,
      requires: ['run_1l'],
      effectSummary: (r) => `回避確率 +${r * 2}%`,
    },
    {
      id: 'run_2c',
      skillId: 'running',
      tier: 2,
      xPct: 50,
      name: 'ペース維持',
      maxRank: 5,
      requires: ['run_1l', 'run_1r'],
      effectSummary: (r) => `連続で走り続けると近接・遠距離ダメージ +${r * 3}%`,
    },
    {
      id: 'run_2r',
      skillId: 'running',
      tier: 2,
      xPct: 82,
      name: 'つま先立ち',
      maxRank: 5,
      requires: ['run_1r'],
      effectSummary: (r) => `左手移動系アイテム(Space)使用後5秒間、移動速度 +${r * 4}%`,
    },
    {
      id: 'run_3l',
      skillId: 'running',
      tier: 3,
      xPct: 33,
      name: '脱出アーティスト',
      maxRank: 5,
      requires: ['run_2l', 'run_2c'],
      effectSummary: (r) => `移動阻害・硬直耐性 +${r * 10}% / 左手再使用待機 -${(r * 0.05).toFixed(2)}s`,
    },
    {
      id: 'run_3r',
      skillId: 'running',
      tier: 3,
      xPct: 67,
      name: 'バリア破壊',
      maxRank: 5,
      requires: ['run_2c', 'run_2r'],
      effectSummary: (r) => `現在の移動速度上昇量の ${r * 6}% を防御力に加算`,
    },
  ],

  melee: [
    {
      id: 'melee_0',
      skillId: 'melee',
      tier: 0,
      xPct: 50,
      name: 'クイックストライク',
      maxRank: 5,
      effectSummary: (r) => `近接攻撃速度 +${r * 2}%`,
    },
    {
      id: 'melee_1l',
      skillId: 'melee',
      tier: 1,
      xPct: 33,
      name: '怒りのためこみ',
      maxRank: 5,
      requires: ['melee_0'],
      effectSummary: (r) => `近接ヒット毎にダメージ+1%累積 (最大 ${r * 4} 回)`,
    },
    {
      id: 'melee_1r',
      skillId: 'melee',
      tier: 1,
      xPct: 67,
      name: 'ワイルドスピード',
      maxRank: 5,
      requires: ['melee_0'],
      effectSummary: (r) => `近接命中時10%確率で3秒間、近接攻撃速度 +${r * 6}%`,
    },
    {
      id: 'melee_2l',
      skillId: 'melee',
      tier: 2,
      xPct: 18,
      name: '重い一撃',
      maxRank: 5,
      requires: ['melee_1l'],
      effectSummary: (r) => `近接クリティカル率 +${r * 2}% / ノックバック強化`,
    },
    {
      id: 'melee_2c',
      skillId: 'melee',
      tier: 2,
      xPct: 50,
      name: '意地っ張り戦士',
      maxRank: 5,
      requires: ['melee_1l', 'melee_1r'],
      effectSummary: (r) => `同じ敵への連続近接攻撃ダメージ +${r * 3}%`,
    },
    {
      id: 'melee_2r',
      skillId: 'melee',
      tier: 2,
      xPct: 82,
      name: '力強い斬撃',
      maxRank: 5,
      requires: ['melee_1r'],
      effectSummary: (r) => `クリティカルダメージ +${r * 6}%`,
    },
    {
      id: 'melee_3l',
      skillId: 'melee',
      tier: 3,
      xPct: 33,
      name: '古代人の力',
      maxRank: 5,
      requires: ['melee_2l', 'melee_2c'],
      effectSummary: (r) => `ボスへの近接ダメージ +${r * 4}%`,
    },
    {
      id: 'melee_3r',
      skillId: 'melee',
      tier: 3,
      xPct: 67,
      name: '逆巻く刃',
      maxRank: 5,
      requires: ['melee_2c', 'melee_2r'],
      effectSummary: (r) => `近接攻撃命中時に10%の確率で体力を最大HPの ${r}% 回復`,
    },
  ],

  vitality: [
    {
      id: 'vit_0',
      skillId: 'vitality',
      tier: 0,
      xPct: 50,
      name: '絶好調！',
      maxRank: 5,
      effectSummary: (r) => `全スキルレベルの合計の ${r * 6}% を最大体力に加算`,
    },
    {
      id: 'vit_1l',
      skillId: 'vitality',
      tier: 1,
      xPct: 33,
      name: '超健康的',
      maxRank: 5,
      requires: ['vit_0'],
      effectSummary: (r) => `体力が最大のとき、与えるダメージ +${r * 2}%`,
    },
    {
      id: 'vit_1r',
      skillId: 'vitality',
      tier: 1,
      xPct: 67,
      name: '必死の抵抗',
      maxRank: 5,
      requires: ['vit_0'],
      effectSummary: (r) => `体力が低いとき（50%未満）、与えるダメージ +${r * 4}%`,
    },
    {
      id: 'vit_2l',
      skillId: 'vitality',
      tier: 2,
      xPct: 18,
      name: '生きる！',
      maxRank: 5,
      requires: ['vit_1l'],
      effectSummary: (r) => `体力が50%未満のとき、毎秒 +${(r * 0.2).toFixed(1)} 体力回復`,
    },
    {
      id: 'vit_2c',
      skillId: 'vitality',
      tier: 2,
      xPct: 50,
      name: '強力回復力',
      maxRank: 5,
      requires: ['vit_1l', 'vit_1r'],
      effectSummary: (r) => `持続自然回復の回復量 +${r * 6}%`,
    },
    {
      id: 'vit_2r',
      skillId: 'vitality',
      tier: 2,
      xPct: 82,
      name: '持続ポーション',
      maxRank: 5,
      requires: ['vit_1r'],
      effectSummary: (r) => `回復ポーションの回復量 +${r * 6}%`,
    },
    {
      id: 'vit_3l',
      skillId: 'vitality',
      tier: 3,
      xPct: 33,
      name: '古代人の加護',
      maxRank: 5,
      requires: ['vit_2l', 'vit_2c'],
      effectSummary: (r) => `ボスから受けるダメージ -${r * 3}%`,
    },
    {
      id: 'vit_3r',
      skillId: 'vitality',
      tier: 3,
      xPct: 67,
      name: '死を欺く',
      maxRank: 5,
      requires: ['vit_2c', 'vit_2r'],
      effectSummary: (r) => `致死ダメージを受けた際、${r * 2}% の確率で踏みとどまり体力回復`,
    },
  ],

  crafting: [
    {
      id: 'craft_0',
      skillId: 'crafting',
      tier: 0,
      xPct: 50,
      name: '基地建築家',
      maxRank: 5,
      effectSummary: (r) => `壁・床・フェンス・橋を製作したとき +${r * 6}% 確率で追加アイテム1個獲得`,
    },
    {
      id: 'craft_1l',
      skillId: 'crafting',
      tier: 1,
      xPct: 33,
      name: '道具の達人',
      maxRank: 5,
      requires: ['craft_0'],
      effectSummary: (r) => `道具・武器の製作時 +${r * 4}% 確率で素材を1個返還`,
    },
    {
      id: 'craft_1r',
      skillId: 'crafting',
      tier: 1,
      xPct: 67,
      name: '高品質装備',
      maxRank: 5,
      requires: ['craft_0'],
      effectSummary: (r) => `装備中の防具防御力 +${r * 3}%`,
    },
    {
      id: 'craft_2l',
      skillId: 'crafting',
      tier: 2,
      xPct: 18,
      name: '錬金術師',
      maxRank: 5,
      requires: ['craft_1l'],
      effectSummary: (r) => `錬金台・蒸留台での製作時 +${r * 4}% 確率で追加1個獲得`,
    },
    {
      id: 'craft_2c',
      skillId: 'crafting',
      tier: 2,
      xPct: 50,
      name: '工業スペシャリスト',
      maxRank: 5,
      requires: ['craft_1l', 'craft_1r'],
      effectSummary: (r) => `電線・線路・ベルトコンベアを製作したとき、獲得数が固定で +${r} 個増加`,
    },
    {
      id: 'craft_2r',
      skillId: 'crafting',
      tier: 2,
      xPct: 82,
      name: '宝飾職人',
      maxRank: 5,
      requires: ['craft_1r'],
      effectSummary: (r) => `ネックレスまたは指輪装備中、攻撃力 +${r * 2}`,
    },
    {
      id: 'craft_3l',
      skillId: 'crafting',
      tier: 3,
      xPct: 33,
      name: '鍛冶屋',
      maxRank: 5,
      requires: ['craft_2l', 'craft_2c'],
      effectSummary: (r) => `作業台での製作時 +${r * 5}% 確率で消費素材を1個節約`,
    },
    {
      id: 'craft_3r',
      skillId: 'crafting',
      tier: 3,
      xPct: 67,
      name: '壊れぬ守り',
      maxRank: 5,
      requires: ['craft_2c', 'craft_2r'],
      effectSummary: (r) => `体力が50%未満のとき、防御力 +${r * 6}%`,
    },
  ],

  range: [
    {
      id: 'range_0',
      skillId: 'range',
      tier: 0,
      xPct: 50,
      name: 'ラピッドショット',
      maxRank: 5,
      effectSummary: (r) => `遠距離攻撃速度 +${r * 2}%`,
    },
    {
      id: 'range_1l',
      skillId: 'range',
      tier: 1,
      xPct: 33,
      name: '勢いの持続',
      maxRank: 5,
      requires: ['range_0'],
      effectSummary: (r) => `遠距離命中毎にダメージ+2%累積 (最大 ${r * 2} 回)`,
    },
    {
      id: 'range_1r',
      skillId: 'range',
      tier: 1,
      xPct: 67,
      name: '弱点看破',
      maxRank: 5,
      requires: ['range_0'],
      effectSummary: (r) => `遠距離命中時 +${r * 2}% 確率で4秒間クリティカル率+50%`,
    },
    {
      id: 'range_2l',
      skillId: 'range',
      tier: 2,
      xPct: 18,
      name: 'スライム弾',
      maxRank: 5,
      requires: ['range_1l'],
      effectSummary: (r) => `遠距離命中時20%の確率で敵の移動速度 -${r * 8}%`,
    },
    {
      id: 'range_2c',
      skillId: 'range',
      tier: 2,
      xPct: 50,
      name: '突撃準備',
      maxRank: 5,
      requires: ['range_1l', 'range_1r'],
      effectSummary: (r) => `遠距離命中時 +${r * 4}% 確率で次の近接ダメージ+30%`,
    },
    {
      id: 'range_2r',
      skillId: 'range',
      tier: 2,
      xPct: 82,
      name: 'スタンショット',
      maxRank: 5,
      requires: ['range_1r'],
      effectSummary: (r) => `遠距離命中時 +${r * 4}% 確率で敵を短時間スタン`,
    },
    {
      id: 'range_3l',
      skillId: 'range',
      tier: 3,
      xPct: 33,
      name: '集中射撃',
      maxRank: 5,
      requires: ['range_2l', 'range_2c'],
      effectSummary: (r) => `3秒間立ち止まると遠距離ダメージ +${r * 5}%`,
    },
    {
      id: 'range_3r',
      skillId: 'range',
      tier: 3,
      xPct: 67,
      name: '精密強化',
      maxRank: 5,
      requires: ['range_2c', 'range_2r'],
      effectSummary: (r) => `遠距離クリティカルダメージ +${r * 8}%`,
    },
  ],

  gardening: [
    {
      id: 'garden_0',
      skillId: 'gardening',
      tier: 0,
      xPct: 50,
      name: '感謝の園芸家',
      maxRank: 5,
      effectSummary: (r) => `作物収穫時に +${r * 5}% の確率で種を追加獲得`,
    },
    {
      id: 'garden_1l',
      skillId: 'gardening',
      tier: 1,
      xPct: 33,
      name: '野菜を食べよう！',
      maxRank: 5,
      requires: ['garden_0'],
      effectSummary: (r) => `作物・植物料理を食べたときの満腹度回復 +${r * 5}%`,
    },
    {
      id: 'garden_1r',
      skillId: 'gardening',
      tier: 1,
      xPct: 67,
      name: '目の保養',
      maxRank: 5,
      requires: ['garden_0'],
      effectSummary: (r) => `作物を収穫すると満腹度を +${r} 回復`,
    },
    {
      id: 'garden_2l',
      skillId: 'gardening',
      tier: 2,
      xPct: 18,
      name: 'トゲトゲの武器',
      maxRank: 5,
      requires: ['garden_1l'],
      effectSummary: (r) => `クリティカルダメージ +${r * 5}%`,
    },
    {
      id: 'garden_2c',
      skillId: 'gardening',
      tier: 2,
      xPct: 50,
      name: 'トゲの皮膚',
      maxRank: 5,
      requires: ['garden_1l', 'garden_1r'],
      effectSummary: (r) => `近接被弾時に攻撃者へ反射ダメージ ${r * 10}`,
    },
    {
      id: 'garden_2r',
      skillId: 'gardening',
      tier: 2,
      xPct: 82,
      name: '毒塗りの武器',
      maxRank: 5,
      requires: ['garden_1r'],
      effectSummary: (r) => `攻撃命中時 +${r * 3}% 確率で敵に毒(持続ダメージ)を付与`,
    },
    {
      id: 'garden_3l',
      skillId: 'gardening',
      tier: 3,
      xPct: 33,
      name: '熟練の園芸家',
      maxRank: 5,
      requires: ['garden_2l', 'garden_2c'],
      effectSummary: (r) => `収穫時に +${r * 3}% 確率で黄金の作物(追加収穫物)を獲得`,
    },
    {
      id: 'garden_3r',
      skillId: 'gardening',
      tier: 3,
      xPct: 67,
      name: '猛毒',
      maxRank: 5,
      requires: ['garden_2c', 'garden_2r'],
      effectSummary: (r) => `毒状態の敵に対する与ダメージ +${r * 5}%`,
    },
  ],

  fishing: [
    {
      id: 'fish_0',
      skillId: 'fishing',
      tier: 0,
      xPct: 50,
      name: '改善されたエサ',
      maxRank: 5,
      effectSummary: (r) => `魚のかかり速度 +${r * 5}%`,
    },
    {
      id: 'fish_1l',
      skillId: 'fishing',
      tier: 1,
      xPct: 33,
      name: '釣り人の幸運',
      maxRank: 5,
      requires: ['fish_0'],
      effectSummary: (r) => `釣り針に魚がかかる確率 +${r * 4}%`,
    },
    {
      id: 'fish_1r',
      skillId: 'fishing',
      tier: 1,
      xPct: 67,
      name: 'アングラーの利点',
      maxRank: 5,
      requires: ['fish_0'],
      effectSummary: (r) => `レアな魚がかかる確率 +${r * 2}%`,
    },
    {
      id: 'fish_2l',
      skillId: 'fishing',
      tier: 2,
      xPct: 18,
      name: 'パターンの学習',
      maxRank: 5,
      requires: ['fish_1l'],
      effectSummary: (r) => `回避確率 +${r * 2}%`,
    },
    {
      id: 'fish_2c',
      skillId: 'fishing',
      tier: 2,
      xPct: 50,
      name: '安定した足元',
      maxRank: 5,
      requires: ['fish_1l', 'fish_1r'],
      effectSummary: (r) => `滑りやすい地形の影響 -${r * 10}%`,
    },
    {
      id: 'fish_2r',
      skillId: 'fishing',
      tier: 2,
      xPct: 82,
      name: '噛みごたえのあるエサ',
      maxRank: 5,
      requires: ['fish_1r'],
      effectSummary: (r) => `釣り成功時にエサを消費しない確率 +${r * 5}%`,
    },
    {
      id: 'fish_3l',
      skillId: 'fishing',
      tier: 3,
      xPct: 33,
      name: '鍛えられた照準',
      maxRank: 5,
      requires: ['fish_2l', 'fish_2c'],
      effectSummary: (r) => `釣り力の ${r * 6}% を遠距離ダメージに加算`,
    },
    {
      id: 'fish_3r',
      skillId: 'fishing',
      tier: 3,
      xPct: 67,
      name: 'オメガ3の力！',
      maxRank: 5,
      requires: ['fish_2c', 'fish_2r'],
      effectSummary: (r) => `魚料理を食べた後、ボスへのダメージ +${r * 3}%`,
    },
  ],

  cooking: [
    {
      id: 'cook_0',
      skillId: 'cooking',
      tier: 0,
      xPct: 50,
      name: '栄養を余さず活用',
      maxRank: 5,
      effectSummary: (r) => `調理した料理による満腹度回復 +${r * 5}%`,
    },
    {
      id: 'cook_1l',
      skillId: 'cooking',
      tier: 1,
      xPct: 33,
      name: '選り好みしない',
      maxRank: 5,
      requires: ['cook_0'],
      effectSummary: (r) => `満腹による自然回復の発動条件 -${r * 2}%`,
    },
    {
      id: 'cook_1r',
      skillId: 'cooking',
      tier: 1,
      xPct: 67,
      name: '健康的な食事',
      maxRank: 5,
      requires: ['cook_0'],
      effectSummary: (r) => `料理を食べた際のバフ効果量 +${r * 20}%`,
    },
    {
      id: 'cook_2l',
      skillId: 'cooking',
      tier: 2,
      xPct: 18,
      name: 'ファストフード',
      maxRank: 5,
      requires: ['cook_1l'],
      effectSummary: (r) => `料理を食べるとバフ中 近接攻撃速度 +${r}%`,
    },
    {
      id: 'cook_2c',
      skillId: 'cooking',
      tier: 2,
      xPct: 50,
      name: '長持ちする料理',
      maxRank: 5,
      requires: ['cook_1l', 'cook_1r'],
      effectSummary: (r) => `料理バフの持続時間 +${r * 6}%`,
    },
    {
      id: 'cook_2r',
      skillId: 'cooking',
      tier: 2,
      xPct: 82,
      name: '料理の香り',
      maxRank: 5,
      requires: ['cook_1r'],
      effectSummary: (r) => `料理バフ中の全与ダメージ +${r * 4}%`,
    },
    {
      id: 'cook_3l',
      skillId: 'cooking',
      tier: 3,
      xPct: 33,
      name: '料理の鉄人',
      maxRank: 5,
      requires: ['cook_2l', 'cook_2c'],
      effectSummary: (r) => `調理時の追加料理発生確率 +${r * 5}%`,
    },
    {
      id: 'cook_3r',
      skillId: 'cooking',
      tier: 3,
      xPct: 67,
      name: '思いやりの共有',
      maxRank: 5,
      requires: ['cook_2c', 'cook_2r'],
      effectSummary: (r) => `毎秒 +${(r * 0.1).toFixed(1)} 体力を自動回復`,
    },
  ],

  magic: [
    {
      id: 'magic_0',
      skillId: 'magic',
      tier: 0,
      xPct: 50,
      name: '真実の目',
      maxRank: 5,
      effectSummary: (r) => `クリティカルヒット確率 +${r}%`,
    },
    {
      id: 'magic_1l',
      skillId: 'magic',
      tier: 1,
      xPct: 33,
      name: 'マナチャネリング',
      maxRank: 5,
      requires: ['magic_0'],
      effectSummary: (r) => `クリティカル時に消費マナの ${r * 10}% を回復`,
    },
    {
      id: 'magic_1r',
      skillId: 'magic',
      tier: 1,
      xPct: 67,
      name: '狂乱の神秘術',
      maxRank: 5,
      requires: ['magic_0'],
      effectSummary: (r) => `クリティカル時、短時間魔法ダメージ +${r * 10}%`,
    },
    {
      id: 'magic_2l',
      skillId: 'magic',
      tier: 2,
      xPct: 18,
      name: 'ベストオフェンス',
      maxRank: 5,
      requires: ['magic_1l'],
      effectSummary: (r) => `魔法バリアの ${r * 4}% を魔法ダメージに加算`,
    },
    {
      id: 'magic_2c',
      skillId: 'magic',
      tier: 2,
      xPct: 50,
      name: '精神的防御',
      maxRank: 5,
      requires: ['magic_1l', 'magic_1r'],
      effectSummary: (r) => `追加最大マナの ${r * 20}% を魔法バリアに加算`,
    },
    {
      id: 'magic_2r',
      skillId: 'magic',
      tier: 2,
      xPct: 82,
      name: '神秘力注入',
      maxRank: 5,
      requires: ['magic_1r'],
      effectSummary: (r) => `毎秒魔法バリアの ${(r * 0.5).toFixed(1)}% 分マナ回復`,
    },
    {
      id: 'magic_3l',
      skillId: 'magic',
      tier: 3,
      xPct: 33,
      name: 'フルチャージ',
      maxRank: 5,
      requires: ['magic_2l', 'magic_2c'],
      effectSummary: (r) => `残りマナ量に応じて魔法ダメージ最大 +${r * 6}%`,
    },
    {
      id: 'magic_3r',
      skillId: 'magic',
      tier: 3,
      xPct: 67,
      name: 'マナチャージ',
      maxRank: 5,
      requires: ['magic_2c', 'magic_2r'],
      effectSummary: (r) => `詠唱中のマナ回復速度 +${r * 6}%`,
    },
  ],

  summoning: [
    {
      id: 'sum_0',
      skillId: 'summoning',
      tier: 0,
      xPct: 50,
      name: '凶暴な生物',
      maxRank: 5,
      effectSummary: (r) => `ミニオンの攻撃速度 +${r * 4}%`,
    },
    {
      id: 'sum_1l',
      skillId: 'summoning',
      tier: 1,
      xPct: 33,
      name: 'クリティカルコマンド',
      maxRank: 5,
      requires: ['sum_0'],
      effectSummary: (r) => `ミニオンのクリティカル確率 +${r * 4}%`,
    },
    {
      id: 'sum_1r',
      skillId: 'summoning',
      tier: 1,
      xPct: 67,
      name: '数の力',
      maxRank: 5,
      requires: ['sum_0'],
      effectSummary: (r) => `活動中ミニオン1体につき遠距離攻撃速度 +${r * 2}%`,
    },
    {
      id: 'sum_2l',
      skillId: 'summoning',
      tier: 2,
      xPct: 18,
      name: 'トリクルダウンアルカナ',
      maxRank: 5,
      requires: ['sum_1l'],
      effectSummary: (r) => `魔法ダメージ上昇量の ${r * 10}% をミニオンダメージに加算`,
    },
    {
      id: 'sum_2c',
      skillId: 'summoning',
      tier: 2,
      xPct: 50,
      name: 'タフギャング',
      maxRank: 5,
      requires: ['sum_1l', 'sum_1r'],
      effectSummary: (r) => `活動中ミニオン1体につき魔法バリア +${r * 15}`,
    },
    {
      id: 'sum_2r',
      skillId: 'summoning',
      tier: 2,
      xPct: 82,
      name: '集団の努力',
      maxRank: 5,
      requires: ['sum_1r'],
      effectSummary: (r) => `活動中ミニオン1体につき魔法ダメージ +${r * 2}%`,
    },
    {
      id: 'sum_3l',
      skillId: 'summoning',
      tier: 3,
      xPct: 33,
      name: '現世への渇望',
      maxRank: 5,
      requires: ['sum_2l', 'sum_2c'],
      effectSummary: (r) => `ミニオンの召喚持続時間 +${r * 10}%`,
    },
    {
      id: 'sum_3r',
      skillId: 'summoning',
      tier: 3,
      xPct: 67,
      name: '代理寄生',
      maxRank: 5,
      requires: ['sum_2c', 'sum_2r'],
      effectSummary: (r) => `ミニオン消滅時、プレイヤーの体力を ${r}% 回復`,
    },
  ],

  explosives: [
    {
      id: 'exp_0',
      skillId: 'explosives',
      tier: 0,
      xPct: 50,
      name: '高速爆薬',
      maxRank: 5,
      effectSummary: (r) => `爆発物の爆発範囲 +${r * 10}%`,
    },
    {
      id: 'exp_1l',
      skillId: 'explosives',
      tier: 1,
      xPct: 33,
      name: 'ファントム爆弾',
      maxRank: 5,
      requires: ['exp_0'],
      effectSummary: (r) => `爆発物を使用時に消費しない確率 +${r * 6}%`,
    },
    {
      id: 'exp_1r',
      skillId: 'explosives',
      tier: 1,
      xPct: 67,
      name: '自動サルベージ',
      maxRank: 5,
      requires: ['exp_0'],
      effectSummary: (r) => `爆発物が素材をドロップする確率 +${r * 6}%`,
    },
    {
      id: 'exp_2l',
      skillId: 'explosives',
      tier: 2,
      xPct: 18,
      name: '複合鎧',
      maxRank: 5,
      requires: ['exp_1l'],
      effectSummary: (r) => `自分と味方の爆発による被ダメージ -${r * 16}%`,
    },
    {
      id: 'exp_2c',
      skillId: 'explosives',
      tier: 2,
      xPct: 50,
      name: 'マナブラスト',
      maxRank: 5,
      requires: ['exp_1l', 'exp_1r'],
      effectSummary: (r) => `爆発物起爆時にマナを +${r * 5} 回復`,
    },
    {
      id: 'exp_2r',
      skillId: 'explosives',
      tier: 2,
      xPct: 82,
      name: 'アドレナリンラッシュ',
      maxRank: 5,
      requires: ['exp_1r'],
      effectSummary: (r) => `爆発物起爆後、短時間近接ダメージ +${r * 10}%`,
    },
    {
      id: 'exp_3l',
      skillId: 'explosives',
      tier: 3,
      xPct: 33,
      name: 'アフターバーン',
      maxRank: 5,
      requires: ['exp_2l', 'exp_2c'],
      effectSummary: (r) => `燃焼ダメージ +${r * 10}%`,
    },
    {
      id: 'exp_3r',
      skillId: 'explosives',
      tier: 3,
      xPct: 67,
      name: 'ナパーム',
      maxRank: 5,
      requires: ['exp_2c', 'exp_2r'],
      effectSummary: (r) => `爆発時にナパームを生成する確率 +${r * 20}%`,
    },
  ],
};
