// Core Web Vitals from real visitors → GA4. A site with this little traffic
// gets no field data from Chrome's UX report, so this is the only way to see
// how the pages load and respond on visitors' own devices.
//
// Event names (LCP, INP, CLS) and params follow the web-vitals README so
// Google's GA4 reporting templates work unchanged. `value` must be an
// integer for GA4 to sum it: milliseconds for LCP/INP, CLS x1000.
import { onCLS, onINP, onLCP } from "web-vitals";
import { sendEvent } from "./analytics.js";

function send({ name, delta, value, id, rating }) {
  const scale = name === "CLS" ? 1000 : 1;
  sendEvent(name, {
    value: Math.round(delta * scale),
    metric_id: id,
    metric_value: name === "CLS" ? Number(value.toFixed(4)) : Math.round(value),
    metric_rating: rating,
  });
}

onCLS(send);
onINP(send);
onLCP(send);
