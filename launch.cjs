const cp=require('node:child_process'),path=require('node:path')
const exe=path.resolve(__dirname,'release/FolioTrace-'+require('./package.json').version+'/FolioTrace.exe')
cp.spawn(exe,[],{cwd:path.dirname(exe),detached:true,stdio:'ignore'}).unref()
