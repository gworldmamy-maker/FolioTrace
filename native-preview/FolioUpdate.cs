using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Windows.Forms;
using Microsoft.Win32;

static class FolioUpdate {
    static string FileAt(string root,string name) { return Path.Combine(root,name.Replace('/','\\')); }
    static void Check(bool ok) { if(!ok) throw new InvalidDataException(); }
    static void Regular(string path) { Check((File.GetAttributes(path)&FileAttributes.ReparsePoint)==0); }
    static void Prepare(string archive,string hash,string stage,HashSet<string> files) {
        using(var stream=File.OpenRead(archive))
        using(var sha=SHA256.Create()) {
            Check(BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","").ToLowerInvariant()==hash);
            stream.Position=0;
            using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)){
                long size=0;
                foreach(var item in zip.Entries) {
                    Check(files.Remove(item.FullName) && (size+=item.Length)<512L*1024*1024);
                    using(var output=new FileStream(FileAt(stage,item.FullName),FileMode.CreateNew,FileAccess.Write))
                    using(var input=item.Open()) input.CopyTo(output);
                }
                Check(files.Count==0);
            }
        }
    }
    static void UpdateVersion(string root,string version) {
        try {
            using(var key=Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\FolioTrace",true)) {
                if(key!=null && String.Equals((string)key.GetValue("InstallLocation"),root,StringComparison.OrdinalIgnoreCase))
                    key.SetValue("DisplayVersion",version);
            }
        } catch {}
    }
    [DllImport("shell32.dll", ExactSpelling=true, CharSet=CharSet.Unicode)]
    static extern void SHChangeNotify(int eventId,uint flags,string path,IntPtr unused);

    static Process Restart(string root) {
        string exe=Path.Combine(root,"FolioTrace.exe");
        // Upgrades and rollbacks reuse the same path. Invalidate just this Shell item.
        const int SHCNE_UPDATEITEM=0x2000;
        const uint SHCNF_PATHW=0x5, SHCNF_FLUSHNOWAIT=0x2000;
        try { SHChangeNotify(SHCNE_UPDATEITEM,SHCNF_PATHW|SHCNF_FLUSHNOWAIT,exe,IntPtr.Zero); }
        catch(Exception) { } // Missing Shell support must not block either restart.
        return Process.Start(new ProcessStartInfo(exe){WorkingDirectory=root,UseShellExecute=false});
    }
    static int Main(string[] args) {
        if(args.Length<7)return 1;
        string root=Path.GetFullPath(args[2]), stage=Path.Combine(root,".ft-"+Guid.NewGuid().ToString("N"));
        string backup=Path.Combine(stage,"old");
        bool ready=false,exited=false,restored=true;
        var saved=new Stack<string>();
        var applied=new Stack<string>();
        try {
            var app=Process.GetProcessById(Int32.Parse(args[0]));
            var service=Process.GetProcessById(Int32.Parse(args[1]));
            Check(!app.HasExited&&!service.HasExited);
            Regular(root); Regular(Path.Combine(root,"runtime"));
            var files=new List<string>();
            for(int i=6;i<args.Length;i++){
                string name=args[i];
                Check(System.Text.RegularExpressions.Regex.IsMatch(name,@"\A(runtime/)?[A-Za-z0-9_-]+\.(exe|dll|cjs|txt)\z"));
                string dest=FileAt(root,name);
                if(File.Exists(dest))Regular(dest);
                files.Add(name);
            }
            Directory.CreateDirectory(Path.Combine(backup,"runtime"));
            Directory.CreateDirectory(Path.Combine(stage,"runtime"));
            Prepare(args[3],args[4],stage,new HashSet<string>(files));
            Console.WriteLine("READY"); Console.Out.Flush(); ready=true;
            Check(app.WaitForExit(30000)&&service.WaitForExit(15000));
            exited=true;
            foreach(string name in files){
                string dest=FileAt(root,name);
                if(File.Exists(dest)){
                    File.Move(dest,FileAt(backup,name));
                    saved.Push(name);
                }
                File.Move(FileAt(stage,name),dest);
                applied.Push(name);
            }
            using(var next=Restart(root)){
                Check(next!=null&&!next.WaitForExit(2500));
            }
            UpdateVersion(root,args[5]);
            return 0;
        } catch {
            while(applied.Count>0){
                string name=applied.Pop();
                try { File.Move(FileAt(root,name),FileAt(stage,name)); } catch {restored=false;}
            }
            while(saved.Count>0){
                string name=saved.Pop();
                try { File.Move(FileAt(backup,name),FileAt(root,name)); } catch {restored=false;}
            }
            if(exited&&restored)try{Restart(root);}catch{}
            if(ready) MessageBox.Show(restored?"更新未完成，已保留原版本。请关闭其他 FolioTrace 和 MCP 进程后重试。":"请保留备份并手动恢复程序文件。\n"+backup,"FolioTrace");
            return 2;
        } finally {
            if(restored&&Directory.Exists(stage))try{Directory.Delete(stage,true);}catch{}
        }
    }
}
