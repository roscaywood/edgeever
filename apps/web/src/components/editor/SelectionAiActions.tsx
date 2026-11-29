import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

export function SelectionAiActions({
  onExplain,
  onTranslate,
  onAsk,
  leading,
}: {
  onExplain: () => void;
  onTranslate: () => void;
  onAsk: () => void;
  /** Formatting shortcuts shown before the AI actions (e.g. quick highlight). */
  leading?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="toolbar"
      aria-label={t("aiAssistant.sidebar.selection.actions")}
      className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-card p-1 shadow-lg"
      data-selection-ai-menu=""
      onMouseDown={(event) => event.preventDefault()}
    >
      {leading ? (
        <>
          {leading}
          <span className="mx-0.5 h-5 w-px shrink-0 bg-slate-200" aria-hidden="true" />
        </>
      ) : null}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="text-slate-950"
        data-selection-ai-action="explain"
        onClick={onExplain}
      >
        {t("aiAssistant.sidebar.selection.explain")}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="text-slate-950"
        data-selection-ai-action="translate"
        onClick={onTranslate}
      >
        {t("aiAssistant.sidebar.selection.translate")}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="font-normal text-slate-500"
        data-selection-ai-action="ask"
        onClick={onAsk}
      >
        {t("aiAssistant.sidebar.selection.ask")}
      </Button>
    </div>
  );
}
