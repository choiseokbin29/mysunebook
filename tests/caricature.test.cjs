const assert=require('node:assert/strict'),handler=require('../api/caricature');
(async()=>{for(const method of ['GET','POST']){const res={setHeader(){},status(n){this.code=n;return this},json(d){this.data=d}};await handler({method},res);assert.equal(res.code,410);assert.equal(res.data.enabled,false)}console.log('PASS: paid image endpoint disabled for GET and POST')})();
