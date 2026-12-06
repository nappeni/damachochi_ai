'use client';

import { useEffect, useRef, useState } from 'react';
import type { Group, Material } from 'three';
import { appearances, type Appearance } from '../lib/appearance';

export type Reaction = { kind: 'wave' | 'talk' | 'feed' | 'play' | 'rest' };

export default function CompanionAvatar({ size, reaction, appearance }: {
  size: number; reaction?: Reaction; appearance: Appearance;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pose = useRef({ size, reaction });
  const [ready, setReady] = useState(false);

  useEffect(() => { pose.current = { size, reaction }; }, [reaction, size]);

  useEffect(() => {
    let cancelled = false;
    let dispose: (() => void) | undefined;
    const canvas = canvasRef.current;
    if (!canvas) return;

    void import('three').then(three => {
      if (cancelled) return;
      const renderer = new three.WebGLRenderer({ canvas, alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      const scene = new three.Scene();
      const turtle = appearance === 'turtle';
      const rabbit = appearance === 'rabbit';
      const camera = new three.OrthographicCamera(-1.95, 1.95, 1.64, -1.64, 0.1, 30);
      camera.position.set(4, 2.7, 6);
      camera.lookAt(0, turtle ? 0.63 : 1.02, 0.16);
      scene.add(new three.HemisphereLight(0xfff8e7, 0x64866e, 2.2));
      const key = new three.DirectionalLight(0xfff2d9, 2.5);
      key.position.set(1, 4, 4);
      scene.add(key);
      const pet = new three.Group();
      scene.add(pet);

      const ball = new three.SphereGeometry(1, 24, 16);
      const paint = (color: number) => new three.MeshStandardMaterial({ color, roughness: 0.72 });
      const skin = paint(turtle ? 0x9dc98b : rabbit ? 0xe7d5ec : 0xe6a668);
      const lightSkin = paint(turtle ? 0xb9da98 : rabbit ? 0xf5ecf4 : 0xf8dfbd);
      const shell = paint(0x4b8054);
      const scute = paint(0x76a46c);
      const belly = paint(0xf3d79a);
      const eye = paint(0x26372d);
      const gleam = paint(0xfffcf3);
      const blush = paint(0xefa78f);
      const innerEar = paint(rabbit ? 0xe4a4be : 0xd98f82);
      const materials = [skin, lightSkin, shell, scute, belly, eye, gleam, blush, innerEar];
      const earShape = appearance === 'cat' ? new three.ConeGeometry(1, 1, 3) : undefined;

      function sphere(parent: Group, material: Material, position: [number, number, number], axes: [number, number, number]) {
        const mesh = new three.Mesh(ball, material);
        mesh.position.set(...position);
        mesh.scale.set(...axes);
        parent.add(mesh);
        return mesh;
      }

      if (turtle) {
        sphere(pet, belly, [0, 0.38, -0.23], [0.84, 0.28, 1.02]);
        sphere(pet, shell, [0, 0.63, -0.28], [0.87, 0.57, 1.02]);
        sphere(pet, scute, [0, 1.12, -0.32], [0.37, 0.10, 0.42]);
        sphere(pet, skin, [0, 0.23, -1.31], [0.16, 0.12, 0.36]);
      } else {
        sphere(pet, skin, [0, 0.55, -0.27], [0.68, 0.55, 0.81]);
        sphere(pet, lightSkin, [0, 0.50, 0.24], [0.42, 0.39, 0.34]);
        if (rabbit) {
          sphere(pet, lightSkin, [0.24, 0.54, -1.0], [0.28, 0.26, 0.26]);
        } else {
          const tail = sphere(pet, skin, [0.4, 0.61, -0.99], [0.15, 0.58, 0.16]);
          tail.rotation.x = -0.53;
          tail.rotation.z = -0.46;
          sphere(pet, lightSkin, [0.62, 1.03, -1.25], [0.15, 0.18, 0.15]);
        }
      }

      const head = new three.Group();
      head.position.set(0, turtle ? 0.62 : 1.01, turtle ? 0.97 : 0.52);
      pet.add(head);
      sphere(head, skin, [0, 0, 0], [0.56, 0.48, 0.48]);
      sphere(head, lightSkin, [0, -0.20, 0.19], [0.40, 0.25, 0.32]);
      const forefeet = [-1, 1].map(side => {
        if (turtle) {
          const plate = sphere(pet, scute, [side * 0.64, 0.92, -0.36], [0.26, 0.13, 0.4]);
          plate.rotation.z = -side * 0.5;
          sphere(pet, skin, [side * 0.62, 0.22, -0.91], [0.35, 0.16, 0.32]);
        } else {
          sphere(pet, lightSkin, [side * 0.46, 0.20, -0.57], [0.28, 0.19, 0.31]);
          if (rabbit) {
            const ear = new three.Group();
            ear.position.set(side * 0.29, 0.73, -0.04);
            ear.rotation.z = -side * 0.18;
            sphere(ear, skin, [0, 0, 0], [0.17, 0.49, 0.17]);
            sphere(ear, innerEar, [0, 0.01, 0.125], [0.105, 0.35, 0.052]);
            head.add(ear);
          } else if (earShape) {
            const ear = new three.Mesh(earShape, skin);
            ear.position.set(side * 0.37, 0.47, -0.03);
            ear.scale.set(0.29, 0.6, 0.24);
            ear.rotation.z = -side * 0.18;
            head.add(ear);
            const inner = new three.Mesh(earShape, innerEar);
            inner.position.set(side * 0.38, 0.46, 0.12);
            inner.scale.set(0.16, 0.34, 0.055);
            inner.rotation.z = ear.rotation.z;
            head.add(inner);
            for (const angle of [-0.15, 0.18]) {
              const whisker = sphere(head, lightSkin, [side * 0.39, -0.15 + angle * 0.19, 0.43], [0.22, 0.015, 0.014]);
              whisker.rotation.z = side * angle;
            }
          }
        }
        sphere(head, blush, [side * 0.34, -0.095, 0.365], [0.094, 0.041, 0.023]);
        const limb = new three.Group();
        limb.position.set(side * (turtle ? 0.58 : 0.36), 0.28, 0.48);
        if (turtle) sphere(limb, skin, [side * 0.27, -0.09, 0.16], [0.42, 0.15, 0.32]);
        else sphere(limb, lightSkin, [side * 0.08, -0.08, 0.08], [0.24, 0.16, 0.26]);
        pet.add(limb);
        return limb;
      });
      const eyes = [-1, 1].map(side => {
        const group = new three.Group();
        group.position.set(side * 0.25, 0.09, 0.40);
        head.add(group);
        sphere(group, eye, [0, 0, 0], [0.085, 0.12, 0.045]);
        sphere(group, gleam, [0.02, 0.038, 0.039], [0.024, 0.03, 0.015]);
        return group;
      });
      const smile = new three.TubeGeometry(new three.QuadraticBezierCurve3(
        new three.Vector3(-0.09, -0.11, 0.487),
        new three.Vector3(0, -0.20, 0.52),
        new three.Vector3(0.09, -0.11, 0.487),
      ), 10, 0.012, 6);
      head.add(new three.Mesh(smile, eye));

      const media = window.matchMedia('(prefers-reduced-motion: reduce)');
      let previous: Reaction | undefined;
      let reactedAt = 0;
      const render = (ms: number) => {
        const time = media.matches ? 0 : ms * 0.001;
        const current = pose.current;
        if (previous !== current.reaction) {
          previous = current.reaction;
          reactedAt = time;
        }
        const elapsed = time - reactedAt;
        const wave = !media.matches && previous?.kind === 'wave' && elapsed < 2.3;
        const talk = !media.matches && previous?.kind === 'talk' && elapsed < 1.1;
        const feed = !media.matches && previous?.kind === 'feed' && elapsed < 1.65;
        const play = !media.matches && previous?.kind === 'play' && elapsed < 1.65;
        const rest = !media.matches && previous?.kind === 'rest' && elapsed < 2.6;
        const ease = (duration: number) => Math.sin(Math.PI * elapsed / duration);
        const blink = time % 5.3;
        const glance = time % 16;
        const glanceAmount = glance > 12 && glance < 14 ? Math.sin((glance - 12) * Math.PI / 2) * 0.32 : 0;
        pet.scale.setScalar(0.74 + Math.max(0, Math.min(1, (current.size - 26) / 30)) * 0.26);
        pet.position.y = play ? Math.abs(Math.sin(elapsed * 8)) * ease(1.65) * 0.32 : Math.sin(time * 2) * 0.035;
        pet.rotation.y = Math.sin(time * 0.9) * 0.085;
        forefeet[1].rotation.z = wave ? Math.sin(elapsed * 8) * 0.28 + 0.48 : 0;
        for (const eyeGroup of eyes) eyeGroup.scale.y = rest ? 1 - ease(2.6) * 0.9
          : blink > 5.08 ? 1 - Math.sin((blink - 5.08) / 0.22 * Math.PI) * 0.9 : 1;
        head.rotation.x = feed ? (0.11 + Math.sin(elapsed * 17) * 0.14) * ease(1.65)
          : rest ? 0.18 * ease(2.6) : talk ? Math.sin(elapsed * 16) * 0.12 : Math.sin(time * 2) * 0.04;
        head.rotation.y = glanceAmount;
        renderer.render(scene, camera);
      };
      const resize = new ResizeObserver(() => {
        renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
        render(performance.now());
      });
      resize.observe(canvas);
      renderer.setAnimationLoop(render);
      const lose = () => { renderer.setAnimationLoop(null); setReady(false); };
      canvas.addEventListener('webglcontextlost', lose);
      setReady(true);
      dispose = () => {
        resize.disconnect();
        canvas.removeEventListener('webglcontextlost', lose);
        renderer.setAnimationLoop(null);
        renderer.forceContextLoss();
        renderer.dispose();
        ball.dispose();
        smile.dispose();
        earShape?.dispose();
        materials.forEach(material => material.dispose());
      };
    }).catch(() => { if (!cancelled) setReady(false); });

    return () => { cancelled = true; dispose?.(); };
  }, [appearance]);

  return <div className="avatar" aria-hidden="true">
    {!ready && <span style={{ fontSize: size }}>{appearances[appearance].icon}</span>}
    <canvas className={ready ? 'avatar-canvas' : 'avatar-canvas unavailable'} ref={canvasRef} />
  </div>;
}
