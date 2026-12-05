(function(root){'use strict';
const RATE=330,TARGET=4;
function units(text){if(typeof text!=='string')throw Error('원문이 필요합니다.');return text.match(/[^\n.!?。！？]+(?:[.!?。！？]+[”’"']*[ \t]*|\n+|$)|[\n.!?。！？]+/g)||[]}
function partition(text){const u=units(text);if(u.join('')!==text)throw Error('원문 분할 검증에 실패했습니다.');let boundaries=[],count=0;for(let i=0;i<u.length;i++){count+=u[i].length;if(count>=RATE*TARGET&&i<u.length-1){boundaries.push(i+1);count=0}}if(boundaries.length&&u.slice(boundaries.at(-1)).join('').length<RATE){boundaries.pop()}return {units:u,boundaries}}
function sections(u,b){if(b.some((v,i)=>!Number.isInteger(v)||v<1||v>=u.length||(i&&v<=b[i-1])))throw Error('분할 경계 순서가 잘못되었습니다.');let start=0;return [...b,u.length].map(end=>{const part={start,end,text:u.slice(start,end).join('')};start=end;return part})}
function check(source,u,b){const p=sections(u,b);return p.map(x=>x.text).join('')===source&&u.join('')===source}
function minutes(text){return Math.max(.1,text.replace(/\s/g,'').length/RATE)}
const api={units,partition,sections,check,minutes,RATE,TARGET};root.CharlSerial=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
