// The app sends hidden notes ahead of your first message; they must never show.
const TAGS = /^\s*(<(westcode-app|my-preferences|custom-instructions)>[\s\S]*?<\/\2>\s*)+/;
export const cleanPrompt = (t: string) => (t || '')
  .replace(TAGS, '')
  .replace(/<(westcode-app|my-preferences|custom-instructions)>[\s\S]*?(<\/\1>|$)/g, '')
  .trim();
