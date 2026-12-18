import { createContext, useContext } from "react";
import type {
  Draft,
  Page,
} from "../../../../supabase/functions/_shared/geo-model";
import type { Check } from "@/lib/geo/publication";
export const PublicationContext = createContext<{
  pages?: Page[];
  drafts?: Draft[];
  checks: Record<string, Check>;
}>({ checks: {} });
export const usePublication = () => useContext(PublicationContext);
