import type { Scenario } from '../types';

export const CATEGORY_OPTIONS = [
  { value: 'food', label: '餐饮美食' },
  { value: 'shopping', label: '购物消费' },
  { value: 'transport', label: '出行交通' },
  { value: 'travel', label: '旅行观光' },
  { value: 'home', label: '居住邻里' },
  { value: 'social', label: '交友日常' },
  { value: 'medical', label: '就医健康' },
  { value: 'service', label: '生活服务' },
  { value: 'admin', label: '行政政务' },
  { value: 'study', label: '学习校园' },
  { value: 'work', label: '职场商务' },
  { value: 'opinion', label: '观点文化' },
] as const;

export const CATEGORY_ACCENTS: Record<Exclude<SceneCategory, 'other'>, readonly [string, string]> = {
  food: ['#d97706', '#fbbf24'],
  shopping: ['#db2777', '#f472b6'],
  transport: ['#4f46e5', '#818cf8'],
  travel: ['#0369a1', '#38bdf8'],
  home: ['#059669', '#34d399'],
  social: ['#8c5a3c', '#c98b63'],
  medical: ['#0891b2', '#22d3ee'],
  service: ['#9333ea', '#c084fc'],
  admin: ['#0f766e', '#2dd4bf'],
  study: ['#0d9488', '#2dd4bf'],
  work: ['#2563eb', '#60a5fa'],
  opinion: ['#475569', '#94a3b8'],
};

export type SceneCategory = (typeof CATEGORY_OPTIONS)[number]['value'] | 'other';
export type CategoryFilter = 'all' | SceneCategory;

export function isSceneCategory(value: unknown): value is SceneCategory {
  return (
    value === 'other' ||
    CATEGORY_OPTIONS.some((option) => option.value === value)
  );
}

export function categoryLabel(category: SceneCategory): string {
  if (category === 'other') return '其他';
  return CATEGORY_OPTIONS.find((option) => option.value === category)?.label ?? '其他';
}

export function sceneCategory(scene: Pick<Scenario, 'id'> & { category?: string }): SceneCategory {
  return isSceneCategory(scene.category) ? scene.category : 'other';
}
