const C=window.EFFIE, one=(q,n=document)=>n.querySelector(q)
const admin=one('#admin'), storeTab=()=>sessionStorage
let token='',expire=0,noticeTimer
function say(t){const m=one('#msg');m.textContent=t;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>m.textContent='',6500)}
const bytes=s=>new TextEncoder().encode(s)
function b64(arr){let v='';for(let i=0;i<arr.length;i+=16384)v+=String.fromCharCode(...arr.subarray(i,i+16384));return btoa(v)}
async function login(){
 if(!C.client||!C.broker.startsWith('https://'))return say('请先完成 GitHub App 和登录服务配置。')
 const verifier=crypto.randomUUID()+crypto.randomUUID(),state=crypto.randomUUID()
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes(verifier)))
 const challenge=b64(digest).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
 storeTab().flow=JSON.stringify({state,verifier,path:location.pathname})
 location.assign('https://github.com/login/oauth/authorize?'+new URLSearchParams({client_id:C.client,redirect_uri:location.origin+'/',state,code_challenge:challenge,code_challenge_method:'S256'}))
}
async function start(){
 {
 const params=new URLSearchParams(location.search)
 if(params.has('code')||params.has('error')){
 history.replaceState(null,'',location.pathname)
 const flow=JSON.parse(storeTab().flow||'{}');storeTab().removeItem('flow')
 if(!flow.state||flow.state!==params.get('state')||!params.get('code'))throw Error('登录已取消或过期。')
 const r=await fetch(C.broker,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:params.get('code'),verifier:flow.verifier})})
 if(!r.ok)throw Error('仅站主可登录，请检查账号和授权设置。')
 const data=await r.json()
 storeTab().effieAuth=JSON.stringify({token:data.token,expire:Date.now()+data.ttl*1000})
 location.replace(location.origin+flow.path);return
 }
 const auth=JSON.parse(storeTab().effieAuth||'{}')
 if(auth.expire>Date.now()){token=auth.token;expire=auth.expire;setTimeout(()=>{token='';storeTab().removeItem('effieAuth');say('登录已过期，请先复制未发布的内容再重新登录。');admin.textContent='重新登录'},expire-Date.now())}
 else storeTab().removeItem('effieAuth')
 }
 syncPage()
}
admin.onclick=()=>{

 if(token){storeTab().removeItem('effieAuth');token='';location.reload()}else login().catch(()=>say('无法启动登录，请使用 HTTPS 并允许会话存储。'))
}
const rootPath={notes:'notes',journal:'journal',gallery:'_gallery',fragments:'_fragments'}
async function api(path,method='GET',data){
 if(!token||Date.now()>=expire )throw Error('请重新登录。')
 if(!/^(notes|journal|_gallery|_fragments|assets\/uploads)\/[a-zA-Z0-9_-]+\.(md|jpg|png|webp|gif)$/.test(path))throw Error('文件路径无效。')
 const url='https://api.github.com/repos/'+C.owner+'/'+C.repo+'/contents/'+path
 const r=await fetch(url+(method==='GET'?'?ref='+C.branch:''),{method,cache:'no-store',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','Content-Type':'application/json'},body:data?JSON.stringify({...data,branch:C.branch}):undefined})
 if(!r.ok)throw Error('GitHub '+r.status+'，请检查授权、分支或刷新后再试。')
 return r.json()
}
async function check(p){
 const file=await api(p.path)
 if(!file.content)throw Error('无法读取原文，已停止修改。')
 const raw=new TextDecoder().decode(Uint8Array.from(atob(file.content),c=>c.charCodeAt(0)))
 const rev=raw.split(/^---\s*$/m)[1]?.match(/^revision: "([\w-]+)"$/m)?.[1]||''
 if(rev!==(p.revision||''))throw Error('文章已更新，请等网站同步后再刷新。')
 return file.sha
}
function clean(input){
 const source=document.createElement('template');source.innerHTML=input
 const out=document.createElement('div')
 function copy(node,parent){
 if(node.nodeType===3){parent.append(document.createTextNode(node.data));return}
 if(node.nodeType!==1||['SCRIPT','STYLE','IFRAME','OBJECT'].includes(node.tagName))return
 let el=parent
 if(/^(P|DIV|BR|H[1-6]|OL|UL|LI|EM|I|B|STRONG|U|STRIKE|S|DEL|BLOCKQUOTE|PRE|CODE|SUP|SUB|HR|TABLE|TBODY|TR|TD|TH|THEAD)$/.test(node.tagName)){el=document.createElement(node.localName);parent.append(el)}
 else if(node.tagName==='A'&&/^https?:\/\//i.test(node.getAttribute('href')||'')){el=document.createElement('a');el.href=node.href;parent.append(el)}
 for(const c of node.childNodes)copy(c,el)
 }
 for(const c of source.content.childNodes)copy(c,out)
 return out.innerHTML
}
function source(p){
 const data={layout:'default',section:p.type,title:p.title,stamp:p.stamp,author:p.author,kind:p.kind,year:p.year,picture:p.picture,rich:p.rich,revision:p.revision}
 if(p.legacy)data.legacy=true
 if(p.url)data.permalink=p.url
 return '---\n'+Object.entries(data).map(([k,v])=>k+': '+JSON.stringify(v||'').replaceAll('\u2028','\\u2028').replaceAll('\u2029','\\u2029')).join('\n')+'\n---\n'
}

function node(tag,text,cl){const el=document.createElement(tag);if(text)el.textContent=text;if(cl)el.className=cl;return el}
function btn(label,fn,cls){const b=node('button',label,cls);b.type='button';b.onclick=fn;return b}
function today(){const now=new Date();return new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,19).replace('T',' ')}
function edit(type,old,target){
 if(one('.writer')){one('.writer').scrollIntoView();return}
 const long=['notes','journal'].includes(type),gallery=type==='gallery'
 const box=node('form','','writer')
 target.after(box)
 box.innerHTML='<small></small><label>标题<input name="title"></label><label>作者<input name="author"></label><label>出版年份<input name="year" maxlength="4" pattern="[0-9]{4}"></label><label>类型<select name="kind"><option>Book</option><option>Article</option><option>Chapter</option></select></label><div class="controls"></div><div class="paper" role="textbox" aria-label="正文" aria-multiline="true" contenteditable="true"></div><label>配图（JPG、PNG、GIF 或 WebP，最多 5 MB）<input type="file" accept="image/jpeg,image/png,image/webp,image/gif"></label><img hidden alt="配图预览"><div class="controls"></div>'
 one('small',box).textContent='发布后任何人都可以阅读。'
 const field=k=>box.elements.namedItem(k),paper=one('.paper',box),[tools,actions]=box.querySelectorAll('.controls')
 for(const k of ['title','author','year','kind']){
 const el=field(k),visible=k==='title'?type!=='fragments':type==='notes'
 el.parentElement.hidden=!visible;el.required=visible&&!gallery
 if(old?.[k])el.value=old[k]
 }
 if(old?.legacy)one('small',box).textContent+=' 旧笔记的标题和作者用于目录，正文第一行保留完整书目。'
 paper.innerHTML=clean(old?.rich||'')
 for(const [name,label] of [['bold','加粗'],['underline','下划线'],['strikeThrough','删除线'],['removeFormat','清除格式']]){
 const b=btn(label,()=>{paper.focus();document.execCommand('styleWithCSS',false,false);document.execCommand(name,false,null)})
 b.onmousedown=e=>e.preventDefault();tools.append(b)
 }
 paper.onpaste=e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'))};paper.ondrop=e=>e.preventDefault()
 const file=one('[type=file]',box),pic=one('img',box)
 let picture=old?.picture||''
 function show(){pic.hidden=!picture;if(picture)pic.src=picture}
 show()
 file.onchange=()=>{const f=file.files[0];if(!f)return
 if(f.size>5242880||!['image/jpeg','image/png','image/webp','image/gif'].includes(f.type)){file.value='';picture=old?.picture||'';show();return say('请选择 5 MB 内的常用图片格式。')}
 picture=URL.createObjectURL(f);show()}
 const submit=btn(old?'公开更新':'公开发布',null,'primary');submit.type='submit'
 actions.append(submit,btn('取消',()=>box.remove()),btn('移除配图',()=>{picture='';file.value='';show()}))
 box.onsubmit=async e=>{
 e.preventDefault();if(submit.disabled)return
 if(!gallery&&!paper.textContent.trim())return say('请先写一些内容。')
 if(gallery&&!picture)return say('请选择作品。')
 const id=crypto.randomUUID(),stamp=old?.stamp||today()
 const p={type,legacy:!!old?.legacy,revision:id,path:old?.path||rootPath[type]+'/'+id+'.md',url:old?.url||(long?'/'+type+'/'+id+'/':''),stamp,rich:clean(paper.innerHTML),title:field('title').value.trim(),author:type==='notes'?field('author').value.trim():'Yifei Xu',year:type==='notes'?field('year').value:stamp.slice(0,10),kind:type==='notes'?field('kind').value:'Journal',picture}

 submit.disabled=true
 try{
 const sha=old?await check(old):undefined
 const f=file.files[0]
 if(f){const imagePath='assets/uploads/'+id+'.'+f.type.split('/')[1].replace('jpeg','jpg')
 await api(imagePath,'PUT',{message:'Upload image',content:b64(new Uint8Array(await f.arrayBuffer()))});p.picture='/'+imagePath}
 await api(p.path,'PUT',{message:old?'Update entry':'Publish entry',content:b64(bytes(source(p))),sha})
 box.remove();say('已提交到 GitHub，网站更新后刷新即可看到。')
 }catch(err){say(err.message+' 如已上传配图，图片可能单独保留在仓库中。')}finally{submit.disabled=false}
 }
 box.scrollIntoView({block:'start'})
}
function manage(item,p){
 const bar=node('div','','controls')
 bar.append(btn('编辑',()=>edit(p.type,p,bar)),btn('删除',async()=>{
 if(!confirm('确定删除这条内容？关联图片和 Git 历史不会一起删除。'))return

 try{const sha=await check(p);await api(p.path,'DELETE',{sha,message:'Delete entry'});item.remove();say('已提交删除，网站稍后同步。')}catch(err){say(err.message)}
 }))
 item.append(bar)
}
function syncPage(){
 const here=location.pathname
 admin.textContent=token?'退出登录':'Admin'

 if(!token)return
 const type=here==='/'?'notes':here.split('/')[1]
 const head=one('.head,.shelf>p')
 if(head&&rootPath[type]){
 const bar=node('div','','controls')
 bar.append(btn('＋ '+({notes:'写读书笔记',journal:'写研究日志',fragments:'写随记',gallery:'上传作品'})[type],()=>edit(type,null,bar),'primary'))
 head.after(bar)
 }
 for(const item of document.querySelectorAll('[data-record]')){
 const p=JSON.parse(item.dataset.record)
 p.path=p.path.replace(/^\//,'')
 p.rich=one('.postbody',item)?.innerHTML||''
 if(p.legacy){
 const temp=node('div');temp.innerHTML=p.rich
 temp.querySelector('details')?.remove()
 p.rich=temp.innerHTML
 }
 manage(item,p)
 }
}
start().catch(e=>say(e.message))
