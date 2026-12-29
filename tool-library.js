(()=>{'use strict';
 const library=document.querySelector('[data-tool-library]');if(!library)return;
 const search=library.querySelector('#tool-search'),course=library.querySelector('#tool-course'),topic=library.querySelector('#tool-topic'),cards=[...library.querySelectorAll('[data-tool-card]')],status=library.querySelector('#tool-results'),empty=library.querySelector('#tool-empty');
 const clean=s=>s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 function update(push=true){
  const words=clean(search.value.trim()).split(/\s+/).filter(Boolean);let count=0;
  for(const card of cards){const show=(!course.value||card.dataset.courses.split(' ').includes(course.value))&&(!topic.value||card.dataset.topics.split(' ').includes(topic.value))&&words.every(word=>clean(card.textContent+' '+card.dataset.keywords).includes(word));card.hidden=!show;if(show)count++;}
  status.textContent=count+' '+(count===1?'demonstration':'demonstrations')+' shown';empty.hidden=count>0;
  if(push){const url=new URL(location.href);for(const [k,v]of [['tool',search.value.trim()],['course',course.value],['topic',topic.value]]){if(v)url.searchParams.set(k,v);else url.searchParams.delete(k);}history.replaceState(null,'',url);}
 }
 const q=new URLSearchParams(location.search);search.value=(q.get('tool')||'').slice(0,160);
 for(const [el,key]of [[course,'course'],[topic,'topic']])if([...el.options].some(o=>o.value===q.get(key)))el.value=q.get(key);
 for(const el of [search,course,topic])el.addEventListener(el===search?'input':'change',()=>update());
 library.querySelector('#tool-clear').addEventListener('click',()=>{search.value='';course.value='';topic.value='';update();search.focus();});
 update(false);
})();
