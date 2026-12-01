import { useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Download, FileText } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { leadDate, leadDb, type ClinicLead, type LeadAttachment } from '@/lib/lead-api';

export function LeadDocuments({ leadId }: { leadId: string }) {
  const { user, hasPermission } = useAuth();
  const allowed = hasPermission('canEditAppointments') && hasPermission('canViewPatients') && hasPermission('canViewDocuments');
  const [downloading, setDownloading] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const files = useInfiniteQuery({
    queryKey: ['clinic-lead-documents', user?.id, leadId], enabled: allowed,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await leadDb.from('clinic_lead_attachments').select('id,lead_id,file_name,mime_type,file_size,storage_path,status,error_code,created_at')
        .eq('lead_id', leadId).order('created_at', { ascending: false }).order('id', { ascending: false }).range(pageParam, pageParam + 49);
      if (error) throw error;
      return data as LeadAttachment[];
    },
    getNextPageParam: (last, pages) => last.length === 50 ? pages.length * 50 : undefined,
    refetchInterval: 15000,
  });
  async function download(file: LeadAttachment) {
    if (!file.storage_path || file.status !== 'stored') return;
    setDownloading(file.id); setError('');
    try {
      const { data, error } = await leadDb.storage.from('clinic-lead-documents').createSignedUrl(file.storage_path, 60, { download: file.file_name });
      if (error || !data?.signedUrl) throw error || new Error('Missing download URL');
      const anchor = document.createElement('a');
      anchor.href = data.signedUrl;
      anchor.download = file.file_name;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
    } catch { setError('לא ניתן להוריד את הקובץ כרגע. נסו שוב.'); }
    finally { setDownloading(null); }
  }
  async function retry(file: LeadAttachment) {
    setRetrying(file.id); setError(''); setNotice('');
    try {
      const { error } = await leadDb.rpc('retry_clinic_lead_media', { p_attachment: file.id });
      if (error) throw error;
      await files.refetch();
      setNotice('הקובץ הועבר לניסיון שמירה נוסף.');
    } catch { setError('לא ניתן להתחיל ניסיון שמירה נוסף כרגע. נסו שוב.'); }
    finally { setRetrying(null); }
  }
  if (!allowed) return <p className="text-sm text-muted-foreground">נדרשת הרשאה לצפייה במסמכים.</p>;
  const documents = files.data?.pages.flat() || [];
  return <section className="space-y-3" aria-label="מסמכי הפנייה">
    <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">מסמכים וקבצים</h3><Button variant="ghost" size="sm" onClick={() => files.refetch()} disabled={files.isFetching}>רענון</Button></div>
    {files.isPending && <p role="status">טוען מסמכים...</p>}
    {files.isError && <p role="alert">לא ניתן לטעון את המסמכים. נסו לרענן.</p>}
    {!files.isPending && !files.isError && !documents.length && <p className="text-sm text-muted-foreground">עדיין אין קבצים בפנייה.</p>}
    {documents.map(file => <div key={file.id} className="flex items-start gap-3 rounded-xl border bg-background p-3">
      <FileText className="mt-1 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{file.file_name}</p><p className="text-xs text-muted-foreground">{leadDate(file.created_at)}{file.file_size ? ` · ${(file.file_size / 1024).toLocaleString('he-IL', { maximumFractionDigits: 0 })} KB` : ''}</p>
        {file.status !== 'stored' && <p className="mt-1 text-sm text-muted-foreground">{file.error_code === 'media_too_large' ? 'הקובץ גדול מ-50 MB. יש לצרף גרסה קטנה יותר לתיק.' : file.status === 'failed' ? 'שמירת הקובץ נכשלה. פרטי הקובץ נשמרו, אך אין עדיין עותק להורדה.' : 'הקובץ בתהליך שמירה.'}</p>}
      </div>
      {file.status === 'stored' && file.storage_path && <Button variant="outline" size="sm" disabled={downloading === file.id} onClick={() => download(file)} aria-label={`הורדת ${file.file_name}`}><Download className="h-4 w-4" aria-hidden="true" />{downloading === file.id ? 'מוריד...' : 'הורדה'}</Button>}
      {file.status === 'failed' && file.error_code !== 'media_too_large' && <Button variant="outline" size="sm" disabled={retrying === file.id} onClick={() => retry(file)}>{retrying === file.id ? 'מעדכן...' : 'ניסיון שמירה נוסף'}</Button>}
    </div>)}
    {files.hasNextPage && <Button variant="outline" onClick={() => files.fetchNextPage()} disabled={files.isFetchingNextPage}>{files.isFetchingNextPage ? 'טוען...' : 'מסמכים נוספים'}</Button>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
  </section>;
}

/** Only an explicitly/safely linked lead appears in a medical patient record. */
export function PatientLeadDocuments({ patientId }: { patientId: string }) {
  const { user, hasPermission } = useAuth();
  const allowed = hasPermission('canEditAppointments') && hasPermission('canViewPatients') && hasPermission('canViewDocuments');
  const leads = useQuery({
    queryKey: ['patient-lead-documents', user?.id, patientId], enabled: allowed,
    queryFn: async () => {
      const { data, error } = await leadDb.from('clinic_leads').select('id,name,subject').eq('patient_id', patientId).order('updated_at', { ascending: false });
      if (error) throw error;
      return data as Pick<ClinicLead, 'id' | 'name' | 'subject'>[];
    },
  });
  if (!allowed) return null;
  if (leads.isError) return <p role="alert">לא ניתן לטעון את מסמכי הפניות המקושרות לתיק.</p>;
  if (!leads.data?.length) return null;
  return <section className="space-y-5 rounded-xl border bg-card p-4 sm:p-5">
    <h2 className="text-lg font-semibold">מסמכים מהפניות למרפאה</h2>
    {leads.data.map(lead => <div key={lead.id} className="space-y-3">
      <Link className="text-sm text-primary underline underline-offset-4" to={`/admin/leads?lead=${lead.id}`}>פתיחת תיק הפנייה: {lead.name || lead.subject || 'פנייה למרפאה'}</Link>
      <LeadDocuments leadId={lead.id} />
    </div>)}
  </section>;
}
