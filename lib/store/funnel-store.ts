"use client";

import { evaluateDiagnostico } from "@/lib/diagnostico/engine";
import type { Catalog } from "@/lib/catalog";
import type { DiagnosticoResult } from "@/lib/diagnostico/types";
import type { JourneyStep } from "@/lib/types";
import { create } from "zustand";
import { persist } from "zustand/middleware";

type FunnelState = {
  name: string;
  whatsapp: string;
  affiliateToken: string | null;
  diagAnswers: Record<string, string>;
  diagnostico: DiagnosticoResult | null;
  journey: JourneyStep[];
  paymentReference: string | null;
  paymentStatus: "idle" | "pending" | "paid" | "failed";
  paymentMethod: "express" | "reference" | null;
  quizPaid: boolean;
  ebookPaid: boolean;
  /** Catálogo da compra que pôs `ebookPaid` a true; ausente/null = compra v1 antiga. */
  ebookPaidCatalog: Catalog | null;
  setName: (name: string) => void;
  setWhatsapp: (whatsapp: string) => void;
  setAffiliateToken: (token: string | null) => void;
  trackStep: (page: string, url: string) => void;
  answerDiag: (questionId: string, optionId: string) => void;
  finalizeDiagnostico: () => DiagnosticoResult;
  resetDiagnostico: () => void;
  setPaymentReference: (reference: string | null) => void;
  setPaymentStatus: (status: FunnelState["paymentStatus"]) => void;
  setPaymentMethod: (method: FunnelState["paymentMethod"]) => void;
  setQuizPaid: (paid: boolean) => void;
  setEbookPaid: (paid: boolean, catalog?: Catalog) => void;
  resetFunnel: () => void;
};

export const useFunnelStore = create<FunnelState>()(
  persist(
    (set, get) => ({
      name: "",
      whatsapp: "",
      affiliateToken: null,
      diagAnswers: {},
      diagnostico: null,
      journey: [],
      paymentReference: null,
      paymentStatus: "idle",
      paymentMethod: null,
      quizPaid: true,
      ebookPaid: false,
      ebookPaidCatalog: null,
      setName: name => set({ name }),
      setWhatsapp: whatsapp => set({ whatsapp }),
      setAffiliateToken: token => set({ affiliateToken: token }),
      trackStep: (page, url) => {
        set(state => {
          const now = new Date();
          const lastStep = state.journey[state.journey.length - 1];
          const newJourney = [...state.journey];

          if (lastStep) {
            lastStep.duration = Math.floor((now.getTime() - new Date(lastStep.timestamp).getTime()) / 1000);
          }

          newJourney.push({
            page,
            url,
            timestamp: now.toISOString()
          });

          return { journey: newJourney };
        });
      },
      answerDiag: (questionId, optionId) => {
        set(state => ({ diagAnswers: { ...state.diagAnswers, [questionId]: optionId } }));
      },
      finalizeDiagnostico: () => {
        const diagnostico = evaluateDiagnostico(get().diagAnswers);
        set({ diagnostico });
        return diagnostico;
      },
      resetDiagnostico: () => set({ diagAnswers: {}, diagnostico: null }),
      setPaymentReference: reference => set({ paymentReference: reference }),
      setPaymentStatus: status => set({ paymentStatus: status }),
      setPaymentMethod: method => set({ paymentMethod: method }),
      setQuizPaid: quizPaid => set({ quizPaid }),
      setEbookPaid: (ebookPaid, catalog) => set({ ebookPaid, ebookPaidCatalog: ebookPaid ? catalog ?? null : null }),
      resetFunnel: () => {
        set({
          name: "",
          whatsapp: "",
          affiliateToken: null,
          diagAnswers: {},
          diagnostico: null,
          journey: [],
          paymentReference: null,
          paymentStatus: "idle",
          paymentMethod: null,
          quizPaid: true,
          ebookPaid: false,
          ebookPaidCatalog: null
        });
      }
    }),
    {
      name: "ro-v2-funnel"
    }
  )
);
