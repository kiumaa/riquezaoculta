import { FUNNEL_CONTENT_DEFAULTS, getFunnelContentMap } from "@/lib/storage";
import LandingClient from "./landing-client";

// ISR: o conteúdo do gancho muda raramente (via admin). Servir do CDN da Vercel
// em vez de render on-demand corta segundos no LCP em 3G. Revalida a cada 5 min.
export const revalidate = 300;

export default async function LandingPage() {
  const c = await getFunnelContentMap("gancho");
  // `||`: um campo esvaziado no admin volta ao default em vez de deixar a landing em branco.
  const d = FUNNEL_CONTENT_DEFAULTS.gancho;
  return (
    <LandingClient content={{
      badge_text:    c.badge_text    || d.badge_text,
      headline:      c.headline      || d.headline,
      subtitle:      c.subtitle      || d.subtitle,
      cta_text:      c.cta_text      || d.cta_text,
      cta_hint:      c.cta_hint      || d.cta_hint,
      trust_badge_1: c.trust_badge_1 || d.trust_badge_1,
      trust_badge_2: c.trust_badge_2 || d.trust_badge_2,
    }} />
  );
}
