const section=location.hash==='#biography'?'#about':location.hash||'#about';
location.replace('/'+section);
