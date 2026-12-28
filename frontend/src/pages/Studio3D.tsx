import { OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { RotateCcw, Trash2 } from 'lucide-react';
import { useRef } from 'react';
import { Plane, Raycaster, Vector2, Vector3, type Camera, type Scene } from 'three';
import CameraPanel from '../components/CameraPanel';
import { useAir } from '../features/gestures/useAir';
import { useScene, type Primitive, type SceneObject } from '../features/studio3d/store';
import type { Point } from '../types';

const KINDS: Primitive[] = ['box', 'sphere', 'cylinder', 'cone', 'torus'];
const raycaster = new Raycaster();

function Geometry({ kind }: { kind: Primitive }) {
  if (kind === 'box') return <boxGeometry args={[1.4, 1.4, 1.4]} />;
  if (kind === 'sphere') return <sphereGeometry args={[0.85, 40, 24]} />;
  if (kind === 'cylinder') return <cylinderGeometry args={[0.75, 0.75, 1.5, 40]} />;
  if (kind === 'cone') return <coneGeometry args={[0.85, 1.6, 40]} />;
  return <torusGeometry args={[0.7, 0.28, 20, 56]} />;
}

interface Api { camera: Camera; scene: Scene; element: HTMLCanvasElement }

function Bridge({ store }: { store: React.RefObject<Api | null> }) {
  const { camera, scene, gl } = useThree();
  store.current = { camera, scene, element: gl.domElement };
  return null;
}

/** Cast a ray from a screen point into the scene. */
function rayFrom({ camera, element }: Api, [x, y]: Point) {
  const r = element.getBoundingClientRect();
  raycaster.setFromCamera(new Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
  return raycaster;
}

/** Drag on a plane facing the camera, keeping the grab offset. */
function dragger(view: Api, screen: Point, object: SceneObject) {
  const start = new Vector3(...object.position);
  const plane = new Plane().setFromNormalAndCoplanarPoint(view.camera.getWorldDirection(new Vector3()), start);
  const grab = rayFrom(view, screen).ray.intersectPlane(plane, new Vector3()) ?? start.clone();
  const offset = start.clone().sub(grab);
  return (at: Point) => {
    const hit = rayFrom(view, at).ray.intersectPlane(plane, new Vector3());
    if (hit) useScene.getState().update(object.id, { position: hit.add(offset).toArray() as SceneObject['position'] });
  };
}

export default function Studio3D() {
  const s = useScene();
  const view = useRef<Api | null>(null);
  const drag = useRef<((at: Point) => void) | null>(null);
  const spin = useRef<{ x: number; y: number } | null>(null);
  const selected = s.objects.find((o) => o.id === s.selected);

  useAir(({ result, hand, screen, onSurface }) => {
    const state = useScene.getState();
    const current = state.objects.find((o) => o.id === state.selected);
    if (result.events.includes('redo') || result.events.includes('clear')) state.resetSelected();
    if (result.two_hand) {
      drag.current = null;
      if (current) {
        const { scale, rotate } = result.two_hand;
        state.update(current.id, {
          scale: Math.min(4, Math.max(0.25, current.scale * scale)),
          rotation: [current.rotation[0], current.rotation[1], current.rotation[2] - rotate],
        });
      }
      return;
    }
    if (!hand || !view.current) {
      drag.current = null;
      spin.current = null;
      return;
    }
    if (hand.pinching && result.hands.filter((h) => h.pinching).length === 1) {
      if (!drag.current && onSurface) {
        const hit = rayFrom(view.current, screen).intersectObjects(view.current.scene.children, true).find((i) => i.object.userData.id);
        const object = state.objects.find((o) => o.id === hit?.object.userData.id);
        state.select(object?.id ?? null);
        if (object) drag.current = dragger(view.current, screen, object);
      }
      drag.current?.(screen);
    } else drag.current = null;
    // Point and sweep to spin the selected object.
    if (hand.action === 'draw' && current && onSurface) {
      if (spin.current) {
        state.update(current.id, {
          rotation: [current.rotation[0] + (screen[1] - spin.current.y) * 0.008, current.rotation[1] + (screen[0] - spin.current.x) * 0.008, current.rotation[2]],
        });
      }
      spin.current = { x: screen[0], y: screen[1] };
    } else spin.current = null;
  });

  const startMouseDrag = (e: ThreeEvent<PointerEvent>, object: SceneObject) => {
    e.stopPropagation();
    s.select(object.id);
    if (!view.current) return;
    const move = dragger(view.current, [e.clientX, e.clientY], object);
    const onMove = (ev: PointerEvent) => move([ev.clientX, ev.clientY]);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      drag.current = null;
    };
    drag.current = move;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="flex h-full max-lg:flex-col">
      <div data-air-surface className="relative min-h-0 flex-1">
        <Canvas onPointerMissed={() => s.select(null)}>
          {s.orthographic ? <OrthographicCamera makeDefault position={[4, 3, 8]} zoom={80} /> : <PerspectiveCamera makeDefault position={[4, 3, 8]} fov={45} />}
          <color attach="background" args={['#070b16']} />
          <ambientLight intensity={0.7} />
          <directionalLight position={[4, 6, 5]} intensity={2} />
          <directionalLight position={[-6, -2, -4]} intensity={0.6} color="#8b5cf6" />
          <gridHelper args={[20, 20, '#334155', '#182036']} position={[0, -1.6, 0]} />
          {s.objects.map((o) => (
            <mesh key={o.id} position={o.position} rotation={o.rotation} scale={o.scale} userData={{ id: o.id }} onPointerDown={(e) => startMouseDrag(e, o)}>
              <Geometry kind={o.kind} />
              <meshStandardMaterial color={o.color} roughness={0.35} metalness={0.25} emissive={o.id === s.selected ? o.color : '#000000'} emissiveIntensity={0.35} />
            </mesh>
          ))}
          <OrbitControls makeDefault enabled={!s.selected} />
          <Bridge store={view} />
        </Canvas>
        <p className="pointer-events-none absolute bottom-3 left-3 right-3 text-xs text-soft">
          Pinch: select and move · Point and sweep: rotate · Both hands pinching: scale and roll · Four fingers: reset · Mouse: drag objects; click empty space to orbit.
        </p>
      </div>
      <aside className="w-full shrink-0 space-y-3 overflow-y-auto border-line bg-ink p-3 lg:w-76 lg:border-l">
        <CameraPanel />
        <div className="panel space-y-3 p-3 text-sm">
          <p className="label">Add primitive</p>
          <div className="grid grid-cols-3 gap-2">{KINDS.map((k) => <button key={k} className="btn capitalize" onClick={() => s.add(k)}>{k}</button>)}</div>
          <button className="btn w-full" onClick={s.toggleProjection}>View: {s.orthographic ? 'Orthographic' : 'Perspective'}</button>
          <p className="label">{selected ? `Selected ${selected.kind}` : 'Nothing selected'}</p>
          <div className="flex flex-wrap gap-2">{s.objects.map((o, i) => <button key={o.id} className={`btn capitalize ${o.id === s.selected ? 'btn-on' : ''}`} onClick={() => s.select(o.id)}>{o.kind} {i + 1}</button>)}</div>
          {selected && (
            <>
              <label className="flex items-center gap-2">Material colour<input type="color" value={selected.color} onChange={(e) => s.update(selected.id, { color: e.target.value })} /></label>
              <label className="block">Scale {selected.scale.toFixed(2)}<input type="range" min={0.25} max={4} step={0.05} value={selected.scale} onChange={(e) => s.update(selected.id, { scale: Number(e.target.value) })} /></label>
              {(['X', 'Y', 'Z'] as const).map((axis, i) => (
                <label key={axis} className="block">Rotate {axis}<input type="range" min={-3.14} max={3.14} step={0.05} value={selected.rotation[i]} onChange={(e) => { const r = [...selected.rotation] as SceneObject['rotation']; r[i] = Number(e.target.value); s.update(selected.id, { rotation: r }); }} /></label>
              ))}
              <div className="grid grid-cols-2 gap-2">
                <button className="btn" onClick={s.resetSelected}><RotateCcw size={15} /> Reset</button>
                <button className="btn" onClick={() => s.remove(selected.id)}><Trash2 size={15} /> Delete</button>
              </div>
            </>
          )}
          <button className="btn w-full" onClick={s.resetScene}>Reset scene</button>
        </div>
      </aside>
    </div>
  );
}
