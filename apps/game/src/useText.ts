import { resolveLanguage, translate, type Language, type TextKey, type TextParams } from './i18n';
import { useSettings } from './settings';

export const useLanguage = (): Language => resolveLanguage(useSettings((s) => s.language), navigator.languages);

export function useText(): (key: TextKey, params?: TextParams) => string {
  const language = useLanguage();
  return (key, params) => translate(language, key, params);
}
