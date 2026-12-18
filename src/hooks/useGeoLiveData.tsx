import { usePublication } from '@/components/admin/geo/usePublication';
import { getRegistryEntry } from '@/data/geo-page-registry';
import { planned } from '@/lib/geo/publication';
/**
 * useGeoLiveData - thin re-export layer on top of GeoLiveDataProvider context.
 * Kept for backward-compat; all state now lives in the shared provider.
 */

import { useMemo } from 'react';
import { useGeoLiveState, useGeoLiveActions, type GeoLiveState } from '@/contexts/GeoLiveDataContext';
import { SCORED_PAGES, type ScoredPage, type DimensionScore, type ScoreDimension } from '@/data/geo-sprint5-data';
import { EXECUTION_TASKS, type ExecutionTask, type TaskStatus } from '@/data/geo-sprint6-data';
import type { GeoScanResult } from '@/hooks/useGeoRescan';

// Re-export types for consumers
export type { GeoLiveState };

/**
 * Primary hook - returns shared provider state + refresh.
 * No local copies; reads directly from GeoLiveDataProvider.
 */
export function useGeoLiveData() {
  const state = useGeoLiveState();
  const { refresh } = useGeoLiveActions();
  return { ...state, refresh };
}

function mergeScanWithStatic(scanResult: GeoScanResult, staticPage?: ScoredPage): ScoredPage {
  const dims = scanResult.dimensions;
  const dimArray: DimensionScore[] = Array.isArray(dims)
    ? dims.map((d: any) => ({
        dimension: d.dimension as ScoreDimension,
        score: d.score || 0,
        working: d.working || [],
        missing: d.missing || [],
        fixes: d.fixes || [],
        impact: d.impact || '',
      }))
    : Object.entries(dims).map(([key, val]: [string, any]) => ({
        dimension: key as ScoreDimension,
        score: val.score || 0,
        working: val.working || [],
        missing: val.missing || [],
        fixes: val.fixes || [],
        impact: val.impact || '',
      }));

  const recs = (scanResult.recommendations || []).map((r: any) => ({
    label: r.label || 'quick-win',
    text: r.text || '',
  }));

  return {
    id: scanResult.pageId,
    path: staticPage?.path || `/${scanResult.pageId}`,
    titleHe: staticPage?.titleHe || scanResult.pageId,
    type: staticPage?.type || 'service',
    weightedScore: scanResult.overallScore,
    dimensions: dimArray,
    recommendations: recs,
    strategicTags: staticPage?.strategicTags || [],
  };
}

export function useLiveScoredPages(scanResults: Record<string, GeoScanResult>): ScoredPage[] {
  const { pages } = usePublication();
  return useMemo(() => {
    const published = (path: string) => !pages || pages.some(p => p.path === path);
    const scores = new Map(SCORED_PAGES.filter(p => published(p.path)).map(p => [p.path, p]));
    for (const [id, scan] of Object.entries(scanResults)) {
      if (planned(id, pages) || scan.dataSource === 'local_draft') continue;
      const entry = getRegistryEntry(id);
      const path = entry?.pagePath ?? SCORED_PAGES.find(p => p.id === id)?.path;
      if (!path || !published(path)) continue;
      const base = SCORED_PAGES.find(p => p.path === path);
      const previous = scores.get(path);
      if (previous && previous !== base && scanResults[previous.id]?.scannedAt >= scan.scannedAt) continue;
      scores.set(path, {
        ...mergeScanWithStatic(scan, base), path,
        titleHe: base?.titleHe ?? entry?.titleHe ?? id,
      });
    }
    return Array.from(scores.values());
  }, [pages, scanResults]);
}

export function useLiveExecutionTasks(
  sprintTasks: GeoLiveState['sprintTasks'],
  clusterActions: GeoLiveState['clusterActions']
): ExecutionTask[] {
  return useMemo(() => {
    const tasks = [...EXECUTION_TASKS];

    // Mark static tasks as done if matching completed cluster actions exist
    for (let i = 0; i < tasks.length; i++) {
      const title = tasks[i].title.toLowerCase();
      for (const action of clusterActions.filter(a => a.status === 'completed')) {
        if (action.pageTitle && title.includes(action.pageTitle.substring(0, 10).toLowerCase())) {
          tasks[i] = { ...tasks[i], status: 'done' as TaskStatus };
          break;
        }
      }
    }

    // Merge real DB sprint tasks
    for (const st of sprintTasks) {
      if (!tasks.find(t => t.id === st.id)) {
        const content = (st as any).content || {};
        tasks.push({
          id: st.id,
          phase: 1,
          title: `${st.pageTitle} - ${content.actionType || st.actionType}`,
          description: `פעולה מאשכולות: ${content.actionType || st.actionType}`,
          owner: 'content',
          difficulty: 'easy',
          impact: content.priority === 'high' ? 'high' : 'medium',
          dependency: null,
          estimatedOutcome: 'שיפור כיסוי GEO',
          status: (content.status === 'done' || st.status === 'completed' ? 'done' : 'todo') as TaskStatus,
          week: 1,
          daysEstimate: content.estimatedDays || 1,
        });
      }
    }

    return tasks;
  }, [sprintTasks, clusterActions]);
}

/** Read persisted cluster assignments for a specific cluster */
export function useLiveClusterAssignments(contentBriefs: GeoLiveState['contentBriefs'], clusterId?: string) {
  return useMemo(() => {
    return contentBriefs
      .filter(b => b.briefType === 'cluster_assignment' && (!clusterId || b.clusterId === clusterId));
  }, [contentBriefs, clusterId]);
}

/** Read persisted briefs */
export function useLiveBriefs(contentBriefs: GeoLiveState['contentBriefs']) {
  return useMemo(() => {
    return contentBriefs.filter(b => b.briefType === 'brief' || b.briefType === 'draft');
  }, [contentBriefs]);
}
