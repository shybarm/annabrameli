// The code is the only source marker shared with the clinic. No user, click or session ID.
export function privateWhatsAppUrl(search: string): string {
  const params = new URLSearchParams(search);
  const paid = (params.get('utm_source') === 'google' && params.get('utm_medium') === 'cpc'
    && params.get('utm_campaign') === 'allergy_private') ||
    ['gclid','wbraid','gbraid'].some(key => /^[a-zA-Z0-9_-]{1,256}$/.test(params.get(key) ?? ''));
  const greeting = 'שלום, אשמח לברר על תור אצל ד״ר אנה ברמלי';
  return 'https://wa.me/972555070399?text=' + encodeURIComponent(greeting + (paid ? ' (PR01)' : ' (PR00)'));
}

export type WhatsAppSource = 'PR01' | 'TA01' | 'PR00' | 'TA00';

export function inboundSource(event: {
  channel: string; body: string; delivery_status: string | null; metadata: Record<string, unknown>;
}): WhatsAppSource | undefined {
  if (event.channel !== 'whatsapp' || event.metadata.kind !== 'message' ||
      event.metadata.direction !== 'incoming' || event.delivery_status !== 'received') return;
  return event.body.trim().match(/\((PR01|TA01|PR00|TA00)\)$/)?.[1] as WhatsAppSource | undefined;
}

export const sourceLabels: Record<WhatsAppSource, string> = {
  PR01: 'ממומן בגוגל · ייעוץ פרטי',
  TA01: 'ממומן בגוגל · תל אביב',
  PR00: 'דף ייעוץ פרטי',
  TA00: 'דף תל אביב',
};
