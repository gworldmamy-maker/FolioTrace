#[allow(dead_code)]
mod format_check{
 include!("../src/clipboard.rs");
 pub fn run(){
  let paths=json!([r"E:\模型 仿真\说明.txt",r"E:\测试目录"]);
  let files=Block::allocate(&drop_bytes(&paths).unwrap()).unwrap();
  unsafe {
   assert_eq!(DragQueryFileW(files.0,u32::MAX,ptr::null_mut(),0),2);
   for i in 0..2{
    let mut buf=[0u16;512];
    let n=DragQueryFileW(files.0,i,buf.as_mut_ptr(),512);
    assert_eq!(String::from_utf16(&buf[..n as usize]).unwrap(),paths[i as usize].as_str().unwrap());
   }
  }
  assert!(drop_bytes(&json!(["a.txt"])).is_err());
  assert_eq!([COPY,MOVE],[1,2]);
  println!("PASS Win32 DragQueryFileW decodes production Unicode DROPFILES, copy and move flags valid");
 }
}
#[path="../src/clipboard.rs"]
mod clipboard;
use serde_json::json;
use std::ptr::null;
#[link(name="user32")]
extern "system" {
 fn GetProcessWindowStation()->isize;
 fn CreateWindowStationW(name:*const u16,flags:u32,access:u32,sa:usize)->isize;
 fn SetProcessWindowStation(st:isize)->i32;
 fn CreateDesktopW(name:*const u16,device:usize,mode:usize,flags:u32,access:u32,sa:usize)->isize;
 fn SetThreadDesktop(desk:isize)->i32;
 fn CreateWindowExW(ex:u32,cls:*const u16,title:*const u16,style:u32,x:i32,y:i32,w:i32,h:i32,parent:isize,menu:usize,instance:usize,param:usize)->isize;
}
fn wide(s:&str)->Vec<u16>{s.encode_utf16().chain([0]).collect()}
fn main(){
 format_check::run();
 if !std::env::args().any(|x|x=="--station"){return}
 unsafe{
  let old=GetProcessWindowStation();
  let station=CreateWindowStationW(wide(&format!("FT-Private-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos())).as_ptr(),1,0x2f,0);
  assert_ne!(station,0,"{:?}",std::io::Error::last_os_error());
  assert_ne!(old,station);
  assert_ne!(SetProcessWindowStation(station),0);
  let desk=CreateDesktopW(wide("Private").as_ptr(),0,0,0,0xf01ff,0);
  assert_ne!(desk,0);
  assert_ne!(SetThreadDesktop(desk),0);
  assert_eq!(GetProcessWindowStation(),station);
  let window=CreateWindowExW(0,wide("STATIC").as_ptr(),null(),0,0,0,0,0,-3,0,0,0);
  assert_ne!(window,0);
  let paths=json!([r"E:\模型 仿真\说明.txt",r"E:\测试目录"]);
  for cut in [true,false]{
   assert_eq!(GetProcessWindowStation(),station);
   clipboard::write(window,&paths,cut).unwrap();
   assert_eq!(clipboard::read().unwrap(),json!({"paths":paths,"cut":cut}));
  }
  println!("PASS native CF_HDROP Unicode multi-path + Preferred DropEffect cut/copy on private Windows station")
 }
}
