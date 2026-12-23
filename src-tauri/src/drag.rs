use std::{path::Path, ptr, sync::{atomic::{AtomicBool, Ordering}, mpsc}};
use tauri::Manager;
use windows::{
    core::{HSTRING, Result as WinResult},
    Win32::{
        System::{Com::{CoTaskMemFree, IDataObject}, Ole::{OleInitialize, OleUninitialize, DROPEFFECT_COPY}},
        UI::{
            Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON},
            Shell::{Common::ITEMIDLIST, BHID_DataObject, SHCreateShellItemArrayFromIDLists, SHDoDragDrop, SHParseDisplayName},
        },
    },
};

// Suppress inbound notifications when the pointer returns to the source window.
static ACTIVE: AtomicBool = AtomicBool::new(false);
pub fn active() -> bool { ACTIVE.load(Ordering::Acquire) }

struct Ole;
impl Drop for Ole {
    fn drop(&mut self) { unsafe { OleUninitialize() } }
}
struct Pidl(*mut ITEMIDLIST);
impl Drop for Pidl {
    fn drop(&mut self) { unsafe { CoTaskMemFree(Some(self.0.cast())) } }
}

// Absolute PIDLs also work when a multi-selection spans different parent folders.
fn data_object(paths: &[String]) -> WinResult<IDataObject> {
    let mut ids=Vec::with_capacity(paths.len());
    for path in paths {
        let mut id=ptr::null_mut();
        unsafe { SHParseDisplayName(&HSTRING::from(path.as_str()),None,&mut id,0,None)? }
        ids.push(Pidl(id));
    }
    let raw=ids.iter().map(|item|item.0.cast_const()).collect::<Vec<_>>();
    unsafe {
        let items=SHCreateShellItemArrayFromIDLists(&raw)?;
        items.BindToHandler(None,&BHID_DataObject)
    }
}

fn left_pressed()->bool { unsafe { GetAsyncKeyState(VK_LBUTTON.0 as i32)<0 } }

fn perform(window:&tauri::WebviewWindow,paths:&[String])->Result<bool,String>{
    if !left_pressed(){return Ok(false)}
    let hwnd=window.hwnd().map_err(|e|e.to_string())?;
    unsafe { OleInitialize(None) }.map_err(|e|format!("无法启动 Windows 拖放服务：{e}"))?;
    let _ole=Ole;
    let data=data_object(paths).map_err(|e|format!("无法载入所选原件，请刷新后重试：{e}"))?;
    if !left_pressed(){return Ok(false)}
    // Use the system drop source for Esc, drag image and copy cursor. Never
    // advertise MOVE: dropping on another drive must not delete the originals.
    unsafe { SHDoDragDrop(Some(hwnd),&data,None,DROPEFFECT_COPY) }
        .map(|effect|effect==DROPEFFECT_COPY)
        .map_err(|e|format!("无法拖出，请用 Ctrl+C 复制原件：{e}"))
}

pub fn begin(app:&tauri::AppHandle,paths:Vec<String>)->Result<bool,String>{
    if paths.is_empty()||paths.len()>500||paths.iter().any(|s|s.contains('\0')||!Path::new(s).is_absolute()){
        return Err("请选择 1 至 500 项原件".into())
    }
    let window=app.get_webview_window("main").ok_or("找不到主窗口")?;
    let (tx,rx)=mpsc::channel();
    app.run_on_main_thread(move||{
        if ACTIVE.swap(true,Ordering::AcqRel) {
            let _=tx.send(Ok(false));
            return
        }
        let result=perform(&window,&paths);
        ACTIVE.store(false,Ordering::Release);
        let _=tx.send(result);
    }).map_err(|e|e.to_string())?;
    rx.recv().map_err(|_|"拖放已结束".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use windows::Win32::{
        System::{Com::FORMATETC,Ole::ReleaseStgMedium},
        UI::Shell::{DragQueryFileW,HDROP},
    };

    #[test]
    fn shell_receives_file_and_folder_from_different_parents() {
        let root=std::env::temp_dir().join(format!("FolioTrace-drag-{}",std::process::id()));
        fs::create_dir(&root).unwrap();
        let folder=root.join("空目录");
        let file=root.join("项目 1").join("试验记录.txt");
        fs::create_dir(&folder).unwrap();
        fs::create_dir(file.parent().unwrap()).unwrap();
        fs::write(&file,b"original").unwrap();
        let paths=vec![file.display().to_string(),folder.display().to_string()];
        unsafe {
            OleInitialize(None).unwrap();
            let _ole=Ole;
            let data=data_object(&paths).unwrap();
            let format=FORMATETC{cfFormat:15,ptd:ptr::null_mut(),dwAspect:1,lindex:-1,tymed:1};
            let mut medium=data.GetData(&format).unwrap();
            let drop=HDROP(medium.u.hGlobal.0);
            let mut received=Vec::new();
            for i in 0..DragQueryFileW(drop,u32::MAX,None){
                let mut buf=vec![0;1+DragQueryFileW(drop,i,None) as usize];
                let size=DragQueryFileW(drop,i,Some(&mut buf)) as usize;
                received.push(String::from_utf16(&buf[..size]).unwrap());
            }
            ReleaseStgMedium(&mut medium);
            assert_eq!(received,paths);
        }
        assert_eq!(fs::read(&file).unwrap(),b"original");
        fs::remove_file(&file).unwrap();
        fs::remove_dir(file.parent().unwrap()).unwrap();
        fs::remove_dir(folder).unwrap();
        fs::remove_dir(root).unwrap();
    }
}
