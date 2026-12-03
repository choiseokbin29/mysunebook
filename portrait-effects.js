(function(root){'use strict';
function transform(data,width,height,style){if(!['comic','sketch','watercolor','pop'].includes(style))throw Error('지원하지 않는 그림 효과');const out=new Uint8ClampedArray(data.length),gray=new Float32Array(width*height);for(let i=0;i<gray.length;i++)gray[i]=data[i*4]*.299+data[i*4+1]*.587+data[i*4+2]*.114;
const at=(x,y)=>gray[Math.max(0,Math.min(height-1,y))*width+Math.max(0,Math.min(width-1,x))];
for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=y*width+x,k=i*4;const gx=-at(x-1,y-1)+at(x+1,y-1)-2*at(x-1,y)+2*at(x+1,y)-at(x-1,y+1)+at(x+1,y+1),gy=-at(x-1,y-1)-2*at(x,y-1)-at(x+1,y-1)+at(x-1,y+1)+2*at(x,y+1)+at(x+1,y+1);const edge=Math.min(1,Math.hypot(gx,gy)/350);
if(style==='sketch'){const v=Math.max(25,255-edge*235-(255-gray[i])*.12);out[k]=v;out[k+1]=v;out[k+2]=Math.max(0,v-8)}
else if(style==='pop'){const v=gray[i],colors=[[34,30,80],[190,51,113],[31,180,187],[255,215,90]],c=colors[Math.min(3,Math.floor(v/64))],dot=(x%7-3)**2+(y%7-3)**2<2&&v<180;for(let q=0;q<3;q++)out[k+q]=dot?c[q]*.6:c[q]}
else if(style==='watercolor'){for(let q=0;q<3;q++){let sum=0,count=0;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const j=(Math.max(0,Math.min(height-1,y+dy))*width+Math.max(0,Math.min(width-1,x+dx)))*4;sum+=data[j+q];count++}const paper=((x*17+y*31)%11-5)*.65;out[k+q]=(Math.round((sum/count)/24)*24*.86+255*.14)*(1-edge*.15)+paper}}
else{for(let q=0;q<3;q++)out[k+q]=Math.round(data[k+q]/42)*42*(1-edge*.7)}out[k+3]=data[k+3]}
return out}
root.CharlPortraitEffects={transform};if(typeof module!=='undefined')module.exports=root.CharlPortraitEffects;
})(typeof window!=='undefined'?window:globalThis);
