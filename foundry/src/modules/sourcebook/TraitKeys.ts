import { looseKey } from './Article.js';

export type TraitType = 'skills' | 'tool' | 'dr' | 'languages';
const TRAITS: TraitType[] = ['skills', 'tool', 'dr', 'languages'];

/**
 * dnd5e trait keys looked up by the name the book uses, from the choices dnd5e itself offers:
 *   skills "Sleight of Hand" → "skills:slt"    tool "Disguise Kit" → "tool:disg"
 *   tool "Calligrapher’s Supplies" → "tool:art:calligrapher"    tool "Artisan’s Tools" → "tool:art"
 *   dr "Poison" → "dr:poison"
 */
export class TraitKeys {
  private constructor(private keys: Map<TraitType, Map<string, string>>) {}

  static async load(): Promise<TraitKeys> {
    const Trait = (globalThis as any).dnd5e?.documents?.Trait;
    const keys = new Map<TraitType, Map<string, string>>();
    for (const trait of TRAITS) {
      const byName = new Map<string, string>();
      const walk = (choices: Record<string, any> | undefined, prefix: string): void => {
        for (const [key, choice] of Object.entries(choices ?? {})) {
          const full = `${prefix}:${key}`;
          const name = looseKey(choice?.label ?? '');
          if (name && !byName.has(name)) byName.set(name, full);
          walk(choice?.children, full);
        }
      };
      try {
        walk(await Trait?.choices(trait), trait);
      } catch {
        // unknown trait in this dnd5e version: names stay unresolved
      }
      keys.set(trait, byName);
    }
    return new TraitKeys(keys);
  }

  key(trait: TraitType, name: string): string | undefined {
    return this.keys.get(trait)?.get(looseKey(name));
  }

  /** Keys of the names that are known; unknown names are left out. */
  keysOf(trait: TraitType, names: string[]): string[] {
    return names.flatMap((name) => this.key(trait, name) ?? []);
  }
}
