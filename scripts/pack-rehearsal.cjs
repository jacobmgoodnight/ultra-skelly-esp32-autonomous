// Optional maintainer tool. See studio/images/rehearsal/README.md for provenance.
// Packs only the attributed bone meshes, grouped by the joints used in Studio.
const fs=require('node:fs'), crypto=require('node:crypto'), zlib=require('node:zlib');
const source=fs.readFileSync(process.argv[2]);
if(crypto.createHash('sha256').update(source).digest('hex')!=='9744d3dffced835961104447d23a781ad469588289ce322d84d000e0d498326c')
  throw Error('Expected the reviewed Écorché GLB. Check the model layout before changing the hash.');
const length=source.readUInt32LE(12), gltf=JSON.parse(source.subarray(20,20+length));
function view(id){
  const v=gltf.bufferViews[gltf.accessors[id].bufferView],start=28+length+v.byteOffset;
  return source.subarray(start,start+v.byteLength);
}
const vertices=[],faces=[];
let base=0;
for(const {mesh,name,extras} of gltf.nodes){
  if(mesh==null||extras.layer!=='skeleton'||extras.tissue==='eye'||/external ear|nasal cartilage|alar cartilage/i.test(name))continue;
  const {indices,attributes:a}=gltf.meshes[mesh].primitives[0];
  const positions=view(a.POSITION), normals=view(a.NORMAL), colors=view(a.COLOR_0);
  const {count,min,max}=gltf.accessors[a.POSITION];
  // 0 trunk, 1 cranium, 2 mandible, 3/4 articulated arm, 5 resting arm, 6 lower body.
  let joint=0;
  if(name==='Mandible'||/lower .*tooth/.test(name))joint=2;
  else if(min[1]>15300&&!/atlas|axis|cervical/i.test(name))joint=1;
  else if(/humerus|radius|ulna/i.test(name)||(min[1]>7000&&Math.max(Math.abs(min[0]),Math.abs(max[0]))>1850))
    joint=extras.side==='left'?5:/humerus/i.test(name)?3:4;
  else if(max[1]<10400)joint=6;
  const data=Buffer.alloc(count*12);
  for(let i=0;i<count;i++){
    positions.copy(data,12*i,i*8,i*8+6);
    normals.copy(data,12*i+6,i*4,i*4+3);
    data[i*12+9]=colors[i*4]; // baked occlusion
    data[i*12+10]=joint;
  }
  vertices.push(data);
  const index=view(indices);
  for(let i=0;i<index.length;i+=2)faces.push(base+index.readUInt16LE(i));
  base+=count;
}
const header=Buffer.alloc(4);header.writeUInt32LE(base);
const binary=Buffer.concat([header,...vertices,Buffer.from(new Uint32Array(faces).buffer)]);
// Classic script wrapper also works from file:// where local fetch is blocked.
const payload=zlib.gzipSync(binary,{level:9}).toString('base64');
fs.writeFileSync('studio/images/rehearsal/bones.js',
  '// Adapted from Écorché by Charleeh, CC BY-SA 4.0. See README.md.\nwindow.skellyBones="'+payload+'";\n');
console.log(base,'vertices,',faces.length/3,'triangles');
