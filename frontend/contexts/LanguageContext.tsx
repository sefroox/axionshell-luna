// ============================================
// LANGUAGE CONTEXT
// ============================================

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { Language, t as translate, LANGUAGES, getChibiResponses, getHelpTopics } from '../services/i18nService';

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string) => string;
  languages: typeof LANGUAGES;
  chibiResponses: ReturnType<typeof getChibiResponses>;
  helpTopics: ReturnType<typeof getHelpTopics>;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

const STORAGE_KEY = 'axionshell_language';

export const LanguageProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    // Lade gespeicherte Sprache
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && ['de', 'en', 'tr', 'sr', 'pl', 'uk'].includes(saved)) {
      return saved as Language;
    }
    return 'de';
  });

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem(STORAGE_KEY, lang);
  };

  const t = (key: string) => translate(key, language);
  
  const chibiResponses = getChibiResponses(language);
  const helpTopics = getHelpTopics(language);

  return (
    <LanguageContext.Provider value={{ 
      language, 
      setLanguage, 
      t, 
      languages: LANGUAGES,
      chibiResponses,
      helpTopics
    }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = (): LanguageContextType => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};

export default LanguageContext;
