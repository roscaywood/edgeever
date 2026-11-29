import { forwardRef, useEffect, useImperativeHandle, useState } from "react";
import { Extension, type Editor, type Range } from "@tiptap/core";
import { ReactRenderer } from "@tiptap/react";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from "@tiptap/suggestion";
import { Link2 } from "lucide-react";
import { createMemoLinkHref, type MemoSummary } from "@edgeever/shared";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
  COMMAND_ITEM_STRONG_SELECTED_CLASS_NAME,
} from "@/components/ui/command";

export type NoteLinkSuggestionLabels = {
  menu: string;
  empty: string;
  close: string;
  untitled: string;
};

type NoteLinkSuggestionProps = SuggestionProps<MemoSummary, MemoSummary> & {
  labels: NoteLinkSuggestionLabels;
};

export type NoteLinkSuggestionHandle = {
  onKeyDown: (props: SuggestionKeyDownProps) => boolean;
};

const noteLinkSuggestionPluginKey = new PluginKey("edgeever-note-link-suggestion");
const noteLinkBracketSuggestionPluginKey = new PluginKey("edgeever-note-link-bracket-suggestion");

/** `[[Title]]` is typed wiki-style; drop a closing `]]` before searching. */
export const normalizeBracketNoteLinkQuery = (query: string) => query.replace(/\]{1,2}$/u, "").trim();

export const filterNoteLinkSuggestions = (items: MemoSummary[], currentMemoId: string | null) =>
  items.filter((memo) => memo.id !== currentMemoId && !memo.isDeleted);

export const NoteLinkSuggestion = forwardRef<NoteLinkSuggestionHandle, NoteLinkSuggestionProps>(
  ({ command, items, labels }, ref) => {
    const [selectedIndex, setSelectedIndex] = useState(0);
    const selectedItem = items[Math.min(selectedIndex, Math.max(0, items.length - 1))];

    useEffect(() => setSelectedIndex(0), [items]);

    useImperativeHandle(ref, () => ({
      onKeyDown: ({ event }) => {
        if (!items.length) return false;
        if (event.key === "ArrowUp") {
          setSelectedIndex((current) => (current + items.length - 1) % items.length);
          return true;
        }
        if (event.key === "ArrowDown") {
          setSelectedIndex((current) => (current + 1) % items.length);
          return true;
        }
        if (event.key === "Enter") {
          command(items[Math.min(selectedIndex, items.length - 1)]);
          return true;
        }
        return false;
      },
    }), [command, items, selectedIndex]);

    return (
      <Command
        aria-label={labels.menu}
        className="w-[min(28rem,calc(100vw-1.5rem))] rounded-xl border border-slate-200 shadow-2xl ring-1 ring-slate-950/5"
        shouldFilter={false}
        value={selectedItem?.id}
        onValueChange={(value) => {
          const index = items.findIndex((item) => item.id === value);
          if (index >= 0) setSelectedIndex(index);
        }}
      >
        <CommandList className="max-h-[min(22rem,55dvh)] p-1.5">
          <CommandEmpty>{labels.empty}</CommandEmpty>
          <CommandGroup>
            {items.map((item) => (
              <CommandItem
                key={item.id}
                value={item.id}
                className={COMMAND_ITEM_STRONG_SELECTED_CLASS_NAME}
                onMouseDown={(event) => event.preventDefault()}
                onSelect={() => command(item)}
              >
                <Link2 className="h-4 w-4 shrink-0 text-slate-600" />
                <span className="min-w-0 flex-1 truncate">{item.title || labels.untitled}</span>
                <span className="max-w-40 truncate text-xs text-slate-400">{item.excerpt}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
        <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2 text-xs text-slate-400">
          <span>↑↓ · Enter</span>
          <span>{labels.close} · Esc</span>
        </div>
      </Command>
    );
  },
);
NoteLinkSuggestion.displayName = "NoteLinkSuggestion";

export const insertSuggestedNoteLink = ({
  editor,
  item,
  labels,
  range,
}: {
  editor: Editor;
  item: MemoSummary;
  labels: NoteLinkSuggestionLabels;
  range: Range;
}) => {
  editor
    .chain()
    .focus()
    .deleteRange(range)
    .insertContent({
      type: "text",
      text: item.title || labels.untitled,
      marks: [{
        type: "link",
        attrs: { href: createMemoLinkHref(item.id), class: "edgeever-note-link" },
      }],
    })
    .run();
};

export const createNoteLinkSuggestionExtension = ({
  getCurrentMemoId,
  getLabels,
  searchMemos,
}: {
  getCurrentMemoId: () => string | null;
  getLabels: () => NoteLinkSuggestionLabels;
  searchMemos: (query: string) => Promise<MemoSummary[]>;
}) => Extension.create({
  name: "edgeeverNoteLinkSuggestion",
  addProseMirrorPlugins() {
    const editor = this.editor;
    const sharedOptions = {
      editor,
      allowSpaces: true,
      allowedPrefixes: null,
      placement: "bottom-start" as const,
      offset: { mainAxis: 6 },
      decorationClass: "edgeever-note-link-query",
      command: ({ editor: target, range, props }: { editor: Editor; range: Range; props: MemoSummary }) => insertSuggestedNoteLink({
        editor: target,
        item: props,
        labels: getLabels(),
        range,
      }),
      render: () => {
        let renderer: ReactRenderer<NoteLinkSuggestionHandle, NoteLinkSuggestionProps> | null = null;
        let unmount: (() => void) | null = null;
        return {
          onStart: (props: SuggestionProps<MemoSummary, MemoSummary>) => {
            renderer = new ReactRenderer(NoteLinkSuggestion, {
              editor: props.editor,
              props: { ...props, labels: getLabels() },
            });
            unmount = props.mount(renderer.element);
          },
          onUpdate: (props: SuggestionProps<MemoSummary, MemoSummary>) => renderer?.updateProps({ ...props, labels: getLabels() }),
          onKeyDown: (props: SuggestionKeyDownProps) => renderer?.ref?.onKeyDown(props) ?? false,
          onExit: () => {
            unmount?.();
            renderer?.destroy();
            unmount = null;
            renderer = null;
          },
        };
      },
    };
    const searchSuggestions = async (query: string) => {
      const currentMemoId = getCurrentMemoId();
      const memos = await searchMemos(query);
      return filterNoteLinkSuggestions(memos, currentMemoId);
    };

    return [
      Suggestion<MemoSummary, MemoSummary>({
        ...sharedOptions,
        pluginKey: noteLinkSuggestionPluginKey,
        char: "@",
        allow: ({ state, range }) => {
          const position = state.doc.resolve(range.from);
          // Check the paragraph boundary, since formatting can split a word into text nodes.
          const prefix = position.parent.textBetween(
            Math.max(0, position.parentOffset - 1), position.parentOffset, "\n",
            (node) => node.type.name === "hardBreak" ? "\n" : "\ufffc",
          );
          return editor.isEditable && position.parent.type.name === "paragraph"
            && (position.parentOffset === 0 || /\s/u.test(prefix));
        },
        items: ({ query }) => searchSuggestions(query),
      }),
      // Wiki-style `[[` is unambiguous, so it opens anywhere in a paragraph
      // except inside inline code.
      Suggestion<MemoSummary, MemoSummary>({
        ...sharedOptions,
        pluginKey: noteLinkBracketSuggestionPluginKey,
        char: "[[",
        allow: ({ state, range }) => {
          const position = state.doc.resolve(range.from);
          const inCode = position.marks().some((mark) => mark.type.name === "code")
            || state.doc.resolve(range.to).marks().some((mark) => mark.type.name === "code");
          // A typed "]]" closes the link: don't keep suggesting (and replacing)
          // the rest of the paragraph after it.
          const closed = state.doc.textBetween(range.from + 2, range.to, "\n").includes("]]");
          return editor.isEditable && position.parent.type.name === "paragraph" && !inCode && !closed;
        },
        items: ({ query }) => searchSuggestions(normalizeBracketNoteLinkQuery(query)),
      }),
    ];
  },
});
