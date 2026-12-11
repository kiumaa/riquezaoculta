"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import FunnelStepsCard from "@/components/admin/funnel-steps-card";
import type { FunnelContentRecord } from "@/lib/types";

type PageType = "gancho" | "mensagem" | "contacto" | "resultado_v2" | "produto" | "provasSociais" | "payment";

const PAGES: { id: PageType; label: string }[] = [
  { id: "gancho",        label: "Gancho" },
  { id: "mensagem",      label: "Mensagem" },
  { id: "contacto",      label: "Contacto" },
  { id: "resultado_v2",  label: "Resultado e oferta" },
  { id: "produto",       label: "Produto" },
  { id: "provasSociais", label: "Provas Sociais" },
  { id: "payment",       label: "Pagamento" },
];

const GANCHO_FIELDS = [
  { key: "badge_text",    label: "Texto do Badge",       rows: 1 },
  { key: "headline",      label: "Título Principal",     rows: 2 },
  { key: "subtitle",      label: "Subtítulo / Corpo",    rows: 3 },
  { key: "cta_text",      label: "Texto do Botão CTA",   rows: 1 },
  { key: "cta_hint",      label: "Nota junto ao botão",  rows: 1 },
  { key: "trust_badge_1", label: "Badge de Confiança 1", rows: 1 },
  { key: "trust_badge_2", label: "Badge de Confiança 2", rows: 1 },
];

const MENSAGEM_FIELDS = [
  { key: "headline",   label: "Título",                                  rows: 2 },
  { key: "cta_text",   label: "Texto do Botão CTA",                      rows: 1 },
  { key: "cta_second", label: "Segundo em que o botão aparece (número, em segundos)",        rows: 1 },
  { key: "video_720",  label: "Vídeo 720p (caminho)",                    rows: 1 },
  { key: "video_480",  label: "Vídeo 480p (caminho)",                    rows: 1 },
  { key: "poster",     label: "Imagem de capa (caminho)",                rows: 1 },
];

const CONTACTO_FIELDS = [
  { key: "step_label",   label: "Label do Passo",         rows: 1 },
  { key: "headline",     label: "Título Principal",       rows: 2 },
  { key: "subtitle",     label: "Subtítulo / Corpo",      rows: 2 },
  { key: "cta_text",     label: "Texto do Botão CTA",     rows: 1 },
  { key: "privacy_text", label: "Texto de Privacidade",   rows: 1 },
];

const RESULTADO_V2_FIELDS = [
  { key: "eyebrow",          label: "Linha acima da fuga",        rows: 1 },
  { key: "offer_headline",   label: "Promessa (título da oferta)", rows: 3 },
  { key: "offer_subheading", label: "Subtítulo da oferta",        rows: 2 },
  { key: "bullet_1",         label: "Bullet 1",                   rows: 1 },
  { key: "bullet_2",         label: "Bullet 2",                   rows: 1 },
  { key: "bullet_3",         label: "Bullet 3",                   rows: 1 },
  { key: "bullet_4",         label: "Bullet 4",                   rows: 1 },
  { key: "bullet_5",         label: "Bullet 5",                   rows: 1 },
  { key: "bullet_6",         label: "Bullet 6",                   rows: 1 },
  { key: "guarantee_text",   label: "Texto da Garantia",          rows: 2 },
  { key: "cta_text",         label: "Texto do Botão CTA",         rows: 1 },
  { key: "closing_text",     label: "Texto de Fecho",             rows: 2 },
];

const PRODUTO_FIELDS = [
  { key: "main_name",     label: "Nome do produto principal",  rows: 1 },
  { key: "bump_title",    label: "Título do Bump",             rows: 1 },
  { key: "bump_subtitle", label: "Descrição do Bump",          rows: 2 },
  { key: "benefit_1",     label: "Benefício 1",                rows: 1 },
];

const PROVAS_FIELDS = [
  { key: "badge_text",     label: "Texto do Badge (topo)",   rows: 1 },
  { key: "headline",       label: "Título Principal",        rows: 2 },
  { key: "subtitle",       label: "Subtítulo / Corpo",       rows: 3 },
  { key: "cta_text",       label: "Texto do Botão CTA",      rows: 1 },
  { key: "trust_badge",    label: "Aviso de Confiança (amarelo)", rows: 2 },
];

const PAYMENT_FIELDS = [
  { key: "support_label",         label: "Texto de Suporte WA (label)",       rows: 2 },
  { key: "support_cta",           label: "Texto Botão Suporte WA",            rows: 1 },
  { key: "support_context",       label: "Contexto Suporte (sub-texto)",       rows: 1 },
  { key: "benefit_2",             label: "Benefício 2 (pós-compra)",          rows: 1 },
  { key: "benefit_3",             label: "Benefício 3 (pós-compra)",          rows: 1 },
  { key: "quick_reply_1",         label: "Resposta Rápida 1 (chat Sofia)",    rows: 1 },
  { key: "quick_reply_2",         label: "Resposta Rápida 2 (chat Sofia)",    rows: 1 },
  { key: "quick_reply_3",         label: "Resposta Rápida 3 (chat Sofia)",    rows: 1 },
  { key: "quick_reply_4",         label: "Resposta Rápida 4 (chat Sofia)",    rows: 1 },
  { key: "vip_cta",               label: "Botão VIP (pós-pagamento)",         rows: 1 },
  { key: "vip_context_payment",   label: "Contexto VIP (durante pagamento)",  rows: 2 },
  { key: "vip_context_confirmed", label: "Contexto VIP (pós-confirmação)",    rows: 2 },
  { key: "countdown_text",        label: "Texto do Relógio (Escassez)",       rows: 1 },
  { key: "order_bump_label",      label: "Etiqueta do Bónus (ex: Oferta Única)", rows: 1 },
];

function ContentField({
  pageType, sectionKey, label, rows, initialValue
}: {
  pageType: string; sectionKey: string; label: string; rows: number; initialValue: string;
}) {
  const [value, setValue] = useState(initialValue);
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fieldId = `field-${pageType}-${sectionKey}`;

  // Sync when initialValue changes (e.g. after page switch)
  useEffect(() => { setValue(initialValue); }, [initialValue]);

  function save(v: string) {
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      await fetch("/api/admin/funnel-content", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageType, sectionKey, content: v }),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    }, 800);
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label htmlFor={fieldId} className="text-[10px] font-bold uppercase tracking-widest text-muted">
          {label}
        </label>
        {saved && (
          <span className="text-[10px] text-brand font-semibold flex items-center gap-1">
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
            Guardado
          </span>
        )}
      </div>
      <textarea
        id={fieldId}
        rows={rows}
        value={value}
        placeholder={label}
        onChange={e => { setValue(e.target.value); save(e.target.value); }}
        className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-4 py-3 text-sm text-ink placeholder:text-muted focus:border-brand/50 focus:outline-none resize-none font-mono"
      />
    </div>
  );
}

function WhatsAppLinkField() {
  const [value, setValue] = useState("");
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    fetch("/api/admin/settings")
      .then(r => r.json())
      .then(d => { setValue(d.whatsappGroupLink ?? ""); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  function save(v: string) {
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ whatsappGroupLink: v }),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    }, 800);
  }

  if (loading) return <div className="h-10 animate-pulse rounded-xl bg-white/5" />;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label htmlFor="wa-group-link" className="text-[10px] font-bold uppercase tracking-widest text-muted">
          Link do Grupo WhatsApp
        </label>
        {saved && (
          <span className="text-[10px] text-brand font-semibold flex items-center gap-1">
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
            Guardado
          </span>
        )}
      </div>
      <input
        id="wa-group-link"
        type="url"
        value={value}
        placeholder="https://chat.whatsapp.com/..."
        onChange={e => { setValue(e.target.value); save(e.target.value); }}
        className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-4 py-3 text-sm text-ink placeholder:text-muted focus:border-brand/50 focus:outline-none font-mono"
      />
      <p className="text-[10px] text-muted">Este link é usado em todos os botões de WhatsApp da aplicação.</p>
    </div>
  );
}

export default function FunilPage() {
  const [activePage, setActivePage] = useState<PageType>("gancho");
  const [content, setContent] = useState<FunnelContentRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchContent = useCallback(async (page: PageType) => {
    setLoading(true);
    const res = await fetch(`/api/admin/funnel-content?page=${page}`);
    if (res.ok) setContent(await res.json());
    setLoading(false);
  }, []);

  useEffect(() => { fetchContent(activePage); }, [activePage, fetchContent]);

  // Auto-seed defaults when content is empty for this page
  useEffect(() => {
    if (!loading && content.length === 0) {
      fetch("/api/admin/funnel-content/seed", { method: "POST" }).catch(() => {});
      fetchContent(activePage);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, content.length]);

  function getContent(key: string) {
    return content.find(c => c.sectionKey === key)?.content ?? "";
  }

  const activeFields =
    activePage === "gancho"        ? GANCHO_FIELDS     :
    activePage === "mensagem"      ? MENSAGEM_FIELDS   :
    activePage === "contacto"      ? CONTACTO_FIELDS   :
    activePage === "resultado_v2"  ? RESULTADO_V2_FIELDS :
    activePage === "produto"       ? PRODUTO_FIELDS    :
    activePage === "provasSociais" ? PROVAS_FIELDS     :
    activePage === "payment"       ? PAYMENT_FIELDS    : null;

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-ink">Funil — CMS</h1>
        <p className="text-xs text-muted mt-0.5">Edita o conteúdo das páginas. Alterações guardam automaticamente.</p>
      </div>

      <FunnelStepsCard />

      {/* Page tabs */}
      <div className="flex flex-wrap gap-1 rounded-xl border border-white/[0.06] bg-black/20 p-1 w-fit">
        {PAGES.map(p => (
          <button key={p.id} type="button" onClick={() => setActivePage(p.id)}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all ${
              activePage === p.id ? "bg-brand/15 text-brand border border-brand/25" : "text-muted hover:text-ink"
            }`}>
            {p.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-40">
          <div className="w-6 h-6 border-2 border-brand border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <div className="space-y-4">
          {/* Lista de campos da página activa */}
          {activeFields && activeFields.map(f => (
            <ContentField key={f.key} pageType={activePage} sectionKey={f.key} label={f.label} rows={f.rows} initialValue={getContent(f.key)} />
          ))}

          {/* Testemunhos — Pagamento (3) */}
          {activePage === "payment" && (
            <div className="border-t border-white/[0.06] pt-4 space-y-4">
              <p className="text-[10px] font-bold uppercase tracking-widest text-muted">Testemunhos (aparecem no checkout)</p>
              {[1, 2, 3].map(n => (
                <div key={n} className="rounded-xl border border-white/[0.06] bg-black/10 p-4 space-y-3">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-muted/70">Testemunho {n}</p>
                  <ContentField pageType="payment" sectionKey={`testimonial_${n}_name`}  label="Nome"    rows={1} initialValue={getContent(`testimonial_${n}_name`)} />
                  <ContentField pageType="payment" sectionKey={`testimonial_${n}_text`}  label="Texto"   rows={2} initialValue={getContent(`testimonial_${n}_text`)} />
                  <ContentField pageType="payment" sectionKey={`testimonial_${n}_stars`} label="Estrelas (1-5)" rows={1} initialValue={getContent(`testimonial_${n}_stars`)} />
                </div>
              ))}
            </div>
          )}

          {/* WhatsApp section — visible on payment tab */}
          {activePage === "payment" && (
            <div className="border-t border-white/[0.06] pt-4 space-y-4">
              <p className="text-[10px] font-bold uppercase tracking-widest text-muted">Configuração WhatsApp</p>
              <WhatsAppLinkField />
            </div>
          )}

          <p className="text-[11px] text-muted border border-brand/20 bg-brand/5 rounded-xl px-4 py-3 flex items-start gap-2">
            <svg className="w-4 h-4 text-brand shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            <span>Todas as alterações guardam automaticamente e são usadas imediatamente pelas páginas públicas.</span>
          </p>
        </div>
      )}
    </div>
  );
}
