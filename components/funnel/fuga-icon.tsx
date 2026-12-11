import type { ReactElement, SVGProps } from "react";
import type { FugaIconKey } from "@/lib/diagnostico/types";
import { HandshakeIcon, HourglassIcon, SearchIcon, ZapIcon } from "@/components/ui/icons";

const ICONS: Record<FugaIconKey, (props: SVGProps<SVGSVGElement>) => ReactElement> = {
  handshake: HandshakeIcon,
  zap: ZapIcon,
  hourglass: HourglassIcon,
  search: SearchIcon
};

/** Ícone de linha da fuga (decorativo: o nome da fuga aparece sempre ao lado). */
export function FugaIcon({ icon, ...props }: { icon: FugaIconKey } & SVGProps<SVGSVGElement>) {
  const Icon = ICONS[icon];
  return <Icon {...props} />;
}
