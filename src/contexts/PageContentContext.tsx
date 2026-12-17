import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from 'react';
import { CURRENT_PAGE_CONTENT, type CurrentPageSection } from '@/data/geo-current-page-content';
import { PUBLISHED_SECTIONS } from '@/data/geo-published';
import { supabase } from '@/integrations/supabase/client';
import { normalizeContentSections } from '@/lib/content-style';

const PAGE_ID_ALIASES: Record<string, string[]> = {
  'knowledge:פריחה-אחרי-במבה': ['bamba-reaction'],
  'bamba-reaction': ['knowledge:פריחה-אחרי-במבה'],
  // GEO system uses 'milk-allergy' but if a route is ever created it would use 'knowledge:אלרגיה-לחלב-בילדים'
  'milk-allergy': ['knowledge:אלרגיה-לחלב-בילדים'],
  'knowledge:אלרגיה-לחלב-בילדים': ['milk-allergy'],
  // GEO system uses 'atopic-dermatitis' but if a route is ever created it would use 'knowledge:אקזמה-אטופית-בילדים'
  'atopic-dermatitis': ['knowledge:אקזמה-אטופית-בילדים'],
  'knowledge:אקזמה-אטופית-בילדים': ['atopic-dermatitis'],
};

function getPageIdCandidates(pageId: string) {
  return [pageId, ...(PAGE_ID_ALIASES[pageId] ?? [])];
}

function getSectionsForPage(source: Record<string, CurrentPageSection[]>, pageId: string): CurrentPageSection[] {
  for (const candidate of getPageIdCandidates(pageId)) {
    const sections = source[candidate];
    if (sections) {
      return sections;
    }
  }

  return [];
}

function hasOverrideForPage(overrides: PageContentOverrides, pageId: string) {
  return getPageIdCandidates(pageId).some((candidate) => candidate in overrides);
}

interface PageContentOverrides {
  [pageId: string]: CurrentPageSection[];
}

interface PageContentContextType {
  getSection: (pageId: string, sectionIndex: number) => CurrentPageSection | undefined;
  getSections: (pageId: string) => CurrentPageSection[];
  setSections: (pageId: string, sections: CurrentPageSection[]) => void;
  hasOverride: (pageId: string) => boolean;
  resetPage: (pageId: string) => void;
  /** Re-hydrate a single page from DB (call after cluster action mutates page_content_overrides) */
  refreshPage: (pageId: string) => Promise<void>;
}

const PageContentContext = createContext<PageContentContextType | null>(null);

export function PageContentProvider({ children }: { children: ReactNode }) {
  const [overrides, setOverrides] = useState<PageContentOverrides>({});

  useEffect(() => {
    // Editor state is private. Never fetch or hydrate it on public pages.
    if (!window.location.pathname.startsWith('/admin/geo')) return;
    let cancelled = false;
    void supabase.from('page_content_overrides').select('page_id, sections').then(({data}) => {
      if (cancelled || !data) return;
      const drafts: PageContentOverrides = {};
      for (const row of data) {
        if (Array.isArray(row.sections)) drafts[row.page_id] = normalizeContentSections(row.sections as unknown as CurrentPageSection[]);
      }
      setOverrides(prev => ({ ...drafts, ...prev }));
    });
    return () => { cancelled = true; };
  }, []);

  const getSections = useCallback((pageId: string): CurrentPageSection[] => {
    const overrideSections = getSectionsForPage(overrides, pageId);
    if (overrideSections.length > 0) {
      return overrideSections;
    }

    return getSectionsForPage(CURRENT_PAGE_CONTENT, pageId);
  }, [overrides]);

  const getSection = useCallback((pageId: string, sectionIndex: number): CurrentPageSection | undefined => {
    const sections = getSections(pageId);
    return sections[sectionIndex];
  }, [getSections]);

  const setSections = useCallback((pageId: string, sections: CurrentPageSection[]) => {
    setOverrides(prev => ({ ...prev, [pageId]: normalizeContentSections(sections) }));
  }, []);

  const hasOverride = useCallback((pageId: string) => {
    return hasOverrideForPage(overrides, pageId);
  }, [overrides]);

  const resetPage = useCallback((pageId: string) => {
    setOverrides(prev => {
      const next = { ...prev };

      for (const candidate of getPageIdCandidates(pageId)) {
        delete next[candidate];
      }

      return next;
    });
  }, []);

  const refreshPage = useCallback(async (pageId: string) => {
    try {
      const candidates = getPageIdCandidates(pageId);
      const { data, error } = await supabase
        .from('page_content_overrides' as any)
        .select('page_id, sections, version_label')
        .in('page_id', candidates)
        .eq('version_label', 'draft')
        .order('updated_at', { ascending: false })
        .limit(1);

      if (error) throw error;

      if (data && (data as any[]).length > 0) {
        const row = (data as any[])[0];
        setOverrides(prev => ({ ...prev, [row.page_id]: normalizeContentSections(row.sections as CurrentPageSection[]) }));
      }
    } catch (err) {
      console.error('Failed to refresh page content from DB:', err);
    }
  }, []);

  return (
    <PageContentContext.Provider value={{ getSection, getSections, setSections, hasOverride, resetPage, refreshPage }}>
      {children}
    </PageContentContext.Provider>
  );
}

export function usePageContent(pageId: string) {
  // An editor navigating back to the public site cannot leak preview state.
  const release = getSectionsForPage(PUBLISHED_SECTIONS, pageId);
  const sections = release.length ? release : getSectionsForPage(CURRENT_PAGE_CONTENT, pageId);
  return {
    sections,
    getSection: (index: number) => sections[index],
    hasOverride: release.length > 0,
  };
}

export function usePageContentUpdater() {
  const ctx = useContext(PageContentContext);
  if (!ctx) {
    return {
      setSections: () => {},
      resetPage: () => {},
      refreshPage: async () => {},
      getSections: (_pageId: string) => [] as CurrentPageSection[],
      hasOverride: (_pageId: string) => false,
    };
  }
  return {
    setSections: ctx.setSections,
    resetPage: ctx.resetPage,
    refreshPage: ctx.refreshPage,
    getSections: ctx.getSections,
    hasOverride: ctx.hasOverride,
  };
}
