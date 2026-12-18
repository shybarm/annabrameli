import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  revision,
  verifyDecision,
  type Item,
  type Proof,
} from "@/lib/geo/review-mail";
export function useGeoReview(item: Item) {
  const { data: id } = useQuery({
    queryKey: ["geo-review-revision", item],
    queryFn: () => revision(item),
    staleTime: Infinity,
  });
  const key = "geo_autopilot:proof:" + id;
  const result = useQuery({
    queryKey: ["geo-review-proof", id],
    enabled: !!id,
    retry: false,
    staleTime: 60000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clinic_settings")
        .select("value,updated_at")
        .eq("key", key)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      try {
        const proof = data.value as unknown as Proof;
        return {
          stamp: data.updated_at,
          verified: await verifyDecision(proof, id!),
          proof,
        };
      } catch {
        return { stamp: data.updated_at, verified: null, proof: null };
      }
    },
  });
  const signed = result.data?.verified;
  const valid = signed && signed.expires > Date.now();
  return { id, key, result, signed, valid };
}
