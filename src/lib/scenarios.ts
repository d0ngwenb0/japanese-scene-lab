import type { Scenario } from '../types';

let cache: Scenario[] | null = null;
let pending: Promise<Scenario[]> | null = null;

/**
 * 动态加载全部场景数据（约 700KB），从首屏主包中拆出，避免拖慢加载。
 * 首次调用发起请求，之后返回缓存；按「最新优先」倒序排列。
 */
export function loadScenarios(): Promise<Scenario[]> {
  if (cache) return Promise.resolve(cache);
  if (!pending) {
    pending = import('../data/scenarios.json').then((mod) => {
      cache = [...(mod.default as Scenario[])].reverse();
      return cache;
    });
  }
  return pending;
}
