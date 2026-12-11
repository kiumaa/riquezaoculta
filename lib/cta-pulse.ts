/**
 * Classes do pulso dos botões de conversão (keyframe `cta-pulse` no tailwind.config.ts).
 * Só para o CTA principal de cada passo: nunca em botões secundários, toggles ou links.
 * Em movimento reduzido o globals.css desliga a animação; desactivado, o botão não pulsa.
 */

/** Funil escuro: anel verde da marca, mantendo a sombra `shadow-hero` durante a animação. */
export const CTA_PULSE_DARK =
  "animate-cta-pulse [--cta-shadow:0_0_36px_rgba(32,230,126,0.28),0_8px_28px_rgba(0,0,0,0.45)] hover:[animation-play-state:paused] disabled:animate-none";

/** Checkout claro: anel no verde escuro do checkout (#0B7A47). */
export const CTA_PULSE_LIGHT =
  "animate-cta-pulse [--cta-pulse:rgba(11,122,71,0.45)] [--cta-shadow:0_1px_2px_rgba(15,23,42,0.08)] hover:[animation-play-state:paused] disabled:animate-none";
