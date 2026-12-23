fn main() {
    println!("cargo:rerun-if-changed=../art/icon.ico");
    tauri_build::build()
}
