import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

// These tables are deployed by the unified intake migration.
export const leadDb = supabase as unknown as SupabaseClient;

export type ClinicLead = {
  id: string;
  phone: string | null;
  name: string;
  email: string;
  subject: string;
  patient_id: string | null;
  identity_conflict?: boolean;
  clinic_id: string | null;
  status: 'new' | 'in_progress' | 'closed';
  created_at: string;
  updated_at: string;
};
export type LeadEvent = {
  id: string;
  lead_id: string;
  channel: string;
  subject: string;
  body: string;
  metadata: Record<string, unknown>;
  delivery_status: string | null;
  occurred_at: string;
};
export type LeadAttachment = {
  id: string;
  lead_id: string;
  file_name: string;
  mime_type: string | null;
  file_size: number | null;
  storage_path: string | null;
  status: string;
  error_code: string | null;
  created_at: string;
};

export const leadStatuses: Record<ClinicLead['status'], string> = {
  new: 'חדש', in_progress: 'בטיפול', closed: 'סגור',
};
export const leadChannels: Record<string, string> = {
  form: 'טופס מהאתר', contact_form: 'טופס מהאתר', whatsapp: 'וואטסאפ',
  phone: 'טלפון', phone_ivr: 'טלפון', waitlist: 'רשימת המתנה', booking: 'בקשת תור',
  staff: 'עדכון צוות',
};
export const deliveryStatuses: Record<string, string> = {
  pending: 'בתור לשליחה', processing: 'בשליחה', accepted: 'הועברה לשירות',
  sent: 'נשלחה', delivered: 'נמסרה', read: 'נקראה', received: 'התקבלה',
  failed: 'השליחה נכשלה', noAccount: 'אין חשבון וואטסאפ', cancelled: 'בוטלה',
};

export function leadDate(value: string) {
  return new Date(value).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', dateStyle: 'short', timeStyle: 'short' });
}

/** Keep search text out of PostgREST's filter grammar, including wildcard characters. */
export function leadSearchFilter(value: string) {
  const query = value.replace(/[,()%_\\"']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!query) return '';
  const digits = query.replace(/[\s+-]/g, '').replace(/^0(?=\d)/, '972');
  const parts = ['name', 'phone', 'subject', 'email'].map(column => `${column}.ilike.%${query}%`);
  if (/^\d{3,15}$/.test(digits) && digits !== query) parts.push(`phone.ilike.%${digits}%`);
  return parts.join(',');
}
