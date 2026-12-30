/* Local anatomical viewer. Rigid joints, +Y up, +Z toward camera, metres.
 * Geometry and attribution are in images/rehearsal. No controller interface. */
(function(){
  'use strict';
  const vertex=`#version 300 es
  layout(location=0) in vec3 position;
  layout(location=1) in vec3 normal;
  layout(location=2) in float ao;
  layout(location=3) in float joint;
  uniform mat4 bones[7];
  uniform vec3 camera;
  out vec3 n, local, objectNormal;
  out float shade, skull;
  void main(){
    mat4 model=bones[int(joint)];
    local=position*.0001;
    vec3 p=(model*vec4(local,1.)).xyz;
    n=mat3(model)*normal;
    objectNormal=normal;
    skull=float(joint==1.||joint==2.);
    shade=ao;
    gl_Position=vec4(p.x*camera.x,(p.y-camera.y)*camera.z,-p.z,1.);
  }`;
  const fragment=`#version 300 es
  precision highp float;
  in vec3 n,local,objectNormal;
  in float shade,skull;
  uniform vec3 head,torso;
  out vec4 color;
  float hash(vec3 p){
    p=fract(p*.1031); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z);
  }
  float noise(vec3 p){
    vec3 f=fract(p); f=f*f*(3.-2.*f); p=floor(p);
    vec3 x=vec3(1,0,0),y=x.zxy,z=x.yzx;
    return mix(mix(mix(hash(p),hash(p+x),f.x),mix(hash(p+y),hash(p+x+y),f.x),f.y),
               mix(mix(hash(p+z),hash(p+x+z),f.x),mix(hash(p+y+z),hash(p+x+y+z),f.x),f.y),f.z);
  }
  void main(){
    vec3 N=normalize(n);
    float patina=.76+.23*noise(local*65.)+.13*noise(local*380.)+.05*hash(floor(local*1500.));
    float occ=smoothstep(.08,.69,shade);
    vec3 bone=mix(vec3(.42,.29,.19),vec3(1.,.925,.79),occ)*patina;
    float key=max(0.,dot(N,normalize(vec3(-.59,.81,.50))));
    float side=max(0.,dot(N,normalize(vec3(.9,.18,.12))));
    float edge=pow(1.-max(0.,N.z),2.);
    vec3 base=bone*(vec3(.115,.12,.175)+key*vec3(.88,.85,.79)+side*vec3(.21,.26,.4))*(.38+.62*occ);
    base+=vec3(.33,.46,.73)*max(0.,dot(N,normalize(vec3(.73,.56,-.45))))*(.35+.65*edge);
    base+=vec3(.34,.55,.77)*max(0.,dot(N,normalize(vec3(-.86,.35,-.5))))*edge;
    // A point source inside the ribs catches inner surfaces more strongly.
    vec3 delta=local-vec3(0.,1.29,.035);
    float chest=exp(-dot(delta,delta)*34.)*(1.-skull);
    float face=exp(-length(local-vec3(0.,1.544,.065))*11.)*skull;
    vec3 glow=torso*chest*(.56+.62*max(0.,dot(normalize(-delta),normalize(objectNormal))))+head*face*.85;
    base=base*(1.-.55*max(glow.r,max(glow.g,glow.b)))+glow*(.56+.62*(1.-occ)+.4*edge);
    color=vec4(base,1.);
  }`;
  // Column-major rigid transforms. The same head transform locates the display eyes.
  function multiply(a,b){
    const out=new Float32Array(16);
    for(let j=0;j<16;j++)for(let k=0;k<4;k++)out[j]+=a[4*k+j%4]*b[4*Math.floor(j/4)+k];
    return out;
  }
  function pivot(parent,axis,angle,x,y,z){
    const a=(axis+1)%3,b=(axis+2)%3,c=Math.cos(angle),s=Math.sin(angle),p=[x,y,z];
    const m=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
    m[a*4+a]=m[b*4+b]=c;m[a*4+b]=s;m[b*4+a]=-s;
    m[12+a]=(1-c)*p[a]+s*p[b];m[12+b]=(1-c)*p[b]-s*p[a];
    return parent?multiply(parent,m):m;
  }
  function pose({turn,twist,raise,jaw},angle){
    const root=pivot(null,1,angle,0,0,0);
    const trunk=pivot(root,1,twist,0,1.05,0);
    const skull=pivot(trunk,1,turn,0,1.55,-.008);
    const mandible=pivot(skull,0,jaw,.0,1.575,.016);
    const shoulder=(side,flex)=>pivot(pivot(trunk,2,side*(-.14+flex*.42),side*.161,1.39,0),0,-.08-flex*.73,side*.161,1.39,0);
    const arm=shoulder(-1,raise);
    return [trunk,skull,mandible,arm,pivot(arm,0,-.28-raise*.85,-.219,1.116,-.01),shoulder(1,0),root];
  }
  async function create(canvas,eyes){
    const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'});
    if(!gl||!window.skellyBones)throw Error('3D preview unavailable');
    const packed=Uint8Array.fromBase64?Uint8Array.fromBase64(window.skellyBones):
      Uint8Array.from(atob(window.skellyBones),c=>c.charCodeAt(0));
    const stream=new Blob([packed]).stream();
    const bytes=await new Response(stream.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const vertexCount=new DataView(bytes).getUint32(0,true),index=new Uint32Array(bytes,4+12*vertexCount);
    const program=gl.createProgram();
    for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,source);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const uniform=name=>gl.getUniformLocation(program,name);
    const camera=uniform('camera'),bones=uniform('bones[0]'),head=uniform('head'),torso=uniform('torso');
    for(const [type,data] of [[gl.ARRAY_BUFFER,new Uint8Array(bytes,4,12*vertexCount)],[gl.ELEMENT_ARRAY_BUFFER,index]]){
      gl.bindBuffer(type,gl.createBuffer());gl.bufferData(type,data,gl.STATIC_DRAW);
    }
    for(const [i,size,type,normalized,offset] of [[0,3,gl.SHORT,false,0],[1,3,gl.BYTE,true,6],[2,1,gl.UNSIGNED_BYTE,true,9],[3,1,gl.UNSIGNED_BYTE,false,10]]){
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,size,type,normalized,12,offset);
    }
    gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);
    const count=index.length;
    return function draw(frame,angle,wide){
      const width=canvas.clientWidth,height=canvas.clientHeight;
      if(!width||!height)return;
      const density=Math.min(2,Math.max(1.35,window.devicePixelRatio));
      const w=Math.round(width*density),h=Math.round(height*density);
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h);}
      // Pull back gently as the shoulder lifts, including on narrow screens.
      const aspect=height/width;
      const span=wide?1.82:Math.max(.63,.52*aspect)+frame.pullback*.38*aspect;
      const center=1.76-span/2;
      const transforms=pose(frame,angle),m=transforms[1];
      const position=y=>(1.76-y)*height/span;
      const rgb=v=>'rgb('+v.map(x=>Math.round(x*255)).join(' ')+')';
      const halo=(color,y,radius)=>'radial-gradient(circle '+radius*height/span+'px at 50% '+position(y)+'px,'+rgb(color)+', transparent)';
      const glow=halo(frame.torso,1.29,.23)+','+halo(frame.head,1.55,.13);
      if(canvas.dataset.light!==glow){
        canvas.dataset.light=glow;
        canvas.parentElement.style.setProperty('--bounce',glow);
      }
      canvas.parentElement.classList.toggle('full-body',wide);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(bones,false,Float32Array.from(transforms.flatMap(t=>Array.from(t))));
      gl.uniform3f(camera,2*height/span/width,center,2/span);
      gl.uniform3fv(head,frame.head);gl.uniform3fv(torso,frame.torso);
      gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,0);
      // DOM image planes reuse the gallery artwork even on file:// (no texture fetch).
      eyes.forEach((eye,i)=>{
        const x=(i?1:-1)*.031, y=1.597,z=.072;
        const px=width/2+(m[0]*x+m[4]*y+m[8]*z+m[12])*height/span;
        const py=height/2-(y-center)*height/span;
        const size=.026*height/span;
        const farSide=x*m[8]>0;
        eye.hidden=!frame.eye||m[0]<.2||(farSide&&m[0]<.54);
        if(eye.hidden)return;
        const image=eye.firstElementChild;
        if(image.getAttribute('src')!==frame.eye)image.src=frame.eye;
        eye.style.width=eye.style.height=size+'px';
        eye.style.transform='translate('+(px-size/2)+'px,'+(py-size/2)+'px) scaleX('+(farSide?m[0]:Math.sqrt(m[0]))+')';
        eye.style.opacity=farSide?Math.min(1,(m[0]-.54)*4.5):1;
      });
    };
  }
  window.SkellyRig={create};
})();
