import { notFound } from "next/navigation";
import { isProd } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function CheckoutSimuladoPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string | string[] }>;
}) {
  if (isProd) notFound();

  const { ref } = await searchParams;
  const reference = Array.isArray(ref) ? ref[0] : ref;

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="max-w-md w-full rounded-2xl bg-white p-8 text-center shadow-lg">
        <h1 className="text-xl font-bold text-gray-900">
          Modal simulado — o pagamento será confirmado em 20 s
        </h1>
        {reference ? (
          <p className="mt-3 text-sm text-gray-500 break-all">Referência: {reference}</p>
        ) : null}
      </div>
    </main>
  );
}
