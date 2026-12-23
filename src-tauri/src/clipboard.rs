// Windows Explorer file clipboard, published eagerly so it survives app exit.
use serde_json::{json, Value};
use std::{ffi::c_void, io, path::Path, ptr, thread, time::Duration};

type Handle = *mut c_void;
const CF_HDROP: u32 = 15;
const COPY: u32 = 1;
const MOVE: u32 = 2;
const MAX_BYTES: usize = 64 * 1024 * 1024;

#[link(name = "user32")]
extern "system" {
    fn OpenClipboard(hwnd: isize) -> i32;
    fn CloseClipboard() -> i32;
    fn EmptyClipboard() -> i32;
    fn RegisterClipboardFormatW(name: *const u16) -> u32;
    fn IsClipboardFormatAvailable(format: u32) -> i32;
    fn GetClipboardData(format: u32) -> Handle;
    fn SetClipboardData(format: u32, memory: Handle) -> Handle;
}
#[link(name = "kernel32")]
extern "system" {
    fn GlobalAlloc(flags: u32, bytes: usize) -> Handle;
    fn GlobalLock(memory: Handle) -> Handle;
    fn GlobalUnlock(memory: Handle) -> i32;
    fn GlobalSize(memory: Handle) -> usize;
    fn GlobalFree(memory: Handle) -> Handle;
}
#[link(name = "shell32")]
extern "system" {
    fn DragQueryFileW(drop: Handle, index: u32, name: *mut u16, length: u32) -> u32;
}

fn failure() -> String {
    format!("无法访问系统剪贴板：{}", io::Error::last_os_error())
}

struct Clipboard;
impl Clipboard {
    fn open(owner: isize) -> Result<Self, String> {
        for i in 0..10 {
            if i != 0 { thread::sleep(Duration::from_millis(16)); }
            if unsafe { OpenClipboard(owner) } != 0 { return Ok(Self); }
        }
        Err(failure())
    }
}
impl Drop for Clipboard {
    fn drop(&mut self) { unsafe { CloseClipboard(); } }
}

// Ownership passes to Windows only after SetClipboardData succeeds.
struct Block(Handle);
impl Block {
    fn allocate(bytes: &[u8]) -> Result<Self, String> {
        unsafe {
            let handle = GlobalAlloc(0x42, bytes.len()); // GMEM_MOVEABLE | GMEM_ZEROINIT
            if handle.is_null() { return Err(failure()); }
            let block = Self(handle);
            let view = GlobalLock(handle);
            if view.is_null() { return Err(failure()); }
            ptr::copy_nonoverlapping(bytes.as_ptr(), view.cast::<u8>(), bytes.len());
            GlobalUnlock(handle);
            Ok(block)
        }
    }
    fn publish(self, format: u32) -> Result<(), String> {
        if unsafe { SetClipboardData(format, self.0) }.is_null() { return Err(failure()); }
        std::mem::forget(self);
        Ok(())
    }
}
impl Drop for Block {
    fn drop(&mut self) { unsafe { GlobalFree(self.0); } }
}

fn effect_format() -> Result<u32, String> {
    let name: Vec<_> = "Preferred DropEffect\0".encode_utf16().collect();
    let format = unsafe { RegisterClipboardFormatW(name.as_ptr()) };
    if format == 0 { Err(failure()) } else { Ok(format) }
}

fn drop_bytes(paths: &Value) -> Result<Vec<u8>, String> {
    let items = paths.as_array().filter(|v| !v.is_empty()).ok_or("请先选择文件或文件夹")?;
    // DROPFILES { pFiles=20, pt=(0,0), fNC=0, fWide=TRUE }, then a UTF-16 MULTI_SZ.
    let mut data = vec![0u8; 20];
    data[0] = 20;
    data[16] = 1;
    for item in items {
        let path = item.as_str().filter(|s| !s.contains('\0') && Path::new(s).is_absolute())
            .ok_or("文件路径无效")?;
        if data.len() + path.len() * 2 + 4 > MAX_BYTES { return Err("剪贴板文件列表过大".into()); }
        for unit in path.encode_utf16().chain([0]) { data.extend_from_slice(&unit.to_le_bytes()); }
    }
    data.extend_from_slice(&[0,0]);
    Ok(data)
}

pub fn write(owner: isize, paths: &Value, cut: bool) -> Result<Value, String> {
    let format = effect_format()?;
    let files = Block::allocate(&drop_bytes(paths)?)?;
    let effect = Block::allocate(&(if cut { MOVE } else { COPY }).to_le_bytes())?;
    if owner == 0 { return Err("无法获取主窗口".into()); }
    let _clipboard = Clipboard::open(owner)?;
    if unsafe { EmptyClipboard() } == 0 { return Err(failure()); }
    files.publish(CF_HDROP)?;
    if let Err(error) = effect.publish(format) {
        unsafe { EmptyClipboard(); }
        return Err(error);
    }
    Ok(json!(true))
}

pub fn read() -> Result<Value, String> {
    let format = effect_format()?;
    let _clipboard = Clipboard::open(0)?;
    unsafe {
        if IsClipboardFormatAvailable(CF_HDROP) == 0 {
            return Ok(json!({"paths":[],"cut":false}));
        }
        // These handles belong to Windows. Only access them while the clipboard is open.
        let drop = GetClipboardData(CF_HDROP);
        if drop.is_null() { return Err(failure()); }
        if !(22..=MAX_BYTES).contains(&GlobalSize(drop)) { return Err("剪贴板文件列表无效".into()); }
        let count = DragQueryFileW(drop,u32::MAX,ptr::null_mut(),0);
        let mut paths = Vec::new();
        for i in 0..count {
            let len = DragQueryFileW(drop,i,ptr::null_mut(),0);
            if len == 0 || len > 32767 { return Err("剪贴板文件路径无效".into()); }
            let mut buf = vec![0u16;len as usize+1];
            if DragQueryFileW(drop,i,buf.as_mut_ptr(),len+1) != len { return Err(failure()); }
            let path = String::from_utf16(&buf[..len as usize]).map_err(|_|"无法识别剪贴板中的文件名")?;
            if !Path::new(&path).is_absolute() { return Err("剪贴板文件路径无效".into()); }
            paths.push(path);
        }
        let cut = if IsClipboardFormatAvailable(format) == 0 { false } else {
            let effect = GetClipboardData(format);
            if effect.is_null() || GlobalSize(effect) < 4 { return Err("剪贴板操作标记无效".into()); }
            let view = GlobalLock(effect);
            if view.is_null() { return Err(failure()); }
            let value = ptr::read_unaligned(view.cast::<u32>());
            GlobalUnlock(effect);
            // Multiple allowed effects do not by themselves authorize a move.
            value == MOVE
        };
        Ok(json!({"paths":paths,"cut":cut}))
    }
}
