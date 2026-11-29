import { useState } from "react";
import type { Editor } from "@tiptap/react";
import { useTranslation } from "react-i18next";
import { Check, ChevronDown, Highlighter, Eraser } from "lucide-react";
import { DEFAULT_HIGHLIGHT_COLOR, HIGHLIGHT_COLORS, isHighlightPreset, type HighlightColor } from "@edgeever/shared";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const LAST_COLOR_STORAGE_KEY = "edgeever.editor.highlight-color";

export const readLastHighlightColor = (): HighlightColor => {
  try {
    const stored = window.localStorage.getItem(LAST_COLOR_STORAGE_KEY);
    return isHighlightPreset(stored) ? stored : DEFAULT_HIGHLIGHT_COLOR;
  } catch {
    return DEFAULT_HIGHLIGHT_COLOR;
  }
};

export const writeLastHighlightColor = (color: HighlightColor) => {
  try {
    window.localStorage.setItem(LAST_COLOR_STORAGE_KEY, color);
  } catch {
    // Local storage can be unavailable in private or restricted browser contexts.
  }
};

/** Same theme tokens the editor uses for `mark[data-color]`. */
export const HighlightSwatch = ({ color, className }: { color: HighlightColor; className?: string }) => (
  <span
    aria-hidden="true"
    className={cn("inline-block rounded-sm ring-1 ring-inset ring-slate-900/10", className)}
    style={{ backgroundColor: `var(--edgeever-highlight-${color})` }}
  />
);

export const activeHighlightColor = (editor: Editor): HighlightColor | null => {
  try {
    if (!editor.isActive("highlight")) return null;
    const color = editor.getAttributes("highlight").color;
    return isHighlightPreset(color) ? color : DEFAULT_HIGHLIGHT_COLOR;
  } catch {
    return null;
  }
};

export const applyHighlight = (editor: Editor, color: HighlightColor) => {
  editor.chain().focus().setHighlight({ color }).run();
};

/**
 * Split control: the main button applies (or removes) the last-used color;
 * the arrow opens the Evernote-style preset palette.
 */
export const EditorHighlightControl = ({ editor, disabled }: { editor: Editor | null; disabled: boolean }) => {
  const { t } = useTranslation();
  const [lastColor, setLastColor] = useState(readLastHighlightColor);
  const ready = Boolean(editor && !editor.isDestroyed);
  const activeColor = ready && editor ? activeHighlightColor(editor) : null;
  const mainLabel = activeColor === lastColor ? t("editorToolbar.highlight.remove") : t("editorToolbar.highlight.apply");

  const choose = (color: HighlightColor) => {
    if (!editor || disabled) return;
    setLastColor(color);
    writeLastHighlightColor(color);
    applyHighlight(editor, color);
  };

  const handleMain = () => {
    if (!editor || disabled) return;
    if (activeColor === lastColor) editor.chain().focus().unsetHighlight().run();
    else applyHighlight(editor, lastColor);
  };

  return (
    <div className="flex shrink-0 items-center">
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            className={cn(
              "relative flex h-8 w-7 shrink-0 items-center justify-center rounded-l-md text-slate-500 transition disabled:pointer-events-none disabled:opacity-40",
              activeColor ? "bg-slate-200/80 text-slate-900" : "bg-transparent hover:bg-slate-100 hover:text-slate-800",
            )}
            type="button"
            aria-label={mainLabel}
            aria-pressed={Boolean(activeColor) || undefined}
            disabled={disabled || !ready}
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleMain}
          >
            <Highlighter className="h-4 w-4" />
            <HighlightSwatch color={lastColor} className="absolute bottom-1 left-1.5 h-[3px] w-4" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{mainLabel}</TooltipContent>
      </Tooltip>
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <button
                className="flex h-8 w-4 shrink-0 items-center justify-center rounded-r-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-800 disabled:pointer-events-none disabled:opacity-40 data-[state=open]:bg-slate-100"
                type="button"
                aria-label={t("editorToolbar.highlight.colors")}
                disabled={disabled || !ready}
                onMouseDown={(event) => event.preventDefault()}
              >
                <ChevronDown className="h-3 w-3" />
              </button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom">{t("editorToolbar.highlight.colors")}</TooltipContent>
        </Tooltip>
        <DropdownMenuContent
          align="start"
          className="w-44 border border-slate-200 bg-card py-1 shadow-md"
          onCloseAutoFocus={(event) => {
            // Return focus to the note, not the toolbar, so typing continues.
            event.preventDefault();
            editor?.commands.focus();
          }}
        >
          {HIGHLIGHT_COLORS.map((color) => (
            <DropdownMenuItem key={color} className="gap-2 text-xs leading-5" onSelect={() => choose(color)}>
              <HighlightSwatch color={color} className="h-4 w-4" />
              <span className="min-w-0 flex-1">{t(`editorToolbar.highlight.color.${color}`)}</span>
              {activeColor === color ? <Check className="h-3.5 w-3.5 text-slate-500" /> : null}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="gap-2 text-xs leading-5"
            disabled={!activeColor}
            onSelect={() => editor?.chain().focus().unsetHighlight().run()}
          >
            <Eraser className="h-4 w-4 text-slate-500" />
            {t("editorToolbar.highlight.remove")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};
