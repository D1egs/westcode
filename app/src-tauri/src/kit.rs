// The 3D kit: a script agents use to look at and check their Blender models.
use std::path::PathBuf;
use tauri::Manager;

#[derive(serde::Serialize)]
pub struct Kit { script: String, blender: Option<String> }

/// newest Blender in the usual install folders
fn blender() -> Option<PathBuf> {
    let mut found: Vec<PathBuf> = ["ProgramFiles", "ProgramFiles(x86)"].iter().filter_map(|v| std::env::var_os(v))
        .filter_map(|p| std::fs::read_dir(PathBuf::from(p).join("Blender Foundation")).ok())
        .flat_map(|d| d.flatten().map(|e| e.path().join("blender.exe"))).filter(|p| p.is_file()).collect();
    let version = |p: &PathBuf| -> Vec<u32> {
        p.parent().and_then(|d| d.file_name()).map(|n| n.to_string_lossy().split(|c: char| !c.is_ascii_digit()).filter_map(|x| x.parse().ok()).collect()).unwrap_or_default()
    };
    found.sort_by_key(version);
    found.pop()
}

#[tauri::command]
pub async fn kit_3d(app: tauri::AppHandle) -> Result<Kit, String> {
    let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("kit");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join("kit3d.py");
    let text = include_str!("../kit/kit3d.py");
    if std::fs::read_to_string(&file).ok().as_deref() != Some(text) { std::fs::write(&file, text).map_err(|e| e.to_string())?; }
    Ok(Kit { script: file.to_string_lossy().replace('\\', "/"), blender: blender().map(|p| p.to_string_lossy().replace('\\', "/")) })
}
