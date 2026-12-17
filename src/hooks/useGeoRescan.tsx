/**
 * useGeoRescan - mutation-only hook.
 * Checks every draft section locally, without metered AI calls. Writes results
 * directly into the shared GeoLiveDataProvider state.
 * Does NOT own its own scanResults copy.
 */

import { useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useGeoLiveState, useGeoLiveActions } from '@/contexts/GeoLiveDataContext';
import { inspectDraft } from '../../supabase/functions/_shared/geo-model';
import { toast } from 'sonner';

export interface GeoScanDimension {
  dimension?: string;
  score: number;
  working: string[];
  missing: string[];
  fixes: string[];
  impact: string;
}

export interface GeoScanResult {
  pageId: string;
  scannedAt: string;
  dimensions: Record<string, GeoScanDimension> | GeoScanDimension[];
  overallScore: number;
  blockers: string[];
  recommendations: { label: string; text: string }[];
  strengths: string[];
  weaknesses: string[];
  contentHash?: string;
  persisted?: boolean;
  dataSource?: string;
  overrideKeyUsed?: string;
  scannedHeadline?: string;
  scannedPath?: string;
  scannedSectionCount?: number;
  recommendationsFilteredCount?: number;
}

export function useGeoRescan() {
  const [scanning, setScanning] = useState(false);
  const { scanResults } = useGeoLiveState();
  const { upsertScanResult } = useGeoLiveActions();

  const rescanPage = useCallback(async (
    pageId: string,
    sections: { heading: string; tag: string; content: string }[],
    pageTitle?: string,
    pagePath?: string,
  ): Promise<GeoScanResult | null> => {
    setScanning(true);
    try {
      const check = inspectDraft(sections);
      const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(sections)));
      const contentHash = Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,16);
      const scannedAt = new Date().toISOString();
      const { error } = await supabase.from('geo_scan_results').upsert({
        page_id:pageId, overall_score:check.overallScore, dimensions:check.dimensions,
        blockers:[], recommendations:check.recommendations, strengths:check.strengths,
        weaknesses:check.weaknesses, scanned_at:scannedAt, content_hash:contentHash,
      }, { onConflict:'page_id' });
      const result:GeoScanResult = { ...check, pageId, scannedAt, contentHash,
        persisted:!error, dataSource:'local_draft', scannedPath:pagePath, scannedHeadline:pageTitle,
        scannedSectionCount:sections.length };

      // Write directly into shared provider state - no local copy
      upsertScanResult(pageId, result);

      if (result.persisted) {
        toast.success(`סריקת GEO הושלמה ונשמרה - ציון: ${result.overallScore}`);
      } else {
        toast.warning(`סריקת GEO הושלמה (ציון: ${result.overallScore}) אך השמירה ל-DB נכשלה`);
      }
      return result;
    } catch (err: any) {
      console.error('GEO rescan failed:', err);
      toast.error('שגיאה בסריקת GEO: ' + (err.message || 'שגיאה לא ידועה'));
      return null;
    } finally {
      setScanning(false);
    }
  }, [upsertScanResult]);

  const getScanResult = useCallback((pageId: string) => {
    return scanResults[pageId] || null;
  }, [scanResults]);

  return { rescanPage, getScanResult, scanResults, scanning };
}
