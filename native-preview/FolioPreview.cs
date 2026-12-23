// Standalone host for the three out-of-process Microsoft Office preview handlers.
using System;
using System.IO;
using System.IO.Compression;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Windows.Forms;

[StructLayout(LayoutKind.Sequential)]
struct PreviewRect { public int left, top, right, bottom; }

[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("8895B1C6-B41F-4C1C-A562-0D564250836F")]
interface IPreviewHandler {
    void SetWindow(IntPtr hwnd, ref PreviewRect rect);
    void SetRect(ref PreviewRect rect);
    void DoPreview();
    void Unload();
    void SetFocus();
    void QueryFocus(out IntPtr hwnd);
    [PreserveSig] int TranslateAccelerator(IntPtr message);
}
[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("B7D14566-0509-4CCE-A71F-0A554233BD9B")]
interface IInitializeWithFile {
    void Initialize([MarshalAs(UnmanagedType.LPWStr)] string name, uint mode);
}
[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("B824B49D-22AC-4161-AC8A-9916E8FA3F7F")]
interface IInitializeWithStream {
    void Initialize(IStream stream, uint mode);
}
[ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("7F73BE3F-FB79-493C-A6C7-7EE14E245841")]
interface IInitializeWithItem {
    void Initialize([MarshalAs(UnmanagedType.IUnknown)] object item, uint mode);
}

sealed class FolioPreview : Form {
    [DllImport("ole32.dll", PreserveSig=false)]
    static extern void CoCreateInstance(ref Guid clsid, IntPtr outer, uint context, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IPreviewHandler handler);
    [DllImport("shlwapi.dll", CharSet=CharSet.Unicode, PreserveSig=false)]
    static extern void SHCreateStreamOnFileEx(string path, uint mode, uint attributes, bool create, IntPtr template, out IStream stream);
    [DllImport("shell32.dll", CharSet=CharSet.Unicode, PreserveSig=false)]
    static extern void SHCreateItemFromParsingName(string path, IntPtr context, ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object item);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd, uint command);

    readonly Panel host = new Panel {Dock=DockStyle.Fill, BackColor=Color.White};
    readonly Label message = new Label {Dock=DockStyle.Fill, TextAlign=ContentAlignment.MiddleCenter, ForeColor=Color.FromArgb(56,85,112), Text="正在载入 Office 预览…"};
    readonly string source;
    readonly bool test;
    readonly Timer closeTimer = new Timer {Interval=3000};
    IPreviewHandler preview;
    object resource;
    int code = 1;

    [STAThread]
    static int Main(string[] args) {
        if (args.Length != 1 && !(args.Length == 2 && args[1] == "--smoke-test")) return 2;
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var form = new FolioPreview(args[0], args.Length == 2)) {
            Application.Run(form);
            return form.code;
        }
    }

    FolioPreview(string path,bool smoke) {
        source = path;
        test = smoke;
        Text = Path.GetFileName(source) + "  ·  Office 只读预览  ·  FolioTrace";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Font = new Font("Microsoft YaHei UI",10);
        BackColor = Color.FromArgb(242,246,250);
        Padding = new Padding(8);
        MinimumSize = new Size(460,360);
        Rectangle bounds = Screen.FromPoint(Cursor.Position).WorkingArea;
        Size = new Size(Math.Min(1150, bounds.Width-60),Math.Min(900, bounds.Height-50));
        StartPosition = FormStartPosition.CenterScreen;
        Controls.Add(host);
        Controls.Add(message);
        message.BringToFront();
        KeyPreview = true;
        KeyDown += (s,e)=> { if (e.KeyCode==Keys.Escape) Close(); };
        Shown += (s,e)=>BeginInvoke(new Action(LoadPreview));
        host.Resize += (s,e)=> {
            if (code!=0 || preview==null || host.Width<1 || host.Height<1) return;
            try { PreviewRect rect=Area(); preview.SetRect(ref rect); }
            catch(COMException ex){ Fail(ex); }
        };
        FormClosed += (s,e)=> {closeTimer.Dispose();ReleaseHandler();};
        if (test) {
            ShowInTaskbar=false;
            StartPosition=FormStartPosition.Manual;
            Location = new Point(-3400,-3000);
            closeTimer.Tick += (s,e)=> {
                if(code==0 && GetWindow(host.Handle,5)==IntPtr.Zero) code=3;
                closeTimer.Stop();
                Close();
            };
        }
    }

    PreviewRect Area() {
        return new PreviewRect {right=host.ClientSize.Width,bottom=host.ClientSize.Height};
    }
    static Guid Handler(string path) {
        string ext=Path.GetExtension(path).ToLowerInvariant();
        if (!Path.IsPathRooted(path) || path.StartsWith(@"\\") || !Char.IsLetter(path[0]) ||
            path.Length<4 || path[1]!=':' || path.Substring(2).Contains(":") ||
            !File.Exists(path) || new DriveInfo(path.Substring(0,1)).DriveType==DriveType.Network)
            throw new IOException();
        string current=Path.GetFullPath(path);
        while (current!=null) {
            if((File.GetAttributes(current)&FileAttributes.ReparsePoint)!=0) throw new IOException();
            current=Path.GetDirectoryName(current);
        }
        Guid id;
        switch(ext) {
            case ".doc": case ".docx": id=new Guid("84F66100-FF7C-4FB4-B0C0-02CD7FB668FE");break;
            case ".xls": case ".xlsx": id=new Guid("00020827-0000-0000-C000-000000000046");break;
            case ".ppt": case ".pptx": id=new Guid("65235197-874B-4A07-BDC5-E65EA825B718");break;
            default: throw new NotSupportedException();
        }
        using(var input=File.Open(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite)) {
            if(ext.EndsWith("x")) {
                using(var zip=new ZipArchive(input, ZipArchiveMode.Read)) {
                    foreach(var entry in zip.Entries)
                        if(entry.FullName.EndsWith("vbaProject.bin",StringComparison.OrdinalIgnoreCase)) throw new NotSupportedException();
                }
            } else if(input.ReadByte()!=0xd0 || input.ReadByte()!=0xcf || input.ReadByte()!=0x11 || input.ReadByte()!=0xe0) throw new NotSupportedException();
        }
        return id;
    }

    void LoadPreview() {
        try {
            Guid clsid = Handler(source);
            Guid iid = typeof(IPreviewHandler).GUID;
            // CLSCTX_LOCAL_SERVER only. Do not activate the Office automation API.
            CoCreateInstance(ref clsid,IntPtr.Zero,4,ref iid,out preview);
            var file=preview as IInitializeWithFile;
            var stream=preview as IInitializeWithStream;
            var item=preview as IInitializeWithItem;
            if (file!=null) file.Initialize(source,0); // STGM_READ
            else if(stream!=null) {
                IStream data;
                SHCreateStreamOnFileEx(source,0x40,0,false,IntPtr.Zero,out data);
                resource=data;stream.Initialize(data,0);
            } else if(item!=null) {
                Guid shell=new Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE");
                SHCreateItemFromParsingName(source,IntPtr.Zero,ref shell,out resource);
                item.Initialize(resource,0);
            } else throw new NotSupportedException();
            PreviewRect rect=Area();
            preview.SetWindow(host.Handle,ref rect);
            preview.DoPreview();
            message.Hide();
            code=0;
        } catch(Exception e) { Fail(e); }
        if(test)closeTimer.Start();
    }
    void Fail(Exception ex) {
        ReleaseHandler();
        code=ex.HResult;
        message.Text="Office 未能显示此文件\r\n请返回 FolioTrace 使用内置预览，或检查本机 Office 预览组件。\r\n\r\n0x"+code.ToString("X8");
        message.Show();message.BringToFront();
    }
    void ReleaseHandler() {
        IPreviewHandler obj=preview;preview=null;
        if(obj!=null) {
            try { obj.Unload(); } catch(COMException) {}
            Marshal.FinalReleaseComObject(obj);
        }
        if(resource!=null) { Marshal.FinalReleaseComObject(resource);resource=null; }
    }
}
