"use client";

import { Extension, type Editor, type Range } from "@tiptap/react";
import Suggestion from "@tiptap/suggestion";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { BLOCOS, type Bloco } from "./blocos";

export type EstadoMenu = { itens: Bloco[]; rect: DOMRect | null; escolher: (b: Bloco) => void; selecionado: number };

const normalizar = (t: string) =>
  t
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/**
 * Menu "/" do editor: digitar "/" abre a lista de blocos; ↑↓ escolhem, Enter insere, Esc fecha.
 * O estado vive no React; a extensão só avisa pelo `definir`.
 */
export function criarMenuBarra(definir: (estado: EstadoMenu | null) => void, atual: () => EstadoMenu | null) {
  return Extension.create({
    name: "menuBarra",
    addProseMirrorPlugins() {
      return [
        Suggestion<Bloco, Bloco>({
          editor: this.editor,
          char: "/",
          startOfLine: false,
          items: ({ query }) => BLOCOS.filter((b) => normalizar(b.titulo).includes(normalizar(query))),
          command: ({ editor, range, props }: { editor: Editor; range: Range; props: Bloco }) => {
            editor.chain().focus().deleteRange(range).run();
            props.executar(editor);
          },
          render: () => ({
            onStart: (p) => definir({ itens: p.items, rect: p.clientRect?.() ?? null, escolher: (b) => p.command(b), selecionado: 0 }),
            onUpdate: (p) => definir({ itens: p.items, rect: p.clientRect?.() ?? null, escolher: (b) => p.command(b), selecionado: 0 }),
            onKeyDown: ({ event }) => {
              const m = atual();
              if (!m) return false;
              if (event.key === "Escape") {
                definir(null);
                return true;
              }
              if (!m.itens.length) return false;
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                const passo = event.key === "ArrowDown" ? 1 : -1;
                definir({ ...m, selecionado: (m.selecionado + passo + m.itens.length) % m.itens.length });
                return true;
              }
              if (event.key === "Enter") {
                m.escolher(m.itens[m.selecionado]!);
                return true;
              }
              return false;
            },
            onExit: () => definir(null),
          }),
        }),
      ];
    },
  });
}

export function MenuBarra({ menu }: { menu: EstadoMenu | null }) {
  const lista = useRef<HTMLDivElement>(null);
  useEffect(() => {
    lista.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [menu?.selecionado]);
  if (!menu?.rect) return null;
  return (
    <div
      ref={lista}
      role="listbox"
      aria-label="Inserir bloco"
      className="bg-popover text-popover-foreground fixed z-50 max-h-72 w-64 overflow-y-auto rounded-xl border p-1 shadow-lg"
      style={{ top: menu.rect.bottom + 6, left: Math.min(menu.rect.left, window.innerWidth - 272) }}
    >
      {menu.itens.length === 0 ? (
        <p className="text-muted-foreground px-3 py-2 text-sm">Nenhum bloco com esse nome</p>
      ) : (
        menu.itens.map((b, i) => (
          <button
            key={b.id}
            type="button"
            role="option"
            aria-selected={i === menu.selecionado}
            onMouseDown={(e) => {
              e.preventDefault();
              menu.escolher(b);
            }}
            className={cn("flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left", i === menu.selecionado && "bg-accent")}
          >
            <span className="bg-background grid size-8 shrink-0 place-items-center rounded-md border">
              <b.Icone className="size-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium">{b.titulo}</span>
              <span className="text-muted-foreground block truncate text-xs">{b.dica}</span>
            </span>
          </button>
        ))
      )}
    </div>
  );
}
