const test=require('node:test'), assert=require('node:assert/strict');
const {canInvite,leaveSpace}=require('../../cloudfunctions/api/domain/membership');
test('only open never-paired singleton may invite',()=>{
 assert.equal(canInvite({state:'open',members:['a'],everPaired:false}),true);
 for(const s of [{state:'closed',members:['a'],everPaired:false},{state:'open',members:['a'],everPaired:true},{state:'open',members:['a','b'],everPaired:false}]) assert.equal(canInvite(s),false);
});
test('only final exit closes and starts thirty days',()=>{
 const s={state:'open',members:['a','b'],everPaired:true};
 const one=leaveSpace(s,'a',100); assert.deepEqual(one.members,['b']); assert.equal(one.purgeAfter,null);
 const last=leaveSpace(one,'b',200); assert.equal(last.state,'closed'); assert.equal(last.purgeAfter,200+30*86400000); assert.equal(s.members.length,2);
});
