use std::{cell::Cell, path::Path, ptr, sync::{atomic::{AtomicBool, Ordering}, mpsc}};
use tauri::Manager;
use windows::{
    core::{implement, BOOL, ComObject, HRESULT, HSTRING, Result as WinResult},
    Win32::{
        Foundation::{DRAGDROP_S_CANCEL, DRAGDROP_S_DROP, DRAGDROP_S_USEDEFAULTCURSORS, HWND, S_OK},
        System::{
            Com::{CoTaskMemFree, IDataObject},
            Ole::{IDropSource, IDropSource_Impl, IDropSourceNotify, IDropSourceNotify_Impl,
                DoDragDrop, OleInitialize, OleUninitialize, DROPEFFECT, DROPEFFECT_COPY},
            SystemServices::{MK_LBUTTON, MK_RBUTTON, MODIFIERKEYS_FLAGS},
        },
        UI::{
            Input::KeyboardAndMouse::{GetAsyncKeyState, VK_ESCAPE, VK_LBUTTON, VK_RBUTTON},
            Shell::{Common::ITEMIDLIST, BHID_DataObject, SHCreateShellItemArrayFromIDLists, ILClone, ILFindLastID, ILIsParent, ILRemoveLastID, IShellFolder, SHBindToParent, SHParseDisplayName},
            WindowsAndMessaging::{GetAncestor, GetSystemMetrics, LoadCursorW, SetCursor, GA_ROOT, IDC_NO, SM_SWAPBUTTON},
        },
    },
};

// Suppress inbound notifications when the pointer returns to the source window.
static ACTIVE: AtomicBool = AtomicBool::new(false);
pub fn active() -> bool { ACTIVE.load(Ordering::Acquire) }

// Reserve before posting the task. The nested OLE message loop can dispatch
// another request, and a queued duplicate must not start after a later press.
struct DragSession;
impl DragSession {
    fn start() -> Option<Self> {
        ACTIVE.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire).ok().map(|_| Self)
    }
}
impl Drop for DragSession {
    fn drop(&mut self) { ACTIVE.store(false, Ordering::Release); }
}

struct Ole;
impl Drop for Ole {
    fn drop(&mut self) { unsafe { OleUninitialize() } }
}
struct Pidl(*mut ITEMIDLIST);
// An absolute PIDL is a self-contained allocation, not a COM interface.
// Transfer its sole owner to the UI thread; CoTaskMemFree works on either.
unsafe impl Send for Pidl {}
impl Drop for Pidl {
    fn drop(&mut self) { unsafe { CoTaskMemFree(Some(self.0.cast())) } }
}

// Parsing a large selection, especially on removable media, can be slow.
// Keep the work on the existing native request thread, not the UI apartment.
fn parse_paths(paths: &[String], held:impl Fn()->bool) -> WinResult<Option<Vec<Pidl>>> {
    let mut ids=Vec::with_capacity(paths.len());
    for path in paths {
        if !held(){return Ok(None)}
        let mut id=ptr::null_mut();
        unsafe { SHParseDisplayName(&HSTRING::from(path.as_str()),None,&mut id,0,None)? }
        ids.push(Pidl(id));
    }
    Ok(Some(ids))
}

// Absolute PIDLs also work when a multi-selection spans different parent folders.
fn data_object(ids: &[Pidl]) -> WinResult<IDataObject> {
    // Ask the actual containing folder for the same native data object
    // as its own selection. Items spanning parents still use absolute IDs.
    if let Some(first)=ids.first(){
        unsafe {
            let parent=Pidl(ILClone(first.0));
            if !parent.0.is_null() && ILRemoveLastID(Some(parent.0)).as_bool()
                && ids.iter().all(|p|ILIsParent(parent.0,p.0,true).as_bool()){
                if let Ok(folder)=SHBindToParent::<IShellFolder>(first.0,None){
                    let children=ids.iter().map(|p|ILFindLastID(p.0).cast_const()).collect::<Vec<_>>();
                    if let Ok(data)=folder.GetUIObjectOf::<IDataObject>(HWND::default(),&children,None){
                        return Ok(data)
                    }
                }
            }
        }
    }
    let raw=ids.iter().map(|item|item.0.cast_const()).collect::<Vec<_>>();
    unsafe {
        let items=SHCreateShellItemArrayFromIDLists(&raw)?;
        items.BindToHandler(None,&BHID_DataObject)
    }
}

pub(crate) fn still_dragging()->bool {
    // PointerEvent.button=0 means primary. GetAsyncKeyState instead reports
    // physical buttons even when Windows swaps the primary and secondary.
    unsafe {
        let button=if GetSystemMetrics(SM_SWAPBUTTON)!=0 {VK_RBUTTON} else {VK_LBUTTON};
        GetAsyncKeyState(button.0 as i32)<0 && GetAsyncKeyState(VK_ESCAPE.0 as i32)>=0
    }
}

// WebView2 advertises COPY for CF_HDROP even when the app ignores its own
// inbound event. Reject a release over the source before OLE calls Drop.
// Use the actual target HWND so a different app overlapping ours still works.
#[implement(IDropSource, IDropSourceNotify)]
struct ExportSource {
    window: HWND,
    over_source: Cell<bool>,
    requested: Cell<bool>,
}

impl ExportSource {
    fn create(window: HWND) -> ComObject<Self> {
        ComObject::new(Self { window, over_source: Cell::new(false), requested: Cell::new(false) })
    }

    fn copied(&self, effect: DROPEFFECT) -> bool {
        self.requested.get() && effect.contains(DROPEFFECT_COPY)
    }
}

impl IDropSourceNotify_Impl for ExportSource_Impl {
    fn DragEnterTarget(&self, target: HWND) -> WinResult<()> {
        #[cfg(feature="shell-fixture")]
        super::shell_fixture::trace(format!("enter={target:?} owner={:?}",unsafe{GetAncestor(target,GA_ROOT)}));
        self.over_source.set(target == self.window || unsafe { GetAncestor(target, GA_ROOT) } == self.window);
        Ok(())
    }
    fn DragLeaveTarget(&self) -> WinResult<()> {
        self.over_source.set(false);
        Ok(())
    }
}

impl IDropSource_Impl for ExportSource_Impl {
    fn QueryContinueDrag(&self, escape: BOOL, keys: MODIFIERKEYS_FLAGS) -> HRESULT {
        if escape.as_bool() || keys.contains(MK_RBUTTON) { return DRAGDROP_S_CANCEL }
        if keys.contains(MK_LBUTTON) { return S_OK }
        if self.over_source.get() { return DRAGDROP_S_CANCEL }
        self.requested.set(true);
        DRAGDROP_S_DROP
    }
    fn GiveFeedback(&self, _: DROPEFFECT) -> HRESULT {
        if self.over_source.get() {
            if let Ok(cursor) = unsafe { LoadCursorW(None, IDC_NO) } {
                unsafe { SetCursor(Some(cursor)); }
                return S_OK
            }
        }
        DRAGDROP_S_USEDEFAULTCURSORS
    }
}

fn perform(window:&tauri::WebviewWindow,ids:&[Pidl])->Result<bool,String>{
    if !still_dragging(){return Ok(false)}
    let hwnd=window.hwnd().map_err(|e|e.to_string())?;
    unsafe { OleInitialize(None) }.map_err(|e|format!("无法启动 Windows 拖放服务：{e}"))?;
    let _ole=Ole;
    let data=data_object(ids).map_err(|e|format!("无法载入所选原件，请刷新后重试：{e}"))?;
    if !still_dragging(){return Ok(false)}
    // Keep the Shell data object and advertise only COPY on every volume.
    let source=ExportSource::create(hwnd);
    let callback=source.to_interface::<IDropSource>();
    let mut effect=DROPEFFECT::default();
    let result=unsafe { DoDragDrop(&data,&callback,DROPEFFECT_COPY,&mut effect) };
    #[cfg(feature="shell-fixture")]
    super::shell_fixture::trace(format!("result={result:?} effect={} copy={}",effect.0,source.get().copied(effect)));
    result.ok().map_err(|e|format!("无法拖出，请用 Ctrl+C 复制原件：{e}"))?;
    Ok(result==DRAGDROP_S_DROP && source.get().copied(effect))
}

fn valid_paths(paths:&[String])->bool{
    (1..=500).contains(&paths.len()) && paths.iter().all(|s|!s.contains('\0') && Path::new(s).is_absolute())
}

pub fn begin(app:&tauri::AppHandle,paths:Vec<String>)->Result<bool,String>{
    if !valid_paths(&paths){
        return Err("请选择 1 至 500 项原件".into())
    }
    #[cfg(feature="shell-fixture")]
    super::shell_fixture::trace(format!("begin {} held={}",paths.len(),still_dragging()));
    if !still_dragging(){return Ok(false)}
    let Some(session)=DragSession::start() else{return Ok(false)};
    let ids={
        unsafe { OleInitialize(None) }.map_err(|e|format!("无法启动 Windows 拖放服务：{e}"))?;
        let _ole=Ole;
        parse_paths(&paths,still_dragging).map_err(|e|format!("无法载入所选原件，请刷新后重试：{e}"))?
    };
    let Some(ids)=ids else{return Ok(false)};
    let window=app.get_webview_window("main").ok_or("找不到主窗口")?;
    let (tx,rx)=mpsc::channel();
    app.run_on_main_thread(move||{
        let result=perform(&window,&ids);
        drop(session);
        let _=tx.send(result);
    }).map_err(|e|e.to_string())?;
    rx.recv().map_err(|_|"拖放已结束".to_string())?
}

#[cfg(test)]
#[path="drag_ole_tests.rs"]
mod ole_tests;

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
            let ids=parse_paths(&paths,||true).unwrap().unwrap();
            let data=data_object(&ids).unwrap();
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
