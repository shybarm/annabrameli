import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { startWebsiteCallTracking } from "@/lib/website-call-tracking";
import { captureUtmFromUrl, trackPageView, publicPath } from "@/lib/analytics";
import { setPublicMeasurement } from "@/lib/public-measurement";

export const AnalyticsRouteTracker = () => {
  const { pathname, search } = useLocation();
  const previous = useRef<string>();
  useEffect(() => {
    setPublicMeasurement(pathname);
    if (!publicPath(pathname)) {
      previous.current = undefined;
      return;
    }
    captureUtmFromUrl();
    const path = pathname + search;
    if (previous.current !== path) trackPageView(path);
    previous.current = path;
    return startWebsiteCallTracking();
  }, [pathname, search]);
  return null;
};
