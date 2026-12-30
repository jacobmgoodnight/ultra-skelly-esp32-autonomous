/* Read-only, illustrative motion study. No USB, Bluetooth, audio or storage access. */
(function(){
  'use strict';
  const parts=['head','arm','torso'];
  function sample(c,requests,random=Math.random){
    const choose=list=>list[Math.floor(random()*list.length)];
    const cues=[],eyes=[],lights=[];
    let free=0,lastEye=c.eyeChoices[0],lastLight=c.lightPalettes[0],alternate=0;
    function next(list,previous){return choose(list.filter(v=>v!==previous))??previous;}
    for(const {kind,time} of requests){
      if(kind==='eyes'){eyes.push({time,value:lastEye=next(c.eyeChoices,lastEye)});continue;}
      if(kind==='lights'){lights.push({time,value:lastLight=next(c.lightPalettes,lastLight)});continue;}
      // Queue sample requests for legibility. This is deliberately not firmware arbitration.
      const start=Math.max(free,time);
      let mask=kind==='compound'?choose(c.compoundMasks):kind==='jaw'?0:1<<parts.indexOf(kind);
      if(kind==='jaw'){
        const delay=c.jawFollowupDelaySec;
        const follow=c.jawFollowupMotor;
        if(follow===1||follow===2||follow===3){
          mask=follow===3?(alternate++%2?4:2):follow===1?2:4;
          if(!c.jawFollowupRecurring&&cues.some(q=>q.jaw))mask=0;
        }
        const duration=Math.max(c.jawClipSec,mask?delay+(mask===2?22:25):0);
        cues.push({start,mask,delay,duration,jaw:c.jawClipSec});
        free=start+duration+10;
      }else{
        if(c.jawFollowupRecurring&&((kind==='arm'&&[1,3].includes(c.jawFollowupMotor))||(kind==='torso'&&[2,3].includes(c.jawFollowupMotor))))continue;
        const duration=mask===2?22:25;
        cues.push({start,mask,delay:0,duration});
        free=start+(mask&4?35:32);
      }
    }
    return {cues,eyes,lights,end:Math.max(900,free)};
  }
  const latest=(events,t,first)=>events.findLast(e=>e.time<=t)?.value??first;
  function frameAt(c,plan,t,real,period,pausedLights=false){
    const cue=plan.cues.find(e=>e.start<=t&&t<e.start+e.duration);
    const age=cue?t-cue.start:0,motion=cue?age-cue.delay:-1;
    const moving=(bit,duration)=>motion>=0&&motion<duration&&(cue.mask&bit);
    const sweep=(bit,seconds)=>{
      if(!moving(bit,seconds))return 0;
      const phase=Math.PI*motion/seconds;
      return Math.sin(2*phase)*Math.sin(phase);
    };
    const ease=v=>.5-.5*Math.cos(Math.PI*Math.max(0,Math.min(v,1)));
    const arm=moving(2,22);
    const palette=latest(plan.lights,t,c.lightPalettes[0]);
    const light=part=>{
      if(!c.lightsEnabled||(c.deviceId==='skelly12'&&part==='head'))return [0,0,0];
      const color=c.lightRotation?c['palette'+palette+(part==='head'?'Head':'Torso')]:c[part+'Color'];
      const effect=c[part+'Effect'],phase=real/period(effect,c[part+'Speed'])%1;
      // Never speed up flashes with the transport. Two flashes per second maximum.
      const gain=pausedLights||effect===1?1:effect===2?(phase<.5?1:.08):.62+.38*Math.cos(phase*2*Math.PI);
      return color.slice(1).match(/../g).map(v=>parseInt(v,16)*c[part+'Brightness']*gain/65025);
    };
    const speaking=cue?.jaw&&age<cue.jaw;
    const names=parts.filter((part,i)=>motion>=0&&(cue.mask&(1<<i))&&motion<(i===1?22:25));
    if(speaking)names.unshift('jaw');
    return {turn:.72*sweep(1,25),twist:.56*sweep(4,25),
      raise:arm?Math.sin(2*Math.PI*motion/22)**2:0,
      pullback:arm?ease(Math.min(motion,22-motion)/4):0,
      jaw:speaking ? .24*Math.sin(Math.PI*age/cue.jaw)*(.54-.31*Math.cos(age*10)-.15*Math.sin(age*5)) : 0,
      eye:c.eyesEnabled?latest(plan.eyes,t,c.eyeChoices[0]):null,
      head:light('head'),torso:light('torso'),palette,
      label:names.length?names.join(' + '):'Resting'};
  }
  if(typeof module!=='undefined')module.exports={sample,frameAt};
  if(typeof document==='undefined')return;
  document.addEventListener('DOMContentLoaded',()=>{
    const el=id=>document.getElementById(id),g=window.SkellyStudioGenerator;
    const canvas=el('rigCanvas'),stage=el('rigStage'),play=el('rigPlay'),seek=el('rigTime'),speed=el('rigSpeed');
    const eyes=Array.from(stage.querySelectorAll('.rig-eye')),reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let c,plan,draw,t=0,real=0,playing=false,wide=false,visible=false,last=0,raf=0,seed=0x582A;
    const clock=v=>Math.floor(v/60)+':'+String(Math.floor(v%60)).padStart(2,'0');
    function setPlaying(value){
      playing=value;
      play.textContent=value?'Pause':'Play';
      play.setAttribute('aria-pressed',String(value));
      refresh();
    }
    function render(){
      const paused=el('lightingPreviewPause').getAttribute('aria-pressed')==='true'||reduced.matches;
      const frame=frameAt(c,plan,t,real,window.SkellyLooks.previewPeriod,paused);
      const eye=frame.eye?g.eyeImageUrl(frame.eye):'';
      const palette=c.lightsEnabled&&c.lightRotation?' · '+c['palette'+frame.palette+'Name']:'';
      const expression=c.eyesEnabled&&c.eyeChoices.length>1?' · '+window.SkellyLooks.eyeName(frame.eye,c.deviceId):'';
      const label=frame.label[0].toUpperCase()+frame.label.slice(1)+expression+palette;
      if(el('rigAction').textContent!==label)el('rigAction').textContent=label;
      const stamp=clock(t);
      if(el('rigClock').textContent!==stamp)el('rigClock').textContent=stamp;
      seek.value=t;
      seek.setAttribute('aria-valuetext',stamp+' · '+label);
      draw({...frame,eye},Number(el('rigAngle').value)*Math.PI/180,wide);
    }
    function tick(now){
      raf=0;
      if(!draw||!visible||document.hidden||!plan)return;
      const delta=last?Math.min(.25,(now-last)/1000):0;
      if(last&&delta<1/30){raf=requestAnimationFrame(tick);return;}
      last=now;
      if(playing){
        real+=delta;
        t+=delta*Number(speed.value);
        if(t>=plan.end)t=0;
      }
      render();
      if(playing)raf=requestAnimationFrame(tick);
    }
    function refresh(){
      last=0;
      if(!raf&&visible&&!document.hidden&&draw&&plan)raf=requestAnimationFrame(tick);
    }
    function configure(){
      const config=g.readConfig();
      const valid=!g.validate(config).length;
      el('rigEye').disabled=el('rigPalette').disabled=!draw||!valid;
      el('rigInvalid').hidden=valid;
      el('rigControls').disabled=!valid||!draw;
      if(!valid){setPlaying(false);return;}
      const change=!c||JSON.stringify(c)!==JSON.stringify(config);
      el('rigPalette').hidden=!config.lightsEnabled||!config.lightRotation;
      el('rigEye').hidden=!config.eyesEnabled||config.eyeChoices.length<2;
      if(!change&&plan){refresh();return;}
      c=config;
      // Include very infrequent enabled actions even when outside the 15-minute chart.
      const requests=g.simulateSchedule(c,seed,900);
      const extended=g.simulateSchedule(c,seed,3600);
      for(const [kind] of window.SkellyExperience.previewItems(c)){
        if(requests.some(e=>e.kind===kind))continue;
        const event=extended.find(e=>e.kind===kind);
        requests.push(event??{kind,time:3600});
      }
      // Keep the same gestures and expressions while adjusting brightness or color.
      let state=seed;
      plan=sample(c,requests.sort((a,b)=>a.time-b.time),()=>{
        state=(Math.imul(state,1664525)+1013904223)>>>0;
        return state/4294967296;
      });
      plan.end=Math.max(plan.end,...requests.map(e=>e.time+1));
      t=Math.min(t,plan.end);
      seek.max=plan.end;
      el('rigNext').disabled=!plan.cues.length;
      el('rigView').textContent=wide?'Portrait':'Full body';
      refresh();
    }
    function jump(){
      const cue=plan.cues.find(e=>e.start>t+.05)??plan.cues[0];
      if(cue)t=cue.start;
    }
    play.onclick=()=>{
      if(!playing&&t===0&&plan.cues.length)t=plan.cues[0].start;
      setPlaying(!playing);
    };
    for(const [button,track] of [['rigPalette','lights'],['rigEye','eyes']])el(button).onclick=()=>{
      if(!plan||!draw||el('rigControls').disabled)return;
      t=plan[track].find(e=>e.time>t)?.time??0;
      setPlaying(false);
    };
    el('rigNext').onclick=()=>{jump();setPlaying(true);};
    el('rigReset').onclick=()=>{t=real=0;setPlaying(false);};
    seek.oninput=()=>{t=Number(seek.value);setPlaying(false);};
    el('rigAngle').oninput=refresh;
    el('rigView').onclick=()=>{wide=!wide;el('rigView').textContent=wide?'Portrait':'Full body';refresh();};
    el('newExample').addEventListener('click',()=>{seed=(seed+1)>>>0;plan=null;t=0;configure();});
    el('lightingPreviewPause').addEventListener('click',refresh);
    reduced.addEventListener('change',()=>setPlaying(false));
    document.addEventListener('skelly-config-changed',configure);
    document.addEventListener('visibilitychange',refresh);
    const panel=el('rehearsal'),dialog=el('rigDialog'),expand=el('rigExpand');
    const home=panel.parentElement,after=panel.nextElementSibling;
    expand.onclick=()=>{
      dialog.append(panel);
      dialog.showModal();
      refresh();
    };
    el('rigClose').onclick=()=>dialog.close();
    dialog.onclose=()=>{
      home.insertBefore(panel,after);
      expand.focus({preventScroll:true});
      refresh();
    };
    document.querySelector('.studio-nav a[href="#finish"]').addEventListener('click',()=>{el('finish').scrollTop=0;});
    new ResizeObserver(refresh).observe(stage);
    new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;refresh();}).observe(stage);
    function unavailable(){
      if(dialog.open)dialog.close();
      expand.disabled=true;
      el('rigEye').hidden=el('rigPalette').hidden=true;
      draw=null;setPlaying(false);
      el('rigControls').disabled=true;
      el('rigStatus').textContent='3D unavailable. Use the settings and timing preview below.';
      stage.hidden=true;
    }
    async function init(){
      try{
        draw=await window.SkellyRig.create(canvas,eyes);
        stage.hidden=false;
        expand.disabled=false;
        el('rigStatus').textContent='Play skips to the first movement. Timing and jaw motion are illustrative.';
        configure();
      }catch{unavailable();}
    }
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();unavailable();});
    canvas.addEventListener('webglcontextrestored',init);
    configure();
    if(window.skellyBones)init();
    else window.addEventListener('load',init,{once:true});
  });
})();
