param([int]$OwnerProcess,[string]$Fixture)
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class FixturePicker {
 public delegate bool Callback(IntPtr h,IntPtr l);
 [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr h,Callback c,IntPtr l);
 [DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr h);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h,System.Text.StringBuilder n,int len);
 public static IntPtr Edit(IntPtr win){
 IntPtr result=IntPtr.Zero;
 EnumChildWindows(win,delegate(IntPtr h,IntPtr l){
 var s=new System.Text.StringBuilder(256);GetClassName(h,s,256);
 if(s.ToString()=="Edit"||s.ToString().StartsWith("ComboBox")){Console.WriteLine(s.ToString()+" "+GetDlgCtrlID(h));if(s.ToString()=="Edit" && GetDlgCtrlID(h)==1152)result=h;}
 return true;},IntPtr.Zero);
 return result;}
 [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h,int id);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr h,IntPtr last,string cls,string name);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h,uint m,IntPtr wp,string text);
 [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,uint m,IntPtr wp,IntPtr lp);
}
"@
$root=[Windows.Automation.AutomationElement]::RootElement
$procFilter=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ProcessIdProperty, $OwnerProcess)
$okFilter=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::AutomationIdProperty,'1')
$fieldFilter=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::AutomationIdProperty,'1148')
$editFilter=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ControlTypeProperty,[Windows.Automation.ControlType]::Edit)
$scope=[Windows.Automation.TreeScope]::Descendants
for($i=0;$i -lt 40;$i++){
 $own=@($root.FindAll([Windows.Automation.TreeScope]::Children,$procFilter))
 foreach($parent in @($own)){
 if($parent.Current.ClassName -eq 'Tauri Window'){
 $own+=@($parent.FindAll($scope,(New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ClassNameProperty,'#32770'))))
 }
 }
 foreach($win in $own){
 if($i -eq 6){Write-Output "CLASS $($win.Current.ClassName) $($win.Current.Name)"}
 if($win.Current.ClassName -ne '#32770'){continue}

 if($win.Current.ProcessId -ne $OwnerProcess){continue}
 $handle=[IntPtr]$win.Current.NativeWindowHandle
 $field=[FixturePicker]::Edit($handle)
 $ok=[FixturePicker]::GetDlgItem($handle,1)
 if($i -eq 4){Write-Output "$handle $field $ok"}
 if(!$field.ToInt64() -or !$ok.ToInt64()){continue}
 $combo=[FixturePicker]::FindWindowEx($field,0,'ComboBox',$null)
 $edit=$field; if($combo.ToInt64()){$edit=[FixturePicker]::FindWindowEx($combo,0,'Edit',$null)}
 if(!$edit.ToInt64()){$edit=$field}
 [FixturePicker]::SendMessage($edit,12,0,$Fixture)
 Start-Sleep -Milliseconds 200
 [FixturePicker]::PostMessage($ok,245,0,0)
 Write-Output 'native picker confirmed'
 exit 0
 }
 Start-Sleep -Milliseconds 220
}
throw 'No matching picker for this test instance'
