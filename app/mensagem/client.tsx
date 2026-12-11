"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CTA_PULSE_DARK } from "@/lib/cta-pulse";
import { FunnelShell } from "@/components/funnel/funnel-shell";
import { trackFunnel } from "@/lib/funnel-tracking";
import { advanceWatched, effectiveCtaSecond, endedMilestones, pickVideoSource, progressMilestones, shouldShowCta } from "@/lib/vsl";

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

  const [src, setSrc] = useState(sources.hd);
  const [started, setStarted] = useState(false);
  const [showCta, setShowCta] = useState(false);

  // iOS Safari não tem navigator.connection: pickVideoSource(undefined) devolve HD.
  useEffect(() => {
    const conn = (navigator as Navigator & { connection?: Connection }).connection;
    setSrc(pickVideoSource(conn, sources));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content.video_720, content.video_480]);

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

  const handlePlayClick = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setStarted(true);
    startedRef.current = true;
    trackFunnel("vsl_play");
    markStalled(); // conta como bloqueado até o vídeo realmente arrancar
    if (src === sources.hd && sources.hd !== sources.sd) {
      hdTimer.current = setTimeout(() => {
        if (canPlay.current) return;
        const at = video.currentTime;
        setSrc(sources.sd);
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
  }, [src, content.video_720, content.video_480, markStalled]);

  const handleTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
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
            src={src}
            poster={content.poster}
            playsInline
            preload="metadata"
            controls={started}
            controlsList="nodownload noplaybackrate"
            onTimeUpdate={handleTimeUpdate}
            onCanPlay={handleReady}
            onPlaying={() => {
              handleReady();
              clearStall();
            }}
            onPause={clearStall}
            onWaiting={markStalled}
            onStalled={markStalled}
            onError={markStalled}
            onEnded={() => {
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
          {!started && (
            <button
              type="button"
              onClick={handlePlayClick}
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
