export type PageType = "capa" | "parte" | "dia" | "fuga" | "texto";

export const FUGA_NAMES: Record<string, string>;
export const FUGA_ICONS: Record<string, string>;
export function icon(name: string, className?: string): string;
export function escapeHtml(text: string): string;
export function inline(md: string): string;
export function stripConfirmMarkers(md: string): string;
export function splitPages(md: string): string[];
export function pageType(page: string, index: number): PageType;
export function renderBlocks(md: string): string;
export function renderPage(page: string, index: number): { type: PageType; html: string };
export function renderFicha(page: string): { num: number; html: string };
