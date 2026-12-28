//! Opt-in interactive acceptance fixture. The OS, not the test, performs the drop.
//! No synthetic input, clipboard, Drop calls or changes to production path validation.
use std::{path::PathBuf, cell::RefCell, fs};
use windows::{core::{w,HSTRING},Win32::{
    Foundation::{HWND,RECT},System::Com::{CoCreateInstance,CLSCTX_INPROC_SERVER},
    UI::{Shell::{ExplorerBrowser,IExplorerBrowser,SHCreateItemFromParsingName,IShellItem,
        EBO_NAVIGATEONCE,EBO_NOPERSISTVIEWSTATE,EBO_NOTRAVELLOG},
        WindowsAndMessaging::{CreateWindowExW,GetWindowRect,WS_POPUP,WS_VISIBLE,WS_BORDER,
            WS_EX_NOACTIVATE,WS_EX_TOOLWINDOW}}
}};
thread_local!{static VIEW: RefCell<Option<IExplorerBrowser>> = const { RefCell::new(None) };}
pub fn mount(owner: HWND)->Result<(),Box<dyn std::error::Error>>{
    let db=PathBuf::from(std::env::var_os("FOLIOTRACE_TEST_DIR").ok_or("test library required")?);
    let parent=db.parent().ok_or("test folder required")?;
    let name=parent.file_name().unwrap().to_str().unwrap();
    if !name.starts_with("handoff-") || db.file_name().unwrap()!="db" ||
       parent.parent().unwrap().canonicalize()?!=PathBuf::from(env!("CARGO_MANIFEST_DIR")).parent().unwrap().join("tests").canonicalize()?{
        return Err("invalid test destination".into())
    }
    let folder=parent.join(format!("接收验证-{name}"));
    if fs::read_dir(&folder)?.next().is_some() || folder.canonicalize()?.parent()!=Some(&parent.canonicalize()?){
        return Err("expected an empty isolated folder".into())
    }
    unsafe{
        let mut rect=RECT::default();
        GetWindowRect(owner,&mut rect)?;
        let width=(rect.right-rect.left)/3;
        let height=(rect.bottom-rect.top)/2;
        // Owned, never topmost: model a folder covering part of the source.
        let host=CreateWindowExW(WS_EX_NOACTIVATE|WS_EX_TOOLWINDOW,w!("STATIC"),w!("FolioTrace Shell fixture"),
             WS_POPUP|WS_VISIBLE|WS_BORDER,rect.right-width-20,rect.top+290,width,height,Some(owner),None,None,None)?;
        trace(format!("host={host:?} source={owner:?}"));
        let browser:IExplorerBrowser=CoCreateInstance(&ExplorerBrowser,None,CLSCTX_INPROC_SERVER)?;
        browser.Initialize(host,&RECT{left:1,top:1,right:width-3,bottom:height-3},None)?;
        browser.SetOptions(EBO_NAVIGATEONCE|EBO_NOPERSISTVIEWSTATE|EBO_NOTRAVELLOG)?;
        let item:IShellItem=SHCreateItemFromParsingName(&HSTRING::from(folder.as_os_str()),None)?;
        browser.BrowseToObject(&item,0)?;
        VIEW.with(|view|view.replace(Some(browser)));
    }
    Ok(())
}
pub fn trace(s:String){
    use std::io::Write;
    let home=PathBuf::from(std::env::var_os("FOLIOTRACE_TEST_DIR").unwrap());
    if let Ok(mut f)=fs::OpenOptions::new().create(true).append(true).open(home.with_extension("trace")){
        let _=writeln!(f,"{}",s);
    }
}
