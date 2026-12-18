import type { CurrentPageSection } from '@/data/geo-current-page-content';
import { useState, useCallback, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import {
  CONTENT_TRANSFORMS, WORKFLOW_STATUS_CONFIG, PRIORITY_CONFIG,
  type ContentTransform, type WorkflowStatus, type PriorityLevel,
} from '@/data/geo-content-transforms';
import { planned } from '@/lib/geo/publication';
import { PublicationLabel } from './GeoPublication';
import { usePublication } from './usePublication';
import { useQueryClient } from '@tanstack/react-query';
import {
  initializeLiveContent, initializeRecommendations,
  type LivePageContent, type EditableRecommendation,
} from '@/data/geo-live-content';
import { detectMismatches, getRegistryEntry } from '@/data/geo-page-registry';
import { usePageContentUpdater } from '@/contexts/PageContentContext';
import { WORKSPACE_BRIEFS } from '@/data/geo-workspace-briefs';
import { usePageContentPersistence } from '@/hooks/usePageContentPersistence';
import { useGeoRescan, type GeoScanResult } from '@/hooks/useGeoRescan';
import { useGeoLiveActions } from '@/contexts/GeoLiveDataContext';
import { useGeoWorkflows, type PageWorkflow } from '@/hooks/useGeoWorkflows';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';

import { DiagnosisTab, StructureTab } from './GeoTransformTabs';
import { PrePublishChecklist } from './GeoPrePublishChecklist';
import { GeoLiveEditor } from './GeoLiveEditor';
import {
  AlertTriangle, ArrowRight, Calendar, FileText, Filter, Save,
  Microscope, PenLine, RefreshCw, StickyNote, User, Zap, Loader2,
  CheckCircle2, XCircle, TrendingUp,
} from 'lucide-react';

// ── Default workflow seeds (used as fallback before DB loads) ──
const DEFAULT_WORKFLOWS: Record<string, PageWorkflow> = Object.fromEntries(
  CONTENT_TRANSFORMS.map(t => {
    const isNew = planned(t.pageId);
    return [t.pageId, {
      status: isNew ? 'medical_review' : 'not_reviewed',
      priority: isNew ? 'medium' : t.diagnosis.geoBlockers.length >= 3 ? 'critical' : t.diagnosis.geoBlockers.length >= 2 ? 'high' : 'medium',
      owner: '',
      lastReviewed: '',
      notes: '',
    }];
  })
);

const ALL_STATUSES: WorkflowStatus[] = [
  'not_reviewed', 'rewrite_needed', 'in_progress', 'medical_review',
  'approved', 'ready_to_publish', 'published', 're_audit',
];

function StatusBadge({ status }: { status: string }) {
  const cfg = WORKFLOW_STATUS_CONFIG[status as WorkflowStatus] || WORKFLOW_STATUS_CONFIG['not_reviewed'];
  return <Badge className={`text-[10px] border ${cfg.color}`}>{cfg.label}</Badge>;
}

function PriorityBadge({ priority }: { priority: string }) {
  const cfg = PRIORITY_CONFIG[priority as PriorityLevel] || PRIORITY_CONFIG['medium'];
  return <Badge className={`text-[10px] ${cfg.color}`}>{cfg.label}</Badge>;
}

function TransformCard({
  transform, workflow, onClick, scanResult, hasDraft,
}: {
  transform: ContentTransform;
  workflow: PageWorkflow;
  onClick: () => void;
  scanResult?: GeoScanResult | null;
  hasDraft?: boolean;
}) {
  const { pages } = usePublication();
  const isNew = planned(transform.pageId, pages);
  const brief = WORKSPACE_BRIEFS.find(b => b.id === transform.pageId);
  if (!brief) return null;
  const blockers = scanResult?.dataSource === 'local_draft' ? transform.diagnosis.geoBlockers.length
    : scanResult?.blockers?.length ?? transform.diagnosis.geoBlockers.length;
  const changes = transform.changeLog.length;
  const currentScore = scanResult?.overallScore ?? brief.currentGeoScore;


  return (
    <Card
      className="border-border/50 cursor-pointer hover:border-primary/40 transition-colors"
      onClick={onClick}
    >
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-4 mb-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              {!isNew && !hasDraft && <StatusBadge status={workflow.status} />}
              <PublicationLabel id={transform.pageId} hasDraft={hasDraft} />
              {!isNew && <PriorityBadge priority={workflow.priority} />}
              <Badge variant="outline" className="text-[10px]">{brief.pageType}</Badge>
              {scanResult && (
                <Badge className="text-[9px] bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 gap-1">
                  <CheckCircle2 className="h-2.5 w-2.5" />
                  {isNew || scanResult.dataSource === 'local_draft' ? 'ציון טיוטה' : 'בדיקה שמורה'}
                </Badge>
              )}
            </div>
            <h3 className="text-sm font-bold text-foreground">{brief.suggestedTitle}</h3>
            <p className="text-[11px] font-mono text-muted-foreground mt-0.5">{brief.pagePath}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className={`text-2xl font-bold ${isNew ? 'text-muted-foreground' : currentScore >= 7 ? 'text-primary' : currentScore >= 5 ? 'text-amber-600' : currentScore === 0 ? 'text-muted-foreground' : 'text-destructive'}`}>
              {currentScore || '-'}
            </span>
            <ArrowRight className="h-4 w-4 text-muted-foreground" />
            <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">{brief.targetGeoScore}</span>
          </div>
        </div>
        <div className="flex items-center gap-4 text-[11px] text-muted-foreground flex-wrap">
          {isNew ? <span>כתובת מתוכננת · טרם פורסם</span> : <span className="flex items-center gap-1"><AlertTriangle className="h-3 w-3" />{blockers} חוסמי תוכן</span>}
          <span className="flex items-center gap-1"><FileText className="h-3 w-3" />{transform.draft.length} סקציות</span>
          <span className="flex items-center gap-1"><RefreshCw className="h-3 w-3" />{changes} שינויים</span>
          {scanResult?.scannedAt && (
            <span className="flex items-center gap-1">
              <Calendar className="h-3 w-3" />
              נסרק: {new Date(scanResult.scannedAt).toLocaleDateString('he-IL')}
            </span>
          )}
          {workflow.owner && (
            <span className="flex items-center gap-1"><User className="h-3 w-3" />{workflow.owner}</span>
          )}
          {workflow.notes && (
            <span className="flex items-center gap-1"><StickyNote className="h-3 w-3" />הערה</span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function WorkflowTab({
  workflow, onChange, isNew,
}: {
  workflow: PageWorkflow;
  isNew: boolean;
  onChange: (updated: PageWorkflow) => void;
}) {
  return (
    <div className="space-y-5" dir="rtl">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-muted-foreground">סטטוס</label>
          {isNew ? <p className="text-xs">דף חדש. החלטת אנה נבדקת לפי הגרסה השמורה בלשונית GEO Autopilot.</p> : <Select value={workflow.status} onValueChange={(v) => onChange({ ...workflow, status: v as WorkflowStatus })}>
            <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              {ALL_STATUSES.map(s => (
                <SelectItem key={s} value={s} className="text-xs">{WORKFLOW_STATUS_CONFIG[s].label}</SelectItem>
              ))}
            </SelectContent>
          </Select>}
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-muted-foreground">עדיפות</label>
          <Select value={workflow.priority} onValueChange={(v) => onChange({ ...workflow, priority: v as PriorityLevel })}>
            <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(['critical', 'high', 'medium', 'low'] as PriorityLevel[]).map(p => (
                <SelectItem key={p} value={p} className="text-xs">{PRIORITY_CONFIG[p].label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-muted-foreground">אחראי</label>
          <Input className="text-xs" placeholder="שם האחראי..." value={workflow.owner} onChange={(e) => onChange({ ...workflow, owner: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-muted-foreground">תאריך בדיקה אחרון</label>
          <Input type="date" className="text-xs" value={workflow.lastReviewed} onChange={(e) => onChange({ ...workflow, lastReviewed: e.target.value })} />
        </div>
      </div>
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-muted-foreground">הערות</label>
        <Textarea className="text-xs min-h-[80px]" placeholder="הערות לצוות התוכן או לרופאה..." value={workflow.notes} onChange={(e) => onChange({ ...workflow, notes: e.target.value })} />
      </div>
    </div>
  );
}

// ── Scan Results Panel ──
function ScanResultsPanel({ scanResult, previousScore }: { scanResult: GeoScanResult; previousScore: number }) {
  const isDraft = planned(scanResult.pageId, usePublication().pages) || scanResult.dataSource === 'local_draft';
  const dims = scanResult.dimensions;
  const dimArray = Array.isArray(dims) ? dims : Object.entries(dims).map(([key, val]) => ({ ...val, dimension: key }));
  const scoreDiff = scanResult.overallScore - previousScore;

  return (
    <div className="space-y-4" dir="rtl">
      {/* Score header */}
      <div className="flex items-center gap-4 p-4 rounded-xl bg-gradient-to-l from-primary/10 to-transparent border border-primary/20">
        <div className="text-center">
          <div className="text-3xl font-bold text-foreground">{scanResult.overallScore}</div>
          <div className="text-[10px] text-muted-foreground">{isDraft ? 'ציון טיוטה' : 'ציון GEO'}</div>
        </div>
        {!isDraft && previousScore > 0 && (
          <div className={`flex items-center gap-1 text-sm font-bold ${scoreDiff > 0 ? 'text-emerald-600' : scoreDiff < 0 ? 'text-destructive' : 'text-muted-foreground'}`}>
            <TrendingUp className="h-4 w-4" />
            {scoreDiff > 0 ? '+' : ''}{scoreDiff.toFixed(1)}
            <span className="text-xs font-normal text-muted-foreground mr-1">מהסריקה הקודמת ({previousScore})</span>
          </div>
        )}
        <div className="text-[10px] text-muted-foreground mr-auto">
          נסרק: {new Date(scanResult.scannedAt).toLocaleString('he-IL')}
        </div>
      </div>

      {/* Dimensions */}
      <div className="space-y-2">
        <h4 className="text-sm font-bold text-foreground">ציון לפי ממד</h4>
        {dimArray.map((d, i) => (
          <div key={d.dimension || i} className="p-3 rounded-lg border border-border/50 bg-card space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">{d.dimension || `ממד ${i + 1}`}</span>
              <span className="text-xs font-bold text-foreground">{d.score}/10</span>
            </div>
            <Progress value={d.score * 10} className="h-1.5" />
            {d.working?.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {d.working.map((w: string, j: number) => (
                  <span key={j} className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">✓ {w}</span>
                ))}
              </div>
            )}
            {d.missing?.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {d.missing.map((m: string, j: number) => (
                  <span key={j} className="text-[10px] px-1.5 py-0.5 rounded bg-destructive/10 text-destructive">✗ {m}</span>
                ))}
              </div>
            )}
            {d.fixes?.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {d.fixes.map((f: string, j: number) => (
                  <span key={j} className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary">🔧 {f}</span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Blockers */}
      {scanResult.blockers.length > 0 && (
        <div className="p-3 rounded-lg border border-destructive/30 bg-destructive/5 space-y-1">
          <h4 className="text-xs font-bold text-destructive flex items-center gap-1">
            <XCircle className="h-3.5 w-3.5" />חוסמי GEO ({scanResult.blockers.length})
          </h4>
          {scanResult.blockers.map((b, i) => (
            <p key={i} className="text-xs text-muted-foreground">• {b}</p>
          ))}
        </div>
      )}

      {/* Recommendations */}
      {scanResult.recommendations.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-bold text-foreground">המלצות</h4>
          {scanResult.recommendations.map((r, i) => (
            <div key={i} className="flex items-start gap-2 p-2 rounded-lg bg-muted/20">
              <Badge variant="outline" className="text-[10px] shrink-0">{r.label}</Badge>
              <span className="text-xs text-foreground">{r.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TransformDetail({
  transform, open, onClose, workflow, onWorkflowChange,
  checklist, onChecklistToggle,
  liveContent, recommendations,
  onLiveContentUpdate, onRecommendationsUpdate,
  onSavePermanent, isSaving, savePhase, saveButtonLabel,
  onReAudit, isScanning,
  scanResult,
  hasDraft, activeVersion, onVersionSwitch,
}: {
  transform: ContentTransform | null;
  open: boolean;
  onClose: () => void;
  workflow: PageWorkflow | null;
  onWorkflowChange: (w: PageWorkflow) => void;
  checklist: Record<string, boolean>;
  onChecklistToggle: (itemId: string, checked: boolean) => void;
  liveContent: LivePageContent | null;
  recommendations: EditableRecommendation[];
  onLiveContentUpdate: (content: LivePageContent) => void;
  onRecommendationsUpdate: (recs: EditableRecommendation[]) => void;
  onSavePermanent: () => void;
  isSaving: boolean;
  savePhase?: string;
  saveButtonLabel?: string;
  onReAudit: () => void;
  isScanning: boolean;
  scanResult: GeoScanResult | null;
  hasDraft?: boolean;
  activeVersion?: 'applied' | 'draft';
  onVersionSwitch?: (v: 'applied' | 'draft') => void;
}) {
  const { pages } = usePublication();
  if (!transform || !workflow || !liveContent) return null;
  const brief = WORKSPACE_BRIEFS.find(b => b.id === transform.pageId);
  if (!brief) return null;

  const isNew = planned(transform.pageId, pages);
  const appliedCount = recommendations.filter(r => r.status === 'applied').length;
  const mismatches = detectMismatches(transform.pageId);
  const registryEntry = getRegistryEntry(transform.pageId);
  const hasCriticalMismatch = mismatches.some(m => m.severity === 'critical');

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base flex items-center gap-3">
            <Microscope className="h-5 w-5 text-primary" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <p className="truncate">{brief.suggestedTitle}</p>
                {!isNew && !hasDraft && <StatusBadge status={workflow.status} />}
                <PublicationLabel id={transform.pageId} hasDraft={hasDraft} />
                {!isNew && <PriorityBadge priority={workflow.priority} />}
                {appliedCount > 0 && (
                  <Badge className="text-[9px] bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                    {appliedCount} הוחלו
                  </Badge>
                )}
                {scanResult && (
                  <Badge className="text-[9px] bg-primary/10 text-primary gap-1">
                    {isNew || scanResult.dataSource === 'local_draft' ? 'ציון טיוטה' : 'GEO'} {scanResult.overallScore}
                  </Badge>
                )}
              </div>
              <p className="text-xs font-mono text-muted-foreground font-normal">{brief.pagePath}</p>
            </div>
          </DialogTitle>
        </DialogHeader>

        {isNew && <p className="rounded-lg border bg-muted/30 p-3 text-sm">
          זו כתובת מתוכננת. הציון מתייחס לטיוטה בלבד. פרסום העמוד דורש אישור של אנה והפצה דרך Git.
        </p>}
        {/* Scan-vs-Live Mismatch Warnings */}
        {mismatches.length > 0 && (
          <div className="space-y-1.5 mt-2">
            {mismatches.map((m, i) => (
              <div key={i} className={`flex items-start gap-2 px-3 py-2 rounded-lg border text-xs ${
                m.severity === 'critical'
                  ? 'border-destructive/30 bg-destructive/5 text-destructive'
                  : m.severity === 'warning'
                    ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300'
                    : 'border-border/50 bg-muted/20 text-muted-foreground'
              }`}>
                <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">{m.message}</span>
                  <span className="block text-[10px] opacity-80 mt-0.5">{m.details}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Scan Source Metadata */}
        {scanResult && (
          <div className="flex items-center flex-wrap gap-2 mt-2 p-2 rounded-lg border border-border/50 bg-muted/10 text-[10px] text-muted-foreground">
            <span className="font-semibold">מקור סריקה:</span>
            <Badge variant="outline" className="text-[9px]">{isNew || scanResult.dataSource === 'local_draft' ? 'בדיקת טיוטה' : scanResult.dataSource === 'db_override' ? 'DB Override' : scanResult.dataSource === 'client_provided' ? 'תוכן מהעורך' : scanResult.dataSource || 'לא ידוע'}</Badge>
            {scanResult.overrideKeyUsed && scanResult.overrideKeyUsed !== transform.pageId && (
              <span>מפתח: <code className="bg-muted px-1 rounded">{scanResult.overrideKeyUsed}</code></span>
            )}
            {scanResult.scannedHeadline && (
              <span>כותרת נסרקת: "{scanResult.scannedHeadline.substring(0, 40)}"</span>
            )}
            {scanResult.contentHash && (
              <span>hash: <code className="bg-muted px-1 rounded">{scanResult.contentHash.substring(0, 8)}</code></span>
            )}
            {!isNew && registryEntry && registryEntry.overrideKey !== transform.pageId && (
              <span className="text-amber-600 dark:text-amber-400">⚠ מפתח חי: {registryEntry.overrideKey}</span>
            )}
            {hasCriticalMismatch && (
              <span className="text-destructive font-bold">נדרש אימות של מקור התוכן</span>
            )}
          </div>
        )}

        {/* Version indicator */}
        {!isNew && (hasDraft || activeVersion) && (
          <div className="flex items-center gap-2 mt-2 p-2 rounded-lg border border-border/50 bg-muted/20">
            <span className="text-[10px] font-semibold text-muted-foreground">גרסה:</span>
            <button
              onClick={() => onVersionSwitch?.('applied')}
              className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors ${
                (!activeVersion || activeVersion === 'applied')
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80'
              }`}
            >
              גרסה בעורך
            </button>
            {hasDraft && (
              <button
                onClick={() => onVersionSwitch?.('draft')}
                className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors ${
                  activeVersion === 'draft'
                    ? 'bg-amber-500 text-white'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80'
                }`}
              >
                טיוטה (draft)
              </button>
            )}
            {activeVersion === 'draft' && (
              <span className="text-[10px] text-amber-600 dark:text-amber-400 mr-auto">
                ⚠ אתה צופה בטיוטה - לא פורסם לאתר
              </span>
            )}
          </div>
        )}

        {/* Save & Re-audit buttons */}
        <div className="flex justify-end gap-2 mt-2">
          <Button
            onClick={onReAudit}
            variant="outline"
            size="sm"
            className="gap-2"
            disabled={isScanning}
          >
            {isScanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            {isScanning ? 'סורק...' : 'בדיקה מקומית'}
          </Button>
          <Button
            onClick={onSavePermanent}
            disabled={isSaving || appliedCount === 0}
            className="gap-2"
            size="sm"
          >
            {(savePhase === 'saving' || savePhase === 'rescanning') ? <Loader2 className="h-4 w-4 animate-spin" /> : savePhase === 'done' ? <CheckCircle2 className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {saveButtonLabel || 'שמירת טיוטה לאישור אנה'}
          </Button>
        </div>

        <Tabs defaultValue="editor" className="mt-4" dir="rtl">
          <TabsList className="grid w-full grid-cols-6">
            <TabsTrigger value="editor" className="text-xs">עריכת טיוטה</TabsTrigger>
            <TabsTrigger value="scan" className="text-xs gap-1">
              בדיקת טיוטה
              {scanResult && <span className="text-[9px] bg-primary/20 px-1 rounded">{scanResult.overallScore}</span>}
            </TabsTrigger>
            <TabsTrigger value="workflow" className="text-xs">מעקב</TabsTrigger>
            <TabsTrigger value="diagnosis" className="text-xs">אבחון</TabsTrigger>
            <TabsTrigger value="structure" className="text-xs">מבנה GEO</TabsTrigger>
            <TabsTrigger value="checklist" className="text-xs">צ׳קליסט</TabsTrigger>
          </TabsList>

          <TabsContent value="editor" className="mt-4">
            <GeoLiveEditor
              liveContent={liveContent}
              recommendations={recommendations}
              onLiveContentUpdate={onLiveContentUpdate}
              onRecommendationsUpdate={onRecommendationsUpdate}
            />
          </TabsContent>
          <TabsContent value="scan" className="mt-4">
            {scanResult ? (
              <ScanResultsPanel scanResult={scanResult} previousScore={brief.currentGeoScore} />
            ) : (
              <div className="text-center py-12 space-y-3">
                <RefreshCw className="h-8 w-8 text-muted-foreground mx-auto" />
                <p className="text-sm text-muted-foreground">לחץ "בדיקה מקומית" כדי לסרוק את הדף</p>
                <p className="text-xs text-muted-foreground">הבדיקה מנתחת את תוכן העורך ומחשבת ציון לטיוטה</p>
              </div>
            )}
          </TabsContent>
          <TabsContent value="workflow" className="mt-4">
            <WorkflowTab isNew={isNew} workflow={workflow} onChange={onWorkflowChange} />
          </TabsContent>
          <TabsContent value="diagnosis" className="mt-4">
            <DiagnosisTab transform={transform} />
          </TabsContent>
          <TabsContent value="structure" className="mt-4">
            <StructureTab transform={transform} />
          </TabsContent>
          <TabsContent value="checklist" className="mt-4">
            <PrePublishChecklist checkedItems={checklist} onToggle={onChecklistToggle} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

// ── Save lifecycle phase ──
type SavePhase = 'idle' | 'saving' | 'rescanning' | 'done' | 'error';

// ── Main component ──
export function GeoContentTransform() {
  const { pages } = usePublication();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<ContentTransform | null>(null);
  const { workflows, checklists, updateWorkflow, toggleChecklistItem } = useGeoWorkflows(DEFAULT_WORKFLOWS);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const { setSections: setPageContentSections, getSections: getPersistedSections } = usePageContentUpdater();
  const { savePage, loadAllOverrides, saving: isSavingPermanent } = usePageContentPersistence();
  const { rescanPage, getScanResult, scanResults, scanning: isScanning } = useGeoRescan();
  const { upsertContentOverride } = useGeoLiveActions();
  const [savePhase, setSavePhase] = useState<SavePhase>('idle');

  /** Track which version (applied | draft) the user is viewing per page */
  const [activeVersion, setActiveVersion] = useState<Record<string, 'applied' | 'draft'>>({});
  /** Store draft content per page (loaded from DB) */
  const [draftContents, setDraftContents] = useState<Record<string, CurrentPageSection[]>>({});
  /** Pages that have a draft version in DB */
  const [versionsReady, setVersionsReady] = useState(false);
  const [pagesWithDraft, setPagesWithDraft] = useState<Set<string>>(new Set());

  // Load persisted overrides on mount and push into PageContentContext
  // Also detect which pages have draft versions
  useEffect(() => {
    let active = true;
    const load = loadAllOverrides().then(overrides => {
      if (!active) return;
      for (const [pageId, sections] of Object.entries(overrides)) {
        setPageContentSections(pageId, sections);
      }
    });

    // Load draft versions separately
    const versions = (async () => {
      const { data } = await supabase
        .from('page_content_overrides')
        .select('page_id, sections, version_label')
        .eq('version_label', 'draft');
      if (data && active) {
        const drafts = new Set<string>();
        const draftMap: Record<string, CurrentPageSection[]> = {};
        for (const row of data) {
          if (!Array.isArray(row.sections)) continue;
          drafts.add(row.page_id);
          draftMap[row.page_id] = row.sections as unknown as CurrentPageSection[];
        }
        setPagesWithDraft(drafts);
        setDraftContents(draftMap);
      }
    })();
    void Promise.all([load, versions]).then(() => { if (active) setVersionsReady(true); });
    return () => { active = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Live content and recommendations state per page
  const [liveContents, setLiveContents] = useState<Record<string, LivePageContent>>({});
  const [allRecommendations, setAllRecommendations] = useState<Record<string, EditableRecommendation[]>>({}); 

  const handleSavePermanent = useCallback(async () => {
    if (!selected) return;
    const content = liveContents[selected.pageId];
    if (!content) return;
    const sections = content.sections.map(s => ({
      heading: s.heading,
      tag: s.tag,
      content: s.content,
    }));

    // Phase 1: Save
    setSavePhase('saving');
    const ok = await savePage(selected.pageId, sections);
    if (!ok) {
      setSavePhase('error');
      setTimeout(() => setSavePhase('idle'), 3000);
      return;
    }

    // Update shared provider state with new override metadata
    upsertContentOverride(selected.pageId, {
      updatedAt: new Date().toISOString(),
      appliedBy: null,
    });

    setPagesWithDraft(prev => new Set([...prev, selected.pageId]));
    setDraftContents(prev => ({ ...prev, [selected.pageId]: sections }));
    void queryClient.invalidateQueries({queryKey:['geo-autopilot']});
    setSavePhase('done');
    setTimeout(() => setSavePhase('idle'), 4000);
  }, [selected, liveContents, savePage, upsertContentOverride, queryClient]);

  const handleReAudit = useCallback(async () => {
    if (!selected) return;
    const pageId = selected.pageId;
    // Use existing editor state, or load from persisted content, then static fallback
    let content = liveContents[pageId];
    if (!content) {
      const persisted = draftContents[pageId] ?? getPersistedSections(pageId);
      content = initializeLiveContent(pageId, persisted.length > 0 ? persisted : undefined);
    }
    const brief = WORKSPACE_BRIEFS.find(b => b.id === pageId);

    const result = await rescanPage(
      pageId,
      content.sections.map(s => ({ heading: s.heading, tag: s.tag, content: s.content })),
      brief?.suggestedTitle,
      brief?.pagePath,
    );

    if (result) {
      // Reconcile recommendations against current content after rescan
      const reconciledRecs = initializeRecommendations(pageId, content.sections);
      setAllRecommendations(prev => ({ ...prev, [pageId]: reconciledRecs }));
    }
  }, [selected, liveContents, rescanPage, getPersistedSections, draftContents]);

  const handleGeneralAudit = useCallback(async () => {
    for (const t of CONTENT_TRANSFORMS) {
      let content = liveContents[t.pageId];
      if (!content) {
        const persisted = draftContents[t.pageId] ?? getPersistedSections(t.pageId);
        content = initializeLiveContent(t.pageId, persisted.length > 0 ? persisted : undefined);
      }
      const brief = WORKSPACE_BRIEFS.find(b => b.id === t.pageId);

      await rescanPage(
        t.pageId,
        content.sections.map(s => ({ heading: s.heading, tag: s.tag, content: s.content })),
        brief?.suggestedTitle,
        brief?.pagePath,
      );
    }
  }, [liveContents, rescanPage, getPersistedSections, draftContents]);

  // Initialize live content via effect instead of during render
  const ensureLiveContent = useCallback((pageId: string) => {
    if (liveContents[pageId]) return;
    const persisted = draftContents[pageId] ?? getPersistedSections(pageId);
    const content = initializeLiveContent(
      pageId,
      persisted.length > 0 ? persisted : undefined,
    );
    setLiveContents(prev => ({ ...prev, [pageId]: content }));
  }, [liveContents, getPersistedSections, draftContents]);

  const ensureRecommendations = useCallback((pageId: string) => {
    if (allRecommendations[pageId]) return;
    const content = liveContents[pageId];
    const recs = initializeRecommendations(pageId, content?.sections);
    setAllRecommendations(prev => ({ ...prev, [pageId]: recs }));
  }, [allRecommendations, liveContents]);

  // Initialize content when a page is selected (via effect, not during render)
  useEffect(() => {
    if (!selected || !versionsReady) return;
    ensureLiveContent(selected.pageId);
    ensureRecommendations(selected.pageId);
  }, [selected?.pageId, versionsReady]); // eslint-disable-line react-hooks/exhaustive-deps


  const updateLiveContent = useCallback((pageId: string, content: LivePageContent) => {
    setLiveContents(prev => ({ ...prev, [pageId]: content }));
    setPageContentSections(pageId, content.sections.map(s => ({
      heading: s.heading,
      tag: s.tag,
      content: s.content,
    })));
  }, [setPageContentSections]);

  const updateRecommendations = useCallback((pageId: string, recs: EditableRecommendation[]) => {
    setAllRecommendations(prev => ({ ...prev, [pageId]: recs }));
  }, []);

  const group = (id:string) => planned(id,pages) ? 'planned' : workflows[id]?.status;
  const draftCount = CONTENT_TRANSFORMS.filter(t => group(t.pageId)==='planned').length;
  const filtered = statusFilter === 'all'
    ? CONTENT_TRANSFORMS
    : CONTENT_TRANSFORMS.filter(t => group(t.pageId) === statusFilter);

  const totalBlockers = CONTENT_TRANSFORMS.filter(t => !planned(t.pageId, pages)).reduce((sum, t) => {
    const scan = scanResults[t.pageId];
    return sum + (scan?.dataSource === 'local_draft' ? t.diagnosis.geoBlockers.length
      : scan?.blockers?.length ?? t.diagnosis.geoBlockers.length);
  }, 0);
  const totalChanges = CONTENT_TRANSFORMS.reduce((s, t) => s + t.changeLog.length, 0);
  const scannedCount = CONTENT_TRANSFORMS.filter(t => scanResults[t.pageId]).length;

  const statusCounts = ALL_STATUSES.reduce((acc, s) => {
    acc[s] = CONTENT_TRANSFORMS.filter(t => group(t.pageId) === s).length;
    return acc;
  }, {} as Record<string, number>);

  // Derive save button label from phase
  const saveButtonLabel = savePhase === 'saving' ? 'שומר...'
    : savePhase === 'rescanning' ? 'סורק GEO...'
    : savePhase === 'done' ? '✓ נשמרה טיוטה'
    : savePhase === 'error' ? '✗ שגיאה'
    : 'שמירת טיוטה לאישור אנה';

  const isSaveDisabled = savePhase === 'saving' || savePhase === 'rescanning' || isSavingPermanent;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="p-4 rounded-xl bg-gradient-to-l from-purple-500/10 to-transparent border border-purple-500/20">
        <h2 className="text-base font-bold text-foreground mb-1 flex items-center gap-2">
          <Microscope className="h-5 w-5 text-purple-600 dark:text-purple-400" />
          Content Transformation - עריכת טיוטה
        </h2>
        <p className="text-xs text-muted-foreground">
          בדיקת מבנה מקומית לכל סעיפי הטיוטה. שמירה אינה מפרסמת תוכן ואינה מפעילה שירותי AI.
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card className="border-border/50">
          <CardContent className="p-4 flex flex-col items-center text-center gap-1">
            <PenLine className="h-5 w-5 text-primary" />
            <span className="text-2xl font-bold text-foreground">{CONTENT_TRANSFORMS.length}</span>
            <span className="text-xs text-muted-foreground">דפים</span>
          </CardContent>
        </Card>
        <Card className="border-border/50">
          <CardContent className="p-4 flex flex-col items-center text-center gap-1">
            <Zap className="h-5 w-5 text-destructive" />
            <span className="text-2xl font-bold text-foreground">{totalBlockers}</span>
            <span className="text-xs text-muted-foreground">חוסמי תוכן בדפים קיימים</span>
          </CardContent>
        </Card>
        <Card className="border-border/50">
          <CardContent className="p-4 flex flex-col items-center text-center gap-1">
            <RefreshCw className="h-5 w-5 text-amber-600 dark:text-amber-400" />
            <span className="text-2xl font-bold text-foreground">{totalChanges}</span>
            <span className="text-xs text-muted-foreground">שינויים</span>
          </CardContent>
        </Card>
        <Card className="border-border/50">
          <CardContent className="p-4 flex flex-col items-center text-center gap-1">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            <span className="text-2xl font-bold text-foreground">{scannedCount}</span>
            <span className="text-xs text-muted-foreground">בדיקות תוכן שמורות</span>
          </CardContent>
        </Card>
        <Card className="border-border/50">
          <CardContent className="p-4 flex flex-col items-center text-center gap-1">
            <FileText className="h-5 w-5 text-purple-600 dark:text-purple-400" />
            <span className="text-2xl font-bold text-foreground">
              {CONTENT_TRANSFORMS.filter(t => group(t.pageId) === 'published').length}
            </span>
            <span className="text-xs text-muted-foreground">סומנו כפורסמו</span>
          </CardContent>
        </Card>
      </div>

      {/* Filter bar */}
      <div className="flex items-center gap-2 flex-wrap">
        <Filter className="h-4 w-4 text-muted-foreground" />
        <button
          onClick={() => setStatusFilter('all')}
          className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
            statusFilter === 'all'
              ? 'bg-primary text-primary-foreground border-primary'
              : 'bg-muted/30 text-muted-foreground border-border hover:border-primary/40'
          }`}
        >
          הכל ({CONTENT_TRANSFORMS.length})
        </button>
        {draftCount > 0 && <Button size="sm" variant={statusFilter==='planned'?'default':'outline'} onClick={()=>setStatusFilter('planned')}>טיוטות לדפים חדשים ({draftCount})</Button>}
        {ALL_STATUSES.map(s => {
          const count = statusCounts[s] || 0;
          if (count === 0) return null;
          return (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                statusFilter === s
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-muted/30 text-muted-foreground border-border hover:border-primary/40'
              }`}
            >
              {WORKFLOW_STATUS_CONFIG[s].label} ({count})
            </button>
          );
        })}
      </div>

      {/* Cards */}
      <div className="space-y-3">
        {filtered.map(t => (
          <TransformCard
            key={t.pageId}
            transform={t}
            workflow={workflows[t.pageId]}
            onClick={() => setSelected(t)}
            scanResult={getScanResult(t.pageId)}
            hasDraft={pagesWithDraft.has(t.pageId)}
          />
        ))}
        {filtered.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-8">אין דפים בסטטוס זה</p>
        )}
      </div>

      <TransformDetail
        transform={selected}
        open={!!selected}
        onClose={() => setSelected(null)}
        workflow={selected ? workflows[selected.pageId] : null}
        onWorkflowChange={(w) => selected && updateWorkflow(selected.pageId, w)}
        checklist={selected ? (checklists[selected.pageId] || {}) : {}}
        onChecklistToggle={(itemId, checked) => selected && toggleChecklistItem(selected.pageId, itemId, checked)}
        liveContent={selected ? (liveContents[selected.pageId] || null) : null}
        recommendations={selected ? (allRecommendations[selected.pageId] || []) : []}
        onLiveContentUpdate={(content) => selected && updateLiveContent(selected.pageId, content)}
        onRecommendationsUpdate={(recs) => selected && updateRecommendations(selected.pageId, recs)}
        onSavePermanent={handleSavePermanent}
        isSaving={isSaveDisabled}
        savePhase={savePhase}
        saveButtonLabel={saveButtonLabel}
        onReAudit={handleReAudit}
        isScanning={isScanning}
        scanResult={selected ? getScanResult(selected.pageId) : null}
        hasDraft={selected ? pagesWithDraft.has(selected.pageId) : false}
        activeVersion={selected ? (activeVersion[selected.pageId] || 'applied') : 'applied'}
        onVersionSwitch={(v) => {
          if (!selected) return;
          setActiveVersion(prev => ({ ...prev, [selected.pageId]: v }));
          if (v === 'draft' && draftContents[selected.pageId]) {
            const draftContent = initializeLiveContent(selected.pageId, draftContents[selected.pageId]);
            setLiveContents(prev => ({ ...prev, [selected.pageId]: { ...draftContent, currentVersion: 'working_draft' } }));
          } else if (v === 'applied') {
            const persisted = getPersistedSections(selected.pageId);
            const content = initializeLiveContent(selected.pageId, persisted.length > 0 ? persisted : undefined);
            setLiveContents(prev => ({ ...prev, [selected.pageId]: content }));
          }
        }}
      />

      {/* General audit button */}
      <div className="flex justify-center pt-4">
        <Button variant="outline" className="gap-2" onClick={handleGeneralAudit} disabled={isScanning || !versionsReady}>
          {isScanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          {isScanning ? 'סורק את כל הדפים...' : 'בדיקה מקומית של כל הטיוטות'}
        </Button>
      </div>
    </div>
  );
}
