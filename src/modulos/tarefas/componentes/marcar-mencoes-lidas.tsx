"use client";

import { CheckCheckIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/componentes/ui/button";
import { marcarMencoesLidasAcao } from "../acoes/comentarios";
import { avisar } from "./avisar";

export function MarcarMencoesLidas() {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pendente}
      onClick={() =>
        iniciar(async () => {
          if (avisar(await marcarMencoesLidasAcao())) router.refresh();
        })
      }
    >
      <CheckCheckIcon className="size-4" /> Marcar todas como lidas
    </Button>
  );
}
