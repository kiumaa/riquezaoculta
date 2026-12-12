"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CTA_PULSE_DARK } from "@/lib/cta-pulse";
import { FunnelShell } from "@/components/funnel/funnel-shell";
import { trackFunnel } from "@/lib/funnel-tracking";
import {
  advanceWatched,
  effectiveCtaSecond,
  endedMilestones,
  pickVideoSource,
  progressMilestones,
  seekRevertTarget,
  shouldShowCta
} from "@/lib/vsl";

type MensagemContent = {
  headline: string;
  cta_text: string;
  video_720: string;
  video_480: string;
  poster: string;
};

type Connection = { effectiveType?: string; saveData?: boolean };

const HD_TIMEOUT_MS = 6000;
const TICK_MS = 500;

/** preview: mudo em ciclo à espera do toque; blocked: o browser recusou o autoplay; playing: com som, a contar. */
type Phase = "preview" | "blocked" | "playing";

export default function MensagemClient({ content, ctaSecond }: { content: MensagemContent; ctaSecond: number }) {
  const sources = { hd: content.video_720, sd: content.video_480 };
  const videoRef = useRef<HTMLVideoElement>(null);
  const sent = useRef(new Set<string>());
  const stallStart = useRef<number | null>(null);
  const watched = useRef(0);
  const lastT = useRef(0);
  const startedRef = useRef(false);
  const canPlay = useRef(false);
  const hdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [phase, setPhase] = useState<Phase>("preview");
  const [paused, setPaused] = useState(false);
  const [showCta, setShowCta] = useState(false);

  // Pré-visualização muda, em ciclo, na versão leve (gasta menos dados a quem sai logo).
  // O `src` é gerido aqui e não por prop: trocá-lo dentro do toque mantém o gesto no iOS.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    video.loop = true;
    video.src = sources.sd;
    video.play().catch(() => setPhase(p => (p === "preview" ? "blocked" : p)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content.video_720, content.video_480]);

  // Sem controlos, só o sistema (notificação de média no Android, teclas) poderia saltar.
  useEffect(() => {
    const ms = typeof navigator !== "undefined" ? navigator.mediaSession : undefined;
    if (!ms) return;
    const noop = () => {};
    const actions: MediaSessionAction[] = ["seekto", "seekforward", "seekbackward", "previoustrack", "nexttrack"];
    for (const a of actions) {
      try {
        ms.setActionHandler(a, noop);
      } catch {
        // ação não suportada neste browser
      }
    }
    return () => {
      for (const a of actions) {
        try {
          ms.setActionHandler(a, null);
        } catch {
          // idem
        }
      }
    };
  }, []);

  // Avalia o botão a cada meio segundo (segundo atingido ou 8 s de bloqueio).
  useEffect(() => {
    const id = setInterval(() => {
      const stalledMs = stallStart.current === null ? 0 : Date.now() - stallStart.current;
      const duration = videoRef.current?.duration ?? NaN;
      if (shouldShowCta(watched.current, effectiveCtaSecond(ctaSecond, duration), stalledMs)) {
        setShowCta(true);
        clearInterval(id);
      }
    }, TICK_MS);
    return () => clearInterval(id);
  }, [ctaSecond]);

  useEffect(() => () => {
    if (hdTimer.current) clearTimeout(hdTimer.current);
  }, []);

  const markStalled = useCallback(() => {
    if (startedRef.current && stallStart.current === null) stallStart.current = Date.now();
  }, []);
  const clearStall = useCallback(() => {
    stallStart.current = null;
  }, []);

  /** Toque no aviso (ou no play, se o autoplay foi recusado): recomeça do zero, com som. */
  const handleStart = useCallback(() => {
    const video = videoRef.current;
    if (!video || startedRef.current) return;
    startedRef.current = true;
    setPhase("playing");
    trackFunnel("vsl_play");

    const conn = (navigator as Navigator & { connection?: Connection }).connection;
    const target = pickVideoSource(conn, sources); // iOS Safari: sem `connection`, HD
    watched.current = 0;
    lastT.current = 0;
    canPlay.current = false;
    video.loop = false;
    video.muted = false;
    if (video.currentSrc.endsWith(target) || video.getAttribute("src") === target) video.currentTime = 0;
    else video.src = target;
    markStalled(); // conta como bloqueado até o vídeo realmente arrancar

    if (target === sources.hd && sources.hd !== sources.sd) {
      hdTimer.current = setTimeout(() => {
        if (canPlay.current) return;
        const at = video.currentTime;
        video.src = sources.sd;
        stallStart.current = Date.now(); // a 480p ganha os seus 8 s completos
        video.addEventListener(
          "loadedmetadata",
          () => {
            lastT.current = at;
            if (at > 0) video.currentTime = at;
            void video.play().catch(markStalled);
          },
          { once: true }
        );
      }, HD_TIMEOUT_MS);
    }
    void video.play().catch(markStalled);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content.video_720, content.video_480, markStalled]);

  /** Já com som: tocar no vídeo pausa ou retoma (sem avançar nem recuar). */
  const handleToggle = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play().catch(markStalled);
    else video.pause();
  }, [markStalled]);

  const handleTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (!video || !startedRef.current) return; // a pré-visualização muda não conta
    const prev = lastT.current;
    const step = advanceWatched(watched.current, prev, video.currentTime);
    watched.current = step.watched;
    lastT.current = step.lastT;
    if (!video.paused && video.currentTime > prev) clearStall();
    for (const m of progressMilestones(watched.current, video.duration, sent.current)) {
      sent.current.add(m);
      trackFunnel(m);
    }
  }, [clearStall]);

  const handleSeeking = useCallback(() => {
    const video = videoRef.current;
    if (!video || !startedRef.current) return;
    const back = seekRevertTarget(lastT.current, video.currentTime);
    if (back !== null) video.currentTime = back;
  }, []);

  const handleReady = useCallback(() => {
    canPlay.current = true;
    if (hdTimer.current) clearTimeout(hdTimer.current);
  }, []);

  return (
    <FunnelShell>
      <section className="relative flex flex-col items-center gap-6 pb-28 pt-2 text-center sm:pb-32">
        <h1 className="animate-fade-up text-balance text-2xl font-semibold leading-tight tracking-tight sm:text-4xl">
          {content.headline}
        </h1>

        <div className="relative aspect-[9/16] w-full max-w-[340px] overflow-hidden rounded-2xl border border-brand/25 bg-panel shadow-panel sm:max-w-[360px]">
          <video
            ref={videoRef}
            poster={content.poster}
            playsInline
            muted
            preload="auto"
            disablePictureInPicture
            disableRemotePlayback
            onContextMenu={e => e.preventDefault()}
            onTimeUpdate={handleTimeUpdate}
            onSeeking={handleSeeking}
            onCanPlay={handleReady}
            onPlaying={() => {
              setPaused(false);
              handleReady();
              clearStall();
            }}
            onPause={() => {
              if (startedRef.current) setPaused(true);
              clearStall();
            }}
            onWaiting={markStalled}
            onStalled={markStalled}
            onError={markStalled}
            onEnded={() => {
              if (!startedRef.current) return;
              setShowCta(true);
              handleTimeUpdate(); // conta o último troço visto antes do fim
              // Só os marcos que o tempo realmente visto atingiu (saltar para o fim não conta).
              for (const m of endedMilestones(watched.current, videoRef.current?.duration ?? NaN, sent.current)) {
                sent.current.add(m);
                trackFunnel(m);
              }
            }}
            className="h-full w-full bg-black object-cover"
          />

          {phase === "preview" && (
            <button
              type="button"
              onClick={handleStart}
              aria-label="O teu vídeo já começou. Toca para ouvir."
              className="absolute inset-0 flex items-center justify-center bg-bg/25 px-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brandBright"
            >
              <span className="flex w-full max-w-[240px] flex-col items-center gap-3 rounded-2xl border border-brand/30 bg-bg/80 px-5 py-5 shadow-hero backdrop-blur-sm">
                <span className="relative flex h-14 w-14 items-center justify-center">
                  <span
                    aria-hidden
                    className="absolute inset-0 rounded-full bg-brand/40 animate-ping motion-reduce:animate-none"
                  />
                  <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-brandDark via-brand to-accent">
                    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="#04140c" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7">
                      <path d="M11 5 6 9H2v6h4l5 4V5Z" fill="#04140c" />
                      <path d="m22 9-6 6M16 9l6 6" />
                    </svg>
                  </span>
                </span>
                <span className="text-[15px] font-semibold leading-snug text-ink">O teu vídeo já começou</span>
                <span className="text-sm leading-snug text-soft">Toca para ouvir</span>
              </span>
            </button>
          )}

          {phase === "blocked" && (
            <button
              type="button"
              onClick={handleStart}
              aria-label="Ver a mensagem em vídeo"
              className="absolute inset-0 flex items-center justify-center bg-bg/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brandBright"
            >
              <span className="flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-brandDark via-brand to-accent shadow-hero">
                <svg aria-hidden viewBox="0 0 24 24" className="ml-1 h-9 w-9 fill-[#04140c]">
                  <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11-6.86a1 1 0 0 0 0-1.7l-11-6.86A1 1 0 0 0 8 5.14Z" />
                </svg>
              </span>
            </button>
          )}

          {phase === "playing" && (
            <button
              type="button"
              onClick={handleToggle}
              aria-label={paused ? "Continuar o vídeo" : "Pausar o vídeo"}
              className={`absolute inset-0 flex items-center justify-center transition-colors ${paused ? "bg-bg/35" : ""} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brandBright`}
            >
              {paused && (
                <span className="flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-brandDark via-brand to-accent shadow-hero">
                  <svg aria-hidden viewBox="0 0 24 24" className="ml-1 h-9 w-9 fill-[#04140c]">
                  <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11-6.86a1 1 0 0 0 0-1.7l-11-6.86A1 1 0 0 0 8 5.14Z" />
                </svg>
                </span>
              )}
            </button>
          )}
        </div>
      </section>

      <div role="status" aria-live="polite">
      {showCta && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-brand/20 bg-bg/90 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          <div className="relative mx-auto max-w-sm">
            <span
              aria-hidden
              className="pointer-events-none absolute -inset-1 rounded-2xl bg-brand/40 blur-md animate-glow-pulse motion-reduce:animate-none"
            />
            <Link
              href={"/diagnostico"}
              onClick={() => trackFunnel("vsl_cta_click")}
              className={`relative inline-flex min-h-[56px] w-full items-center justify-center rounded-xl bg-gradient-to-br from-brandDark via-brand to-accent px-6 py-4 text-center text-base font-semibold text-[#04140c] shadow-hero focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandBright focus-visible:ring-offset-2 focus-visible:ring-offset-bg ${CTA_PULSE_DARK}`}
            >
              {content.cta_text}
            </Link>
          </div>
        </div>
      )}
      </div>
    </FunnelShell>
  );
}
