// A Lucide icon for each slash command.
import * as L from 'lucide-solid';
const M: Record<string, any> = {
  swarm: L.Network, makepet: L.PawPrint, maketheme: L.Palette, makewallpaper: L.Image, createvoice: L.AudioLines, plan: L.Lightbulb, review: L.ScanSearch,
  test: L.FlaskConical, debug: L.Bug, refactor: L.Wand2, explain: L.BookOpen, doc: L.FileText, commit: L.GitCommitHorizontal,
  short: L.Scissors, hard: L.Brain, ask: L.MessageCircleQuestion, fix: L.Wrench, new: L.SquarePen, compact: L.Shrink,
  fork: L.GitFork, usage: L.Gauge, mcp: L.Blocks, search: L.Search, model: L.Box, chat: L.MessageCircle, code: L.Code,
  planmode: L.ClipboardList, rename: L.PenLine, perm: L.Shield, team: L.Users, theme: L.SwatchBook, wallpaper: L.Wallpaper,
  settings: L.Settings, account: L.CircleUserRound, memory: L.Brain, remember: L.BookmarkPlus, pet: L.Cat, pets: L.PawPrint,
  createpet: L.ImagePlus, hidepet: L.EyeOff, help: L.CircleHelp,
};
export const cmdIcon = (n: string) => M[n] || L.Terminal;
