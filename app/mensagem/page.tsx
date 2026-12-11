import { getFunnelContentMap } from "@/lib/storage";
import MensagemClient from "./client";

// ISR: edições do admin (segundo do botão, vídeos, título) aplicam-se em até 5 min, sem novo deploy.
export const revalidate = 300;

const DEFAULT_CTA_SECOND = 153;

function parseCtaSecond(raw: string | undefined): number | null {
  const n = Number(raw);
  return raw !== undefined && raw.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : null;
}

export default async function MensagemPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const c = await getFunnelContentMap("mensagem");
  let ctaSecond = parseCtaSecond(c.cta_second) ?? DEFAULT_CTA_SECOND;

  // Só para testes locais: nunca se confia na query em produção.
  if (process.env.NODE_ENV !== "production") {
    const q = (await searchParams).cta;
    const override = parseCtaSecond(Array.isArray(q) ? q[0] : q);
    if (override !== null) ctaSecond = override;
  }

  return (
    <MensagemClient
      content={{
        headline: c.headline ?? "",
        cta_text: c.cta_text ?? "",
        video_720: c.video_720 ?? "/vsl/vsl-720.mp4",
        video_480: c.video_480 ?? "/vsl/vsl-480.mp4",
        poster: c.poster ?? "/vsl/poster.jpg"
      }}
      ctaSecond={ctaSecond}
    />
  );
}
