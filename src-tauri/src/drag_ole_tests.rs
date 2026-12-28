//! Native Windows integration checks. No system input, foreground window,
//! clipboard or running copy of FolioTrace is needed.
use super::*;
use std::{fs, time::{SystemTime, UNIX_EPOCH}};
use windows::{
    core::{w, Interface},
    Win32::{
        Foundation::{HWND, POINTL},
        System::{
            Com::FORMATETC,
            Ole::{IDropTarget, RegisterDragDrop, ReleaseStgMedium, RevokeDragDrop, DROPEFFECT_MOVE, DROPEFFECT_NONE},
            SystemServices::MK_CONTROL,
        },
        UI::{
            Shell::{BHID_SFUIObject, DragQueryFileW, HDROP, IShellItem, SHCreateItemFromParsingName},
            WindowsAndMessaging::{CreateWindowExW, DestroyWindow, WS_CHILD, WS_EX_NOACTIVATE, WS_POPUP},
        },
    },
};

fn prepared_on_worker(paths: Vec<String>) -> Vec<Pidl> {
    std::thread::spawn(move || {
        unsafe { OleInitialize(None).unwrap() };
        let _ole = Ole;
        parse_paths(&paths, || true).unwrap().unwrap()
    }).join().unwrap()
}

#[test]
fn full_selection_and_early_release() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().join("output")
        .join(format!("ole-many-{}-{}", std::process::id(),
            SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
    fs::create_dir_all(&root).unwrap();
    let paths: Vec<_> = (0..500).map(|i| {
        let p = root.join(format!("数据 {i}.txt"));
        fs::write(&p, b"test").unwrap();
        p.display().to_string()
    }).collect();
    unsafe {
        OleInitialize(None).unwrap();
        let _ole = Ole;
        let checks = std::cell::Cell::new(0);
        let canceled = parse_paths(&paths, || {
            checks.set(checks.get()+1);
            checks.get() <= 4
        }).unwrap();
        assert!(canceled.is_none());
        assert_eq!(checks.get(), 5);
        let ids = prepared_on_worker(paths.clone());
        let data = data_object(&ids).unwrap();
        let format = FORMATETC { cfFormat: 15, ptd: ptr::null_mut(), dwAspect: 1, lindex: -1, tymed: 1 };
        let mut medium = data.GetData(&format).unwrap();
        let count = DragQueryFileW(HDROP(medium.u.hGlobal.0), u32::MAX, None);
        ReleaseStgMedium(&mut medium);
        assert_eq!(count, 500);
    }
    for p in paths { fs::remove_file(p).unwrap(); }
    fs::remove_dir(root).unwrap();
}

#[test]
fn rejects_invalid_lists_and_ignores_duplicate_sessions() {
    let path = std::env::current_dir().unwrap().display().to_string();
    assert!(!valid_paths(&[]));
    assert!(!valid_paths(&["relative.txt".into()]));
    assert!(!valid_paths(&[format!("{path}\0file.txt")]));
    assert!(valid_paths(&vec![path.clone(); 500]));
    assert!(!valid_paths(&vec![path; 501]));
    let session = DragSession::start().unwrap();
    assert!(active());
    assert!(DragSession::start().is_none());
    drop(session);
    assert!(!active());
    assert!(DragSession::start().is_some());
    assert!(!active());
}

struct Receiver(HWND);
impl Drop for Receiver {
    fn drop(&mut self) {
        unsafe {
            let _ = RevokeDragDrop(self.0);
            let _ = DestroyWindow(self.0);
        }
    }
}

#[test]
fn ole_source_rejects_self_drops_and_allows_leaving_again() {
    unsafe {
        OleInitialize(None).unwrap();
        let _ole = Ole;
        let make_window = |parent: Option<HWND>| Receiver(CreateWindowExW(
            WS_EX_NOACTIVATE, w!("STATIC"), w!("Test only"),
            if parent.is_none() { WS_POPUP } else { WS_CHILD },
            0, 0, 32, 32, parent, None, None, None,
        ).unwrap());
        let app = make_window(None);
        let webview = make_window(Some(app.0));
        let external = make_window(None);
        let released = MODIFIERKEYS_FLAGS(0);

        for target in [app.0, webview.0] {
            let source = ExportSource::create(app.0);
            let callback = source.to_interface::<IDropSource>();
            let notify = callback.cast::<IDropSourceNotify>().unwrap();
            notify.DragEnterTarget(target).unwrap();
            assert_eq!(callback.QueryContinueDrag(false, MK_LBUTTON), S_OK);
            assert_eq!(callback.QueryContinueDrag(false, released), DRAGDROP_S_CANCEL);
            assert!(!source.get().copied(DROPEFFECT_COPY));
        }
        for (escape, keys) in [(true, MK_LBUTTON), (true, released), (false, MK_RBUTTON)] {
            let source = ExportSource::create(app.0);
            let callback = source.to_interface::<IDropSource>();
            callback.cast::<IDropSourceNotify>().unwrap().DragEnterTarget(external.0).unwrap();
            assert_eq!(callback.QueryContinueDrag(escape, keys), DRAGDROP_S_CANCEL);
            assert!(!source.get().copied(DROPEFFECT_COPY));
        }
        for _ in 0..20 {
            let source = ExportSource::create(app.0);
            let callback = source.to_interface::<IDropSource>();
            let notify = callback.cast::<IDropSourceNotify>().unwrap();
            notify.DragEnterTarget(webview.0).unwrap();
            assert_eq!(callback.QueryContinueDrag(false, MK_LBUTTON | MK_CONTROL), S_OK);
            notify.DragLeaveTarget().unwrap();
            notify.DragEnterTarget(external.0).unwrap();
            assert_eq!(callback.QueryContinueDrag(false, MK_CONTROL), DRAGDROP_S_DROP);
            assert!(!source.get().copied(DROPEFFECT_NONE));
            assert!(!source.get().copied(DROPEFFECT_MOVE));
            assert!(source.get().copied(DROPEFFECT_COPY));
        }
    }
}

#[test]
fn shell_folder_receives_multidirectory_drop_and_cancel() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().join("output")
        .join(format!("ole-receiver-{}-{}", std::process::id(),
            SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
    let dest = root.join("接收端");
    let folder = root.join("甲").join("项目 附件");
    let a = root.join("甲").join("甲.txt");
    let b = root.join("乙").join("试验数据.csv");
    fs::create_dir_all(&dest).unwrap();
    fs::create_dir_all(&folder).unwrap();
    fs::create_dir_all(b.parent().unwrap()).unwrap();
    fs::write(&a, b"file a").unwrap();
    fs::write(&b, b"t,x").unwrap();
    fs::write(folder.join("readme.txt"), b"nested").unwrap();
    let paths = [&a, &b, &folder].map(|p| p.display().to_string());
    unsafe {
        OleInitialize(None).unwrap();
        let _ole = Ole;
        let ids = prepared_on_worker(paths.to_vec());
        let object = data_object(&ids).unwrap();
        let shell: IShellItem = SHCreateItemFromParsingName(&HSTRING::from(dest.as_os_str()), None).unwrap();
        let target: IDropTarget = shell.BindToHandler(None, &BHID_SFUIObject).unwrap();
        let window = Receiver(CreateWindowExW(WS_EX_NOACTIVATE, w!("STATIC"), w!("Test receiver"),
            WS_POPUP, 0, 0, 32, 32, None, None, None, None).unwrap());
        RegisterDragDrop(window.0, &target).unwrap();
        // Drive the registered Shell target directly. Do not route a synthetic
        // pointer through the user's desktop or send keys to another application.
        let point = POINTL { x: 10, y: 10 };
        for cancel in [true, false] {
            let source = ExportSource::create(HWND::default());
            let callback = source.to_interface::<IDropSource>();
            let notify = callback.cast::<IDropSourceNotify>().unwrap();
            notify.DragEnterTarget(window.0).unwrap();
            assert_eq!(callback.QueryContinueDrag(false, MK_LBUTTON), S_OK);
            let mut effect = DROPEFFECT_COPY;
            target.DragEnter(&object, MK_LBUTTON, point, &mut effect).unwrap();
            assert_eq!(effect, DROPEFFECT_COPY);
            target.DragOver(MK_LBUTTON, point, &mut effect).unwrap();
            if cancel {
                assert_eq!(callback.QueryContinueDrag(true, MK_LBUTTON), DRAGDROP_S_CANCEL);
                target.DragLeave().unwrap();
                assert!(!source.get().copied(effect));
                assert_eq!(fs::read_dir(&dest).unwrap().count(), 0);
            } else {
                assert_eq!(callback.QueryContinueDrag(false, MODIFIERKEYS_FLAGS(0)), DRAGDROP_S_DROP);
                target.Drop(&object, MODIFIERKEYS_FLAGS(0), point, &mut effect).unwrap();
                assert_eq!(effect, DROPEFFECT_COPY);
                assert!(source.get().copied(effect));
            }
            notify.DragLeaveTarget().unwrap();
        }
    }
    for (src, expected) in [(&a, &b"file a"[..]), (&b, b"t,x")] {
        assert_eq!(fs::read(src).unwrap(), expected);
        assert_eq!(fs::read(dest.join(src.file_name().unwrap())).unwrap(), expected);
    }
    for parent in [&folder, &dest.join(folder.file_name().unwrap())] {
        assert_eq!(fs::read(parent.join("readme.txt")).unwrap(), b"nested");
    }
}
