'use strict';
module.exports=async function(req,res){res.setHeader('Cache-Control','no-store');return res.status(410).json({enabled:false,error:'유료 AI 생성은 중단했습니다. 제작실의 무료 사진 그림 효과를 이용해 주세요.'})};
