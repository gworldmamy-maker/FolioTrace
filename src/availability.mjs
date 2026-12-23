// Keep catalogue records for existing references even when the original is gone.
export function missingOriginal(file){
 return file?.status==='失联'||file?.status==='离线'
}

export function available(file,version=file?.ver){
 return !!file&&(!!version||!missingOriginal(file))
}

export function browsingRoots(roots,files,directories){
 const singles=new Set(files.map(file=>file.root))
 return roots.filter(root=>root.folder?directories[root.id]!==null:singles.has(root.id))
}
