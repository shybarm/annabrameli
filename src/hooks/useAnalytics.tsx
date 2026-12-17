import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { recoverAnalytics } from '@/lib/recover-analytics';
import { shiftDay } from '@/lib/geo/reporting-window';

export function useProjectAnalytics() {
  return useQuery({
    queryKey: ['project-analytics'],
    queryFn: async () => {
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
      const yesterday = shiftDay(today, -1);
      const read = async () => {
        const { data, error } = await supabase
          .from('analytics_daily' as never)
          .select('date, sessions')
          .lt('date', today)
          .order('date', { ascending: false })
          .limit(2);
        if (error) throw error;
        return (data || []) as unknown as {date: string; sessions: number | null}[];
      };
      let rows = await read();
      if (await recoverAnalytics(yesterday, rows[0]?.date).catch(() => false)) {
        rows = await read().catch(() => rows);
      }
      const [latest, prior] = rows;
      if (!latest || latest.sessions == null) return null;
      const comparable = prior?.date === shiftDay(latest.date, -1) && prior.sessions != null;
      const change = comparable ? latest.sessions - prior.sessions! : null;
      return {
        date: latest.date.split('-').reverse().join('.'),
        stale: latest.date < yesterday,
        sessions: latest.sessions,
        change,
      };
    },
    staleTime: 5 * 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
    retry: false,
  });
}
