// Run approval covers the Supabase scheduler and dashboard only.
// Never couple this switch to AI gateway calls or Lovable build tools.
export const GEO_RUN_APPROVED: boolean = true;
// Enable after deploying the privileged review endpoint. Daily scans use pg_cron.
export const GEO_EDGE_ENABLED: boolean = false;
