// The narrow channel from a page to the Rust shell's pet commands.
import { invoke } from '@tauri-apps/api/core';

export function bridge() {
  (window as any).ocmDesk = { send: (cmd: string, data?: unknown) => { invoke('pet_cmd', { cmd, data: data ?? null }).catch(() => {}); } };
}