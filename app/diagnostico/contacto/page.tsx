import { getFunnelContentMap } from "@/lib/storage";
import ContactoClient from "./client";

export const dynamic = "force-dynamic";

export default async function ContactoPage() {
  const c = await getFunnelContentMap("contacto");

  return (
    <ContactoClient
      content={{
        step_label: c.step_label ?? "Quase lá",
        headline: c.headline ?? "Para onde enviamos o teu diagnóstico?",
        subtitle: c.subtitle ?? "Diz-nos o teu nome e o teu WhatsApp para veres o teu resultado e o guardares.",
        cta_text: c.cta_text ?? "Ver o meu diagnóstico →",
        privacy_text: c.privacy_text ?? "Não partilhamos os teus dados. Usamos só para te enviar o teu diagnóstico."
      }}
    />
  );
}
