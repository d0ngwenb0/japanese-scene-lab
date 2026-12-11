export interface GrammarPoint {
  level: string;
  num: number;
  label: string;
  zh: string;
}

type GrammarPayload = Record<string, GrammarPoint[]>;

let grammar: GrammarPayload = {};
let ready = false;
let loadPromise: Promise<void> | null = null;

export function isGrammarReady(): boolean {
  return ready;
}

export function ensureGrammarLoaded(): Promise<void> {
  if (ready) return Promise.resolve();
  if (!loadPromise) {
    loadPromise = import('../data/grammar.json')
      .then((mod) => {
        const payload = (mod.default ?? mod) as unknown as GrammarPayload;
        grammar = payload;
        ready = true;
      })
      .catch(() => {
        loadPromise = null;
      });
  }
  return loadPromise;
}

export function getScenarioGrammar(id: string): readonly GrammarPoint[] | null {
  if (!ready || !Object.hasOwn(grammar, id)) return null;
  return grammar[id];
}
