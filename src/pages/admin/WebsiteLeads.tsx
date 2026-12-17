import { useState } from 'react';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Mail, MessageCircle, Phone, RefreshCw, Search, UserRound } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { inboundSource, sourceLabels } from '@/lib/clinic-whatsapp';
import { PaidEnquiries } from '@/components/admin/PaidEnquiries';
import { LeadDocuments } from '@/components/admin/LeadDocuments';
import { deliveryStatuses, leadChannels, leadDate, leadDb, leadSearchFilter, leadStatuses, type ClinicLead, type LeadEvent } from '@/lib/lead-api';

const pageSize = 25;
const leadColumns = 'id,phone,name,email,subject,patient_id,identity_conflict,clinic_id,status,created_at,updated_at';

export default function WebsiteLeads() {
  const { user, hasPermission } = useAuth();
  const allowed = hasPermission('canEditAppointments') && hasPermission('canViewPatients');
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('lead');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(0);
  const searchFilter = leadSearchFilter(search);
  const leads = useQuery({
    queryKey: ['clinic-leads', user?.id, searchFilter, status, page], enabled: allowed,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let query = leadDb.from('clinic_leads').select(leadColumns, { count: 'exact' });
      if (searchFilter) query = query.or(searchFilter);
      if (status !== 'all') query = query.eq('status', status);
      const { data, count, error } = await query.order('updated_at', { ascending: false }).order('id', { ascending: false }).range(page * pageSize, (page + 1) * pageSize - 1);
      if (error) throw error;
      return { rows: data as ClinicLead[], total: count || 0 };
    },
    refetchInterval: 15000,
  });
  const selected = useQuery({
    queryKey: ['clinic-lead', user?.id, selectedId], enabled: allowed && !!selectedId,
    queryFn: async () => {
      const { data, error } = await leadDb.from('clinic_leads').select(leadColumns).eq('id', selectedId!).maybeSingle();
      if (error) throw error;
      return data as ClinicLead | null;
    },
    refetchInterval: 15000,
  });
  if (!allowed) return <p role="alert">נדרשות הרשאות צפייה במטופלים וטיפול בפניות כדי לפתוח את הלידים.</p>;
  return <div dir="rtl" className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-bold">לידים מהאתר</h1><p className="mt-1 text-sm text-muted-foreground">כל הפניות למרפאה: טלפון, וואטסאפ, טפסים ובקשות תור. לכל פונה תיק עם היסטוריה ומסמכים.</p></div>
      <Button variant="outline" size="sm" onClick={() => { leads.refetch(); selected.refetch(); }} disabled={leads.isFetching}><RefreshCw className="h-4 w-4" aria-hidden="true" />רענון</Button>
    </header>
    <PaidEnquiries userId={user?.id} />
    <div className="grid items-start gap-5 xl:grid-cols-[330px_minmax(0,1fr)]">
      <aside className="space-y-4 rounded-2xl border bg-card p-4">
        <div className="relative"><Search className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden="true" /><Input className="pr-9" value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} placeholder="חיפוש שם, טלפון או נושא" aria-label="חיפוש לידים" /></div>
        <div className="flex flex-wrap gap-1" aria-label="סינון לפי מצב הפנייה">{[['all', 'הכול'], ...Object.entries(leadStatuses)].map(([value, label]) => <Button key={value} size="sm" variant={status === value ? 'default' : 'ghost'} aria-pressed={status === value} onClick={() => { setStatus(value); setPage(0); }}>{label}</Button>)}</div>
        <p className="text-xs text-muted-foreground" role="status">{leads.isPending ? 'טוען פניות...' : `${leads.data?.total || 0} פניות`}</p>
        {leads.isError && <p role="alert">לא ניתן לטעון פניות. נסו לרענן.</p>}
        <div className="max-h-[68vh] space-y-2 overflow-y-auto">
          {leads.data?.rows.map(lead => <button type="button" key={lead.id} onClick={() => setParams({ lead: lead.id })} aria-pressed={selectedId === lead.id} className={`w-full rounded-xl border p-3 text-right transition-colors ${selectedId === lead.id ? 'border-primary bg-primary/5' : 'border-border bg-background hover:bg-muted/50'}`}>
            <div className="flex items-start justify-between gap-2"><span className="break-words font-semibold">{lead.name || lead.phone || 'פנייה ללא פרטי זיהוי'}</span><Badge variant={lead.status === 'new' ? 'default' : 'secondary'} className="shrink-0 text-[11px]">{leadStatuses[lead.status] || lead.status}</Badge></div>
            {lead.phone ? <p dir="ltr" className="mt-1 text-right text-sm text-muted-foreground">{lead.phone}</p> : <p className="mt-1 text-sm text-muted-foreground">מספר לא זמין</p>}
            {lead.subject && <p className="mt-2 line-clamp-2 break-words text-sm">{lead.subject}</p>}
            <p className="mt-2 text-xs text-muted-foreground">{leadDate(lead.updated_at)}</p>
          </button>)}
          {!leads.isPending && !leads.isError && !leads.data?.rows.length && <p className="py-6 text-center text-sm text-muted-foreground">לא נמצאו פניות לסינון שבחרתם.</p>}
        </div>
        <div className="flex items-center justify-between gap-2"><Button size="sm" variant="outline" disabled={page === 0 || leads.isFetching} onClick={() => setPage(value => value - 1)}>הקודם</Button><span className="text-xs text-muted-foreground">עמוד {page + 1}</span><Button size="sm" variant="outline" disabled={leads.isFetching || (page + 1) * pageSize >= (leads.data?.total || 0)} onClick={() => setPage(value => value + 1)}>הבא</Button></div>
      </aside>
      <section className="min-w-0" aria-label="תיק הפנייה">
        {!selectedId ? <div className="rounded-2xl border bg-card px-6 py-14 text-center text-muted-foreground"><UserRound className="mx-auto mb-3 h-8 w-8" aria-hidden="true" /><p>בחרו פנייה כדי לראות את הפרטים, השיחה והמסמכים.</p></div>
          : selected.isPending ? <p role="status">טוען תיק פנייה...</p>
          : selected.isError ? <p role="alert">לא ניתן לפתוח את הפנייה. נסו לרענן.</p>
          : selected.data ? <LeadDetail key={selected.data.id} lead={selected.data} />
          : <p role="alert">הפנייה לא נמצאה או שאין הרשאה לצפות בה.</p>}
      </section>
    </div>
  </div>;
}

function LeadDetail({ lead }: { lead: ClinicLead }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: lead.name, email: lead.email, subject: lead.subject, status: lead.status });
  const [notice, setNotice] = useState('');
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['clinic-leads'] }),
      queryClient.invalidateQueries({ queryKey: ['clinic-lead'] }),
      queryClient.invalidateQueries({ queryKey: ['clinic-lead-events', user?.id, lead.id] }),
      queryClient.invalidateQueries({ queryKey: ['patient-lead-documents'] }),
    ]);
  };
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await leadDb.rpc('update_clinic_lead', { p_lead: lead.id, p_name: form.name.trim(), p_email: form.email.trim(), p_subject: form.subject.trim(), p_status: form.status });
      if (error) throw error;
    },
    onSuccess: async () => { setEditing(false); setNotice('פרטי הפנייה נשמרו.'); await refresh(); },
    onError: () => setNotice('לא ניתן לשמור את הפרטים כרגע. העריכה נשארה פתוחה לניסיון נוסף.'),
  });
  const conversation = useQuery({
    queryKey: ['clinic-lead-conversation', user?.id, lead.phone], enabled: !!lead.phone,
    queryFn: async () => {
      const { data, error } = await leadDb.from('whatsapp_conversations').select('id').eq('phone', lead.phone!).maybeSingle();
      if (error) throw error;
      return data as { id: string } | null;
    },
  });
  return <div className="space-y-5">
    <section className="space-y-4 rounded-2xl border bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="break-words text-xl font-semibold">{lead.name || 'פנייה למרפאה'}</h2><p className="mt-1 text-xs text-muted-foreground">נפתחה ב-{leadDate(lead.created_at)}</p></div><Badge variant="secondary">{leadStatuses[lead.status] || lead.status}</Badge></div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {lead.phone && <a href={`tel:+${lead.phone}`} className="inline-flex items-center gap-2"><Phone className="h-4 w-4 text-muted-foreground" aria-hidden="true" /><span dir="ltr">+{lead.phone}</span></a>}
        {!lead.phone && <span className="text-muted-foreground">מספר לא זמין</span>}
        {lead.email && <a href={`mailto:${lead.email}`} className="inline-flex min-w-0 items-center gap-2"><Mail className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="break-all" dir="ltr">{lead.email}</span></a>}
      </div>
      {lead.subject && <p className="whitespace-pre-wrap break-words"><span className="font-medium">נושא הפנייה: </span>{lead.subject}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => { setForm({ name: lead.name, email: lead.email, subject: lead.subject, status: lead.status }); setEditing(value => !value); setNotice(''); }}>{editing ? 'סגירת עריכה' : 'עריכת פרטי הפנייה'}</Button>
        {conversation.data && <Button asChild size="sm" variant="outline"><Link to={`/admin/whatsapp?conversation=${conversation.data.id}`}><MessageCircle className="h-4 w-4" aria-hidden="true" />מענה בוואטסאפ</Link></Button>}
        {lead.patient_id && <Button asChild size="sm" variant="outline"><Link to={`/admin/patients/${lead.patient_id}`}>פתיחת תיק המטופל<ArrowLeft className="h-4 w-4" aria-hidden="true" /></Link></Button>}
      </div>
      {editing && <form className="grid gap-3 rounded-xl bg-muted/40 p-4 sm:grid-cols-2" onSubmit={event => { event.preventDefault(); setNotice(''); save.mutate(); }}>
        <div className="space-y-1"><Label htmlFor="lead-name">שם הפונה</Label><Input id="lead-name" value={form.name} maxLength={240} onChange={event => setForm({ ...form, name: event.target.value })} disabled={save.isPending} /></div>
        <div className="space-y-1"><Label htmlFor="lead-email">דוא״ל</Label><Input id="lead-email" value={form.email} type="email" maxLength={320} onChange={event => setForm({ ...form, email: event.target.value })} disabled={save.isPending} /></div>
        <div className="space-y-1 sm:col-span-2"><Label htmlFor="lead-subject">נושא הפנייה</Label><Input id="lead-subject" value={form.subject} maxLength={1000} onChange={event => setForm({ ...form, subject: event.target.value })} disabled={save.isPending} /></div>
        <div className="space-y-1"><Label htmlFor="lead-status">מצב הפנייה</Label><select id="lead-status" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.status} onChange={event => setForm({ ...form, status: event.target.value as ClinicLead['status'] })} disabled={save.isPending}>{Object.entries(leadStatuses).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></div>
        <div className="flex items-end"><Button type="submit" disabled={save.isPending}>{save.isPending ? 'שומר...' : 'שמירת הפרטים'}</Button></div>
      </form>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      <PatientLink lead={lead} onSaved={refresh} />
    </section>
    <section className="rounded-2xl border bg-card p-4 sm:p-6"><LeadDocuments key={lead.id} leadId={lead.id} /></section>
    <LeadTimeline leadId={lead.id} />
  </div>;
}

function PatientLink({ lead, onSaved }: { lead: ClinicLead; onSaved: () => Promise<void> }) {
  const { user, hasPermission } = useAuth();
  const canLink = hasPermission('canEditPatients');
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const candidates = useQuery({
    queryKey: ['clinic-lead-patient-candidates', user?.id, lead.id, lead.name], enabled: open && !!lead.phone,
    queryFn: async () => {
      const { data, error } = await leadDb.rpc('clinic_lead_patient_candidates', { p_lead: lead.id });
      if (error) throw error;
      return data as { id: string; first_name: string; last_name: string; phone: string }[];
    },
  });
  const link = useMutation({
    mutationFn: async (patient: string | null) => {
      const { error } = await leadDb.rpc('link_clinic_lead_patient', { p_lead: lead.id, p_patient: patient });
      if (error) throw error;
    },
    onSuccess: async () => { setNotice('שיוך הפנייה עודכן.'); await onSaved(); },
    onError: () => setNotice('השיוך לא נשמר. יש לוודא התאמה בשם ובמספר הטלפון. מספר משותף לכמה מטופלים מחייב בירור לפני שיוך.'),
  });
  return <div className="border-t pt-3">
    <Button variant="ghost" size="sm" onClick={() => setOpen(value => !value)}>{open ? 'סגירת שיוך לתיק' : 'שיוך לתיק מטופל'}</Button>
    {open && <div className="mt-2 space-y-2 text-sm">
      <p className="text-muted-foreground">תיק הפנייה שומר את השיחה והקבצים. שיוך לתיק רפואי מתאפשר לאחר התאמת שם ומספר טלפון.</p>
      {lead.identity_conflict && <p>בפנייה מופיעים כמה שמות. יש לוודא למי שייכים הפרטים לפני שיוך לתיק רפואי.</p>}
      {candidates.isPending && lead.phone && <p role="status">מחפש תיק עם אותו מספר...</p>}
      {candidates.isError && <p role="alert">לא ניתן לטעון את התיקים המתאימים.</p>}
      {!lead.phone && <p>יש לברר את פרטי הפונה לפני שיוך לתיק רפואי.</p>}
      {candidates.data?.length === 0 && <p>לא נמצא תיק מטופל עם מספר הטלפון הזה.</p>}
      {(candidates.data?.length || 0) > 1 && <p>מספר הטלפון משותף לכמה מטופלים. השיחה והקבצים נשמרים בתיק הפנייה עד לבירור זהות המטופל.</p>}
      {candidates.data?.map(patient => <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3" key={patient.id}>
        <Link className="underline underline-offset-4" to={`/admin/patients/${patient.id}`}>{patient.first_name} {patient.last_name}</Link>
        {lead.patient_id === patient.id ? <span>מקושר לתיק</span> : <Button size="sm" variant="outline" onClick={() => { setNotice(''); link.mutate(patient.id); }} disabled={!canLink || link.isPending || candidates.data.length !== 1}>שיוך לתיק זה</Button>}
      </div>)}
      {!canLink && <p className="text-muted-foreground">לשינוי השיוך נדרשת הרשאת עריכת מטופלים.</p>}
      {lead.patient_id && canLink && <Button size="sm" variant="ghost" disabled={link.isPending} onClick={() => { setNotice(''); link.mutate(null); }}>ביטול השיוך לתיק הרפואי</Button>}
      {notice && <p role="status">{notice}</p>}
    </div>}
  </div>;
}

function LeadTimeline({ leadId }: { leadId: string }) {
  const { user } = useAuth();
  const events = useInfiniteQuery({
    queryKey: ['clinic-lead-events', user?.id, leadId], initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await leadDb.from('clinic_lead_events').select('id,lead_id,channel,subject,body,metadata,delivery_status,occurred_at').eq('lead_id', leadId)
        .order('occurred_at', { ascending: false }).order('id', { ascending: false }).range(pageParam, pageParam + 49);
      if (error) throw error;
      return data as LeadEvent[];
    },
    getNextPageParam: (last, pages) => last.length === 50 ? pages.length * 50 : undefined,
    refetchInterval: 10000,
  });
  const entries = [...new Map((events.data?.pages.flat() || []).map(event => [event.id, event])).values()].reverse();
  return <section className="space-y-4 rounded-2xl border bg-card p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg font-semibold">היסטוריית הפניות והשיחה</h3><Button size="sm" variant="ghost" disabled={events.isFetching} onClick={() => events.refetch()}>רענון</Button></div>
    {events.isPending && <p role="status">טוען היסטוריה...</p>}
    {events.isError && <p role="alert">לא ניתן לטעון את ההיסטוריה. נסו לרענן.</p>}
    {events.hasNextPage && <Button className="w-full" variant="outline" disabled={events.isFetchingNextPage} onClick={() => events.fetchNextPage()}>{events.isFetchingNextPage ? 'טוען...' : 'טעינת פניות והודעות קודמות'}</Button>}
    {!events.isPending && !events.isError && !entries.length && <p className="text-muted-foreground">עדיין אין אירועים מתועדים בפנייה.</p>}
    <ol className="space-y-3">{entries.map(event => {
      const metadata = event.metadata || {};
      const source = inboundSource(event);
      const outgoing = metadata.direction === 'outgoing';
      const status = event.delivery_status || (typeof metadata.status === 'string' ? metadata.status : '');
      return <li key={event.id} className={`rounded-xl border p-3 sm:p-4 ${event.channel === 'whatsapp' && outgoing ? 'border-primary/15 bg-primary/5' : 'bg-background'}`}>
        <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"><Badge variant="outline">{leadChannels[event.channel] || 'פנייה למרפאה'}</Badge>{source && <Badge variant="secondary">{sourceLabels[source]}</Badge>}<span>{leadDate(event.occurred_at)}</span>{event.channel === 'whatsapp' && <span>{outgoing ? 'המרפאה' : 'הפונה'}</span>}{status && deliveryStatuses[status] && <span>{deliveryStatuses[status]}</span>}{metadata.kind === 'message_revision' && <span>עדכון תוכן ההודעה</span>}</div>
        {(event.channel !== 'whatsapp' || metadata.kind !== 'message') && typeof metadata.submitted_name === 'string' && metadata.submitted_name && <p className="mb-1 text-sm font-medium">{metadata.submitted_name}</p>}
        {(metadata.kind === 'profile' || metadata.kind === 'profile_update') && !event.subject && !event.body && <p className="text-sm text-muted-foreground">פרטי הפונה עודכנו.</p>}
        {metadata.kind === 'conversation' && !event.subject && !event.body && <p className="text-sm text-muted-foreground">נפתחה פנייה למרפאה.</p>}
        {event.subject && <p className="mb-1 break-words font-medium">{event.subject}</p>}
        {event.body && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{event.body}</p>}
        <EventDetails metadata={metadata} />
      </li>;
    })}</ol>
  </section>;
}

function EventDetails({ metadata }: { metadata: Record<string, unknown> }) {
  const labels: Record<string, string> = { reason: 'סיבת הפנייה', current_appointment: 'תור קיים', availability: 'ימים ושעות מתאימים', notice: 'זמינות בהתראה קצרה', format: 'העדפת סוג הביקור' };
  const answers = metadata.answers && typeof metadata.answers === 'object' && !Array.isArray(metadata.answers) ? Object.entries(metadata.answers) : [];
  const requestedDate = typeof metadata.requested_date === 'string' ? metadata.requested_date : '';
  const requestedTime = typeof metadata.requested_time === 'string' ? metadata.requested_time.slice(0, 5) : '';
  const callStatuses: Record<string, string> = { ANSWERED: 'נענתה', 'NO ANSWER': 'לא נענתה', NOANSWER: 'לא נענתה', BUSY: 'תפוס', FAILED: 'נכשלה', CANCELLED: 'בוטלה', CANCELED: 'בוטלה', NOTIFY_START: 'התקבלה שיחה', NOTIFY_ANSWER: 'נענתה', NOTIFY_END: 'הסתיימה', NOTIFY_INTERNAL: 'עודכן מסלול השיחה', NOTIFY_IVR: 'עודכן מסלול השיחה' };
  const callStatus = [metadata.disposition, metadata.call_status, metadata.event].filter(value => typeof value === 'string').map(value => callStatuses[String(value).toUpperCase()] || callStatuses[String(value).toUpperCase().replace(/_/g, ' ')]).find(Boolean);
  const durationValue = metadata.duration_seconds ?? metadata.call_duration ?? metadata.billsec ?? metadata.duration;
  const duration = (typeof durationValue === 'number' || typeof durationValue === 'string' && /^\d+(\.\d+)?$/.test(durationValue)) && Number.isFinite(Number(durationValue)) && Number(durationValue) >= 0 ? Math.round(Number(durationValue)) : null;
  const historicalSources: Record<string, string> = { resend_history: 'שוחזר מהודעות הטפסים', zadarma_history: 'שוחזר מהיסטוריית ספק הטלפוניה', whatsapp_history: 'שוחזר מהיסטוריית וואטסאפ' };
  const historicalSource = metadata.historical ? historicalSources[String(metadata.source)] || 'יובא מהיסטוריית הפניות' : '';
  return <>
    {callStatus && <p className="mt-2 text-sm">מצב השיחה: {callStatus}</p>}
    {duration !== null && <p className="mt-1 text-sm">משך השיחה: {duration >= 60 ? `${Math.floor(duration / 60)} דקות ו-${duration % 60} שניות` : `${duration} שניות`}</p>}
    {requestedDate && <p className="mt-2 text-sm">מועד שהתבקש: <span dir="ltr">{requestedDate}{requestedTime ? ` ${requestedTime}` : ''}</span></p>}
    {answers.filter(([, value]) => typeof value === 'string' && value.trim()).map(([key, value]) => <p key={key} className="mt-2 whitespace-pre-wrap break-words text-sm"><span className="font-medium">{labels[key] || 'פרטי הפנייה'}: </span>{String(value)}</p>)}
    {historicalSource && <p className="mt-2 text-xs text-muted-foreground">{historicalSource}</p>}
    {typeof metadata.original_notification === 'string' && metadata.original_notification && <details className="mt-3 text-sm"><summary className="cursor-pointer text-muted-foreground">תוכן ההודעה המקורית</summary><p className="mt-2 whitespace-pre-wrap break-words leading-relaxed">{metadata.original_notification}</p></details>}
  </>;
}
