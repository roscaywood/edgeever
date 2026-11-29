import { useState } from "react";
import type { Editor } from "@tiptap/react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Eraser, Highlighter } from "lucide-react";
import { HIGHLIGHT_COLORS, type HighlightColor } from "@edgeever/shared";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  activeHighlightColor,
  applyHighlight,
  HighlightSwatch,
  readLastHighlightColor,
  writeLastHighlightColor,
} from "./EditorHighlightControl";

/**
 * Quick highlight for the text-selection popup. Colors open inline (not in a
 * portal), so picking one never blurs the editor or closes the popup.
 */
export const SelectionHighlightActions = ({ editor }: { editor: Editor }) => {
  const { t } = useTranslation();
  const [lastColor, setLastColor] = useState(readLastHighlightColor);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const activeColor = activeHighlightColor(editor);
  const mainLabel = activeColor === lastColor ? t("editorToolbar.highlight.remove") : t("editorToolbar.highlight.apply");

  const choose = (color: HighlightColor) => {
    setLastColor(color);
    writeLastHighlightColor(color);
    applyHighlight(editor, color);
  };

  const iconButton = "flex h-8 shrink-0 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/70";

  return (
    <TooltipProvider delayDuration={300} skipDelayDuration={0}>
      <div className="flex items-center" data-selection-highlight="">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className={cn(iconButton, "relative w-8", activeColor && "bg-slate-100 text-slate-950")}
              aria-label={mainLabel}
              aria-pressed={Boolean(activeColor) || undefined}
              onClick={() => {
                if (activeColor === lastColor) editor.chain().focus().unsetHighlight().run();
                else applyHighlight(editor, lastColor);
              }}
            >
              <Highlighter className="h-4 w-4" />
              <HighlightSwatch color={lastColor} className="absolute bottom-1 left-2 h-[3px] w-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">{mainLabel}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className={cn(iconButton, "w-5 text-slate-400")}
              aria-label={t("editorToolbar.highlight.colors")}
              aria-expanded={paletteOpen}
              onClick={() => setPaletteOpen((open) => !open)}
            >
              {paletteOpen ? <ChevronLeft className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">{t("editorToolbar.highlight.colors")}</TooltipContent>
        </Tooltip>
        {paletteOpen && (
          <div className="flex items-center gap-0.5 pl-0.5" role="group" aria-label={t("editorToolbar.highlight.colors")}>
            {HIGHLIGHT_COLORS.map((color) => {
              const label = t(`editorToolbar.highlight.color.${color}`);
              return (
                <Tooltip key={color}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className={cn(iconButton, "w-7")}
                      aria-label={label}
                      aria-pressed={activeColor === color}
                      onClick={() => choose(color)}
                    >
                      <HighlightSwatch
                        color={color}
                        className={cn("h-4 w-4 rounded-full", activeColor === color && "ring-2 ring-slate-500")}
                      />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">{label}</TooltipContent>
                </Tooltip>
              );
            })}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className={cn(iconButton, "w-7 disabled:pointer-events-none disabled:opacity-40")}
                  aria-label={t("editorToolbar.highlight.remove")}
                  disabled={!activeColor}
                  onClick={() => editor.chain().focus().unsetHighlight().run()}
                >
                  <Eraser className="h-4 w-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{t("editorToolbar.highlight.remove")}</TooltipContent>
            </Tooltip>
          </div>
        )}
      </div>
    </TooltipProvider>
  );
};
