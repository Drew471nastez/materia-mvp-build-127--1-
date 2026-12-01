(function(){if(!window.MutationObserver)return;var reg={};
function key(l){return l.rel==='stylesheet'&&!l.hasAttribute('data-sl')&&l.getAttribute('href')?l.getAttribute('href').replace(/^https?:/,''):''}
function wait(l){if(l.sheet||l.__mtWait)return;l.__mtWait=1;var go=function(){l.__mtWait=0;sync(key(l))};l.addEventListener('load',go);l.addEventListener('error',go)}
function sync(k){var a=reg[k],keep=null,i,l;if(!a)return;for(i=a.length-1;i>=0;i--)if(!a[i].isConnected)a.splice(i,1);if(!a.length){delete reg[k];return}
for(i=0;i<a.length&&!keep;i++){l=a[i];if(l.media!=='print'&&!l.__mtDup&&l.sheet&&!l.sheet.disabled&&!l.disabled)keep=l}
for(i=0;i<a.length&&!keep;i++){l=a[i];if(l.media!=='print'&&l.__mtDup&&l.sheet)keep=l}
for(i=0;i<a.length&&!keep;i++){l=a[i];if(l.media!=='print')keep=l}keep=keep||a[0];
for(i=0;i<a.length;i++){l=a[i];if(l===keep){if(l.__mtDup){l.__mtDup=0;if(l.sheet)l.sheet.disabled=false}}else if(!l.__mtDup){if(!l.sheet)wait(l);else if(!l.disabled&&!l.sheet.disabled){l.__mtDup=1;l.sheet.disabled=true}}}if(!keep.sheet&&a.length>1)wait(keep)}
function add(l,dirty){var k=key(l);if(!k)return;var a=reg[k]||(reg[k]=[]);if(a.indexOf(l)<0)a.push(l);if(a.length>1)dirty[k]=1}
function walk(n,dirty,added){if(n.nodeType!==1)return;if(n.tagName==='LINK'){if(added)add(n,dirty);else{var k=key(n);if(reg[k])dirty[k]=1}return}
if(n.getElementsByTagName){var ls=n.getElementsByTagName('link');for(var i=0;i<ls.length;i++){if(added)add(ls[i],dirty);else{var k2=key(ls[i]);if(reg[k2])dirty[k2]=1}}}}
new MutationObserver(function(recs){var dirty={},i,j,r;for(i=0;i<recs.length;i++){r=recs[i];for(j=0;j<r.addedNodes.length;j++)walk(r.addedNodes[j],dirty,true);for(j=0;j<r.removedNodes.length;j++)walk(r.removedNodes[j],dirty,false)}
for(var k in dirty)sync(k)}).observe(document.documentElement,{childList:true,subtree:true})})();