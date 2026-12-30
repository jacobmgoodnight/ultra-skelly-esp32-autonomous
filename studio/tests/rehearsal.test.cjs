const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),zlib=require('node:zlib');
const {sample,frameAt}=require('../rehearsal.js'),{previewPeriod}=require('../looks.js');
const scenes=require('../scene-model.js'),runtime=require('../runtime.js');
const ctx=vm.createContext({window:{}});
for(const f of ['template.js','app.js'])vm.runInContext(fs.readFileSync(__dirname+'/../'+f,'utf8'),ctx);
const g=ctx.window.SkellyStudioGenerator;
const pose=(c,plan,t,wall=0,paused=false)=>frameAt(c,plan,t,wall,previewPeriod,paused);
const config=extra=>({...g.DEFAULTS,...extra});

test('rehearsal starts at rest, separates competing requests, and represents masks as one motion',()=>{
  const c=config(g.PRESETS.haunted),before=JSON.stringify(c);
  const plan=sample(c,[{time:32,kind:'head'},{time:34,kind:'arm'},{time:36,kind:'compound'}],()=>.99);
  assert.deepEqual(plan.cues.map(v=>[v.start,v.mask]),[[32,1],[64,2],[96,7]]);
  assert.equal(pose(c,plan,31).label,'Resting');
  assert.notEqual(pose(c,plan,44).turn,0);
  assert.equal(pose(c,plan,59).turn,0);
  assert.equal(pose(c,plan,69.5).raise,1);
  assert.equal(pose(c,plan,101).label,'head + arm + torso');
  assert.equal(pose(c,plan,119).label,'head + torso');
  assert.equal(JSON.stringify(c),before);
});
test('jaw motion is illustrative, starts before alternating arm/torso and never pairs HEAD',()=>{
  const c=config({jawEnabled:true,armEnabled:true,torsoEnabled:true,jawFollowupMotor:3,jawFollowupRecurring:true});
  const requests=[{kind:'jaw',time:45},{kind:'arm',time:48},{kind:'torso',time:52},{kind:'jaw',time:95}];
  const plan=sample(c,requests);
  assert.deepEqual(plan.cues.map(x=>x.mask),[2,4]);
  assert.equal(pose(c,plan,46).label,'jaw');
  assert.ok(pose(c,plan,46).jaw>0);
  assert.equal(pose(c,plan,48).label,'jaw + arm');
  assert.equal(pose(c,plan,67).label,'arm');
  assert.equal(pose(c,plan,99).label,'jaw + torso');
  assert.equal(sample({...c,jawFollowupMotor:4},requests).cues[0].mask,0);
  assert.deepEqual(sample({...c,jawFollowupMotor:1,jawFollowupRecurring:false},requests).cues.filter(x=>x.jaw).map(x=>x.mask),[2,0]);
});
test('expressions and rotated lighting use enabled selections and reversible sample timing',()=>{
  const c=config({eyesEnabled:true,eyeChoices:[3,9],lightRotation:true,lightPalettes:[1,3],lightsEnabled:true,headBrightness:0});
  const plan=sample(c,[{kind:'eyes',time:20},{kind:'lights',time:30}],()=>0);
  assert.equal(pose(c,plan,21).eye,9);assert.equal(pose(c,plan,0).eye,3);
  assert.equal(pose(c,plan,29).palette,1);assert.equal(pose(c,plan,30).palette,3);
  assert.deepEqual(pose(c,plan,30).head,[0,0,0]);assert.deepEqual(pose(c,plan,30).torso,[1,24/255,0]);
  assert.deepEqual(pose({...c,headBrightness:255,deviceId:'skelly12'},plan,30).head,[0,0,0]);
  assert.equal(pose({...c,eyesEnabled:false},plan,21).eye,null);
  assert.deepEqual(pose({...c,lightsEnabled:false},plan,31).torso,[0,0,0]);
});
test('lighting effects use wall time independently of accelerated or scrubbed motion',()=>{
  const c=config({lightsEnabled:true,headEffect:2,headSpeed:254,torsoEffect:3}),plan=sample(c,[]);
  assert.deepEqual(pose(c,plan,30,.3).head,pose(c,plan,900,.3).head);
  assert.ok(pose(c,plan,30,.3).head[0]<.1);
  assert.equal(pose(c,plan,900,.3,true).head[0],1);
  assert.notEqual(pose(c,plan,30,.2).torso[0],pose(c,plan,30,.9).torso[0]);
});
test('offline rig contains indexed triangles with bounded vertices and all seven joints',()=>{
  const context=vm.createContext({window:{}});
  vm.runInContext(fs.readFileSync(__dirname+'/../images/rehearsal/bones.js','utf8'),context);
  const data=zlib.gunzipSync(Buffer.from(context.window.skellyBones,'base64'));
  const count=data.readUInt32LE(),offset=4+count*12,joints=new Set();
  assert.ok(count>10000&&count<200000);
  for(let i=0;i<count;i++)joints.add(data[4+12*i+10]);
  assert.deepEqual([...joints].sort(),[0,1,2,3,4,5,6]);
  assert.equal((data.length-offset)%12,0);
  for(let i=offset;i<data.length;i+=4)assert.ok(data.readUInt32LE(i)<count);
});
test('save review compares the wire representation, including scene removals, rotation, power and holds',()=>{
  const c=config({eyesEnabled:true,eyeChoices:[1,5],lightsEnabled:true});
  const p={scenes:[{name:'Porch',seconds:300,config:c},{name:'Gate',seconds:600,config:c}],rotate:true,random:true};
  const old=runtime.decode(runtime.encode(p.scenes,true,g.validate,true),g.DEFAULTS);
  const changed=structuredClone(p);changed.scenes[0].config.eyeChoices.reverse();
  changed.scenes[0].audio={name:'browser only'};
  assert.deepEqual(scenes.programChanges(old,changed,runtime,g),[]);
  const proposed=runtime.routine({...c,headMin:60,headBrightness:254,torsoColor:'#010203'});
  const rows=scenes.programChanges(old,proposed,runtime,g).flatMap(s=>s.rows);
  for(const row of [['Hold','300 s','600 s'],['Name','Gate','Removed'],['Scene switching','Random','Off'],['Head min','35 s','60 s'],['Head brightness','100% (255)','100% (254)'],['Torso color','#ff0000','#010203']])
    assert.ok(rows.some(r=>JSON.stringify(r)===JSON.stringify(row)),JSON.stringify(row));
  assert.throws(()=>scenes.programChanges(old,runtime.routine({...c,headMin:1}),runtime,g));
});
