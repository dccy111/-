import bpy,sys,math
out,*files=sys.argv[1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
C={'skin':(.55,.33,.24),'eye':(.6,.6,.6),'brow':(.08,.05,.03),'lash':(.05,.03,.02),'steel':(.55,.56,.58),'mail':(.3,.3,.32),'gambeson':(.35,.05,.05),'wool':(.12,.10,.08),'leather':(.16,.08,.04),'linen':(.6,.55,.45),'brass':(.6,.42,.18),'wood':(.2,.11,.05),'plume':(.4,.03,.03)}
for i,f in enumerate(files):
    bpy.ops.import_scene.gltf(filepath=f)
    for o in bpy.context.selected_objects:
        if o.parent is None: o.location.x+=(i-(len(files)-1)/2)*1.25; o.rotation_mode='XYZ'; o.rotation_euler.z=math.radians(float(sys.argv[0]=='x'))
for m in bpy.data.materials:
    k=m.name.split('.')[0]
    if k in C:
        n=m.node_tree.nodes;b=next(x for x in n if x.type=='BSDF_PRINCIPLED');b.inputs['Metallic'].default_value=float(k in('steel','mail','brass'));b.inputs['Roughness'].default_value=.32 if k=='steel' else .6
        a=n.new('ShaderNodeVertexColor');mx=n.new('ShaderNodeMix');mx.data_type='RGBA';mx.blend_type='MULTIPLY';mx.inputs[0].default_value=1;mx.inputs[6].default_value=(*C[k],1);m.node_tree.links.new(a.outputs[0],mx.inputs[7]);m.node_tree.links.new(mx.outputs[2],b.inputs['Base Color'])
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.5,.55,.62,1);w.node_tree.nodes['Background'].inputs[1].default_value=.7
l=bpy.data.lights.new('s','AREA');l.energy=350;l.size=2;lo=bpy.data.objects.new('s',l);lo.location=(2.5,-3,3.5);lo.rotation_euler=(math.radians(50),0,math.radians(40));sc.collection.objects.link(lo)
cam=bpy.data.cameras.new('c');co=bpy.data.objects.new('c',cam);sc.collection.objects.link(co);sc.camera=co
from mathutils import Vector
sc.render.engine='CYCLES';sc.cycles.samples=24;sc.cycles.use_denoising=False;sc.render.resolution_x=1300;sc.render.resolution_y=1100
for n,(p,t,f) in {'full':((.9,-4.6,1.3),(0,0,.88),50),'back':((-1.5,4.4,1.5),(0,0,.9),50),'head':((.5,-1.9,1.68),(0,0,1.5),50)}.items():
    co.location=p;co.rotation_euler=(Vector(t)-Vector(p)).to_track_quat('-Z','Y').to_euler();cam.lens=f
    sc.render.filepath=f'{out}_{n}.png';bpy.ops.render.render(write_still=True)
