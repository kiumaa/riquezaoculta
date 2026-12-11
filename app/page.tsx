import { getFunnelContentMap } from "@/lib/storage";
import LandingClient from "./landing-client";

// ISR: o conteúdo do gancho muda raramente (via admin). Servir do CDN da Vercel
// em vez de render on-demand corta segundos no LCP em 3G. Revalida a cada 5 min.
export const revalidate = 300;

export default async function LandingPage() {
  const c = await getFunnelContentMap("gancho");
  return (
    <LandingClient content={{
      badge_text:    c.badge_text    ?? "",
      headline:      c.headline      ?? "",
      subtitle:      c.subtitle      ?? "",
      cta_text:      c.cta_text      ?? "",
      cta_hint:      c.cta_hint      ?? "",
      trust_badge_1: c.trust_badge_1 ?? "",
      trust_badge_2: c.trust_badge_2 ?? "",
    }} />
  );
}
