<script>
 import Icon from './Icon.svelte'
 import {ext} from './lib'
 export let name='',size=19
 $: x=ext(name)
 $: pair=/^(pptx?|pdf)$/.test(x)?['Presentation','#c26945']:/^(png|jpe?g|webp|gif)$/.test(x)?['FileImage','#8970ba']:/^(m|py|js|json|cpp|css|html)$/.test(x)?['FileCode2','#44877d']:/^(xlsx?|csv|mat)$/.test(x)?['FileSpreadsheet','#438666']:/^(docx?|txt|md)$/.test(x)?['FileText','#4c78b4']:['File','#748480']
</script>
<Icon name={pair[0]} color={pair[1]} {size}/>
