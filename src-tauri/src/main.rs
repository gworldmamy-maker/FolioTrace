#![windows_subsystem = "windows"]
use std::{io::{BufRead, BufReader, Write},process::{Command,Stdio,ChildStdin},sync::{Arc,Mutex},os::windows::process::CommandExt};
use tauri::{Manager,Emitter};
use serde_json::{Value,json};
mod clipboard;
mod drag;
#[cfg(feature="shell-fixture")]
mod shell_fixture;
mod recycle;

type Pipe=Arc<Mutex<ChildStdin>>;
fn send(pipe:&Pipe,v:Value)->Result<(),String>{
 let mut stream=pipe.lock().map_err(|e|e.to_string())?;
 writeln!(stream,"{}",v).map_err(|e|e.to_string())
}
// Synthetic WebView drags must not pick up the user's actual cursor or button state.
static OFFSCREEN_TEST:std::sync::OnceLock<bool>=std::sync::OnceLock::new();
// WebView2 stops sending pointermove once an uncaptured mouse leaves the
// client area. Expose only a position clipped to our own window, in fractions
// of the client size so WebView zoom and Windows display scaling stay aligned.
#[tauri::command]
fn canvas_border(window:tauri::WebviewWindow)->Option<(f64,f64,bool)>{
 if OFFSCREEN_TEST.get()==Some(&true){return None}
 let origin=window.inner_position().ok()?;
 let size=window.inner_size().ok()?;
 if size.width==0||size.height==0{return None}
 let point=window.cursor_position().ok()?;
 let x=(point.x as f64-origin.x as f64)/size.width as f64;
 let y=(point.y as f64-origin.y as f64)/size.height as f64;
 Some((x.clamp(0.,1.),y.clamp(0.,1.),drag::still_dragging()))
}
#[tauri::command]
fn drag_over_other_window(window:tauri::WebviewWindow)->bool{
 use windows::Win32::{Foundation::POINT,UI::WindowsAndMessaging::{GetAncestor, GetCursorPos, WindowFromPoint, GA_ROOT}};
 if OFFSCREEN_TEST.get()==Some(&true){return false}
 let Ok(owner)=window.hwnd() else{return false};
 let mut point=POINT::default();
 unsafe {
  if !drag::still_dragging()||GetCursorPos(&mut point).is_err(){return false}
  let target=WindowFromPoint(point);
  !target.is_invalid() && GetAncestor(target,GA_ROOT)!=owner
 }
}
#[tauri::command]
fn request(pipe:tauri::State<Pipe>,id:u32,key:String,args:Vec<Value>)->Result<(),String>{
 if key=="drop"||key=="native" {return Err("不支持的操作".into())}
 send(&pipe,json!({"id":id,"key":key,"args":args}))
}
#[link(name="shell32")]
extern "system" {fn ShellExecuteW(hwnd:isize,op:*const u16,file:*const u16,params:*const u16,dir:*const u16,show:i32)->isize;}
#[link(name="kernel32")]
extern "system" {fn MoveFileExW(source:*const u16,target:*const u16,flags:u32)->i32;}
fn move_local(source:&str,target:&str)->Value{
 let src:Vec<u16>=source.encode_utf16().chain([0]).collect();
 let dst:Vec<u16>=target.encode_utf16().chain([0]).collect();
 // No replace-existing flag and no copy-then-delete fallback.
 if unsafe{MoveFileExW(src.as_ptr(),dst.as_ptr(),0)}!=0 {json!(true)}
 else {json!({"error":std::io::Error::last_os_error().to_string()})}
}
fn open_file(p:&str)->bool{
 let w:Vec<u16>=p.encode_utf16().chain([0]).collect();
 let nil=std::ptr::null();
 unsafe{ShellExecuteW(0,nil,w.as_ptr(),nil,nil,1)>32}
}
fn native(msg:Value,pipe:Pipe,handle:tauri::AppHandle){
 let mut out=json!(null);
 match msg["native"].as_str().unwrap_or("") {
 "dialog"=>{
 let mut d=rfd::FileDialog::new().set_title(msg["title"].as_str().unwrap_or("选择位置"));
 if let Some(win)=handle.get_webview_window("main"){d=d.set_parent(&win);}
 let multi=msg["multi"]==true;
 let paths=if msg["folder"]==true {if multi{d.pick_folders().unwrap_or_default()}else{d.pick_folder().into_iter().collect()}}
 else if multi {d.pick_files().unwrap_or_default()}else{d.pick_file().into_iter().collect()};
 out=json!(paths);
 },
 "thumbnail"=>{
 let src=msg["path"].as_str().unwrap_or("");
 let dst=msg["dest"].as_str().unwrap_or("");
 let w=msg["width"].as_u64().unwrap_or(160).min(700) as u32;
 if let Ok(reader)=image::ImageReader::open(src).and_then(|r|r.with_guessed_format()){
 if let Ok(img)=reader.decode(){
 out=json!(img.thumbnail(w,w).save_with_format(dst,image::ImageFormat::Png).is_ok());
 }
 }
 },
 "open"=>{out=json!(open_file(msg["path"].as_str().unwrap_or("")))},
 "dragOut"=>{
 let paths=serde_json::from_value::<Vec<String>>(msg["paths"].clone()).unwrap_or_default();
 let result=if OFFSCREEN_TEST.get()==Some(&true){Ok(false)}else{drag::begin(&handle,paths)};
 out=result.map(|copied|json!(copied)).unwrap_or_else(|error|json!({"error":error}));
 },
 "clipboardRead" | "clipboardWrite" | "recycle"=>{
 let result=match msg["native"].as_str() {
 Some("clipboardRead")=>clipboard::read(),
 Some("clipboardWrite")=>handle.get_webview_window("main").and_then(|w|w.hwnd().ok())
 .ok_or_else(||"无法获取主窗口".to_owned())
 .and_then(|hwnd|clipboard::write(hwnd.0 as isize,&msg["paths"],msg["cut"]==true)),
 _=>recycle::recycle(msg["path"].as_str().unwrap_or("")).map(|()|json!(true)),
 };
 out=result.unwrap_or_else(|error|json!({"error":error}));
 },
 "moveLocal"=>out=move_local(msg["source"].as_str().unwrap_or(""),msg["target"].as_str().unwrap_or("")),
 "exitForUpdate"=>handle.exit(0),
 "restart"=>handle.restart(),
 _=>{}
 }
 let _=send(&pipe,json!({"nativeId":msg["nativeId"],"out":out}));
}
fn main(){
 let builder=tauri::Builder::default();
 let isolated=std::env::var_os("FOLIOTRACE_TEST_DIR").is_some_and(|d|std::path::Path::new(&d).is_absolute());
 let _=OFFSCREEN_TEST.set(isolated&&std::env::var("FOLIOTRACE_UI_OFFSCREEN").as_deref()==Ok("1"));
 let builder=if isolated{builder}else{builder.plugin(tauri_plugin_single_instance::init(|app,_,_|{if let Some(w)=app.get_webview_window("main"){let _=w.unminimize();let _=w.set_focus();}}))};
 builder.setup(|app|{
 if OFFSCREEN_TEST.get()==Some(&true){
  app.get_webview_window("main").unwrap().set_position(tauri::PhysicalPosition::new(-20000,-20000))?;
 }
 #[cfg(feature="shell-fixture")]
 shell_fixture::mount(app.get_webview_window("main").unwrap().hwnd()?)?;
 let dir=std::env::current_exe()?.parent().unwrap().to_owned();
 let mut child=Command::new(dir.join("runtime").join("node.exe"))
 .arg("--no-warnings").arg(dir.join("runtime").join("service.cjs"))
 .creation_flags(0x08000000).env_remove("NODE_OPTIONS").env_remove("NODE_PATH")
 .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn()?;
 let pipe=Arc::new(Mutex::new(child.stdin.take().unwrap()));
 let stdout=child.stdout.take().unwrap();
 app.manage(pipe.clone());
 let handle=app.handle().clone();
 std::thread::spawn(move||{
 for line in BufReader::new(stdout).lines().map_while(Result::ok){
 if let Ok(msg)=serde_json::from_str::<Value>(&line){
 if msg["native"].is_string(){
 let p=pipe.clone();let h=handle.clone();
 std::thread::spawn(move||native(msg,p,h));
 }else{let _=handle.emit("desk-message",msg);}
 }
 }
 let _=child.wait();let _=handle.emit("desk-message",json!({"fatal":"资料服务已停止，请重新启动 FolioTrace"}));
 });
 Ok(())
 })
 .on_window_event(|w,e|{
  use tauri::DragDropEvent;
  use std::sync::atomic::{AtomicU64,Ordering};
  static NEXT_DROP:AtomicU64=AtomicU64::new(1);
  if let tauri::WindowEvent::DragDrop(event)=e{
   if drag::active(){return}
   let drag=match event {
    DragDropEvent::Enter{paths,position,..}=>json!({"kind":"enter","x":position.x,"y":position.y,"count":paths.len()}),
    DragDropEvent::Over{position,..}=>json!({"kind":"over","x":position.x,"y":position.y}),
    DragDropEvent::Leave=>json!({"kind":"leave"}),
    DragDropEvent::Drop{paths,position,..}=>{
     let id=NEXT_DROP.fetch_add(1,Ordering::Relaxed);
     let _=w.emit("desk-message",json!({"drag":{"kind":"drop","x":position.x,"y":position.y,"id":id}}));
     let _=send(&w.state::<Pipe>(),json!({"id":0,"dropId":id,"key":"drop","args":[paths]}));
     return;
    },
    _=>return,
   };
   let _=w.emit("desk-message",json!({"drag":drag}));
  }
 })
 .invoke_handler(tauri::generate_handler![request,drag_over_other_window,canvas_border])
 .run(tauri::generate_context!()).expect("FolioTrace 启动失败");
}
