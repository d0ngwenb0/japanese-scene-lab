import type { JlptLevel, Scenario } from '../types';

export const JLPT_LEVELS: readonly JlptLevel[] = ['N5', 'N4', 'N3', 'N2', 'N1'];

export type LevelFilter = 'all' | JlptLevel;

/** 判断值是否为合法的 JLPT 等级（N5–N1） */
export function isJlptLevel(value: unknown): value is JlptLevel {
  return JLPT_LEVELS.includes(value as JlptLevel);
}

/** 提取场景的 JLPT 等级，优先读取显式 level 字段，其次读取 jlpt.level */
export function sceneLevel(scene: Pick<Scenario, 'level' | 'jlpt'>): JlptLevel | null {
  if (isJlptLevel(scene.level)) return scene.level;
  if (isJlptLevel(scene.jlpt?.level)) return scene.jlpt.level;
  return null;
}
