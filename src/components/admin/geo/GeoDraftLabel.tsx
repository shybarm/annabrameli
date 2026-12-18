import type { Draft } from "../../../../supabase/functions/_shared/geo-model";
import { pendingLabel } from "@/lib/geo/publication";
import { useGeoReview } from "./useGeoReview";

export function GeoDraftLabel({ draft }: { draft: Draft }) {
  const { id, result, signed, valid } = useGeoReview(draft);
  if (result.isError) return <>טיוטה · אישור לא אומת</>;
  if (!id || result.isPending) return <>בודק אישור לגרסה זו</>;
  if (valid)
    return (
      <>
        {signed.state === "approved"
          ? "אנה אישרה את הנוסח · טרם פורסם"
          : "אנה דחתה את הנוסח · נדרש תיקון"}
      </>
    );
  return <>{result.data ? "טיוטה · נדרש אימות חוזר" : pendingLabel}</>;
}
