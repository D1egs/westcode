// Icons come from Lucide (ISC licence), one consistent set at 16px.
import {
  Link, Terminal, FilePen, FileText, Globe, Loader, Brain, Layers, Maximize2, Minimize2, ExternalLink, ChevronUp,   Minus, Square, X, Plus, ArrowUp, ChevronDown, Check, Trash2, PanelLeft, Settings, ChevronLeft, SlidersHorizontal,
  Palette, Cpu, Keyboard, PawPrint, File, Paperclip, Folder, Shield, Menu, ChevronRight, Search, MessageSquare, Code,
  FolderOpen, Ellipsis, User, Pencil, TriangleAlert, Info, Image, Zap, Users, Copy, RotateCcw, AtSign, Download, FileDiff, Play,
  FileCode, FileJson, FileImage, FileTerminal, FileCog, FileType, Undo2, Webhook, CornerDownRight, FileArchive,
} from 'lucide-solid';
import type { Component } from 'solid-js';
import { prefs, themeIconPack } from './prefs';
import { createSignal } from 'solid-js';
// icon packs are a separate chunk: loaded only when a pack other than Lucide is in use
const [PACKS, setPacks] = createSignal<Record<string, Record<string, Component<any>>> | null>(null);
let packsLoading = false;
const needPacks = () => { if (!packsLoading) { packsLoading = true; import('./iconpacks').then((m) => setPacks(m.PACKS)); } };
export const ICON_PACKS = [['auto', 'Theme default'], ['lucide', 'Lucide'], ['tabler', 'Tabler'], ['feather', 'Feather'], ['bootstrap', 'Bootstrap'], ['heroicons', 'Heroicons'], ['remix', 'Remix'], ['ionicons', 'Ionicons'], ['codicons', 'Codicons (VS Code)'], ['material', 'Material']] as const;

// k is the icon's name: the chosen pack can swap it; anything it lacks stays Lucide.
const I = (C: Component<any>, extra: Record<string, unknown> = {}, k = '') => () => (() => {
  const pack = prefs.iconPack === 'auto' ? themeIconPack() : prefs.iconPack;
  if (pack !== 'lucide' && !PACKS()) needPacks();
  const P = (pack !== 'lucide' && PACKS()?.[pack]?.[k]) || null;
  const sz = (extra.size as number | undefined) ?? prefs.iconSize;
  return P ? <P size={sz} class="ipk" /> : <C {...extra} size={sz} stroke-width={prefs.iconStroke} />;
}) as any;

export const Icon = {
  min: I(Minus, {}, 'min'), max: I(Square, { size: 13 }, 'max'), close: I(X, {}, 'close'), plus: I(Plus, {}, 'plus'), up: I(ArrowUp, {}, 'up'),
  stop: I(Square, { size: 12, fill: 'currentColor' }, 'stop'), down: I(ChevronDown, { size: 14 }, 'down'), check: I(Check, {}, 'check'), trash: I(Trash2, {}, 'trash'),
  side: I(PanelLeft, {}, 'side'), gear: I(Settings, {}, 'gear'), back: I(ChevronLeft, {}, 'back'), sliders: I(SlidersHorizontal, {}, 'sliders'), palette: I(Palette, {}, 'palette'),
  cpu: I(Cpu, {}, 'cpu'), keyboard: I(Keyboard, {}, 'keyboard'), paw: I(PawPrint, {}, 'paw'), file: I(File, {}, 'file'), clip: I(Paperclip, {}, 'clip'), folder: I(Folder, {}, 'folder'),
  shield: I(Shield, {}, 'shield'), menu: I(Menu, {}, 'menu'), fwd: I(ChevronRight, {}, 'fwd'), search: I(Search, {}, 'search'), chat: I(MessageSquare, {}, 'chat'), code: I(Code, {}, 'code'),
  stack: I(FolderOpen, {}, 'stack'), more: I(Ellipsis, {}, 'more'), user: I(User, {}, 'user'), link: I(Link, {}, 'link'), pencil: I(Pencil, {}, 'pencil'), warn: I(TriangleAlert, {}, 'warn'), info: I(Info, {}, 'info'),
  image: I(Image, {}, 'image'), bolt: I(Zap, {}, 'bolt'), swarm: I(Users, {}, 'swarm'), copy: I(Copy, {}, 'copy'), retry: I(RotateCcw, {}, 'retry'), at: I(AtSign, {}, 'at'),
  download: I(Download, {}, 'download'), term: I(Terminal, {}, 'term'), edit: I(FilePen, {}, 'edit'), read: I(FileText, {}, 'read'), globe: I(Globe, {}, 'globe'), spin: I(Loader, {}, 'spin'), brain: I(Brain, {}, 'brain'), layers: I(Layers, {}, 'layers'), full: I(Maximize2, {}, 'full'), unfull: I(Minimize2, {}, 'unfull'), ext: I(ExternalLink, {}, 'ext'), upc: I(ChevronUp, {}, 'upc'), diff: I(FileDiff, {}, 'diff'), play: I(Play, {}, 'play'), undo: I(Undo2, {}, 'undo'), hook: I(Webhook, {}, 'hook'), tree: I(CornerDownRight, { size: 13 }, 'tree'),
};

// file-type aware icon for a path
const FT: [RegExp, Component<any>][] = [
  [/\.(json|jsonc|json5)$/i, FileJson], [/\.(png|jpe?g|gif|webp|svg|ico|bmp|avif)$/i, FileImage], [/\.(md|mdx|txt|rst)$/i, FileText],
  [/\.(sh|bash|zsh|ps1|psm1|bat|cmd)$/i, FileTerminal], [/\.(toml|ya?ml|ini|env|conf|cfg|lock)$/i, FileCog], [/\.(zip|tar|gz|7z|rar)$/i, FileArchive],
  [/\.(ttf|otf|woff2?)$/i, FileType], [/\.(m?[jt]sx?|c[jt]s|py|rs|go|java|kt|c|h|cc|cpp|hpp|cs|rb|php|swift|css|scss|less|html?|vue|svelte|sql|lua)$/i, FileCode],
];
export function FileIcon(props: { name: string; size?: number }) {
  const C = FT.find(([r]) => r.test(props.name || ''))?.[1] || File;
  return <C size={props.size ?? prefs.iconSize} stroke-width={prefs.iconStroke} />;
}