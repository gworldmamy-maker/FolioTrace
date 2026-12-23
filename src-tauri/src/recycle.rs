//! Recycle a single local item using the Windows Shell. No filesystem delete fallback.
use std::{ffi::c_void, path::Path, ptr::null_mut, sync::atomic::{AtomicU32,AtomicI32,Ordering}};

type P = *mut c_void;
type Hr = i32;
const E_ABORT: Hr = 0x80004004u32 as i32;
const TSF_DELETE_RECYCLE_IF_POSSIBLE: u32 = 0x80;
const FOFX_RECYCLEONDELETE: u32 = 0x00080000;
const FOFX_EARLYFAILURE: u32 = 0x00100000;
const FOF_NOERRORUI: u32 = 0x400;
const FOF_NO_CONNECTED_ELEMENTS: u32 = 0x2000;
const FOF_SILENT: u32 = 4;

#[derive(PartialEq,Eq)]
#[repr(C)]
struct Guid(u32,u16,u16,[u8;8]);
const OPERATION: Guid = Guid(0x3ad05575,0x8857,0x4850,0x927711b85bdb8e09u64.to_be_bytes());
const IID_OPERATION: Guid = Guid(0x947aab5f,0x0a5c,0x4c13,0xb4d64bf7836fc9f8u64.to_be_bytes());
const IID_ITEM: Guid = Guid(0x43826d1e,0xe718,0x42ee,0xbc55a1e261c37bfeu64.to_be_bytes());
const IID_PROGRESS: Guid = Guid(0x04b0f1a7,0x9490,0x44bc,0x96e14296a31252e2u64.to_be_bytes());
const IID_UNKNOWN: Guid = Guid(0,0,0,0xc000000000000046u64.to_be_bytes());

#[link(name="ole32")]
extern "system" {
    fn CoInitializeEx(reserved:P,flags:u32)->Hr;
    fn CoUninitialize();
    fn CoCreateInstance(clsid:*const Guid,outer:P,ctx:u32,iid:*const Guid,out:*mut P)->Hr;
}
#[link(name="shell32")]
extern "system" {
    fn SHCreateItemFromParsingName(path:*const u16,context:P,iid:*const Guid,out:*mut P)->Hr;
}
#[link(name="kernel32")]
extern "system" {
    fn GetDriveTypeW(root:*const u16)->u32;
}

struct Apartment;
impl Drop for Apartment {
    fn drop(&mut self){ unsafe { CoUninitialize(); } }
}
#[repr(C)]
struct Unknown {
    query: unsafe extern "system" fn(P,*const Guid,*mut P)->Hr,
    add_ref: unsafe extern "system" fn(P)->u32,
    release: unsafe extern "system" fn(P)->u32,
}
struct Com(P);
impl Drop for Com {
    fn drop(&mut self){
        unsafe { ((**self.0.cast::<*const Unknown>()).release)(self.0); }
    }
}

// IFileOperation in SDK order. Unused methods occupy a single pointer each.
#[repr(C)]
struct Operation {
    base: Unknown,
    advise_unadvise:[usize;2],
    set_flags:unsafe extern "system" fn(P,u32)->Hr,
    progress_message_and_dialog:[usize;2],
    properties_and_owner:[usize;2],
    apply_properties:[usize;2],
    rename_move_copy:[usize;6],
    delete_item:unsafe extern "system" fn(P,P,P)->Hr,
    delete_items_new_item:[usize;2],
    perform:unsafe extern "system" fn(P)->Hr,
    aborted:unsafe extern "system" fn(P,*mut i32)->Hr,
}

const _: () = assert!(std::mem::offset_of!(Operation,delete_item)==18*std::mem::size_of::<usize>());

// The per-item IFileOperationProgressSink vetoes destruction before it can occur.
#[repr(C)]
struct Progress {
    base: Unknown,
    start: extern "system" fn(P)->Hr,
    finish: extern "system" fn(P,Hr)->Hr,
    pre_rename: extern "system" fn(P,u32,P,P)->Hr,
    post_rename: extern "system" fn(P,u32,P,P,Hr,P)->Hr,
    pre_move: extern "system" fn(P,u32,P,P,P)->Hr,
    post_move: extern "system" fn(P,u32,P,P,P,Hr,P)->Hr,
    pre_copy: extern "system" fn(P,u32,P,P,P)->Hr,
    post_copy: extern "system" fn(P,u32,P,P,P,Hr,P)->Hr,
    pre_delete: extern "system" fn(P,u32,P)->Hr,
    post_delete: unsafe extern "system" fn(P,u32,P,Hr,P)->Hr,
    pre_new: extern "system" fn(P,u32,P,P)->Hr,
    post_new: extern "system" fn(P,u32,P,P,P,u32,Hr,P)->Hr,
    update: extern "system" fn(P,u32,u32)->Hr,
    reset: extern "system" fn(P)->Hr,
    pause: extern "system" fn(P)->Hr,
    resume: extern "system" fn(P)->Hr,
}
#[repr(C)]
struct Sink {
    vtable:&'static Progress,
    refs:AtomicU32,
    result:AtomicI32,
}
unsafe extern "system" fn query(this:P,iid:*const Guid,out:*mut P)->Hr{
    if out.is_null() || iid.is_null(){return 0x80004003u32 as i32;}
    *out=null_mut();
    if *iid!=IID_UNKNOWN && *iid!=IID_PROGRESS {return 0x80004002u32 as i32;}
    add_ref(this);
    *out=this;
    0
}
unsafe extern "system" fn add_ref(this:P)->u32 {
    (*this.cast::<Sink>()).refs.fetch_add(1,Ordering::Relaxed)+1
}
unsafe extern "system" fn release(this:P)->u32 {
    let left=(*this.cast::<Sink>()).refs.fetch_sub(1,Ordering::AcqRel)-1;
    if left==0{drop(Box::from_raw(this.cast::<Sink>()));}
    left
}
extern "system" fn pre_delete(_:P,flags:u32,_:P)->Hr {
    if flags & TSF_DELETE_RECYCLE_IF_POSSIBLE==0 {E_ABORT} else {0}
}
unsafe extern "system" fn post_delete(this:P,_:u32,_:P,result:Hr,_:P)->Hr {
    (*this.cast::<Sink>()).result.store(result,Ordering::Release);
    0
}
extern "system" fn ok(_:P)->Hr{0}
extern "system" fn finish(_:P,_:Hr)->Hr{0}
extern "system" fn pre_name(_:P,_:u32,_:P,_:P)->Hr{0}
extern "system" fn post_name(_:P,_:u32,_:P,_:P,_:Hr,_:P)->Hr{0}
extern "system" fn pre_transfer(_:P,_:u32,_:P,_:P,_:P)->Hr{0}
extern "system" fn post_transfer(_:P,_:u32,_:P,_:P,_:P,_:Hr,_:P)->Hr{0}
extern "system" fn post_new(_:P,_:u32,_:P,_:P,_:P,_:u32,_:Hr,_:P)->Hr{0}
extern "system" fn update(_:P,_:u32,_:u32)->Hr{0}
static PROGRESS:Progress=Progress{
    base:Unknown{query,add_ref,release},start:ok,finish,
    pre_rename:pre_name,post_rename:post_name,pre_move:pre_transfer,post_move:post_transfer,
    pre_copy:pre_transfer,post_copy:post_transfer,pre_delete,post_delete,
    pre_new:pre_name,post_new,update,reset:ok,pause:ok,resume:ok,
};

fn checked(hr:Hr)->Result<(),String>{
    if hr<0 {Err(format!("无法移入回收站，操作已停止（0x{:08X}）",hr as u32))} else {Ok(())}
}

pub fn recycle(input:&str)->Result<(),String>{
    let path=input.replace('/',"\\");
    let bytes=path.as_bytes();
    if bytes.len()<4 || !bytes[0].is_ascii_alphabetic() || &bytes[1..3]!=b":\\"
        || path[3..].contains(['\0',':','*','?'])
        || path[3..].split('\\').any(|part|part.is_empty() || part.ends_with(['.',' ']) || part.eq_ignore_ascii_case("$Recycle.Bin")){
        return Err("请选择本地文件或文件夹，不能移除磁盘根目录或回收站内容".into());
    }
    let wide:Vec<u16>=path.encode_utf16().chain([0]).collect();
    let root=[wide[0],wide[1],wide[2],0];
    if unsafe{GetDriveTypeW(root.as_ptr())}!=3 {
        return Err("仅支持将本地固定磁盘上的资料移入回收站".into());
    }
    std::fs::symlink_metadata(&path).map_err(|e|e.to_string())?;
    unsafe {
        checked(CoInitializeEx(null_mut(),2))?; // COINIT_APARTMENTTHREADED
        let _apartment=Apartment;
        let mut raw=null_mut();
        checked(SHCreateItemFromParsingName(wide.as_ptr(),null_mut(),&IID_ITEM,&mut raw))?;
        let item=Com(raw);
        let state=Box::into_raw(Box::new(Sink{vtable:&PROGRESS,refs:AtomicU32::new(1),result:AtomicI32::new(E_ABORT)}));
        let sink=Com(state.cast());
        checked(CoCreateInstance(&OPERATION,null_mut(),1,&IID_OPERATION,&mut raw))?;
        let op=Com(raw);
        let vt=&**op.0.cast::<*const Operation>();
        let flags=FOFX_RECYCLEONDELETE | FOFX_EARLYFAILURE | FOF_NOERRORUI | FOF_NO_CONNECTED_ELEMENTS | FOF_SILENT;
        checked((vt.set_flags)(op.0,flags))?;
        checked((vt.delete_item)(op.0,item.0,sink.0))?;
        checked((vt.perform)(op.0))?;
        let mut aborted=0;
        checked((vt.aborted)(op.0,&mut aborted))?;
        checked((*state).result.load(Ordering::Acquire))?;
        if aborted!=0 || Path::new(&path).try_exists().unwrap_or(true){
            return Err("未能确认移入回收站，已停止操作".into());
        }
    }
    Ok(())
}
