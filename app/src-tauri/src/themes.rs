// The OllieCode theme collection. Each theme is two accent colours and a
// background; the full palette (panels, lines, text greys) is worked out here.
use serde::Serialize;

type Rgb = [f64; 3];

fn hex(h: &str) -> Rgb {
    let n = u32::from_str_radix(h.trim_start_matches('#'), 16).unwrap_or(0);
    [((n >> 16) & 255) as f64, ((n >> 8) & 255) as f64, (n & 255) as f64]
}
fn css(c: Rgb) -> String { format!("#{:02x}{:02x}{:02x}", c[0].round() as u8, c[1].round() as u8, c[2].round() as u8) }
fn mix(a: Rgb, b: Rgb, k: f64) -> Rgb { [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k] }
fn lum(c: Rgb) -> f64 { (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255.0 }

const WHITE: Rgb = [255.0; 3];
const BLACK: Rgb = [0.0; 3];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Palette { bg: String, panel: String, raised: String, hover: String, line: String, text: String, dim: String, faint: String, accent: String, on_accent: String, code: String, ok: String, bad: String }

#[derive(Serialize)]
pub struct Theme { id: &'static str, name: &'static str, note: &'static str, light: bool, look: &'static str, a: &'static str, b: &'static str, c: Palette }

fn palette(a: &str, b: &str, bg: &str, light: bool) -> Palette {
    let (a, _b, g) = (hex(a), hex(b), hex(bg));
    // a whisper of the accent in every surface keeps the theme coherent
    let tint = |c: Rgb, k: f64| mix(c, a, k);
    if light {
        Palette {
            bg: css(g), panel: css(tint(mix(g, BLACK, 0.035), 0.02)), raised: css(mix(g, WHITE, 0.65)), hover: css(tint(mix(g, BLACK, 0.06), 0.03)),
            line: css(tint(mix(g, BLACK, 0.1), 0.04)), text: css(tint([24.0, 24.0, 28.0], 0.08)), dim: css(tint([84.0, 84.0, 92.0], 0.1)),
            faint: css(tint([138.0, 138.0, 147.0], 0.1)), accent: css(a), on_accent: (if lum(a) > 0.6 { "#0b0b0f" } else { "#ffffff" }).into(),
            code: css(mix(g, BLACK, 0.03)), ok: "#2f8a4f".into(), bad: "#c4383c".into(),
        }
    } else {
        Palette {
            bg: css(mix(g, WHITE, 0.035)), panel: css(g), raised: css(tint(mix(g, WHITE, 0.085), 0.03)), hover: css(tint(mix(g, WHITE, 0.12), 0.04)),
            line: css(tint(mix(g, WHITE, 0.13), 0.05)), text: css(tint([236.0, 236.0, 238.0], 0.04)), dim: css(tint([160.0, 160.0, 168.0], 0.08)),
            faint: css(tint([108.0, 108.0, 116.0], 0.08)), accent: css(a), on_accent: (if lum(a) > 0.6 { "#0b0b0f" } else { "#ffffff" }).into(),
            code: css(mix(g, BLACK, 0.25)), ok: "#6fcf97".into(), bad: "#ff6b6b".into(),
        }
    }
}

const LIST: &[(&str, &str, &str, &str, &str, &str, bool, &str)] = &[
    ("graphite", "Graphite", "Cool steel, no colour", "#E4E4E7", "#8A8A93", "#08080a", false, "default"),
    ("mercury", "Mercury", "Periwinkle on ink", "#A9B8FF", "#6E7BFF", "#07080c", false, "default"),
    ("ember", "Ember", "Glowing coals", "#FF9A5C", "#FF3D6E", "#0c0706", false, "default"),
    ("lagoon", "Lagoon", "Teal shallows", "#4BE3CB", "#2A8CFF", "#050b0c", false, "default"),
    ("orchid", "Orchid", "Violet and pink", "#D29BFF", "#FF6FD8", "#0a060d", false, "default"),
    ("citrine", "Citrine", "Gold on black", "#EBD37A", "#FF9F43", "#0b0a05", false, "default"),
    ("paper", "Paper", "Ink on paper", "#2B2B30", "#8A8A93", "#f4f4f2", true, "default"),
    ("porcelain", "Porcelain", "Cobalt on white", "#3B5BFF", "#00A3FF", "#eef1f7", true, "default"),
    ("sakura", "Sakura", "Cherry blossom", "#E0407A", "#FF8FB1", "#f8eef2", true, "default"),
    ("linen", "Linen", "Warm canvas", "#B5651D", "#E8A060", "#f6f0e6", true, "default"),
    ("mint", "Mint", "Fresh green", "#0E9F6E", "#43D3A6", "#eef7f2", true, "default"),
    ("sky", "Sky", "Clear blue", "#0A84FF", "#64D2FF", "#edf4fb", true, "default"),
    ("lavender", "Lavender", "Soft purple", "#7C5CFF", "#C08CFF", "#f3f0fb", true, "default"),
    ("peach", "Peach", "Warm coral", "#F0643C", "#FFB38A", "#fbf1ec", true, "default"),
    // brand and editor looks: colours plus a whole layout style
    ("vscode-light", "VS Code Light+", "The editor, daylight", "#005FB8", "#0078D4", "#ffffff", true, "editor"),
    ("vercel", "Vercel", "Black, white, hairlines", "#EDEDED", "#888888", "#000000", false, "minimal"),
    ("vercel-light", "Vercel Light", "White, black, hairlines", "#000000", "#666666", "#ffffff", true, "minimal"),
    ("github-dark", "GitHub Dark", "Primer, dimmed", "#2F81F7", "#3FB950", "#0d1117", false, "boxed"),
    ("github-light", "GitHub Light", "Primer, classic", "#0969DA", "#1A7F37", "#ffffff", true, "boxed"),
    ("cursor", "Cursor", "Dark slate, soft blue", "#7AA2F7", "#88C0D0", "#141414", false, "editor"),
    ("zed", "Zed", "Fast and calm", "#74ADE8", "#B477CF", "#232730", false, "editor"),
    ("warp", "Warp", "Terminal, refined", "#01A4FF", "#FF9F0A", "#0a0a0a", false, "terminal"),
    ("linear", "Linear", "Indigo on midnight", "#5E6AD2", "#8B93FF", "#08090a", false, "minimal"),
    ("dracula", "Dracula", "Purple night", "#BD93F9", "#FF79C6", "#282a36", false, "default"),
    ("nord", "Nord", "Arctic frost", "#88C0D0", "#81A1C1", "#2e3440", false, "default"),
    ("tokyo-night", "Tokyo Night", "Neon city", "#7AA2F7", "#BB9AF7", "#1a1b26", false, "editor"),
    ("catppuccin", "Catppuccin Mocha", "Pastel, cosy", "#CBA6F7", "#F5C2E7", "#1e1e2e", false, "soft"),
    ("catppuccin-latte", "Catppuccin Latte", "Pastel, light", "#8839EF", "#EA76CB", "#eff1f5", true, "soft"),
    ("gruvbox", "Gruvbox", "Retro warm", "#FABD2F", "#FE8019", "#282828", false, "terminal"),
    ("solarized", "Solarized Dark", "Precision colours", "#268BD2", "#2AA198", "#002b36", false, "editor"),
    ("one-dark", "One Dark", "Atom's classic", "#61AFEF", "#C678DD", "#282c34", false, "editor"),
    ("monokai", "Monokai", "Hot pink and lime", "#F92672", "#A6E22E", "#272822", false, "editor"),
    ("rose-pine", "Rosé Pine", "Soho vibes", "#EBBCBA", "#C4A7E7", "#191724", false, "soft"),
    ("saloon", "WestCode Saloon", "Whiskey, wood and brass", "#D9A441", "#B5582E", "#1c120c", false, "western"),
    ("desert", "High Noon", "Sun-bleached sand", "#B5582E", "#D9A441", "#f3e7d3", true, "western"),
    ("matrix", "Green Screen", "Phosphor terminal", "#3BFF6B", "#19C24A", "#020603", false, "terminal"),
];

/// Every OllieCode theme with its full palette.
#[tauri::command]
pub fn themes() -> Vec<Theme> {
    LIST.iter().map(|&(id, name, note, a, b, bg, light, look)| Theme { id, name, note, light, look, a, b, c: palette(a, b, bg, light) }).collect()
}

/// A full palette from two accents and a background, for themes made by the agent.
#[tauri::command]
pub fn theme_palette(a: String, b: String, bg: String, light: bool) -> Palette { palette(&a, &b, &bg, light) }
