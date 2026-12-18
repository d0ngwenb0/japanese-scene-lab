import type { Scenario } from '../types';
import { stripFurigana } from './copy';

export type TurnRole = 'left' | 'right' | 'narrator';

/**
 * 为对话和 JLPT 听力分配说话人的气泡左右角色：
 * - 若场景显式标记 `self: true`，右侧为「你」、左侧为对方；
 * - 否则将旁白（narrator / ナレーター）标为 `'narrator'`，其余说话人按首次出场顺序奇左偶右交替排列。
 */
export function resolveTurnSides(scenario: Scenario): {
  sideBySpeaker: Map<string, TurnRole>;
  isMonologue: boolean;
} {
  const sideBySpeaker = new Map<string, TurnRole>();
  const hasExplicitSelf = scenario.speakers.some((s) => s.self);
  if (hasExplicitSelf) {
    for (const s of scenario.speakers) {
      sideBySpeaker.set(s.id, s.self ? 'right' : 'left');
    }
    return { sideBySpeaker, isMonologue: false };
  }

  const narratorIds = new Set<string>();
  for (const s of scenario.speakers) {
    if (s.id === 'narrator' || stripFurigana(s.label).includes('ナレーター')) {
      narratorIds.add(s.id);
      sideBySpeaker.set(s.id, 'narrator');
    }
  }

  const nonNarratorOrder: string[] = [];
  for (const line of scenario.lines) {
    if (narratorIds.has(line.speaker)) continue;
    if (!nonNarratorOrder.includes(line.speaker)) {
      nonNarratorOrder.push(line.speaker);
    }
  }

  nonNarratorOrder.forEach((speakerId, idx) => {
    sideBySpeaker.set(speakerId, idx % 2 === 1 ? 'right' : 'left');
  });

  return {
    sideBySpeaker,
    isMonologue: nonNarratorOrder.length <= 1,
  };
}
