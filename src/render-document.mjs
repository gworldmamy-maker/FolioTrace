import MarkdownIt from 'markdown-it'
import DOMPurify from 'dompurify'
const engine=new MarkdownIt({html:false,linkify:false})
engine.renderer.rules.link_open=()=>'<span class="ref">'
engine.renderer.rules.link_close=()=>'</span>'
engine.renderer.rules.image=(tokens,i)=>'<span>〔'+engine.utils.escapeHtml(tokens[i].content||'图片')+'〕</span>'
const safeTags='p h1 h2 h3 h4 h5 h6 strong b em i u del s sup sub blockquote pre code hr br ul li ol table thead tbody tr th td span'.split(' ')
export function render(value,markdown){
 return DOMPurify.sanitize(markdown?engine.render(value):value,{
  ALLOWED_TAGS:safeTags,ALLOWED_ATTR:['rowspan','colspan','start','class'],ALLOW_DATA_ATTR:false,ALLOW_ARIA_ATTR:false
 })
}
