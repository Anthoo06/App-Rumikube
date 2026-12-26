import { en } from './en';
import { fr, type TextKey } from './fr';

export type { TextKey };
export type Language = 'fr' | 'en';
export type TextParams = Record<string, string | number>;

const TEXTS: Record<Language, Record<TextKey, string>> = { fr, en };

export function translate(language: Language, key: TextKey, params: TextParams = {}): string {
  return TEXTS[language][key].replace(/\{(\w+)\}/g, (hole, name: string) => String(params[name] ?? hole));
}

export function resolveLanguage(choice: Language | 'auto', preferred: readonly string[]): Language {
  if (choice !== 'auto') return choice;
  for (const tag of preferred) {
    const language = tag.toLowerCase().split('-')[0];
    if (language === 'fr' || language === 'en') return language;
  }
  return 'fr';
}
